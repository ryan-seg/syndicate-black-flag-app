// Player actions outside the RTDB submissions: push alerts, busy days, counter-intel, captain's squads.
import { Request, Response } from 'express';
import * as admin from 'firebase-admin';
import { everyoneCheckedInTonight, missionLeadSwapServer, SUBMISSION_TYPE_FOR_PHASE } from '../engine';
import { getVapidPublicKey, parseSubscription, PUSH_SUBS_PATH, subscriptionId } from '../push';
import { finalPleaUpdates } from '../game/finalVote.ts';
import { voteReasonUpdates } from '../game/voteReasons.ts';
import { readUpdates } from '../game/reads.ts';
import { predictionUpdates } from '../game/predictions.ts';
import { answerMeeting, askToMeet } from '../game/meetings.ts';
import { teamPickUpdates } from '../game/teamLeader.ts';
import { withPhaseLock } from '../game/core.ts';
import { readSketch, sketchGallery } from '../game/mediaMissions.ts';
import {
  nextBlindStopRun,
  resolveBlindStopCommit,
  resolveDeadMansCommit,
  rollBlindStopTargetMs,
  rollDeadMansOverload,
} from '../game/varietyMissions.ts';
import { AuthedRequest, app, isSafeKey, requireAuth } from '../http/common';

// ---- Push alerts ----
app.get('/api/push/publicKey', (_req: Request, res: Response) => {
  const key = getVapidPublicKey();
  if (!key) {
    res.status(503).json({ error: 'Push alerts are not ready yet' });
    return;
  }
  res.json({ publicKey: key });
});

app.post('/api/push/subscribe', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, subscription, preset } = req.body;
  if (!isSafeKey(gameId)) {
    res.status(400).json({ error: 'Invalid gameId' });
    return;
  }
  const sub = parseSubscription(subscription, preset);
  if (!sub) {
    res.status(400).json({ error: 'Invalid push subscription' });
    return;
  }
  const db = admin.database();
  const player = await db.ref(`games/${gameId}/public/players/${req.uid}/uid`).get();
  if (!player.exists()) {
    res.status(403).json({ error: 'Not a player in this game' });
    return;
  }
  const mine = db.ref(`${PUSH_SUBS_PATH}/${gameId}/${req.uid}`);
  const existing = (await mine.get()).val() || {};
  // A few devices per player is plenty; drop the oldest beyond that
  const ids = Object.entries<any>(existing)
    .sort((a, b) => (b[1]?.createdAt || 0) - (a[1]?.createdAt || 0))
    .map(([id]) => id)
    .filter((id) => id !== subscriptionId(sub.endpoint));
  const updates: Record<string, any> = { [subscriptionId(sub.endpoint)]: sub };
  ids.slice(4).forEach((id) => (updates[id] = null));
  await mine.update(updates);
  res.json({ ok: true });
});

app.post('/api/push/unsubscribe', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, endpoint } = req.body;
  if (!isSafeKey(gameId) || typeof endpoint !== 'string') {
    res.status(400).json({ error: 'Invalid request' });
    return;
  }
  await admin
    .database()
    .ref(`${PUSH_SUBS_PATH}/${gameId}/${req.uid}/${subscriptionId(endpoint)}`)
    .remove();
  res.json({ ok: true });
});

app.post('/api/setBusyToday', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, busy } = req.body;
  const uid = req.uid!;
  const db = admin.database();
  const [playerSnap, maxSnap] = await Promise.all([
    db.ref(`games/${gameId}/public/players/${uid}`).get(),
    db.ref(`games/${gameId}/config/maxBusyUses`).get(),
  ]);
  if (!playerSnap.exists()) {
    res.status(403).json({ error: 'Not a player in this game' });
    return;
  }
  const player = playerSnap.val();
  const st = player?.status;
  if (st !== 'ACTIVE' && st !== 'COMPROMISED') {
    res.status(400).json({ error: 'Only active players can toggle Busy Today' });
    return;
  }
  const maxUses = typeof maxSnap.val() === 'number' ? maxSnap.val() : 2;
  const used = Number(player?.busyUsesCount || 0);
  const wantBusy = Boolean(busy);
  if (wantBusy && !player?.busyToday) {
    if (used >= maxUses) {
      res.status(400).json({ error: `Busy Today limit reached (${maxUses} uses per game)` });
      return;
    }
    await db.ref(`games/${gameId}/public/players/${uid}`).update({
      busyToday: true,
      busyUsesCount: used + 1,
    });
  } else if (!wantBusy && player?.busyToday) {
    await db.ref(`games/${gameId}/public/players/${uid}`).update({
      busyToday: false,
      busyUsesCount: Math.max(0, used - 1),
    });
  }
  res.json({ busy: wantBusy });
});

app.post('/api/syncSubmissionFlag', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, day, type, avatarUrl } = req.body;
  const uid = req.uid!;
  const allowedTypes = new Set(['intake', 'mission', 'vote', 'night']);
  if (!allowedTypes.has(type)) {
    res.status(400).json({ error: 'Invalid submission type' });
    return;
  }
  const db = admin.database();
  const [subSnap, phaseSnap, daySnap] = await Promise.all([
    db.ref(`games/${gameId}/submissions/day_${Number(day)}/${type}/${uid}`).get(),
    db.ref(`games/${gameId}/public/phase`).get(),
    db.ref(`games/${gameId}/public/day`).get(),
  ]);
  if (!subSnap.exists()) {
    res.status(400).json({ error: 'Submission not found' });
    return;
  }
  const phase = String(phaseSnap.val() || '');
  if (!SUBMISSION_TYPE_FOR_PHASE[phase]?.includes(type) || Number(daySnap.val() || 0) !== Number(day)) {
    res.status(409).json({ error: 'That phase has already moved on' });
    return;
  }
  if (type === 'night') {
    await db.ref(`games/${gameId}/serverMeta/nightCheckins/${uid}`).set(true);
    const [playersSnap, checkinsSnap] = await Promise.all([
      db.ref(`games/${gameId}/public/players`).get(),
      db.ref(`games/${gameId}/serverMeta/nightCheckins`).get(),
    ]);
    if (everyoneCheckedInTonight(playersSnap.val(), checkinsSnap.val())) {
      await db.ref(`games/${gameId}/public/nightAllIn`).set(true);
    }
    res.json({ ok: true });
    return;
  }
  const updates: Record<string, any> = {
    [`public/players/${uid}/hasSubmittedPhase`]: true,
  };
  if (type === 'intake') {
    updates[`public/players/${uid}/day0Completed`] = true;
    if (typeof avatarUrl === 'string' && avatarUrl.startsWith('data:image/') && avatarUrl.length < 250_000) {
      updates[`public/players/${uid}/avatarUrl`] = avatarUrl;
    }
  }
  await db.ref(`games/${gameId}`).update(updates);
  res.json({ ok: true });
});

app.post('/api/tactileStart', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, day } = req.body;
  const uid = req.uid!;
  if (!isSafeKey(gameId)) {
    res.status(400).json({ error: 'Invalid gameId' });
    return;
  }
  const dayNum = Number(day);
  const db = admin.database();
  const [phaseSnap, daySnap, endsSnap, statusSnap, squadsSnap, existingSnap, targetSnap] =
    await Promise.all([
      db.ref(`games/${gameId}/public/phase`).get(),
      db.ref(`games/${gameId}/public/day`).get(),
      db.ref(`games/${gameId}/public/phaseEndsAt`).get(),
      db.ref(`games/${gameId}/public/players/${uid}/status`).get(),
      db.ref(`games/${gameId}/public/currentSquads`).get(),
      db.ref(`games/${gameId}/submissions/day_${dayNum}/mission/${uid}`).get(),
      db.ref(`games/${gameId}/serverMeta/blindStopTargets/day_${dayNum}/${uid}`).get(),
    ]);
  const phase = String(phaseSnap.val() || '');
  const now = Date.now();
  if (
    (phase !== 'MORNING' && phase !== 'MIDDAY') ||
    Number(daySnap.val() || 0) !== dayNum ||
    now >= Number(endsSnap.val() || 0)
  ) {
    res.status(409).json({ error: 'That phase has already moved on' });
    return;
  }
  const status = String(statusSnap.val() || '');
  if (status !== 'ACTIVE' && status !== 'COMPROMISED') {
    res.status(403).json({ error: 'Only active players can play this mission' });
    return;
  }
  const squads: any[] = Array.isArray(squadsSnap.val()) ? squadsSnap.val() : [];
  const inBlindStop = squads.some(
    (s) => s?.missionId === 'blind_stop' && Array.isArray(s.memberUids) && s.memberUids.includes(uid)
  );
  if (!inBlindStop) {
    res.status(400).json({ error: 'Blind Stop is not active for your seat today' });
    return;
  }
  if (existingSnap.exists()) {
    res.status(409).json({ error: 'You already locked in your one try today' });
    return;
  }
  const targetMs = Number(targetSnap.val()) || rollBlindStopTargetMs();
  const delayMs = 600 + Math.floor(Math.random() * 800);
  const runRef = db.ref(`games/${gameId}/serverMeta/tactileRuns/day_${dayNum}/${uid}`);
  const fresh = { startedAt: now + delayMs, targetMs, delayMs };
  const tx = await runRef.transaction((cur) => nextBlindStopRun(cur, fresh, now));
  const run = tx.snapshot.val() as { startedAt: number; targetMs: number; delayMs?: number };
  res.json({
    startedAt: run.startedAt,
    targetMs: run.targetMs,
    delayMs: Math.max(0, run.startedAt - now),
    serverNow: now,
    // Keeping an existing run still counts as a committed transaction, so compare the runs
    alreadyStarted: run.startedAt !== fresh.startedAt,
  });
});

// The Fake Artist: lock in a drawing (dataUrl, or '' to skip), or just look. The others' drawings
// come back only once yours is locked, so nobody can copy them first.
app.post('/api/fakeArtistDrawing', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, day, dataUrl } = req.body;
  const uid = req.uid!;
  if (!isSafeKey(gameId)) {
    res.status(400).json({ error: 'Invalid gameId' });
    return;
  }
  const drawing = dataUrl === undefined ? undefined : readSketch(dataUrl);
  if (drawing === null) {
    res.status(400).json({ error: 'That drawing could not be read. Clear it and try again.' });
    return;
  }
  const db = admin.database();
  const pub = (await db.ref(`games/${gameId}/public`).get()).val() || {};
  const now = Date.now();
  if (
    (pub.phase !== 'MORNING' && pub.phase !== 'MIDDAY') ||
    Number(pub.day || 0) !== Number(day) ||
    now >= Number(pub.phaseEndsAt || 0)
  ) {
    res.status(409).json({ error: 'That phase has already moved on' });
    return;
  }
  const status = String(pub.players?.[uid]?.status || '');
  const squads: any[] = Array.isArray(pub.currentSquads) ? pub.currentSquads : [];
  const at = squads.findIndex(
    (s) => s?.missionId === 'fake_artist' && Array.isArray(s.memberUids) && s.memberUids.includes(uid)
  );
  if ((status !== 'ACTIVE' && status !== 'COMPROMISED') || at < 0) {
    res.status(403).json({ error: 'This mission is not active for your seat today' });
    return;
  }
  const sketchesRef = db.ref(`games/${gameId}/serverMeta/fakeArtistSketches/day_${Number(day)}`);
  if (drawing !== undefined) {
    // One drawing each: the first one locked in stays
    await sketchesRef.child(uid).transaction((cur) => (typeof cur === 'string' ? undefined : drawing));
    await db.ref(`games/${gameId}/public/currentSquads/${at}/fakeArtist/drawn/${uid}`).set(true);
  }
  const names = Object.fromEntries(
    Object.values(pub.players || {}).map((p: any) => [p.uid, String(p.displayName || 'Player')])
  );
  res.json(sketchGallery((await sketchesRef.get()).val(), uid, squads[at].memberUids, names));
});

app.post('/api/tactileCommit', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, day, missionId, mode, clientMs, rawCharge, shortCircuit } = req.body;
  const uid = req.uid!;
  if (!isSafeKey(gameId)) {
    res.status(400).json({ error: 'Invalid gameId' });
    return;
  }
  if (missionId !== 'dead_mans_switch' && missionId !== 'blind_stop') {
    res.status(400).json({ error: 'Invalid tactile mission' });
    return;
  }
  const dayNum = Number(day);
  const db = admin.database();
  const [phaseSnap, daySnap, endsSnap, statusSnap, squadsSnap, existingSnap] = await Promise.all([
    db.ref(`games/${gameId}/public/phase`).get(),
    db.ref(`games/${gameId}/public/day`).get(),
    db.ref(`games/${gameId}/public/phaseEndsAt`).get(),
    db.ref(`games/${gameId}/public/players/${uid}/status`).get(),
    db.ref(`games/${gameId}/public/currentSquads`).get(),
    db.ref(`games/${gameId}/submissions/day_${dayNum}/mission/${uid}`).get(),
  ]);
  const phase = String(phaseSnap.val() || '');
  const now = Date.now();
  if (
    (phase !== 'MORNING' && phase !== 'MIDDAY') ||
    Number(daySnap.val() || 0) !== dayNum ||
    now >= Number(endsSnap.val() || 0)
  ) {
    res.status(409).json({ error: 'That phase has already moved on' });
    return;
  }
  const status = String(statusSnap.val() || '');
  if (status !== 'ACTIVE' && status !== 'COMPROMISED') {
    res.status(403).json({ error: 'Only active players can play this mission' });
    return;
  }
  const squads: any[] = Array.isArray(squadsSnap.val()) ? squadsSnap.val() : [];
  const inMission = squads.some(
    (s) => s?.missionId === missionId && Array.isArray(s.memberUids) && s.memberUids.includes(uid)
  );
  if (!inMission) {
    res.status(400).json({ error: 'That mission is not active for your seat today' });
    return;
  }
  if (existingSnap.exists()) {
    res.status(409).json({ error: 'You already locked in your one try today' });
    return;
  }
  const subRef = db.ref(`games/${gameId}/submissions/day_${dayNum}/mission/${uid}`);

  if (missionId === 'blind_stop') {
    const runSnap = await db
      .ref(`games/${gameId}/serverMeta/tactileRuns/day_${dayNum}/${uid}`)
      .get();
    const run = runSnap.val() as { startedAt?: number; targetMs?: number } | null;
    if (!run || !Number.isFinite(run.startedAt)) {
      res.status(400).json({ error: 'Start the timer first' });
      return;
    }
    const targetMs = Number(run.targetMs) || rollBlindStopTargetMs();
    const out = resolveBlindStopCommit({
      mode: String(mode || 'std'),
      clientMs: Number(clientMs),
      serverStartedAt: Number(run.startedAt),
      nowMs: now,
      targetMs,
    });
    const tx = await subRef.transaction((cur) =>
      cur ? undefined : { choice: out.choice, sabotage: false, updatedAt: now }
    );
    if (!tx.committed) {
      res.status(409).json({ error: 'You already locked in your one try today' });
      return;
    }
    await db.ref(`games/${gameId}/public/players/${uid}/hasSubmittedPhase`).set(true);
    res.json(out);
    return;
  }

  const [overloadSnap, factionSnap] = await Promise.all([
    db.ref(`games/${gameId}/serverMeta/deadMansOverload/day_${dayNum}/${uid}`).get(),
    db.ref(`games/${gameId}/secrets/${uid}/faction`).get(),
  ]);
  const overloadAt = Number(overloadSnap.val()) || rollDeadMansOverload();
  const isHidden = factionSnap.val() === 'HIDDEN';
  const out = resolveDeadMansCommit({
    rawCharge: Number(rawCharge),
    overloadAt,
    shortCircuit: Boolean(shortCircuit),
    isHidden,
  });
  const tx = await subRef.transaction((cur) =>
    cur
      ? undefined
      : { choice: out.choice, sabotage: out.outcome === 'short_circuit', updatedAt: now }
  );
  if (!tx.committed) {
    res.status(409).json({ error: 'You already locked in your one try today' });
    return;
  }
  await db.ref(`games/${gameId}/public/players/${uid}/hasSubmittedPhase`).set(true);
  res.json(out);
});

app.post('/api/submitDyingDeclaration', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, text } = req.body;
  const uid = req.uid!;
  const statusSnap = await admin
    .database()
    .ref(`games/${gameId}/public/players/${uid}/status`)
    .get();
  if (statusSnap.val() !== 'ELIMINATED') {
    res.status(400).json({ error: 'Only eliminated players can submit final words' });
    return;
  }
  await admin
    .database()
    .ref(`games/${gameId}/public/players/${uid}/dyingDeclaration`)
    .set(String(text || '').trim().slice(0, 140));
  res.json({ ok: true });
});

app.post('/api/useCounterIntel', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, mode, targetUid } = req.body;
  const uid = req.uid!;
  const db = admin.database();
  const [factionSnap, statusSnap, usedSnap] = await Promise.all([
    db.ref(`games/${gameId}/secrets/${uid}/faction`).get(),
    db.ref(`games/${gameId}/public/players/${uid}/status`).get(),
    db.ref(`games/${gameId}/covert/counterIntelUsed`).get(),
  ]);
  if (factionSnap.val() !== 'HIDDEN') {
    res.status(403).json({ error: 'Hidden faction only' });
    return;
  }
  if (statusSnap.val() !== 'ACTIVE' && statusSnap.val() !== 'COMPROMISED') {
    res.status(403).json({ error: 'Only surviving Hidden operatives can deploy Counter-Intel' });
    return;
  }
  if (usedSnap.val()) {
    res.status(409).json({ error: 'Counter-Intel already used' });
    return;
  }
  if (mode === 'spoof') {
    const targetStatus = targetUid
      ? (await db.ref(`games/${gameId}/public/players/${targetUid}/status`).get()).val()
      : null;
    if (targetStatus !== 'ACTIVE' && targetStatus !== 'COMPROMISED') {
      res.status(400).json({ error: 'Pick a player who is still in the game to spoof' });
      return;
    }
  }
  // Claim the one-time use atomically, so two Hidden players can't both spend it
  const claim = await db
    .ref(`games/${gameId}/covert/counterIntelUsed`)
    .transaction((used) => (used ? undefined : true));
  if (!claim.committed) {
    res.status(409).json({ error: 'Counter-Intel already used' });
    return;
  }
  const updates: Record<string, any> = {};
  if (mode === 'spoof') updates['serverMeta/spoofedUid'] = targetUid;
  else updates['serverMeta/delaySabotageActive'] = true;
  await db.ref(`games/${gameId}`).update(updates);
  res.json({ ok: true });
});

app.post('/api/captainAssignSquads', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, squads } = req.body;
  const pubSnap = await admin.database().ref(`games/${gameId}/public`).get();
  const pub = pubSnap.val();
  if (!pub || pub.captainUid !== req.uid) {
    res.status(403).json({ error: 'Only current Captain can assign squads' });
    return;
  }
  if (pub.phase !== 'MORNING' || pub.activeEventId === 'storm_surge') {
    res.status(400).json({ error: 'Captain can only assign squads during Morning when Storm Surge is not active' });
    return;
  }
  const existing: Array<any> = Array.isArray(pub.currentSquads) ? pub.currentSquads : [];
  if (!Array.isArray(squads) || squads.length !== existing.length) {
    res.status(400).json({ error: 'Invalid squad structure' });
    return;
  }
  // Enforce exact preservation of squadIds, missionIds, and active member set (anti-tamper)
  const expectedMembers = existing
    .flatMap((s) => (Array.isArray(s.memberUids) ? s.memberUids : []))
    .sort();
  const incomingMembers = squads
    .flatMap((s) => (Array.isArray(s.memberUids) ? s.memberUids : []))
    .sort();
  const sameMembers =
    expectedMembers.length === incomingMembers.length &&
    expectedMembers.every((u, idx) => u === incomingMembers[idx]);
  if (!sameMembers) {
    res.status(400).json({ error: 'All active players must remain assigned across squads' });
    return;
  }
  // Every squad must have someone in it (an empty squad would "complete" its mission and cool
  // the Danger Meter for free), as long as there are enough players to go round.
  const incomingSizes = squads.map((s: any) => (Array.isArray(s.memberUids) ? s.memberUids.length : 0));
  if (expectedMembers.length >= squads.length && incomingSizes.some((n: number) => n === 0)) {
    res.status(400).json({ error: 'Every squad needs at least one member' });
    return;
  }
  const sanitized = existing.map((orig, idx) => {
    const memberUids: string[] = squads[idx].memberUids;
    return {
      ...orig,
      memberUids,
      // Keep the squad lead only if they are still in this squad
      leadUid: memberUids.includes(orig.leadUid) ? orig.leadUid : memberUids[0] ?? null,
    };
  });
  await admin.database().ref(`games/${gameId}/public/currentSquads`).set(sanitized);
  res.json({ ok: true });
});

app.post('/api/missionLeadSwap', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, uidA, uidB } = req.body;
  if (!isSafeKey(gameId) || !isSafeKey(uidA) || !isSafeKey(uidB)) {
    res.status(400).json({ error: 'gameId and two players are required' });
    return;
  }
  const result = await missionLeadSwapServer(gameId, req.uid!, uidA, uidB);
  if (!result.ok) {
    res.status(409).json({ error: result.error });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/dismissDeviceAlert', requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.uid!;
  const { gameId } = req.body;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  await admin
    .database()
    .ref(`games/${gameId}/public/players/${uid}/newDeviceAlert`)
    .remove();
  res.json({ ok: true });
});

// Rules v10: who you trust and who you suspect today, shown to everyone when the vote opens
app.post('/api/submitReads', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, trust, suspect } = req.body;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const gameRef = admin.database().ref(`games/${gameId}`);
  const [config, pub] = await Promise.all([gameRef.child('config').get(), gameRef.child('public').get()]);
  const result = readUpdates({ config: config.val(), public: pub.val() }, req.uid!, { trust, suspect });
  if ('error' in result) {
    res.status(400).json({ error: result.error });
    return;
  }
  await gameRef.update(result.updates);
  res.json({ ok: true });
});

/** Checks and saves a choice that must not race with another player's, or with the phase changing. */
async function saveLocked(
  gameId: unknown,
  res: Response,
  build: (game: any) => { updates: Record<string, unknown> } | { error: string }
): Promise<void> {
  if (!isSafeKey(gameId)) {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const result = await withPhaseLock(gameId as string, async () => {
    const gameRef = admin.database().ref(`games/${gameId}`);
    const built = build((await gameRef.get()).val());
    if ('updates' in built) await gameRef.update(built.updates);
    return built;
  });
  if (!result) res.status(409).json({ error: 'The game is busy. Try again in a moment' });
  else if ('error' in result) res.status(400).json({ error: result.error });
  else res.json({ ok: true });
}

// Tomorrow's leader picks the team, in public
app.post('/api/pickTeam', requireAuth, (req: AuthedRequest, res: Response) =>
  saveLocked(req.body.gameId, res, (game) => teamPickUpdates(game, req.uid!, req.body.memberUids))
);

// Private meetings: ask someone, or answer a request
app.post('/api/askToMeet', requireAuth, (req: AuthedRequest, res: Response) =>
  saveLocked(req.body.gameId, res, (game) => askToMeet(game, req.uid!, req.body.otherUid))
);
app.post('/api/answerMeeting', requireAuth, (req: AuthedRequest, res: Response) =>
  saveLocked(req.body.gameId, res, (game) => answerMeeting(game, req.uid!, req.body.otherUid, req.body.accept === true))
);

// Finale: one line on why you should be trusted, shown with everyone else's
app.post('/api/submitFinalPlea', requireAuth, (req: AuthedRequest, res: Response) =>
  saveLocked(req.body.gameId, res, (game) => finalPleaUpdates(game, req.uid!, req.body.text))
);

// One line on why you voted that way, shown beside your ballot at the reveal
app.post('/api/submitVoteReason', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, targetUid, text } = req.body;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const gameRef = admin.database().ref(`games/${gameId}`);
  const [config, pub] = await Promise.all([gameRef.child('config').get(), gameRef.child('public').get()]);
  const result = voteReasonUpdates({ config: config.val(), public: pub.val() }, req.uid!, { targetUid, text });
  if ('error' in result) {
    res.status(400).json({ error: result.error });
    return;
  }
  await gameRef.update(result.updates);
  res.json({ ok: true });
});

// Rules v10: players who are out predict today's mission results and vote
app.post('/api/submitPrediction', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, missions, vote } = req.body;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const gameRef = admin.database().ref(`games/${gameId}`);
  const [config, pub] = await Promise.all([gameRef.child('config').get(), gameRef.child('public').get()]);
  const result = predictionUpdates({ config: config.val(), public: pub.val() }, req.uid!, { missions, vote });
  if ('error' in result) {
    res.status(400).json({ error: result.error });
    return;
  }
  await gameRef.update(result.updates);
  res.json({ ok: true });
});

app.post('/api/submitGhostPrediction', requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.uid!;
  const { gameId, targetUid } = req.body;
  if (!gameId || !targetUid || typeof gameId !== 'string' || typeof targetUid !== 'string') {
    res.status(400).json({ error: 'gameId and targetUid are required' });
    return;
  }
  const db = admin.database();
  const playerSnap = await db.ref(`games/${gameId}/public/players/${uid}`).get();
  if (!playerSnap.exists() || playerSnap.val()?.status !== 'ELIMINATED') {
    res.status(403).json({ error: 'Only eliminated players can lock a Ghost Detective prediction' });
    return;
  }
  const targetSnap = await db.ref(`games/${gameId}/public/players/${targetUid}`).get();
  if (!targetSnap.exists() || targetUid === uid) {
    res.status(400).json({ error: 'Pick another player in this game' });
    return;
  }
  await db
    .ref(`games/${gameId}/public/players/${uid}/ghostPredictionUid`)
    .set(targetUid);
  res.json({ ok: true });
});
