// Finished games close a few days after they end: phones stop reopening the end screen and
// the game drops its push subscriptions. The game record itself is kept (exports, stats).
import type * as admin from 'firebase-admin';
import { REMATCH_PENDING_PATH } from '../rematch.ts';
import { getDb } from './core.ts';

/** Index of finished games still waiting to close: `finishedGames/{gameId}` = endedAt (ms). */
export const FINISHED_GAMES_PATH = 'finishedGames';
/** How long the end screen stays open after a game finishes. */
export const GAME_CLOSE_AFTER_MS = 3 * 24 * 3600_000;

/** Closes every finished game whose end screen has been open long enough. Returns the ids closed. */
export async function closeFinishedGames(now = Date.now()): Promise<string[]> {
  const db = getDb() as admin.database.Database;
  const finished = (await db.ref(FINISHED_GAMES_PATH).get()).val() || {};
  const pendingRematch = (await db.ref(REMATCH_PENDING_PATH).get()).val() || {};
  const closed: string[] = [];
  for (const [gameId, endedAt] of Object.entries<any>(finished)) {
    if (now - Number(endedAt || 0) < GAME_CLOSE_AFTER_MS) continue;
    // Let an open "Play again?" vote finish first
    if (pendingRematch[gameId]) continue;
    const phase = (await db.ref(`games/${gameId}/public/phase`).get()).val();
    // A game the host took Back out of the end screen is still being played
    if (phase === 'DEBRIEF') {
      await db.ref(`games/${gameId}`).update({ 'public/closedAt': now });
      await db.ref(`pushSubscriptions/${gameId}`).remove();
    }
    await db.ref(`${FINISHED_GAMES_PATH}/${gameId}`).remove();
    closed.push(gameId);
  }
  return closed;
}
