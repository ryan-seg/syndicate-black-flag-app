// The daily prediction game for players who are out (rules v10). Before each result they call the
// missions (all pass, or at least one fails) and who the vote sends out. It never touches the
// living game: calls are private, and the standings are only readable by players who are out.
import { isV10Rules } from './rulesV10.ts';

export const NOBODY = 'NOBODY';
export const MISSION_POINTS = 1;
export const VOTE_POINTS = 2;

export interface Prediction {
  missions?: 'CLEAN' | 'DIRTY';
  /** A player's uid, or NOBODY */
  vote?: string;
}

/**
 * Checks a call from a player who is out. Returns the database updates (relative to the game),
 * or an error to show. Missions close when their results come in; the vote closes with the ballot.
 */
export function predictionUpdates(
  game: any,
  uid: string,
  input: Prediction
): { updates: Record<string, unknown> } | { error: string } {
  const pub = game?.public || {};
  if (!isV10Rules(game?.config)) return { error: 'This game was dealt before predictions were added' };
  if (pub.players?.[uid]?.status !== 'ELIMINATED') return { error: 'Only players who are out can make predictions' };
  const day = Number(pub.day || 0);
  const base = `secrets/${uid}/predictions/day_${day}`;
  const missionsOpen = pub.phase === 'MORNING' || pub.phase === 'MIDDAY';
  const voteOpen = missionsOpen || (pub.phase === 'EVENING' && !pub.eveningRunoffUids);
  const updates: Record<string, unknown> = {};
  if (input.missions !== undefined) {
    if (input.missions !== 'CLEAN' && input.missions !== 'DIRTY') return { error: 'Pick a mission result' };
    if (!missionsOpen) return { error: "Today's mission predictions are closed" };
    updates[`${base}/missions`] = input.missions;
  }
  if (input.vote !== undefined) {
    const st = typeof input.vote === 'string' ? pub.players?.[input.vote]?.status : null;
    if (input.vote !== NOBODY && st !== 'ACTIVE' && st !== 'COMPROMISED') return { error: 'Pick a player still in the game' };
    if (!voteOpen) return { error: "Today's vote predictions are closed" };
    updates[`${base}/vote`] = input.vote;
  }
  return Object.keys(updates).length > 0 ? { updates } : { error: 'Nothing to predict' };
}

/** Database updates that score today's calls once a result is public. */
export function scorePredictions(
  game: any,
  kind: 'missions' | 'vote',
  result: string | null
): Record<string, unknown> {
  const pub = game?.public || {};
  const day = Number(pub.day || 0);
  const updates: Record<string, unknown> = {};
  for (const [uid, sec] of Object.entries<any>(game?.secrets || {})) {
    const call = sec?.predictions?.[`day_${day}`]?.[kind];
    if (!call) continue;
    const right = call === (result ?? NOBODY);
    const prev = sec.predictionScore || {};
    const score = {
      points: Number(prev.points || 0) + (right ? (kind === 'vote' ? VOTE_POINTS : MISSION_POINTS) : 0),
      right: Number(prev.right || 0) + (right ? 1 : 0),
      calls: Number(prev.calls || 0) + 1,
    };
    updates[`secrets/${uid}/predictionScore`] = score;
    updates[`secrets/${uid}/predictions/day_${day}/${kind}Right`] = right;
    updates[`eliminatedChat/predictionScores/${uid}`] = {
      name: String(pub.players?.[uid]?.displayName || 'Player'),
      ...score,
    };
  }
  return updates;
}
