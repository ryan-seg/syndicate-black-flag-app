// Rules v11 helpers (pure, no Firebase dependency): no Danger meter in 4-7 player games, sides
// revealed the morning after a banishment, and the night guess that replaced the suspect pick.
import { rulesVersionOf } from './core.ts';
import { blindEliminationsOn } from '../setupRules.ts';
import { shortlistSizeFor } from './shortlist.ts';

export const V11_RULES_VERSION = 11;

export function isV11Rules(config: any): boolean {
  return rulesVersionOf(config) >= V11_RULES_VERSION;
}

/**
 * Games with `scaling.gentleStart` keep Day 1 to the mission, the vote and the night. Trust picks and
 * private meetings open on Day 2, and an Extra Ballot won on Day 1 is kept until then.
 */
export function dayOneLean(config: any, day: unknown): boolean {
  return Boolean(config?.scaling?.gentleStart) && Number(day || 1) <= 1;
}

const inPlay = (p: any) => p?.status === 'ACTIVE' || p?.status === 'COMPROMISED';

/** Did any team fail its mission on this day? */
export function missionFailedOn(pub: any, day: number): boolean {
  const results = Object.values<any>(pub?.history?.days?.[String(day)]?.squadResults || {});
  return results.some((r) => r?.outcome === 'SABOTAGED');
}

/**
 * How many names the Shortlist posted tonight will have. In games without a Danger meter
 * (`scaling.failShortlistExtra`), a failed mission adds one. Someone is always left off it.
 */
export function nextShortlistSize(config: any, pub: any, living: number): number {
  const base = shortlistSizeFor(living);
  const extra = Number(config?.scaling?.failShortlistExtra || 0);
  if (!extra || !missionFailedOn(pub, Number(pub?.day || 0))) return base;
  return Math.max(base, Math.min(base + extra, living - 1));
}

/**
 * The side of anyone voted out today, published when the night ends. Until then nothing public may
 * depend on it, so the game never ends between the vote and the morning, whichever side is ahead.
 */
export function dawnSideReveals(game: any): Record<string, string> {
  const pub = game?.public || {};
  const day = Number(pub.day || 0);
  if (!isV11Rules(game?.config) || blindEliminationsOn(game?.config, day)) return {};
  const updates: Record<string, string> = {};
  for (const [uid, p] of Object.entries<any>(pub.players || {})) {
    if (p?.eliminatedBy === 'vote' && Number(p.eliminatedDay) === day && !p.revealedFaction) {
      updates[`public/players/${uid}/revealedFaction`] = game?.secrets?.[uid]?.faction || 'LOYAL';
    }
  }
  return updates;
}

export interface NightGuessResult {
  uid: string;
  guess: string | null;
  right: boolean;
}

/**
 * Allies guess at night: on Night 1 who will be named on the first Shortlist, then who gets hit
 * (no name = nobody). A blocked shot counts as nobody, so the answer never says who had a Shield.
 */
export function scoreNightGuesses(
  day: number,
  nightSubs: Record<string, any>,
  eligible: string[],
  hitUids: string[],
  newShortlist: string[]
): NightGuessResult[] {
  return eligible
    .filter((uid) => nightSubs?.[uid])
    .map((uid) => {
      const raw = nightSubs[uid].suspectPick;
      const guess = typeof raw === 'string' && raw ? raw : null;
      const right =
        day <= 1 ? guess !== null && newShortlist.includes(guess) : guess ? hitUids.includes(guess) : hitUids.length === 0;
      return { uid, guess, right };
    });
}

/** Two missed votes in a row: the host may hand the seat to a stand-in. */
export const STAND_IN_MISSES = 2;

export function canHaveStandIn(config: any, pub: any, uid: string): boolean {
  const p = pub?.players?.[uid];
  return (
    isV11Rules(config) &&
    inPlay(p) &&
    Number(p.afkMisses || 0) >= STAND_IN_MISSES &&
    !['LOBBY', 'DAY_0', 'DEBRIEF'].includes(String(pub?.phase))
  );
}
