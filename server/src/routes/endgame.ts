// End of game: play-again votes, Hall of Fame and player stats.
import { Response } from 'express';
import * as admin from 'firebase-admin';
import { buildHallEntry, cleanTeamName, TEAM_NAME_MAX } from '../hallOfFame';
import { REMATCH_MAX_MS, REMATCH_MIN_MS, REMATCH_PENDING_PATH, startRematch, type StartRematchDeps } from '../rematch';
import { sendToPlayers, PUSH_SUBS_PATH } from '../push';
import { AuthedRequest, app, ensureRoomCode, getServerStartingCash, isSafeKey, requireAuth, startingCashFor, statsKey } from '../http/common';

// ---- Play again? ----
export const rematchDeps = (): StartRematchDeps => ({
  startingCash: (name, handicaps) => getServerStartingCash(name, handicaps),
  makeRoomCode: (gid) => ensureRoomCode(admin.database(), gid),
});

/** Tell the yes-voters their new lobby is ready. */
export async function announceRematch(oldGameId: string, newGameId: string | null): Promise<void> {
  if (!newGameId) return;
  const db = admin.database();
  const votes = (await db.ref(`games/${oldGameId}/public/rematch/votes`).get()).val() || {};
  const messages: Record<string, any> = {};
  for (const [uid, yes] of Object.entries(votes)) {
    if (yes !== true) continue;
    messages[uid] = {
      title: 'New game ready',
      body: "You're in the new lobby. Tap to open it.",
      tag: `rematch_${newGameId}`,
      url: `/?game=${encodeURIComponent(newGameId)}`,
    };
  }
  await sendToPlayers(db, oldGameId, messages, 'phase').catch(() => 0);
  await db.ref(`${PUSH_SUBS_PATH}/${oldGameId}`).remove().catch(() => undefined);
}

app.post('/api/rematchVote', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, yes } = req.body;
  const uid = req.uid!;
  if (!gameId || typeof gameId !== 'string' || typeof yes !== 'boolean') {
    res.status(400).json({ error: 'gameId and yes are required' });
    return;
  }
  const gameRef = admin.database().ref(`games/${gameId}`);
  const [rematch, inGame] = await Promise.all([
    gameRef.child('public/rematch').get().then((x) => x.val()),
    gameRef.child(`public/players/${uid}`).get().then((x) => x.exists()),
  ]);
  if (!inGame) {
    res.status(403).json({ error: "You weren't in this game." });
    return;
  }
  if (!rematch || rematch.status !== 'OPEN' || Date.now() >= Number(rematch.closesAt || 0)) {
    res.status(400).json({ error: 'The play-again vote has closed.' });
    return;
  }
  await gameRef.child(`public/rematch/votes/${uid}`).set(yes);
  res.json({ ok: true });
});

// Hall of Fame: the host posts (or renames) the group's Gold score once the game is over.
app.post('/api/hallOfFame', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, teamName, remove } = req.body;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const db = admin.database();
  const gameRef = db.ref(`games/${gameId}`);
  const [isOrg, game] = await Promise.all([
    gameRef.child(`organisers/${req.uid}`).get().then((x) => x.exists()),
    gameRef.get().then((x) => x.val()),
  ]);
  if (!game) {
    res.status(404).json({ error: 'Game not found' });
    return;
  }
  if (!isOrg && game.public?.hostUid !== req.uid) {
    res.status(403).json({ error: 'Host only' });
    return;
  }
  if (game.public?.phase !== 'DEBRIEF') {
    res.status(400).json({ error: 'You can post once the game is over.' });
    return;
  }
  if (remove === true) {
    await db.ref().update({ [`hallOfFame/${gameId}`]: null, [`games/${gameId}/public/hallOfFame`]: null });
    res.json({ removed: true });
    return;
  }
  const name = cleanTeamName(teamName);
  if (!name) {
    res.status(400).json({ error: `Pick a team name of 2–${TEAM_NAME_MAX} characters.` });
    return;
  }
  const entry = buildHallEntry(gameId, game, name);
  await db.ref().update({
    [`hallOfFame/${gameId}`]: entry,
    [`games/${gameId}/public/hallOfFame`]: { teamName: name, goldPerPlayer: entry.goldPerPlayer, totalGold: entry.totalGold },
  });
  res.json(entry);
});

app.post('/api/rematchHost', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, closesInMinutes, nextHostUid, startNow } = req.body;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const db = admin.database();
  const gameRef = db.ref(`games/${gameId}`);
  const [isOrg, pub] = await Promise.all([
    gameRef.child(`organisers/${req.uid}`).get().then((x) => x.exists()),
    gameRef.child('public').get().then((x) => x.val() || {}),
  ]);
  if (!isOrg && pub.hostUid !== req.uid) {
    res.status(403).json({ error: 'Host only' });
    return;
  }
  if (pub.phase !== 'DEBRIEF' || pub.rematch?.status !== 'OPEN') {
    res.status(400).json({ error: 'The play-again vote is not open.' });
    return;
  }
  if (startNow === true) {
    const result = await startRematch(gameId, rematchDeps());
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    await announceRematch(gameId, result.newGameId);
    res.json(result);
    return;
  }
  const updates: Record<string, any> = {};
  if (closesInMinutes !== undefined) {
    const ms = Number(closesInMinutes) * 60_000;
    if (!Number.isFinite(ms) || ms < REMATCH_MIN_MS || ms > REMATCH_MAX_MS) {
      res.status(400).json({ error: 'Pick between 5 minutes and 3 days.' });
      return;
    }
    const closesAt = Date.now() + ms;
    updates['public/rematch/closesAt'] = closesAt;
    await db.ref(`${REMATCH_PENDING_PATH}/${gameId}`).set(closesAt);
  }
  if (nextHostUid !== undefined) {
    if (typeof nextHostUid !== 'string' || !pub.players?.[nextHostUid]) {
      res.status(400).json({ error: 'Pick a player from this game.' });
      return;
    }
    updates['public/rematch/nextHostUid'] = nextHostUid;
  }
  if (Object.keys(updates).length) await gameRef.update(updates);
  res.json({ ok: true });
});

// Win-rate table for the Records tab. Handicaps are worked out from the server's stats, so the
// table must show those (not a per-phone copy). Only the players in this game are returned.
app.post('/api/playerStats', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId } = req.body;
  if (!isSafeKey(gameId)) {
    res.status(400).json({ error: 'Invalid gameId' });
    return;
  }
  const db = admin.database();
  const playersSnap = await db.ref(`games/${gameId}/public/players`).get();
  const players = playersSnap.val() || {};
  if (!players[req.uid!]) {
    res.status(403).json({ error: 'Not a player in this game' });
    return;
  }
  const stats = await Promise.all(
    Object.values<any>(players).map(async (p) => {
      const key = statsKey(p?.displayName);
      if (!key) return null;
      const stat = (await db.ref(`groupStats/players/${key}`).get()).val();
      if (!stat) return null;
      const gamesPlayed = Number(stat.gamesPlayed || 0);
      const wins = Number(stat.wins || 0);
      return {
        displayName: String(p.displayName),
        gamesPlayed,
        wins,
        winRate: gamesPlayed > 0 ? Math.round((wins / gamesPlayed) * 100) : 0,
        startingCash: startingCashFor(gamesPlayed, wins),
      };
    })
  );
  res.json({ stats: stats.filter(Boolean) });
});
