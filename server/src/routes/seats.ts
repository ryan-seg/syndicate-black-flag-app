// Seats and PINs: moving a seat to a new phone, setting PINs, looking up and reclaiming a game.
import { Request, Response } from 'express';
import crypto from 'crypto';
import * as admin from 'firebase-admin';
import { PUSH_SUBS_PATH } from '../push';
import { cleanStandInName, seatReferenceUpdates, standInError, standInOverrides } from '../game/standIn.ts';
import { AuthedRequest, PIN_RESET_WINDOW_MS, app, clearRateFailures, ensureRoomCode, getClientIp, getDeviceFingerprint, hashPinWithSalt, isPinResetWindowOpen, isRateLimited, isSafeKey, recordRateFailure, requireAuth, validateHardenedPinServer, verifySaltedOrLegacyPin } from '../http/common';

app.post('/api/createSeatTransfer', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId } = req.body;
  const uid = req.uid!;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const db = admin.database();
  const [playerSnap, orgSnap] = await Promise.all([
    db.ref(`games/${gameId}/public/players/${uid}`).get(),
    db.ref(`games/${gameId}/organisers/${uid}`).get(),
  ]);
  if (!playerSnap.exists() && !orgSnap.exists()) {
    res.status(403).json({ error: 'You are not seated in this game' });
    return;
  }
  const token = crypto.randomBytes(12).toString('base64url');
  const now = Date.now();
  const expiresAt = now + 24 * 3600_000;
  await db.ref(`games/${gameId}/serverMeta/seatTransfers/${token}`).set({
    fromUid: uid,
    createdAt: now,
    expiresAt,
    used: false,
  });
  res.json({ token, expiresAt });
});

// Rules v11: the host hands a missing player's seat to someone new, with a one-time link
app.post('/api/createStandInLink', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, targetUid } = req.body;
  const name = cleanStandInName(req.body.name);
  if (!isSafeKey(gameId)) {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const db = admin.database();
  const [config, pubSnap] = await Promise.all([
    db.ref(`games/${gameId}/config`).get(),
    db.ref(`games/${gameId}/public`).get(),
  ]);
  const pub = pubSnap.val() || {};
  const caller = req.uid!;
  if (pub.organiserUid !== caller && !pub.coHostUids?.[caller] && !pub.players?.[caller]?.isOrganiser) {
    res.status(403).json({ error: 'Organiser or co-host only' });
    return;
  }
  const error = standInError({ config: config.val(), public: pub }, targetUid, name);
  if (error) {
    res.status(400).json({ error });
    return;
  }
  const token = crypto.randomBytes(12).toString('base64url');
  const now = Date.now();
  const expiresAt = now + 24 * 3600_000;
  await db.ref(`games/${gameId}/serverMeta/seatTransfers/${token}`).set({
    fromUid: targetUid,
    createdAt: now,
    createdBy: caller,
    expiresAt,
    used: false,
    standInName: name,
  });
  res.json({ token, expiresAt });
});

export function buildSeatMigrationUpdates(
  game: any,
  fromUid: string,
  newUid: string,
  playerExtra?: Record<string, any>
): Record<string, any> {
  const updates: Record<string, any> = seatReferenceUpdates(game, fromUid, newUid);
  const players = game.public?.players || {};

  // 1. Public player record
  if (players[fromUid]) {
    updates[`public/players/${newUid}`] = {
      ...players[fromUid],
      uid: newUid,
      ...(playerExtra || {}),
    };
    updates[`public/players/${fromUid}`] = null;
  }

  // 2. Private secrets
  if (game.secrets?.[fromUid]) {
    updates[`secrets/${newUid}`] = game.secrets[fromUid];
    updates[`secrets/${fromUid}`] = null;
  }

  // 3. Organiser / co-host / hostUid pointers
  if (game.organisers?.[fromUid]) {
    updates[`organisers/${newUid}`] = true;
    updates[`organisers/${fromUid}`] = null;
  }
  if (game.public?.coHostUids?.[fromUid]) {
    updates[`public/coHostUids/${newUid}`] = true;
    updates[`public/coHostUids/${fromUid}`] = null;
  }
  if (game.public?.hostUid === fromUid) {
    updates['public/hostUid'] = newUid;
  }

  // 4. Captain pointers
  if (game.public?.captainUid === fromUid) {
    updates['public/captainUid'] = newUid;
  }
  if (game.public?.lastCaptainUid === fromUid) {
    updates['public/lastCaptainUid'] = newUid;
  }

  if (game.public?.missionLead?.uid === fromUid) {
    updates['public/missionLead/uid'] = newUid;
  }
  if (game.covert?.team?.[fromUid]) {
    updates[`covert/team/${newUid}`] = true;
    updates[`covert/team/${fromUid}`] = null;
  }

  // 5. Current squads (including handoff courier/receiver pointers)
  if (Array.isArray(game.public?.currentSquads)) {
    let squadChanged = false;
    const nextSquads = game.public.currentSquads.map((sq: any) => {
      const members = Array.isArray(sq.memberUids)
        ? sq.memberUids.map((u: string) => {
            if (u === fromUid) {
              squadChanged = true;
              return newUid;
            }
            return u;
          })
        : [];
      const leadUid = sq.leadUid === fromUid ? ((squadChanged = true), newUid) : sq.leadUid;
      let handoff = sq.handoff;
      if (handoff && typeof handoff === 'object') {
        const nextCourier = handoff.courierUid === fromUid ? ((squadChanged = true), newUid) : handoff.courierUid;
        const nextReceiver = handoff.receiverUid === fromUid ? ((squadChanged = true), newUid) : handoff.receiverUid;
        handoff = { ...handoff, courierUid: nextCourier, receiverUid: nextReceiver };
      }
      return {
        ...sq,
        memberUids: members,
        ...(leadUid !== undefined ? { leadUid } : {}),
        ...(handoff !== undefined ? { handoff } : {}),
        ...(sq.hotSpot?.uid === fromUid ? { hotSpot: { ...sq.hotSpot, uid: newUid } } : {}),
      };
    });
    if (squadChanged) {
      updates['public/currentSquads'] = nextSquads;
    }
  }

  // 6. Invite claims
  if (game.invites && typeof game.invites === 'object') {
    for (const [invKey, inv] of Object.entries<any>(game.invites)) {
      if (inv?.claimedByUid === fromUid) {
        updates[`invites/${invKey}/claimedByUid`] = newUid;
      }
    }
  }

  // 7. Submissions across all days
  if (game.submissions && typeof game.submissions === 'object') {
    for (const [dayKey, buckets] of Object.entries<any>(game.submissions)) {
      if (!buckets || typeof buckets !== 'object') continue;
      for (const [bucketKey, entries] of Object.entries<any>(buckets)) {
        if (entries && typeof entries === 'object' && entries[fromUid] !== undefined) {
          updates[`submissions/${dayKey}/${bucketKey}/${newUid}`] = entries[fromUid];
          updates[`submissions/${dayKey}/${bucketKey}/${fromUid}`] = null;
        }
      }
    }
  }

  // 8. Eliminated collective ballots
  if (game.eliminatedChat?.collectiveBallots?.[fromUid] !== undefined) {
    updates[`eliminatedChat/collectiveBallots/${newUid}`] =
      game.eliminatedChat.collectiveBallots[fromUid];
    updates[`eliminatedChat/collectiveBallots/${fromUid}`] = null;
  }

  // 9. ServerMeta references (spoof, suppress, handoff, nightCheckins, pendingHaunts, PINs, Day 0)
  if (game.serverMeta?.spoofedUid === fromUid) {
    updates['serverMeta/spoofedUid'] = newUid;
  }
  if (game.serverMeta?.suppressedUid === fromUid) {
    updates['serverMeta/suppressedUid'] = newUid;
  }
  if (game.serverMeta?.handoff && typeof game.serverMeta.handoff === 'object') {
    for (const [sqId, ho] of Object.entries<any>(game.serverMeta.handoff)) {
      if (!ho || typeof ho !== 'object') continue;
      if (ho.courierUid === fromUid) updates[`serverMeta/handoff/${sqId}/courierUid`] = newUid;
      if (ho.receiverUid === fromUid) updates[`serverMeta/handoff/${sqId}/receiverUid`] = newUid;
    }
  }
  for (const metaMap of [
    'day0Answers',
    'twoTruths',
    'rolePreferences',
    'playerPins',
    'nightCheckins',
    'pendingHaunts',
  ] as const) {
    if (game.serverMeta?.[metaMap]?.[fromUid] !== undefined) {
      updates[`serverMeta/${metaMap}/${newUid}`] = game.serverMeta[metaMap][fromUid];
      updates[`serverMeta/${metaMap}/${fromUid}`] = null;
    }
  }

  return updates;
}

export async function migratePushSubscriptions(
  db: admin.database.Database,
  gameId: string,
  fromUid: string,
  newUid: string
): Promise<void> {
  const fromRef = db.ref(`${PUSH_SUBS_PATH}/${gameId}/${fromUid}`);
  const snap = await fromRef.get();
  if (!snap.exists()) return;
  const subs = snap.val();
  await db.ref(`${PUSH_SUBS_PATH}/${gameId}`).update({
    [newUid]: subs,
    [fromUid]: null,
  });
}

app.post('/api/claimSeatTransfer', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, token } = req.body;
  const newUid = req.uid!;
  if (!gameId || !token || typeof gameId !== 'string' || typeof token !== 'string') {
    res.status(400).json({ error: 'gameId and token are required' });
    return;
  }
  const db = admin.database();
  const gameRef = db.ref(`games/${gameId}`);
  const snap = await gameRef.get();
  if (!snap.exists()) {
    res.status(404).json({ error: 'Game not found' });
    return;
  }
  const game = snap.val();
  const transfer = game.serverMeta?.seatTransfers?.[token];
  if (!transfer) {
    res.status(404).json({ error: 'Invalid or unknown transfer link' });
    return;
  }
  if (transfer.used) {
    res.status(409).json({ error: 'This transfer link has already been used' });
    return;
  }
  if (typeof transfer.expiresAt === 'number' && Date.now() > transfer.expiresAt) {
    res.status(410).json({ error: 'This transfer link has expired — generate a new one' });
    return;
  }

  const fromUid = String(transfer.fromUid || '');
  if (!fromUid) {
    res.status(400).json({ error: 'Malformed transfer token' });
    return;
  }

  const standInName = typeof transfer.standInName === 'string' ? transfer.standInName : '';
  if (standInName) {
    // The missing player may have come back since the link was made
    const error = standInError(game, fromUid, standInName);
    if (error || fromUid === newUid) {
      res.status(409).json({ error: error ?? 'This link is for someone taking over your seat' });
      return;
    }
  }

  // Already on the same browser / UID
  if (fromUid === newUid) {
    await gameRef.update({
      [`serverMeta/seatTransfers/${token}/used`]: true,
      [`serverMeta/seatTransfers/${token}/claimedByUid`]: newUid,
    });
    res.json({ ok: true, uid: newUid, gameId });
    return;
  }

  const players = game.public?.players || {};
  if (players[newUid]) {
    res.status(409).json({
      error: 'This browser is already seated as another player in this game.',
    });
    return;
  }

  const updates: Record<string, any> = {
    [`serverMeta/seatTransfers/${token}/used`]: true,
    [`serverMeta/seatTransfers/${token}/claimedByUid`]: newUid,
    ...buildSeatMigrationUpdates(game, fromUid, newUid),
    ...(standInName ? standInOverrides(game, fromUid, newUid, standInName) : {}),
  };

  await gameRef.update(updates);
  if (standInName) {
    // The old player's phone must stop getting this seat's alerts
    await db.ref(`${PUSH_SUBS_PATH}/${gameId}/${fromUid}`).remove().catch(() => undefined);
  } else {
    await migratePushSubscriptions(db, gameId, fromUid, newUid).catch(() => undefined);
  }
  res.json({ ok: true, uid: newUid, gameId });
});

app.post('/api/setPlayerPin', requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.uid!;
  const { gameId, pin } = req.body;
  const cleanPin = String(pin || '').trim();
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const check = validateHardenedPinServer(cleanPin);
  if (!check.valid) {
    res.status(400).json({ error: check.reason || 'Choose a stronger 4-digit PIN' });
    return;
  }
  const db = admin.database();
  const playerSnap = await db.ref(`games/${gameId}/public/players/${uid}`).get();
  if (!playerSnap.exists()) {
    res.status(403).json({ error: 'You are not seated in this game' });
    return;
  }
  await db.ref(`games/${gameId}`).update({
    [`serverMeta/playerPins/${uid}`]: hashPinWithSalt(cleanPin),
    [`serverMeta/pinAttempts/${uid}`]: null,
    [`serverMeta/pinResetAllowedUntil/${uid}`]: null,
    [`serverMeta/deviceFingerprints/${uid}`]: getDeviceFingerprint(req),
    [`public/players/${uid}/hasPin`]: true,
  });
  res.json({ ok: true });
});

// Self-service browser switch: reclaim an existing seat using Name + 4-digit PIN
// Enforces 4-attempt brute-force lockout (15 mins) & records new-device alert
app.get('/api/lookupGame/:codeOrId', async (req: Request, res: Response) => {
  const clientIp = getClientIp(req);
  const ipLimit = isRateLimited('lookupGame', clientIp);
  if (ipLimit.limited) {
    res.setHeader('Retry-After', String(ipLimit.retryAfterSecs));
    res.status(429).json({
      error: `Too many game code attempts. Wait ${Math.ceil(ipLimit.retryAfterSecs / 60)} min(s) and try again.`,
    });
    return;
  }

  const raw = Array.isArray(req.params.codeOrId)
    ? req.params.codeOrId[0]
    : String(req.params.codeOrId || '');
  const clean = raw.trim().toLowerCase().replace(/\s+/g, '-');
  if (!clean || clean.length > 64) {
    res.status(400).json({ error: 'Enter a 3-word game code or game ID.' });
    return;
  }

  const db = admin.database();
  let gameId = '';
  if (!isSafeKey(clean) || (clean.startsWith('game_') && !isSafeKey(raw.trim()))) {
    recordRateFailure('lookupGame', clientIp, 12, 15 * 60_000, 15 * 60_000);
    res.status(400).json({ error: 'Enter a 3-word game code or game ID.' });
    return;
  }
  if (clean.startsWith('game_')) {
    gameId = raw.trim();
  } else {
    const idxSnap = await db.ref(`roomCodes/${clean}`).get();
    if (idxSnap.exists() && typeof idxSnap.val() === 'string') {
      gameId = idxSnap.val();
    }
  }

  if (!gameId) {
    recordRateFailure('lookupGame', clientIp, 12, 15 * 60_000, 15 * 60_000);
    res.status(404).json({ error: `No game found for code "${clean}". Check the 3 words and try again.` });
    return;
  }

  const gameSnap = await db.ref(`games/${gameId}`).get();
  if (!gameSnap.exists()) {
    recordRateFailure('lookupGame', clientIp, 12, 15 * 60_000, 15 * 60_000);
    res.status(404).json({ error: 'Game not found.' });
    return;
  }
  clearRateFailures('lookupGame', clientIp);
  const game = gameSnap.val() || {};
  const pub = game.public || {};
  const roomCode = await ensureRoomCode(db, gameId, pub.roomCode);
  const pins = game.serverMeta?.playerPins || {};
  const players = Object.values<any>(pub.players || {}).map((p) => ({
    uid: String(p.uid),
    displayName: String(p.displayName || 'Player'),
    hasPin: Boolean(pins[p.uid] || p.hasPin),
    pinResetOpen: isPinResetWindowOpen(game, String(p.uid)),
  }));

  res.json({
    gameId,
    roomCode,
    title: pub.title || 'Alibi',
    phase: pub.phase || 'LOBBY',
    joinCode: pub.joinCode || 'open',
    players,
  });
});

app.post('/api/reclaimSeatByPin', requireAuth, async (req: AuthedRequest, res: Response) => {
  const newUid = req.uid!;
  const clientIp = getClientIp(req);
  const ipLimit = isRateLimited('pinIp', clientIp);
  if (ipLimit.limited) {
    res.setHeader('Retry-After', String(ipLimit.retryAfterSecs));
    res.status(429).json({
      error: `Too many PIN attempts from this network. Try again in ${Math.ceil(ipLimit.retryAfterSecs / 60)} min(s).`,
    });
    return;
  }
  const { gameId, displayName, pin } = req.body;
  const cleanName = String(displayName || '').trim();
  const cleanPin = String(pin || '').trim();
  if (!gameId || typeof gameId !== 'string' || !cleanName || !/^\d{4}$/.test(cleanPin)) {
    res.status(400).json({ error: 'Enter your exact name and 4-digit PIN.' });
    return;
  }

  const db = admin.database();
  const gameRef = db.ref(`games/${gameId}`);
  const snap = await gameRef.get();
  if (!snap.exists()) {
    recordRateFailure('pinIp', clientIp, 12, 15 * 60_000, 15 * 60_000);
    res.status(404).json({ error: 'Game not found' });
    return;
  }
  const game = snap.val() || {};
  const players = game.public?.players || {};
  const normalized = cleanName.toLowerCase();
  const match = Object.values<any>(players).find(
    (p) => String(p.displayName || '').trim().toLowerCase() === normalized
  );
  if (!match) {
    recordRateFailure('pinIp', clientIp, 12, 15 * 60_000, 15 * 60_000);
    res.status(404).json({ error: `No player named "${cleanName}" was found in this game.` });
    return;
  }

  const fromUid = String(match.uid);
  const now = Date.now();
  const attemptState = game.serverMeta?.pinAttempts?.[fromUid] || { count: 0, lockedUntil: 0 };
  if (typeof attemptState.lockedUntil === 'number' && now < attemptState.lockedUntil) {
    const minsLeft = Math.max(1, Math.ceil((attemptState.lockedUntil - now) / 60_000));
    res.status(429).json({
      error: `PIN locked after 4 failed attempts. Try again in ${minsLeft} min(s), or ask the host to unlock your PIN.`,
    });
    return;
  }

  const storedHash = game.serverMeta?.playerPins?.[fromUid];
  let newPinHashToSave: string | null = null;
  if (!storedHash || typeof storedHash !== 'string') {
    // A seat with no PIN must never be claimable by "setting" a PIN here: anyone who can see
    // the player list could otherwise take over that seat and read its secret role. Only an
    // admin-initiated PIN reset opens a short, one-time window for the owner to choose a new PIN.
    if (!isPinResetWindowOpen(game, fromUid, now)) {
      recordRateFailure('pinIp', clientIp, 12, 15 * 60_000, 15 * 60_000);
      res.status(403).json({
        error:
          'This seat has no PIN yet, so it can’t be reclaimed by name. Open a seat-transfer link from your original device, or ask the game admin to reset your PIN.',
      });
      return;
    }
    const pinCheck = validateHardenedPinServer(cleanPin);
    if (!pinCheck.valid) {
      res.status(400).json({ error: pinCheck.reason || 'Choose a stronger 4-digit PIN.' });
      return;
    }
    newPinHashToSave = hashPinWithSalt(cleanPin);
  } else if (!verifySaltedOrLegacyPin(cleanPin, storedHash)) {
    recordRateFailure('pinIp', clientIp, 12, 15 * 60_000, 15 * 60_000);
    const nextCount = Number(attemptState.count || 0) + 1;
    const lockedUntil = nextCount >= 4 ? now + 15 * 60_000 : 0;
    await gameRef.child(`serverMeta/pinAttempts/${fromUid}`).set({
      count: nextCount,
      lockedUntil,
    });
    res.status(lockedUntil ? 429 : 401).json({
      error: lockedUntil
        ? '4 incorrect PIN attempts — seat locked for 15 minutes. Ask the host to unlock it if needed.'
        : `Incorrect 4-digit PIN (${4 - nextCount} attempts remaining).`,
    });
    return;
  }
  clearRateFailures('pinIp', clientIp);

  const currentFp = getDeviceFingerprint(req);
  const prevFp = game.serverMeta?.deviceFingerprints?.[fromUid];
  const isDifferentDevice = Boolean(prevFp && prevFp !== currentFp);

  if (fromUid === newUid) {
    const sameUidUpdates: Record<string, any> = {
      [`serverMeta/pinAttempts/${fromUid}`]: null,
      [`serverMeta/pinResetAllowedUntil/${fromUid}`]: null,
      [`serverMeta/deviceFingerprints/${fromUid}`]: currentFp,
    };
    if (newPinHashToSave) {
      sameUidUpdates[`serverMeta/playerPins/${fromUid}`] = newPinHashToSave;
      sameUidUpdates[`public/players/${fromUid}/hasPin`] = true;
    }
    await gameRef.update(sameUidUpdates);
    res.json({ ok: true, uid: newUid, gameId });
    return;
  }
  if (players[newUid]) {
    res.status(409).json({
      error: 'This browser is already seated as another player in this game.',
    });
    return;
  }

  const updates: Record<string, any> = {
    [`serverMeta/pinAttempts/${fromUid}`]: null,
    [`serverMeta/pinResetAllowedUntil/${fromUid}`]: null,
    [`serverMeta/deviceFingerprints/${newUid}`]: currentFp,
    [`serverMeta/deviceFingerprints/${fromUid}`]: null,
    ...buildSeatMigrationUpdates(game, fromUid, newUid, {
      ...(newPinHashToSave ? { hasPin: true } : {}),
      ...(isDifferentDevice ? { newDeviceAlert: now } : {}),
    }),
  };
  if (newPinHashToSave) {
    updates[`serverMeta/playerPins/${newUid}`] = newPinHashToSave;
  }

  await gameRef.update(updates);
  await migratePushSubscriptions(db, gameId, fromUid, newUid).catch(() => undefined);
  res.json({ ok: true, uid: newUid, gameId });
});

app.post('/api/organiserResetPlayerPin', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, targetUid } = req.body;
  if (!gameId || !targetUid || typeof gameId !== 'string' || typeof targetUid !== 'string') {
    res.status(400).json({ error: 'gameId and targetUid are required' });
    return;
  }
  const db = admin.database();
  const snap = await db.ref(`games/${gameId}/public`).get();
  if (!snap.exists()) {
    res.status(404).json({ error: 'Game not found' });
    return;
  }
  const pub = snap.val() || {};
  const caller = req.uid!;
  const isHostOrOrg = Boolean(
    pub.organiserUid === caller ||
      pub.coHostUids?.[caller] ||
      pub.players?.[caller]?.isOrganiser
  );
  if (!isHostOrOrg) {
    res.status(403).json({ error: 'Organiser or co-host only' });
    return;
  }
  await db.ref(`games/${gameId}`).update({
    [`serverMeta/pinAttempts/${targetUid}`]: null,
    [`serverMeta/playerPins/${targetUid}`]: null,
    [`serverMeta/pinResetAllowedUntil/${targetUid}`]: Date.now() + PIN_RESET_WINDOW_MS,
    [`public/players/${targetUid}/hasPin`]: false,
  });
  res.json({ ok: true });
});
