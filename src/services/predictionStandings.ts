import type { PredictionStanding } from '../types/game';

/** The prediction game's standings, best first. */
export function sortStandings(raw: unknown): PredictionStanding[] {
  return Object.entries((raw as Record<string, Omit<PredictionStanding, 'uid'>>) ?? {})
    .map(([uid, s]) => ({ ...s, uid }))
    .sort((a, b) => b.points - a.points || a.calls - b.calls || a.name.localeCompare(b.name));
}
