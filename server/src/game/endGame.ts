// Entering the debrief at the end of a game.
import type * as admin from 'firebase-admin';
import { optionOn, splitPrizePot } from '../moleTasks.ts';
import { buildAwards, buildHiddenReveal, buildHighlights } from '../debrief.ts';
import { openRematch, REMATCH_PENDING_PATH } from '../rematch.ts';
import { applyDawnResults, getDb } from './core.ts';

export async function enterDebriefServer(
  gameRef: admin.database.Reference,
  game: any,
  winner: string,
  winReason: string
): Promise<void> {
  // A game that ends at the evening vote still shows that day's mission results
  game = await applyDawnResults(gameRef, game);
  const pub = game.public || {};
  const config = game.config || {};
  const secrets = game.secrets || {};
  const players = Object.values(pub.players || {}) as Array<any>;
  const trueRoles: Record<string, any> = {};
  const updates: Record<string, any> = {
    'public/phase': 'DEBRIEF',
    'public/winner': winner,
    'public/winReason': winReason,
  };
  if (optionOn(config, 'prizePot')) {
    updates['public/prizePotResult'] = splitPrizePot(
      Number(pub.prizePot || 0),
      winner,
      pub.players || {},
      secrets
    );
  }

  players.forEach((p: any) => {
    const sec = secrets[p.uid];
    updates[`public/players/${p.uid}/revealedFaction`] = sec?.faction || 'LOYAL';
    trueRoles[p.uid] = {
      faction: sec?.faction || 'LOYAL',
      roleId: sec?.roleId || 'soldier',
      displayName: p.displayName,
      recruited: Boolean(sec?.isRecruited),
    };
  });

  // Highlights, the Hidden reveal and awards are built in debrief.ts
  updates['debrief'] = {
    trueRoles,
    timeline: buildHighlights(game, winner, winReason),
    awards: buildAwards(game, winner),
    hiddenReveal: buildHiddenReveal(game),
  };
  // "Play again?" opens as soon as the game ends
  const rematch = openRematch(pub.hostUid || null);
  updates['public/rematch'] = rematch;
  updates['public/endedAt'] = Date.now();

  await gameRef.update(updates);
  if (gameRef.key) {
    // The scheduler no longer needs to look at a finished game
    await getDb().ref(`activeGames/${gameRef.key}`).remove();
    // The end screen closes a few days later (closeFinished.ts)
    await getDb().ref(`finishedGames/${gameRef.key}`).set(Date.now());
    await getDb().ref(`${REMATCH_PENDING_PATH}/${gameRef.key}`).set(rematch.closesAt);
  }

  // Persist server-side player win stats for live Win-Rate Handicaps
  const db = getDb();
  await Promise.all(
    players.map(async (p) => {
      const key = String(p.displayName || '')
        .trim()
        .toLowerCase()
        .replace(/[.#$\[\]\/]/g, '_');
      if (!key) return;
      const faction = secrets[p.uid]?.faction || 'LOYAL';
      const won = Boolean(winner && faction === winner);
      const statRef = db.ref(`groupStats/players/${key}`);
      const snap = await statRef.get();
      const cur = snap.val() || { displayName: p.displayName, gamesPlayed: 0, wins: 0 };
      await statRef.set({
        displayName: p.displayName,
        gamesPlayed: (cur.gamesPlayed || 0) + 1,
        wins: (cur.wins || 0) + (won ? 1 : 0),
        updatedAt: Date.now(),
      });
    })
  );
}
