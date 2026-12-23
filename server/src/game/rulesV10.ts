// Rules v10 helpers (pure, no Firebase dependency): near misses, clean days and the twist plan.
import { rulesVersionOf, shuffle } from './core.ts';
import { ANONYMOUS_BALLOT_EVENTS, DOUBLE_STAKES_EVENT, RUNOFF_EVENT, WILDCARD_IDS } from './missions.ts';
import type { ServerThemeId } from './core.ts';

export const V10_RULES_VERSION = 10;

export function isV10Rules(config: any): boolean {
  return rulesVersionOf(config) >= V10_RULES_VERSION;
}

/** Danger for one failed mission: a team one choice short of passing adds half, whoever caused it. */
export function missionFailDanger(base: number, nearMiss: boolean | undefined, config: any): number {
  return nearMiss && isV10Rules(config) ? Math.round(base / 2) : base;
}

/** Squad mission days a double-stakes twist may land on (whole-lobby missions can't be doubled). */
const DOUBLE_STAKES_DAYS = [2, 5];

/**
 * Cutthroat's one-day twists, drawn once when roles become final and kept private until each day:
 * - 6+ planned days: one that helps the Allies (a runoff) and one that helps the Traitors (an
 *   anonymous ballot), on two different random days between Day 2 and the day before the last.
 * - 5 planned days or fewer: one neutral twist (double stakes, but no shots that night).
 */
export function drawTwistPlan(theme: ServerThemeId, targetDays: number): Record<string, string> {
  if (targetDays <= 5) {
    const day = shuffle(DOUBLE_STAKES_DAYS.filter((d) => d <= targetDays))[0] ?? 2;
    return { [`day_${day}`]: DOUBLE_STAKES_EVENT[theme] };
  }
  const days = shuffle(Array.from({ length: targetDays - 2 }, (_, i) => i + 2));
  const anonymous = WILDCARD_IDS[theme].find((id) => ANONYMOUS_BALLOT_EVENTS.has(id))!;
  return { [`day_${days[0]}`]: RUNOFF_EVENT[theme], [`day_${days[1]}`]: anonymous };
}

/**
 * On a runoff evening, the players who go to a second ballot: the top two (plus anyone tied for
 * second), or null when someone already has more than half of the votes that counted.
 */
export function runoffCandidates(tallies: Record<string, number>): string[] | null {
  const ranked = Object.entries(tallies)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
  if (ranked.length < 2) return null;
  const total = ranked.reduce((sum, [, n]) => sum + n, 0);
  if (ranked[0][1] * 2 > total) return null;
  const cutoff = ranked[1][1];
  return ranked.filter(([, n]) => n >= cutoff).map(([uid]) => uid);
}
