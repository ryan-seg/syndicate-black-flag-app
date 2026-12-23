// Host and co-host controls during a game: phases, options, missions, pause, ready checks.
import { LIVE_OPTIONS } from '../newGame';
import { Response } from 'express';
import * as admin from 'firebase-admin';
import { advanceGamePhaseServer, rewindGamePhaseServer, deadlineAfterResume, repickOwnTwoTruthsServer } from '../engine';
import { sendToPlayers, notifyPhaseChange } from '../push';
import { clampReadyCheckMinutes, normalizeReadyCheckScope, startOrConfirmReadyCheck } from '../readyCheck.ts';
import { AuthedRequest, app, isSafeKey, requireAuth } from '../http/common';
import { announcePhase } from '../phaseTick';
import { withPhaseLock } from '../game/core.ts';
import { finaleTimeUpdates } from '../game/finalVote.ts';

app.post('/api/organiserSetCoHost', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, targetUid, isCoHost } = req.body;
  const uid = req.uid!;
  if (!gameId || typeof gameId !== 'string' || !targetUid || typeof targetUid !== 'string') {
    res.status(400).json({ error: 'gameId and targetUid are required' });
    return;
  }
  const db = admin.database();
  const orgSnap = await db.ref(`games/${gameId}/organisers/${uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  const hostUidSnap = await db.ref(`games/${gameId}/public/hostUid`).get();
  if (hostUidSnap.val() === targetUid && !isCoHost) {
    res.status(400).json({ error: 'Cannot remove the primary host' });
    return;
  }
  const playerSnap = await db.ref(`games/${gameId}/public/players/${targetUid}`).get();
  if (!playerSnap.exists()) {
    res.status(404).json({ error: 'Player not found in this game' });
    return;
  }
  const updates: Record<string, any> = {
    [`organisers/${targetUid}`]: isCoHost ? true : null,
    [`public/coHostUids/${targetUid}`]: isCoHost ? true : null,
  };
  await db.ref(`games/${gameId}`).update(updates);
  res.json({ ok: true });
});

app.post('/api/organiserResetMissionEntries', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId } = req.body;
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
  res.status(403).json({ error: 'Mission reset is locked once Day 1 starts.' });
});

app.post('/api/organiserSwapMission', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId } = req.body;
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
  res.status(403).json({ error: 'Mission swap is locked once Day 1 starts.' });
});

// Today's Two Truths gave a team one of its own members' facts: give them someone else's
app.post('/api/organiserRepickTwoTruths', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId } = req.body;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const db = admin.database();
  const orgSnap = await db.ref(`games/${gameId}/organisers/${req.uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  try {
    const result = await repickOwnTwoTruthsServer(db.ref(`games/${gameId}`));
    if (result.teams.length > 0) {
      const day = (await db.ref(`games/${gameId}/public/day`).get()).val();
      const squads = ((await db.ref(`games/${gameId}/public/currentSquads`).get()).val() || []) as any[];
      const uids = squads
        .filter((s) => result.teams.includes(s?.name))
        .flatMap((s) => (Array.isArray(s.memberUids) ? s.memberUids : []));
      const message = {
        title: 'Mission updated',
        body: `Day ${day}: your Two Truths & a Lie has new statements. Please answer again.`,
        tag: `alibi-mission-${gameId}-${day}`,
        url: `./?game=${encodeURIComponent(gameId)}`,
      };
      await sendToPlayers(db as any, gameId, Object.fromEntries(uids.map((u) => [u, message])), 'phase').catch(
        () => 0
      );
    }
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Could not change the mission' });
  }
});

// A player has read a pop-up notice (stored privately with their secrets)
app.post('/api/dismissNotice', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, noticeId } = req.body;
  if (!gameId || typeof gameId !== 'string' || typeof noticeId !== 'string' || !/^[A-Za-z0-9_]{1,60}$/.test(noticeId)) {
    res.status(400).json({ error: 'Invalid notice' });
    return;
  }
  const db = admin.database();
  const playerSnap = await db.ref(`games/${gameId}/public/players/${req.uid}`).get();
  if (!playerSnap.exists()) {
    res.status(403).json({ error: 'Not a player in this game' });
    return;
  }
  await db.ref(`games/${gameId}/secrets/${req.uid}/notices/${noticeId}/seen`).set(true);
  res.json({ ok: true });
});

app.post('/api/organiserAdvancePhase', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, expectedPhase, expectedDay } = req.body;
  const orgSnap = await admin.database().ref(`games/${gameId}/organisers/${req.uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  // expectedPhase/expectedDay make the click idempotent: a double-tap, or a click that races
  // the scheduler, is ignored instead of skipping an extra phase.
  const result = await advanceGamePhaseServer(gameId, {
    force: true,
    expectedPhase: typeof expectedPhase === 'string' ? expectedPhase : undefined,
    expectedDay: Number.isFinite(expectedDay) ? Number(expectedDay) : undefined,
  });
  if (result.advanced) {
    await admin.database().ref(`games/${gameId}/serverMeta/lastManualAdvanceAt`).set(Date.now());
    announcePhase(gameId);
  }
  res.json({ ok: true, ...result });
});

app.post('/api/organiserRewindPhase', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId } = req.body;
  const orgSnap = await admin.database().ref(`games/${gameId}/organisers/${req.uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  try {
    const result = await rewindGamePhaseServer(gameId);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Cannot move back phase' });
  }
});

// Rules are locked once Day 1 starts.
app.post('/api/organiserSetEvidenceAids', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, on } = req.body;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const db = admin.database();
  const orgSnap = await db.ref(`games/${gameId}/organisers/${req.uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  const phase = (await db.ref(`games/${gameId}/public/phase`).get()).val();
  if (!phase || phase === 'DEBRIEF') {
    res.status(400).json({ error: 'This game has finished' });
    return;
  }
  if (phase !== 'LOBBY' && phase !== 'DAY_0') {
    res.status(403).json({ error: 'Game rules are locked once Day 1 starts.' });
    return;
  }
  await db.ref(`games/${gameId}/config/evidenceAids`).set(Boolean(on));
  res.json({ evidenceAids: Boolean(on) });
});

// Operational options allowed before Day 1 starts (all gameplay rules lock once Day 1 begins).
app.post('/api/organiserSetOption', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, key, on } = req.body;
  if (!gameId || typeof gameId !== 'string' || !LIVE_OPTIONS.has(key)) {
    res.status(400).json({ error: 'Unknown option' });
    return;
  }
  const db = admin.database();
  const orgSnap = await db.ref(`games/${gameId}/organisers/${req.uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  const phase = (await db.ref(`games/${gameId}/public/phase`).get()).val();
  if (!phase || phase === 'DEBRIEF') {
    res.status(400).json({ error: 'This game has finished' });
    return;
  }
  if (phase !== 'LOBBY' && phase !== 'DAY_0') {
    res.status(403).json({ error: 'Game rules are locked once Day 1 starts.' });
    return;
  }
  const optionUpdates: Record<string, any> = { [`config/${key}`]: Boolean(on) };
  if (key === 'earlyAutoAdvance') {
    // Drop any early finish already lined up, so the phase follows the new setting
    optionUpdates['serverMeta/earlyAdvanceAt'] = null;
    optionUpdates['serverMeta/jitterScheduledForPhase'] = null;
  }
  await db.ref(`games/${gameId}`).update(optionUpdates);
  res.json({ [key]: Boolean(on) });
});

// When the finale closes, so the group can be on a call together. `at: null` goes back to the usual time.
app.post('/api/organiserSetFinaleTime', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, at } = req.body;
  if (!isSafeKey(gameId)) {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const db = admin.database();
  const gameRef = db.ref(`games/${gameId}`);
  if (!(await gameRef.child(`organisers/${req.uid}`).get()).exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  const result = await withPhaseLock(gameId, async () => {
    const game = (await gameRef.get()).val();
    const built = finaleTimeUpdates(game, at ?? null, Date.now());
    if ('updates' in built) await gameRef.update(built.updates);
    return { built, pub: game?.public };
  });
  if (!result) {
    res.status(409).json({ error: 'The game is busy. Try again in a moment' });
    return;
  }
  if ('error' in result.built) {
    res.status(400).json({ error: result.built.error });
    return;
  }
  const message = {
    title: result.pub?.title || 'Alibi',
    body: at ? 'The host has set a time for the finale. Open the app to see when.' : 'The finale is back to its usual time.',
    tag: `alibi-finale-time-${gameId}`,
    url: `./?game=${encodeURIComponent(gameId)}`,
  };
  const uids = Object.keys(result.pub?.players || {});
  sendToPlayers(db as any, gameId, Object.fromEntries(uids.map((u) => [u, message])), 'phase').catch(() => 0);
  res.json({ ok: true });
});

app.post('/api/organiserTogglePause', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId } = req.body;
  const db = admin.database();
  const orgSnap = await db.ref(`games/${gameId}/organisers/${req.uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  const gameRef = db.ref(`games/${gameId}`);
  const snap = await gameRef.get();
  if (!snap.exists()) {
    res.status(404).json({ error: 'Game not found' });
    return;
  }
  const game = snap.val() || {};
  const currentlyPaused = Boolean(game.public?.paused);
  const nextPaused = !currentlyPaused;
  const now = Date.now();
  const updates: Record<string, any> = {
    'public/paused': nextPaused,
    'serverMeta/earlyAdvanceAt': null,
    'serverMeta/jitterScheduledForPhase': null,
  };
  if (nextPaused) {
    updates['serverMeta/pausedAt'] = now;
  } else {
    const pausedAt = Number(game.serverMeta?.pausedAt || 0);
    const prevEndsAt = Number(game.public?.phaseEndsAt || 0);
    const phase = String(game.public?.phase || '');
    // Lobby and Day 0 deadlines are set by hand; elsewhere keep to the daily timetable
    if (prevEndsAt > 0 && phase !== 'LOBBY' && phase !== 'DAY_0') {
      updates['public/phaseEndsAt'] = deadlineAfterResume(phase, prevEndsAt, pausedAt, now);
    } else if (prevEndsAt > 0 && pausedAt > 0) {
      updates['public/phaseEndsAt'] = Math.max(now + 30 * 60_000, prevEndsAt + Math.max(0, now - pausedAt));
    }
    updates['serverMeta/pausedAt'] = null;
    updates['public/readyCheck'] = null;
    updates['public/autoPausedForReady'] = null;
  }
  await gameRef.update(updates);
  // Tell everyone, so nobody thinks the clock is still running (or that it stopped for good)
  const players = Object.keys(game.public?.players || {});
  const message = {
    title: game.public?.title || 'Alibi',
    body: nextPaused
      ? 'The organiser has paused the game. The clock is stopped.'
      : 'The game is back on. Check the app for your deadline.',
    tag: `alibi-pause-${gameId}`,
    url: `./?game=${encodeURIComponent(gameId)}`,
  };
  sendToPlayers(db as any, gameId, Object.fromEntries(players.map((u) => [u, message])), 'phase').catch(
    () => 0
  );
  res.json({ paused: nextPaused });
});

// Live timed "Everyone ready?" check: eligible players can press Ready to alert others with a countdown.
// When all required players confirm before expiresAt, the game automatically unpauses (and resolves Finale if all votes are in).
app.post('/api/readyCheck', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, durationMinutes, scope } = req.body;
  const uid = req.uid!;
  if (!isSafeKey(gameId)) {
    res.status(400).json({ error: 'Invalid gameId' });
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
  const now = Date.now();
  // Only an organiser may override the configured timer or scope when starting a check
  const isOrg = Boolean(game.organisers?.[uid]);
  const result = startOrConfirmReadyCheck(game.public, game.config, uid, now, {
    overrideMinutes: isOrg && durationMinutes !== undefined ? durationMinutes : undefined,
    overrideScope: isOrg && scope !== undefined ? scope : undefined,
    nightCheckins: game.serverMeta?.nightCheckins ?? null,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  const { status, readyCheck } = result;
  if (status === 'started') {
    await gameRef.update({ 'public/readyCheck': readyCheck });
    const others = readyCheck.requiredUids.filter((u) => u !== uid);
    const title =
      readyCheck.action === 'resolve_finale'
        ? `${game.public?.title || 'Alibi'} — Final Reveal Ready Check`
        : `${game.public?.title || 'Alibi'} — Ready Check`;
    const body =
      readyCheck.action === 'resolve_finale'
        ? `${readyCheck.startedByName} is ready for the Final Reveal! Tap Ready within ${readyCheck.durationMinutes} mins.`
        : `${readyCheck.startedByName} is ready to continue! Tap Ready within ${readyCheck.durationMinutes} mins.`;
    const message = {
      title,
      body,
      tag: `alibi-ready-${gameId}`,
      url: `./?game=${encodeURIComponent(gameId)}`,
    };
    sendToPlayers(db as any, gameId, Object.fromEntries(others.map((u) => [u, message])), 'phase').catch(
      () => 0
    );
    res.json({ status, readyCheck });
    return;
  }

  if (status === 'waiting') {
    await gameRef.update({ [`public/readyCheck/readyUids/${uid}`]: readyCheck.readyUids[uid] });
    res.json({ status, readyCheck });
    return;
  }

  // Everyone required is ready within the timer! Clear the ready check, unpause, and continue.
  const updates: Record<string, any> = {
    'public/readyCheck': null,
    'public/autoPausedForReady': null,
    'public/paused': false,
    'serverMeta/pausedAt': null,
    'serverMeta/earlyAdvanceAt': null,
    'serverMeta/jitterScheduledForPhase': null,
  };
  if (game.public?.paused) {
    const pausedAt = Number(game.serverMeta?.pausedAt || 0);
    const prevEndsAt = Number(game.public?.phaseEndsAt || 0);
    const phase = String(game.public?.phase || '');
    if (prevEndsAt > 0 && phase !== 'LOBBY' && phase !== 'DAY_0') {
      updates['public/phaseEndsAt'] = deadlineAfterResume(phase, prevEndsAt, pausedAt, now);
    } else if (prevEndsAt > 0 && pausedAt > 0) {
      updates['public/phaseEndsAt'] = Math.max(now + 30 * 60_000, prevEndsAt + Math.max(0, now - pausedAt));
    }
  }
  await gameRef.update(updates);

  if (readyCheck.action === 'resolve_finale') {
    await advanceGamePhaseServer(gameId, { force: true });
    await notifyPhaseChange(db as any, gameId).catch(() => 0);
  } else {
    const allPlayers = Object.keys(game.public?.players || {});
    const message = {
      title: game.public?.title || 'Alibi',
      body: 'Everyone is ready — the game is back on!',
      tag: `alibi-ready-${gameId}`,
      url: `./?game=${encodeURIComponent(gameId)}`,
    };
    sendToPlayers(
      db as any,
      gameId,
      Object.fromEntries(allPlayers.map((u) => [u, message])),
      'phase'
    ).catch(() => 0);
  }
  res.json({ status: 'completed', action: readyCheck.action });
});

app.post('/api/cancelReadyCheck', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId } = req.body;
  const uid = req.uid!;
  if (!isSafeKey(gameId)) {
    res.status(400).json({ error: 'Invalid gameId' });
    return;
  }
  const db = admin.database();
  const [orgSnap, starterSnap] = await Promise.all([
    db.ref(`games/${gameId}/organisers/${uid}`).get(),
    db.ref(`games/${gameId}/public/readyCheck/startedByUid`).get(),
  ]);
  if (!orgSnap.exists() && starterSnap.val() !== uid) {
    res.status(403).json({ error: 'Only the organiser or starter can cancel the ready check' });
    return;
  }
  await db.ref(`games/${gameId}/public/readyCheck`).set(null);
  res.json({ cancelled: true });
});

app.post('/api/organiserSetReadyCheckMinutes', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, minutes, scope } = req.body;
  if (!isSafeKey(gameId)) {
    res.status(400).json({ error: 'Invalid gameId' });
    return;
  }
  const db = admin.database();
  const orgSnap = await db.ref(`games/${gameId}/organisers/${req.uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  const updates: Record<string, any> = {};
  if (minutes !== undefined) {
    updates['config/readyCheckMinutes'] = clampReadyCheckMinutes(minutes);
  }
  if (scope !== undefined) {
    updates['config/readyCheckScope'] = normalizeReadyCheckScope(scope);
  }
  if (Object.keys(updates).length > 0) {
    await db.ref(`games/${gameId}`).update(updates);
  }
  res.json({
    ...(minutes !== undefined ? { readyCheckMinutes: updates['config/readyCheckMinutes'] } : {}),
    ...(scope !== undefined ? { readyCheckScope: updates['config/readyCheckScope'] } : {}),
  });
});
