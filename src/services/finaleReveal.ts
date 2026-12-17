import type { DebriefData, PublicGameState } from '../types/game';

export interface FinaleRevealEntry {
  uid: string;
  displayName: string;
  avatarUrl?: string | null;
  faction: 'LOYAL' | 'HIDDEN' | 'NEUTRAL';
  recruited: boolean;
  banishedAtFinale: boolean;
  /** Pause to build anticipation right before revealing the second-to-last player */
  dramaticPauseBefore: boolean;
}

const FACTION_ORDER: Record<'LOYAL' | 'NEUTRAL' | 'HIDDEN', number> = {
  LOYAL: 0,
  NEUTRAL: 1,
  HIDDEN: 2,
};

/**
 * Build the one-by-one finalist identity reveal order:
 * - Includes everyone who reached the Finale (still in play + anyone banished at the final Fire Pit).
 * - Orders Loyal players first, Neutral next, and Traitors / Hidden players at the end
 *   (with surviving Hidden players very last if there are multiple).
 * - Flags `dramaticPauseBefore` on the second-to-last player (when >= 2 finalists) to build anticipation.
 */
export function buildFinaleRevealOrder(
  pub: Pick<PublicGameState, 'day' | 'players'>,
  debrief: Pick<DebriefData, 'trueRoles'>
): FinaleRevealEntry[] {
  const players = Object.values(pub.players || {});
  const trueRoles = debrief.trueRoles || {};
  const finalDay = Number(pub.day || 0);

  const inPlay = (status?: string) => status === 'ACTIVE' || status === 'COMPROMISED';

  let finalists = players.filter(
    (p) =>
      inPlay(p.status) ||
      (finalDay > 0 && p.eliminatedDay === finalDay && p.eliminatedBy === 'vote')
  );
  if (finalists.length === 0) {
    finalists = players;
  }

  const entries: FinaleRevealEntry[] = finalists.map((p) => {
    const info = trueRoles[p.uid];
    const faction: 'LOYAL' | 'HIDDEN' | 'NEUTRAL' =
      info?.faction === 'HIDDEN' || info?.faction === 'NEUTRAL' ? info.faction : 'LOYAL';
    return {
      uid: p.uid,
      displayName: info?.displayName || p.displayName || 'Player',
      avatarUrl: p.avatarUrl ?? null,
      faction,
      recruited: Boolean(info?.recruited),
      banishedAtFinale: !inPlay(p.status),
      dramaticPauseBefore: false,
    };
  });

  entries.sort((a, b) => {
    const fa = FACTION_ORDER[a.faction];
    const fb = FACTION_ORDER[b.faction];
    if (fa !== fb) return fa - fb;
    // Within HIDDEN, put any player still standing at the very end for maximum suspense
    if (a.faction === 'HIDDEN' && a.banishedAtFinale !== b.banishedAtFinale) {
      return a.banishedAtFinale ? -1 : 1;
    }
    return a.displayName.localeCompare(b.displayName);
  });

  if (entries.length >= 2) {
    entries[entries.length - 2].dramaticPauseBefore = true;
  }

  return entries;
}
