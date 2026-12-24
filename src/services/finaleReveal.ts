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
  pub: Pick<PublicGameState, 'day' | 'players' | 'dossierResult'>,
  debrief: Pick<DebriefData, 'trueRoles'>
): FinaleRevealEntry[] {
  const players = Object.values(pub.players || {});
  const trueRoles = debrief.trueRoles || {};
  const finalDay = Number(pub.day || 0);

  const inPlay = (status?: string) => status === 'ACTIVE' || status === 'COMPROMISED';

  const vote = pub.dossierResult?.oneVote ? pub.dossierResult : null;
  const sentOut = new Set(Object.values(vote?.arrestedUids ?? {}));
  let finalists = players.filter(
    (p) =>
      inPlay(p.status) ||
      // The finale shares its day number with that day's evening vote, so go by the result itself
      (vote ? sentOut.has(p.uid) : finalDay > 0 && p.eliminatedDay === finalDay && p.eliminatedBy === 'vote')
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
    // One-vote finale: fewest votes first and whoever was sent out last. Going by the ballots
    // alone means the order itself never gives a side away.
    if (vote) {
      const out = Number(sentOut.has(a.uid)) - Number(sentOut.has(b.uid));
      const votes = (vote.tallies?.[a.uid] ?? 0) - (vote.tallies?.[b.uid] ?? 0);
      return out || votes || a.displayName.localeCompare(b.displayName);
    }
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

// ---- The live reveal: every phone works out its step from when the game ended ----

/** Time for everyone on the call to get to the screen */
export const LIVE_INTRO_MS = 15_000;
export const LIVE_STEP_MS = 4_000;
export const LIVE_SUSPENSE_MS = 4_000;
export const LIVE_VERDICT_MS = 5_000;

export interface RevealStep {
  phase: 'intro' | 'wheel' | 'revealing' | 'suspense' | 'verdict' | 'done';
  count: number;
}

/** `wheelMs`: how long the tie-break wheel takes, between the countdown and the first side. */
export function liveRevealStep(
  order: Array<Pick<FinaleRevealEntry, 'dramaticPauseBefore'>>,
  elapsedMs: number,
  wheelMs = 0
): RevealStep {
  let t = elapsedMs - LIVE_INTRO_MS;
  if (t < 0) return { phase: 'intro', count: 0 };
  if (t < wheelMs) return { phase: 'wheel', count: 0 };
  t -= wheelMs;
  for (let i = 0; i < order.length; i++) {
    if (order[i].dramaticPauseBefore) {
      if (t < LIVE_SUSPENSE_MS) return { phase: 'suspense', count: i };
      t -= LIVE_SUSPENSE_MS;
    }
    if (t < LIVE_STEP_MS) return { phase: 'revealing', count: i + 1 };
    t -= LIVE_STEP_MS;
  }
  return { phase: t < LIVE_VERDICT_MS ? 'verdict' : 'done', count: order.length };
}
