// One-line vote reasons: with an evening ballot a player may say why. Private until the ballots
// are revealed, then shown beside the vote. Never on anonymous-ballot days, because the wording
// could give the voter away. Kept outside the ballot itself, so the database rules don't change.
import { ANONYMOUS_BALLOT_EVENTS } from './missions.ts';
import { isV10Rules } from './rulesV10.ts';

export const VOTE_REASON_MAX = 100;

const inPlay = (p: any) => p?.status === 'ACTIVE' || p?.status === 'COMPROMISED';

/** One line of plain text, at most VOTE_REASON_MAX characters. */
export function cleanVoteReason(text: unknown): string {
  const line = String(typeof text === 'string' ? text : '')
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ')
    .trim();
  return [...line].slice(0, VOTE_REASON_MAX).join('').trim();
}

/** Can a reason be given today? The same answer for everyone. */
export function voteReasonsOpen(config: any, pub: any): boolean {
  return isV10Rules(config) && pub?.phase === 'EVENING' && !ANONYMOUS_BALLOT_EVENTS.has(String(pub?.activeEventId));
}

/** Checks one player's reason. Returns database updates relative to the game, or an error to show. */
export function voteReasonUpdates(
  game: any,
  uid: string,
  input: { targetUid?: unknown; text?: unknown }
): { updates: Record<string, unknown> } | { error: string } {
  const pub = game?.public || {};
  if (!voteReasonsOpen(game?.config, pub)) return { error: "Reasons can't be added to this vote" };
  const me = pub.players?.[uid];
  if (!inPlay(me) || me.silenced) return { error: "You don't have a vote this evening" };
  const target = input.targetUid ?? null;
  if (target !== null && (typeof target !== 'string' || target === uid || !inPlay(pub.players?.[target]))) {
    return { error: 'Pick a player still in the game' };
  }
  const text = cleanVoteReason(input.text);
  return {
    updates: { [`secrets/${uid}/voteReasons/day_${Number(pub.day || 0)}`]: text ? { target: target ?? '', text } : null },
  };
}

/** The reason to publish with a ballot: only if it was written for the vote that was finally cast. */
export function reasonForBallot(game: any, uid: string, targetUid: string | null): string | null {
  const pub = game?.public || {};
  if (!voteReasonsOpen(game?.config, pub)) return null;
  const saved = game?.secrets?.[uid]?.voteReasons?.[`day_${Number(pub.day || 0)}`];
  return saved?.text && saved.target === (targetUid ?? '') ? cleanVoteReason(saved.text) : null;
}
