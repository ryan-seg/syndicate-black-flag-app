import type { GameConfig } from '../types/game';

export type ExtraOption = 'ghostHaunting' | 'comebacks' | 'nightChoice' | 'temptation' | 'handoff';

/**
 * Whether an extra mechanic is on. Hauntings are on unless switched off. Catch-up help and the
 * nightly recruit choice are on by default only for games dealt under rules v3 or later (games
 * still in the lobby or Day 0 will be), so a game already running keeps its balance.
 */
export function extraOptionOn(config: GameConfig, phase: string, key: ExtraOption): boolean {
  // Retired by the design review
  if (key === 'ghostHaunting' || key === 'comebacks' || key === 'temptation' || key === 'handoff') return false;
  const v = (config as unknown as Record<string, unknown>)[key];
  if (typeof v === 'boolean') return v;
  if (phase === 'LOBBY' || phase === 'DAY_0') return true;
  return Number(config.rulesVersion || 1) >= 3;
}

/** Compromised players earn no mission Gold, can't bid and can't use powers (host switch; default on from rules v4). */
export function compromisedPenaltyOn(_config: GameConfig): boolean {
  return false; // Retired: night marks are private
}

/** Mission results held until the next morning (host switch; default on for 5-player games from rules v5 unless missionStakes is on). */
export function resultsAtDawnOn(_config: GameConfig, _playerCount: number): boolean {
  return false; // Retired: results show when missions close
}

export const MISSION_SQUAD_HELP =
  "4–7 players: each mission is played by squads of 3. With 4–5 players one squad goes and the rest watch as Observers; with 6 it's two squads of 3; with 7, two squads and one Observer (or one squad plus Observers if the host picks Watchtower). A sabotage narrows it to 3 and clears everyone else. Observers call clean or sabotaged for a chance at an Extra Ballot, can play along with the prompt, and everyone picks one player they want tested on tomorrow's mission.";

/** High Tide on the planned last day (host switch; default on from rules v6). */
export function highTideOn(_config: GameConfig): boolean {
  return false; // Retired by the design review
}

export const EARLY_FINISH_HELP =
  'On: daytime phases move on 5–15 minutes once everyone has locked in; Night always waits until morning so nobody wakes up to a missed phase. Off: every phase runs to its scheduled time.';


/** Discussion aids are on unless the host switched them off. */
export function discussionAidOn(config: GameConfig, key: 'suspicionBoard' | 'missionChoices'): boolean {
  return (config as unknown as Record<string, unknown>)[key] !== false;
}

