// Endpoints for creating, joining and setting up a game (lobby and Day 0).
import { Response } from 'express';
import * as admin from 'firebase-admin';
import { computeNextScheduledTimeMs } from '../engine';
import { computeServerScaling } from '../scaling';
import { ACTIVE_GAMES_PATH } from '../tick';
import { clampReadyCheckMinutes, normalizeReadyCheckScope } from '../readyCheck.ts';
import { AuthedRequest, app, ensureRoomCode, getDeviceFingerprint, getServerStartingCash, hashPinWithSalt, requireAuth, validateHardenedPinServer } from '../http/common';
import { LIVE_OPTIONS } from './host';

app.get('/healthz', (_req, res) => {
  res.json({ status: 'ok', service: 'alibi', version: '2.0.0' });
});

app.post('/api/createGame', requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.uid!;
  const {
    title,
    theme,
    preset,
    tone,
    organiserName,
    joinClosesAt,
    seatNames,
    customPrompts,
    day0Prompts,
    progressiveUnlocks,
    specialistsEnabled,
    wildcardsEnabled,
    signatureMechanicEnabled,
    firePitFinale,
    gossipEnabled,
    dyingDeclarationsEnabled,
    blindEliminations,
    winRateHandicapsEnabled,
    day0Hours,
    allowedMissionBuckets,
    schedule,
    experience,
    neutralEnabled,
    extras,
    readyCheckMinutes,
    readyCheckScope,
    singleSquadWatchtower,
  } = req.body;
  const validBuckets = new Set(['SOCIAL', 'PUZZLE', 'STRATEGY']);
  const resolvedAllowedBuckets = Array.isArray(allowedMissionBuckets)
    ? allowedMissionBuckets.filter((b: any) => validBuckets.has(b))
    : ['SOCIAL', 'PUZZLE', 'STRATEGY'];
  const finalAllowedBuckets =
    resolvedAllowedBuckets.length > 0 ? resolvedAllowedBuckets : ['SOCIAL', 'PUZZLE', 'STRATEGY'];
  const resolvedDay0Hours = Math.max(1, Math.min(48, Number(day0Hours ?? schedule?.day0Hours ?? 24) || 24));
  const cleanHm = (val: any, fb: string) =>
    typeof val === 'string' && /^\d{1,2}:\d{2}$/.test(val.trim()) ? val.trim() : fb;
  const resolvedSchedule = {
    morning: cleanHm(schedule?.morning, '07:30'),
    midday: cleanHm(schedule?.midday, '08:00'),
    evening: cleanHm(schedule?.evening, '13:30'),
    night: cleanHm(schedule?.night, '19:30'),
    day0Hours: resolvedDay0Hours,
    ...(typeof schedule?.timezone === 'string' && schedule.timezone
      ? { timezone: schedule.timezone.slice(0, 64) }
      : {}),
    ...(typeof schedule?.utcOffsetMinutes === 'number' && Number.isFinite(schedule.utcOffsetMinutes)
      ? { utcOffsetMinutes: schedule.utcOffsetMinutes }
      : {}),
  };
  const resolvedTheme = theme === 'pirates' || theme === 'traitors' ? theme : 'mafia';
  const hostName = String(organiserName || seatNames?.[0] || 'Host').trim().slice(0, 24);
  const scaling = computeServerScaling(Math.max(4, seatNames?.length || 4));
  const gameId = `game_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const joinCode = `alibi_${Math.random().toString(36).slice(2, 8)}`;
  const deadlineMs =
    typeof joinClosesAt === 'number' && joinClosesAt > Date.now()
      ? joinClosesAt
      : Date.now() + 24 * 3600_000;
  const invites: Record<string, any> = {};

  (seatNames || []).slice(0, 30).forEach((name: string, idx: number) => {
    const token = `tok_${Math.random().toString(36).slice(2, 10)}`;
    invites[token] = {
      token,
      seatName: String(name).trim() || `Player ${idx + 1}`,
      claimedByUid: idx === 0 ? uid : null,
      isOrganiser: idx === 0,
    };
  });

  await admin.database().ref(`${ACTIVE_GAMES_PATH}/${gameId}`).set(true);
  await admin.database().ref(`games/${gameId}`).set({
    config: {
      theme: resolvedTheme,
      preset: preset || 'standard',
      tone: tone || 'pg',
      progressiveUnlocks: progressiveUnlocks ?? true,
      specialistsEnabled: specialistsEnabled ?? preset !== 'casual',
      wildcardsEnabled: wildcardsEnabled ?? preset !== 'casual',
      signatureMechanicEnabled: signatureMechanicEnabled ?? preset !== 'casual',
      firePitFinale: firePitFinale ?? resolvedTheme === 'traitors',
      blindEliminations: blindEliminations ?? preset === 'hardcore',
      gossipEnabled: false,
      dyingDeclarationsEnabled: dyingDeclarationsEnabled ?? preset !== 'casual',
      winRateHandicapsEnabled: Boolean(winRateHandicapsEnabled),
      neutralEnabled: typeof neutralEnabled === 'boolean' ? neutralEnabled : preset === 'hardcore',
      ...(experience === 'new' || experience === 'settling' || experience === 'some' || experience === 'veteran'
        ? { experience }
        : {}),
      ...Object.fromEntries(
        Object.entries(setupExtrasUpdates(extras)).map(([k, v]) => [k.replace('config/', ''), v])
      ),
      tieBreakerMode: 'hung_or_captain',
      earlyAutoAdvance: extras?.earlyAutoAdvance !== false,
      threePhaseDay: true,
      singleSquadWatchtower: Boolean(singleSquadWatchtower),
      missionStakes: extras?.missionStakes !== false,
      missionSquad: extras?.missionSquad !== false,
      readyCheckMinutes: clampReadyCheckMinutes(readyCheckMinutes),
      readyCheckScope: normalizeReadyCheckScope(readyCheckScope),
      allowedMissionBuckets: finalAllowedBuckets,
      customPrompts: Array.isArray(customPrompts) ? customPrompts.slice(0, 5) : [],
      day0Prompts: Array.isArray(day0Prompts) ? day0Prompts.slice(0, 6) : [],
      schedule: resolvedSchedule,
      scaling,
    },
    public: {
      gameId,
      title:
        title ||
        (resolvedTheme === 'pirates'
          ? 'Black Flag'
          : resolvedTheme === 'traitors'
          ? 'The Castle'
          : 'The Syndicate'),
      phase: 'LOBBY',
      day: 0,
      phaseEndsAt: deadlineMs,
      joinCode,
      joinClosesAt: deadlineMs,
      paused: false,
      dangerMeter: 0,
      activeEventId: null,
      manifestRoleIds: [],
      captainUid: null,
      lastCaptainUid: null,
      winner: null,
      winReason: null,
      recentMissionIds: [],
      currentSquads: [],
      hostUid: uid,
      players: {
        [uid]: {
          uid,
          displayName: hostName,
          avatarUrl: '',
          status: 'ACTIVE',
          eliminatedDay: null,
          revealedFaction: null,
          hasSubmittedPhase: false,
          busyToday: false,
          dirtyCash: await getServerStartingCash(hostName, Boolean(winRateHandicapsEnabled)),
          afkMisses: 0,
          day0Completed: false,
        },
      },
      history: { days: {} },
    },
    organisers: { [uid]: true },
    invites,
  });

  const roomCode = await ensureRoomCode(admin.database(), gameId);
  res.json({ gameId, roomCode, joinCode, joinClosesAt: deadlineMs, invites });
});

app.post('/api/joinOpenGame', requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.uid!;
  const { gameId, joinCode, displayName, pin } = req.body;
  const cleanName = String(displayName || '').trim().slice(0, 24);
  const cleanPin = typeof pin === 'string' ? pin.trim() : '';
  if (!cleanName) {
    res.status(400).json({ error: 'Name is required' });
    return;
  }
  if (cleanPin) {
    const check = validateHardenedPinServer(cleanPin);
    if (!check.valid) {
      res.status(400).json({ error: check.reason || 'Choose a stronger 4-digit PIN' });
      return;
    }
  }

  const db = admin.database();
  const gameRef = db.ref(`games/${gameId}`);
  const snap = await gameRef.get();
  if (!snap.exists()) {
    res.status(404).json({ error: 'Game not found' });
    return;
  }

  const game = snap.val();
  const pub = game.public || {};
  if (pub.phase !== 'LOBBY') {
    res.status(400).json({ error: 'Signups closed — game already started' });
    return;
  }
  if (pub.joinCode && pub.joinCode !== joinCode) {
    res.status(403).json({ error: 'Invalid join link' });
    return;
  }
  if (pub.joinClosesAt && Date.now() >= pub.joinClosesAt) {
    res.status(400).json({ error: 'Signup deadline has passed' });
    return;
  }

  const players = pub.players || {};
  const existingCount = Object.keys(players).length;
  if (!players[uid] && existingCount >= 30) {
    res.status(409).json({ error: 'Lobby is full (max 30 players)' });
    return;
  }

  const normalizedIncoming = cleanName.toLowerCase();
  const duplicate = Object.values<any>(players).find(
    (p) =>
      p.uid !== uid &&
      String(p.displayName || '').trim().toLowerCase() === normalizedIncoming
  );
  if (duplicate) {
    res.status(409).json({
      error: `"${cleanName}" has already joined this lobby. Tap "Already Joined? Switch Browser" above and enter your 4-digit PIN (or ask the host for a Transfer Link).`,
    });
    return;
  }

  const newCount = players[uid] ? existingCount : existingCount + 1;
  const scaling = computeServerScaling(Math.max(4, newCount));
  const startCash = await getServerStartingCash(
    cleanName,
    Boolean(game.config?.winRateHandicapsEnabled)
  );

  const updates: Record<string, any> = {
    [`public/players/${uid}`]: {
      uid,
      displayName: cleanName,
      avatarUrl: '',
      status: 'ACTIVE',
      eliminatedDay: null,
      revealedFaction: null,
      hasSubmittedPhase: false,
      busyToday: false,
      busyUsesCount: 0,
      dirtyCash: startCash,
      afkMisses: 0,
      day0Completed: false,
      hasPin: Boolean(cleanPin),
    },
    [`serverMeta/deviceFingerprints/${uid}`]: getDeviceFingerprint(req),
    'config/scaling': scaling,
    'public/flipUnlocked': newCount === 6,
  };
  if (cleanPin) {
    updates[`serverMeta/playerPins/${uid}`] = hashPinWithSalt(cleanPin);
  }
  // Auto-backfill hostUid on older lobbies created before v1.11.0
  if (!pub.hostUid && game.organisers) {
    const firstOrg = Object.keys(game.organisers).find((k) => Boolean(game.organisers[k]));
    if (firstOrg) updates['public/hostUid'] = firstOrg;
  }

  await gameRef.update(updates);

  res.json({ uid, playerCount: newCount });
});

// Self-service: leave a lobby before the game starts (frees up your name & updates scaling)
app.post('/api/leaveLobby', requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.uid!;
  const { gameId } = req.body;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const db = admin.database();
  const gameRef = db.ref(`games/${gameId}`);
  const snap = await gameRef.get();
  if (!snap.exists()) {
    res.status(404).json({ error: 'Game not found' });
    return;
  }
  const game = snap.val() || {};
  const pub = game.public || {};
  if (pub.phase !== 'LOBBY') {
    res.status(400).json({ error: 'You can only leave a lobby before the game starts.' });
    return;
  }
  const players = pub.players || {};
  if (!players[uid]) {
    res.json({ ok: true, alreadyLeft: true });
    return;
  }
  const orgs = Object.keys(game.organisers || {}).filter((k) => Boolean(game.organisers?.[k]));
  if (orgs.includes(uid) && orgs.length <= 1) {
    res.status(400).json({
      error: 'You are the Host of this lobby. Assign another Host first if you want to leave.',
    });
    return;
  }

  const remainingKeys = Object.keys(players).filter((k) => k !== uid);
  await gameRef.update({
    [`public/players/${uid}`]: null,
    [`secrets/${uid}`]: null,
    [`serverMeta/playerPins/${uid}`]: null,
    'config/scaling': computeServerScaling(Math.max(4, remainingKeys.length)),
    'public/flipUnlocked': remainingKeys.length === 6,
  });

  res.json({ ok: true, remainingCount: remainingKeys.length });
});

app.post('/api/organiserSetJoinDeadline', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, joinClosesAt } = req.body;
  const orgSnap = await admin.database().ref(`games/${gameId}/organisers/${req.uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  const deadlineMs = Number(joinClosesAt);
  if (Number.isNaN(deadlineMs) || deadlineMs <= Date.now()) {
    res.status(400).json({ error: 'Deadline must be in the future' });
    return;
  }
  await admin.database().ref(`games/${gameId}/public`).update({
    joinClosesAt: deadlineMs,
    phaseEndsAt: deadlineMs,
  });
  res.json({ ok: true, joinClosesAt: deadlineMs });
});

app.post('/api/organiserRemovePlayer', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, targetUid } = req.body;
  const orgSnap = await admin.database().ref(`games/${gameId}/organisers/${req.uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  if (!targetUid || targetUid === req.uid) {
    res.status(400).json({ error: 'Cannot remove host' });
    return;
  }
  const db = admin.database();
  const phaseSnap = await db.ref(`games/${gameId}/public/phase`).get();
  if (phaseSnap.val() !== 'LOBBY') {
    res.status(400).json({ error: 'Players can only be removed in LOBBY' });
    return;
  }
  await db.ref(`games/${gameId}/public/players/${targetUid}`).remove();
  const playersSnap = await db.ref(`games/${gameId}/public/players`).get();
  const newCount = playersSnap.exists() ? Object.keys(playersSnap.val()).length : 1;
  await db.ref(`games/${gameId}/config/scaling`).set(computeServerScaling(Math.max(4, newCount)));
  res.json({ ok: true, playerCount: newCount });
});

/** The extras that can also change mid-game, sent from the lobby's setup card as explicit on/off. */
export function setupExtrasUpdates(extras: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (!extras || typeof extras !== 'object') return out;
  for (const key of LIVE_OPTIONS) {
    const v = (extras as Record<string, unknown>)[key];
    if (typeof v === 'boolean') out[`config/${key}`] = v;
  }
  return out;
}

app.post('/api/organiserUpdateSettings', requireAuth, async (req: AuthedRequest, res: Response) => {
  const {
    gameId,
    title,
    theme,
    preset,
    tone,
    organiserName,
    joinClosesAt,
    customPrompts,
    day0Prompts,
    progressiveUnlocks,
    specialistsEnabled,
    wildcardsEnabled,
    signatureMechanicEnabled,
    firePitFinale,
    gossipEnabled,
    dyingDeclarationsEnabled,
    blindEliminations,
    winRateHandicapsEnabled,
    day0Hours,
    allowedMissionBuckets,
    schedule,
    experience,
    neutralEnabled,
    extras,
    readyCheckMinutes,
    readyCheckScope,
    singleSquadWatchtower,
  } = req.body;
  const uid = req.uid!;
  const db = admin.database();
  const gameSnap = await db.ref(`games/${gameId}`).get();
  if (!gameSnap.exists()) {
    res.status(404).json({ error: 'Game not found' });
    return;
  }
  const game = gameSnap.val();
  const isHostOrOrg = Boolean(
    game.organisers?.[uid] ||
      game.public?.hostUid === uid ||
      game.public?.coHostUids?.[uid]
  );
  if (!isHostOrOrg) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  if (game.public?.phase !== 'LOBBY') {
    res.status(400).json({ error: 'Settings can only be changed while in LOBBY' });
    return;
  }

  const resolvedTheme = theme === 'pirates' || theme === 'traitors' ? theme : 'mafia';
  const players = game.public?.players || {};
  const playerCount = Object.keys(players).length;
  const validBuckets = new Set(['SOCIAL', 'PUZZLE', 'STRATEGY']);
  const cleanBuckets = Array.isArray(allowedMissionBuckets)
    ? allowedMissionBuckets.filter((b: any) => validBuckets.has(b))
    : null;
  const updates: Record<string, any> = {
    'config/theme': resolvedTheme,
    'config/preset': preset || game.config?.preset || 'standard',
    'config/tone': tone || game.config?.tone || 'pg',
    'config/progressiveUnlocks': Boolean(progressiveUnlocks),
    'config/specialistsEnabled': Boolean(specialistsEnabled),
    'config/wildcardsEnabled': Boolean(wildcardsEnabled),
    'config/signatureMechanicEnabled': Boolean(signatureMechanicEnabled),
    'config/firePitFinale': Boolean(firePitFinale),
    'config/gossipEnabled': false,
    'config/dyingDeclarationsEnabled': Boolean(dyingDeclarationsEnabled),
    'config/blindEliminations': Boolean(blindEliminations),
    'config/winRateHandicapsEnabled': Boolean(winRateHandicapsEnabled),
    'config/neutralEnabled':
      typeof neutralEnabled === 'boolean' ? neutralEnabled : preset === 'hardcore' && playerCount >= 10,
    'config/customPrompts': Array.isArray(customPrompts) ? customPrompts.slice(0, 5) : [],
  };
  if (readyCheckMinutes !== undefined) {
    updates['config/readyCheckMinutes'] = clampReadyCheckMinutes(readyCheckMinutes);
  }
  if (readyCheckScope !== undefined) {
    updates['config/readyCheckScope'] = normalizeReadyCheckScope(readyCheckScope);
  }
  if (typeof singleSquadWatchtower === 'boolean') {
    updates['config/singleSquadWatchtower'] = singleSquadWatchtower;
  }
  if (cleanBuckets && cleanBuckets.length > 0) {
    updates['config/allowedMissionBuckets'] = cleanBuckets;
  }
  if (experience === 'new' || experience === 'settling' || experience === 'some' || experience === 'veteran') {
    updates['config/experience'] = experience;
  }
  Object.assign(updates, setupExtrasUpdates(extras));
  if (typeof day0Hours === 'number' && day0Hours >= 1 && day0Hours <= 48) {
    updates['config/schedule/day0Hours'] = day0Hours;
  }
  if (schedule && typeof schedule === 'object') {
    const cleanHm = (val: any) =>
      typeof val === 'string' && /^\d{1,2}:\d{2}$/.test(val.trim()) ? val.trim() : null;
    for (const k of ['morning', 'midday', 'evening', 'night'] as const) {
      const v = cleanHm(schedule[k]);
      if (v) updates[`config/schedule/${k}`] = v;
    }
    if (typeof schedule.timezone === 'string' && schedule.timezone) {
      updates['config/schedule/timezone'] = schedule.timezone.slice(0, 64);
    }
    if (typeof schedule.utcOffsetMinutes === 'number' && Number.isFinite(schedule.utcOffsetMinutes)) {
      updates['config/schedule/utcOffsetMinutes'] = schedule.utcOffsetMinutes;
    }
  }
  if (Array.isArray(day0Prompts) && day0Prompts.length > 0) {
    updates['config/day0Prompts'] = day0Prompts.slice(0, 6);
  }
  if (typeof title === 'string' && title.trim()) {
    updates['public/title'] = title.trim().slice(0, 40);
  }
  if (!game.organisers?.[uid]) {
    updates[`organisers/${uid}`] = true;
  }
  const cleanOrgName =
    typeof organiserName === 'string' && organiserName.trim()
      ? organiserName.trim().slice(0, 24)
      : null;
  if (cleanOrgName && players[uid]) {
    updates[`public/players/${uid}/displayName`] = cleanOrgName;
  }
  const deadlineMs = Number(joinClosesAt);
  if (!Number.isNaN(deadlineMs) && deadlineMs > Date.now()) {
    updates['public/joinClosesAt'] = deadlineMs;
    updates['public/phaseEndsAt'] = deadlineMs;
  }
  // Recompute starting cash for all joined players if handicap toggle changed
  const handicapsOn = Boolean(winRateHandicapsEnabled);
  for (const [pUid, pl] of Object.entries(players) as Array<[string, any]>) {
    const name = pUid === uid && cleanOrgName ? cleanOrgName : pl.displayName;
    updates[`public/players/${pUid}/dirtyCash`] = await getServerStartingCash(name, handicapsOn);
  }

  await db.ref(`games/${gameId}`).update(updates);
  if (cleanOrgName) {
    await db.ref(`profiles/${uid}`).update({
      displayName: cleanOrgName,
      updatedAt: Date.now(),
    });
  }
  res.json({ ok: true });
});

app.post('/api/getProfile', requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.uid!;
  const snap = await admin.database().ref(`profiles/${uid}`).get();
  const val = snap.val() || {};
  res.json({
    ok: true,
    uid,
    displayName: typeof val.displayName === 'string' ? val.displayName : null,
  });
});

app.post('/api/updateProfile', requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.uid!;
  const { displayName, gameId } = req.body || {};
  const cleaned = typeof displayName === 'string' ? displayName.trim().slice(0, 24) : '';
  if (!cleaned) {
    res.status(400).json({ error: 'Display name is required' });
    return;
  }
  const db = admin.database();
  await db.ref(`profiles/${uid}`).update({
    displayName: cleaned,
    updatedAt: Date.now(),
  });
  if (typeof gameId === 'string' && gameId && !gameId.startsWith('demo_')) {
    const gameSnap = await db.ref(`games/${gameId}`).get();
    const game = gameSnap.val();
    if (game?.public?.phase === 'LOBBY' && game?.public?.players?.[uid]) {
      await db.ref(`games/${gameId}/public/players/${uid}/displayName`).set(cleaned);
    }
  }
  res.json({ ok: true, uid, displayName: cleaned });
});

app.post('/api/organiserUpdateDay0', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, day0Prompts, phaseEndsAt, delayToTomorrowMorning } = req.body;
  const uid = req.uid!;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const db = admin.database();
  const orgSnap = await db.ref(`games/${gameId}/organisers/${uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  const gameSnap = await db.ref(`games/${gameId}`).get();
  const game = gameSnap.val() || {};
  if (game.public?.phase !== 'DAY_0') {
    res.status(400).json({ error: 'Day 0 options can only be updated during DAY_0' });
    return;
  }
  const updates: Record<string, any> = {};
  if (Array.isArray(day0Prompts) && day0Prompts.length > 0) {
    updates['config/day0Prompts'] = day0Prompts.slice(0, 6);
  }
  if (delayToTomorrowMorning) {
    const nextMorning = computeNextScheduledTimeMs(
      game.config?.schedule,
      'morning',
      Date.now(),
      8 * 3600_000
    );
    updates['public/phaseEndsAt'] = nextMorning;
    updates['serverMeta/earlyAdvanceAt'] = null;
    updates['serverMeta/jitterScheduledForPhase'] = null;
  } else {
    const nextEndsAt = Number(phaseEndsAt);
    if (!Number.isNaN(nextEndsAt) && nextEndsAt > Date.now() + 60_000) {
      updates['public/phaseEndsAt'] = nextEndsAt;
      updates['serverMeta/earlyAdvanceAt'] = null;
      updates['serverMeta/jitterScheduledForPhase'] = null;
    }
  }
  if (Object.keys(updates).length > 0) {
    await db.ref(`games/${gameId}`).update(updates);
  }
  res.json({ ok: true, phaseEndsAt: updates['public/phaseEndsAt'] ?? game.public?.phaseEndsAt });
});

app.post('/api/claimInviteToken', requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.uid!;
  const { gameId, token } = req.body;
  const db = admin.database();
  const invRef = db.ref(`games/${gameId}/invites/${token}`);
  const snap = await invRef.get();

  if (!snap.exists()) {
    res.status(404).json({ error: 'Invalid invite token' });
    return;
  }
  const invite = snap.val();
  if (invite.claimedByUid && invite.claimedByUid !== uid) {
    res.status(409).json({ error: 'Seat already claimed on another device' });
    return;
  }

  await invRef.update({ claimedByUid: uid });
  await db.ref(`games/${gameId}/public/players/${uid}`).update({
    uid,
    displayName: invite.seatName,
    status: 'ACTIVE',
    dirtyCash: 100,
    afkMisses: 0,
    busyToday: false,
    hasSubmittedPhase: false,
  });

  if (invite.isOrganiser) {
    await db.ref(`games/${gameId}/organisers/${uid}`).set(true);
  }
  res.json({ uid });
});
