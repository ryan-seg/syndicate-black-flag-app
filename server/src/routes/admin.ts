// Password-protected admin endpoints.
import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import * as admin from 'firebase-admin';
import { computeServerScaling } from '../scaling';
import { REMATCH_PENDING_PATH } from '../rematch';
import { ACTIVE_GAMES_PATH } from '../tick';
import { PUSH_SUBS_PATH } from '../push';
import { PIN_RESET_WINDOW_MS, app, ensureRoomCode } from '../http/common';

export function hashSecret(val: string): Buffer {
  return crypto.createHash('sha256').update(val, 'utf8').digest();
}

export function requireAdminPassword(req: Request, res: Response, next: NextFunction): void {
  const configured = (process.env.ADMIN_PASSWORD || '').trim();
  if (!configured) {
    res.status(503).json({
      error: 'ADMIN_PASSWORD is not configured on the Oracle server (.env).',
    });
    return;
  }
  const provided = String(req.headers['x-admin-password'] || '').trim();
  if (!provided) {
    res.status(401).json({ error: 'Admin password required' });
    return;
  }
  const a = hashSecret(configured);
  const b = hashSecret(provided);
  if (!crypto.timingSafeEqual(a, b)) {
    res.status(401).json({ error: 'Invalid admin password' });
    return;
  }
  next();
}

export function resolveGameCreatedAt(gameId: string, pub: any): number {
  if (typeof pub?.createdAt === 'number' && pub.createdAt > 0) return pub.createdAt;
  // Parse base36 timestamp embedded in game_{ts}_{rand}
  const match = /^game_([a-z0-9]+)_/i.exec(gameId);
  if (match) {
    const parsed = parseInt(match[1], 36);
    if (!Number.isNaN(parsed) && parsed > 1_600_000_000_000 && parsed < 4_000_000_000_000) {
      return parsed;
    }
  }
  if (typeof pub?.joinClosesAt === 'number') return pub.joinClosesAt - 24 * 3600_000;
  return Date.now();
}

export function buildPublicMissionLog(pub: any) {
  const players: Record<string, any> = pub?.players || {};
  const nameOf = (uid: string | null | undefined) =>
    uid ? players[uid]?.displayName || uid : null;
  const daysObj = pub?.history?.days || {};
  return Object.entries<any>(daysObj)
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([dayKey, record]) => {
      const squadResults = Object.values<any>(record?.squadResults || {}).map((sr: any) => ({
        squadId: sr.squadId,
        missionId: sr.missionId,
        outcome: sr.outcome,
        dangerDelta: sr.dangerDelta ?? 0,
        memberNames: Array.isArray(sr.memberUids) ? sr.memberUids.map(nameOf) : [],
      }));
      return {
        day: Number(dayKey),
        activeEventId: record?.activeEventId ?? null,
        dangerMeterAfter: record?.dangerMeterAfter ?? null,
        eliminatedName: nameOf(record?.eliminatedUid),
        compromisedName: nameOf(record?.compromisedUid),
        nightHitNames: Array.isArray(record?.nightHitUids)
          ? record.nightHitUids.map(nameOf)
          : [],
        squads: squadResults,
        gossipCount: Array.isArray(record?.gossipPrinted) ? record.gossipPrinted.length : 0,
      };
    });
}

// Strictly read-only, spoiler-free list of games for the admin panel
app.get('/api/admin/games', requireAdminPassword, async (_req: Request, res: Response) => {
  const db = admin.database();
  const snap = await db.ref('games').get();
  if (!snap.exists()) {
    res.json({ games: [], generatedAt: Date.now() });
    return;
  }
  const now = Date.now();
  const games: any[] = [];

  const entries: Array<[string, any]> = [];
  snap.forEach((child) => {
    entries.push([child.key!, child.val() || {}]);
  });

  for (const [gameId, game] of entries) {
    const pub = game.public || {};
    const cfg = game.config || {};
    const playersObj = pub.players || {};
    const createdAt = resolveGameCreatedAt(gameId, pub);
    const roomCode = await ensureRoomCode(db, gameId, pub.roomCode);

    // Never expose secret roles/factions here — only public player info
    const players = Object.values<any>(playersObj).map((p) => ({
      uid: p.uid,
      displayName: p.displayName || 'Unknown',
      status: p.status || 'ACTIVE',
      eliminatedDay: p.eliminatedDay ?? null,
      revealedFaction: p.revealedFaction ?? null,
      busyToday: Boolean(p.busyToday),
      day0Completed: Boolean(p.day0Completed),
    }));

    const activeCount = players.filter(
      (p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED'
    ).length;

    const currentSquads = Array.isArray(pub.currentSquads)
      ? pub.currentSquads.map((sq: any) => ({
          squadId: sq.squadId,
          missionId: sq.missionId,
          memberNames: Array.isArray(sq.memberUids)
            ? sq.memberUids.map((u: string) => playersObj[u]?.displayName || u)
            : [],
        }))
      : [];

    const organiserUids = Object.keys(game.organisers || {}).filter((k) => Boolean(game.organisers?.[k]));
    const hostUid = pub.hostUid || organiserUids[0] || null;

    games.push({
      gameId,
      roomCode,
      title: pub.title || 'Alibi',
      theme: cfg.theme || 'mafia',
      preset: cfg.preset || 'standard',
      phase: pub.phase || 'LOBBY',
      day: pub.day ?? 0,
      paused: Boolean(pub.paused),
      dangerMeter: pub.dangerMeter ?? 0,
      winner: pub.winner ?? null,
      winReason: pub.winReason ?? null,
      createdAt,
      elapsedMs: Math.max(0, now - createdAt),
      hostUid,
      organiserUids,
      playerCount: players.length,
      activeCount,
      players,
      currentSquads,
      missionLog: buildPublicMissionLog(pub),
    });
  }

  // Active games first (newest first), then finished DEBRIEF games
  games.sort((a, b) => {
    const aDone = a.phase === 'DEBRIEF' ? 1 : 0;
    const bDone = b.phase === 'DEBRIEF' ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    return b.createdAt - a.createdAt;
  });

  res.json({ games, generatedAt: now });
});

// Admin power: remove a duplicate/errant player in LOBBY (deletes seat & recomputes scaling),
// or mark AFK_REMOVED if game is already in progress. Spoiler-free response.
app.post('/api/admin/removePlayer', requireAdminPassword, async (req: Request, res: Response) => {
  const { gameId, targetUid } = req.body;
  if (!gameId || !targetUid || typeof gameId !== 'string' || typeof targetUid !== 'string') {
    res.status(400).json({ error: 'gameId and targetUid are required' });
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
  const players = pub.players || {};
  if (!players[targetUid]) {
    res.status(404).json({ error: 'Player not found in this game' });
    return;
  }

  if (pub.phase === 'LOBBY') {
    const remainingKeys = Object.keys(players).filter((k) => k !== targetUid);
    if (remainingKeys.length === 0) {
      res.status(400).json({ error: 'Cannot remove the last remaining player in the lobby' });
      return;
    }
    const updates: Record<string, any> = {
      [`public/players/${targetUid}`]: null,
      [`organisers/${targetUid}`]: null,
      [`secrets/${targetUid}`]: null,
      'config/scaling': computeServerScaling(Math.max(4, remainingKeys.length)),
      'public/flipUnlocked': remainingKeys.length === 6,
    };
    if (pub.hostUid === targetUid) {
      const nextOrg = Object.keys(game.organisers || {}).find((k) => k !== targetUid) || remainingKeys[0];
      updates['public/hostUid'] = nextOrg;
      updates[`organisers/${nextOrg}`] = true;
    }
    await gameRef.update(updates);
    res.json({ ok: true, mode: 'deleted', remainingCount: remainingKeys.length });
    return;
  }

  // Ongoing game: safely mark AFK_REMOVED without corrupting history/records
  await gameRef.update({
    [`public/players/${targetUid}/status`]: 'AFK_REMOVED',
  });
  res.json({ ok: true, mode: 'afk_removed' });
});

// Admin power: designate the true Host / Organiser (fixes misassigned host or organiser access)
app.post('/api/admin/setHost', requireAdminPassword, async (req: Request, res: Response) => {
  const { gameId, hostUid } = req.body;
  if (!gameId || !hostUid || typeof gameId !== 'string' || typeof hostUid !== 'string') {
    res.status(400).json({ error: 'gameId and hostUid are required' });
    return;
  }
  const db = admin.database();
  const gameRef = db.ref(`games/${gameId}`);
  const playerSnap = await gameRef.child(`public/players/${hostUid}`).get();
  if (!playerSnap.exists()) {
    res.status(404).json({ error: 'Player not found in this game' });
    return;
  }
  await gameRef.update({
    'public/hostUid': hostUid,
    organisers: { [hostUid]: true },
  });
  res.json({ ok: true, hostUid });
});

// Admin power: generate a one-time transfer link for ANY player so they can reconnect on a new browser
app.post(
  '/api/admin/createTransferForPlayer',
  requireAdminPassword,
  async (req: Request, res: Response) => {
    const { gameId, targetUid } = req.body;
    if (!gameId || !targetUid || typeof gameId !== 'string' || typeof targetUid !== 'string') {
      res.status(400).json({ error: 'gameId and targetUid are required' });
      return;
    }
    const db = admin.database();
    const playerSnap = await db.ref(`games/${gameId}/public/players/${targetUid}`).get();
    if (!playerSnap.exists()) {
      res.status(404).json({ error: 'Player not found in this game' });
      return;
    }
    const token = crypto.randomBytes(12).toString('base64url');
    const now = Date.now();
    const expiresAt = now + 24 * 3600_000;
    await db.ref(`games/${gameId}/serverMeta/seatTransfers/${token}`).set({
      fromUid: targetUid,
      createdAt: now,
      expiresAt,
      used: false,
    });
    res.json({ token, expiresAt });
  }
);

// Admin power: close an active game (moves to DEBRIEF while keeping exportable logs)
// or permanently delete a test/abandoned game when deleteGame: true
app.post('/api/admin/closeGame', requireAdminPassword, async (req: Request, res: Response) => {
  const { gameId, deleteGame } = req.body;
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

  await db.ref(`${ACTIVE_GAMES_PATH}/${gameId}`).remove();
  await db.ref(`${REMATCH_PENDING_PATH}/${gameId}`).remove();
  await db.ref(`${PUSH_SUBS_PATH}/${gameId}`).remove();
  if (deleteGame) {
    await gameRef.remove();
    res.json({ ok: true, mode: 'deleted', gameId });
    return;
  }

  await gameRef.update({
    'public/phase': 'DEBRIEF',
    'public/paused': true,
    'public/winReason': 'Closed by Admin',
  });
  res.json({ ok: true, mode: 'closed', gameId });
});

// Admin power: unlock a brute-force locked PIN or reset it so the player can set a new one
app.post('/api/admin/unlockPin', requireAdminPassword, async (req: Request, res: Response) => {
  const { gameId, targetUid, resetPin } = req.body;
  if (!gameId || !targetUid || typeof gameId !== 'string' || typeof targetUid !== 'string') {
    res.status(400).json({ error: 'gameId and targetUid are required' });
    return;
  }
  const db = admin.database();
  const updates: Record<string, any> = {
    [`serverMeta/pinAttempts/${targetUid}`]: null,
  };
  if (resetPin) {
    updates[`serverMeta/playerPins/${targetUid}`] = null;
    updates[`serverMeta/pinResetAllowedUntil/${targetUid}`] = Date.now() + PIN_RESET_WINDOW_MS;
    updates[`public/players/${targetUid}/hasPin`] = false;
  }
  await db.ref(`games/${gameId}`).update(updates);
  res.json({ ok: true, resetPin: Boolean(resetPin) });
});

// Strictly read-only export for Gemini analysis.
// Public summary is readable; hidden roles/sabotages/night targets are Base64-sealed
// in `geminiSealedAnalysis` so the host isn't spoiled when downloading/copying.
app.get('/api/admin/export/:gameId', requireAdminPassword, async (req: Request, res: Response) => {
  const rawGameId = req.params.gameId;
  const gameId = Array.isArray(rawGameId) ? rawGameId[0] : String(rawGameId || '').trim();
  if (!gameId) {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const snap = await admin.database().ref(`games/${gameId}`).get();
  if (!snap.exists()) {
    res.status(404).json({ error: 'Game not found' });
    return;
  }
  const game = snap.val() || {};
  const pub = game.public || {};
  const cfg = game.config || {};
  const playersObj = pub.players || {};
  const createdAt = resolveGameCreatedAt(gameId, pub);

  const sealedPayload = {
    note: 'Sealed hidden-state telemetry for Gemini balance & gameplay analysis. Do not display hidden roles to the host during an active game.',
    secrets: game.secrets || {},
    submissions: game.submissions || {},
    covertMeta: {
      counterIntelUsed: Boolean(game.covert?.counterIntelUsed),
      messageCount: Object.keys(game.covert?.messages || {}).length,
    },
    eliminatedChatMeta: {
      messageCount: Object.keys(game.eliminatedChat?.messages || {}).length,
      collectiveBallots: game.eliminatedChat?.collectiveBallots || {},
    },
    serverMeta: {
      spoofedUid: game.serverMeta?.spoofedUid ?? null,
      delaySabotageActive: Boolean(game.serverMeta?.delaySabotageActive),
      rolePreferences: game.serverMeta?.rolePreferences || {},
    },
    debrief: game.debrief || null,
  };

  const geminiSealedAnalysis = Buffer.from(JSON.stringify(sealedPayload), 'utf8').toString(
    'base64'
  );

  res.json({
    schemaVersion: '1.0',
    exportedAt: new Date().toISOString(),
    spoilerFreeForHost: true,
    instructionsForGemini:
      'Analyze game balance, pacing, mission outcomes, and player engagement. The base64 field `geminiSealedAnalysis` contains hidden roles, factions, sabotage actions, and night targets—decode it internally for analysis, and NEVER reveal active game traitor/hidden identities to the user.',
    publicSummary: {
      gameId,
      title: pub.title || 'Alibi',
      theme: cfg.theme || 'mafia',
      preset: cfg.preset || 'standard',
      phase: pub.phase || 'LOBBY',
      day: pub.day ?? 0,
      createdAt: new Date(createdAt).toISOString(),
      elapsedMinutes: Math.round(Math.max(0, Date.now() - createdAt) / 60_000),
      dangerMeter: pub.dangerMeter ?? 0,
      winner: pub.winner ?? null,
      winReason: pub.winReason ?? null,
      config: {
        progressiveUnlocks: cfg.progressiveUnlocks,
        specialistsEnabled: cfg.specialistsEnabled,
        wildcardsEnabled: cfg.wildcardsEnabled,
        signatureMechanicEnabled: cfg.signatureMechanicEnabled,
        firePitFinale: cfg.firePitFinale,
        blindEliminations: cfg.blindEliminations,
        gossipEnabled: cfg.gossipEnabled,
        dyingDeclarationsEnabled: cfg.dyingDeclarationsEnabled,
        winRateHandicapsEnabled: cfg.winRateHandicapsEnabled,
        scaling: cfg.scaling,
      },
      players: Object.values<any>(playersObj).map((p) => ({
        uid: p.uid,
        displayName: p.displayName,
        status: p.status,
        eliminatedDay: p.eliminatedDay ?? null,
        revealedFaction: p.revealedFaction ?? null,
        busyToday: Boolean(p.busyToday),
        afkMisses: p.afkMisses ?? 0,
        dirtyCash: p.dirtyCash ?? 0,
      })),
      currentSquads: pub.currentSquads || [],
      missionLog: buildPublicMissionLog(pub),
      recentMissionIds: pub.recentMissionIds || [],
    },
    geminiSealedAnalysis,
  });
});
