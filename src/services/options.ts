import type { GameConfig } from '../types/game';

export type ExtraOption = 'ghostHaunting' | 'comebacks' | 'nightChoice';

/**
 * Whether an extra mechanic is on. Hauntings are on unless switched off. Catch-up help and the
 * nightly recruit choice are on by default only for games dealt under rules v3 or later (games
 * still in the lobby or Day 0 will be), so a game already running keeps its balance.
 */
export function extraOptionOn(config: GameConfig, phase: string, key: ExtraOption): boolean {
  // The catch-up switch also sets the Tide; once set, that is what it shows
  if (key === 'comebacks' && typeof config.tide === 'boolean') return config.tide;
  const v = (config as unknown as Record<string, unknown>)[key];
  if (typeof v === 'boolean') return v;
  if (key === 'ghostHaunting') return true;
  if (phase === 'LOBBY' || phase === 'DAY_0') return true;
  return Number(config.rulesVersion || 1) >= 3;
}

/** Compromised players earn no mission Gold, can't bid and can't use powers (host switch; default on from rules v4). */
export function compromisedPenaltyOn(config: GameConfig): boolean {
  const v = (config as unknown as Record<string, unknown>).compromisedPenalty;
  if (typeof v === 'boolean') return v;
  return Number(config.rulesVersion || 1) >= 4;
}

/** Mission results held until the next morning (host switch; default on for 5-player games from rules v5). */
export function resultsAtDawnOn(config: GameConfig, playerCount: number): boolean {
  const v = (config as unknown as Record<string, unknown>).resultsAtDawn;
  if (typeof v === 'boolean') return v;
  return Number(config.rulesVersion || 1) >= 5 && playerCount === 5;
}

export const RESULTS_AT_DAWN_HELP =
  'The danger meter still moves when missions close, so everyone knows that evening if someone sabotaged. Which team it was, mission pay and healing are revealed in the next morning briefing. Recommended for 5 players, where a team of 2 gives the Hidden away straight away.';

/** High Tide on the planned last day (host switch; default on from rules v6). */
export function highTideOn(config: GameConfig): boolean {
  if (typeof config.highTide === 'boolean') return config.highTide;
  return Number(config.rulesVersion || 1) >= 6;
}

export const HIGH_TIDE_HELP =
  'The planned last day before the final vote: missions count double, so sabotage pushes the danger meter twice as far and clean missions cool it twice as much. Announced that morning.';

export const COMPROMISED_PENALTY_HELP =
  'While injured (attacked at night but still in), a player earns no mission Gold, their bids don’t count and their special power won’t work, until a clean mission heals them.';

export const NIGHT_KILLS_HELP =
  'On: an attack on Night 1 only injures a player; from Night 2 an attack takes them out. Off: night attacks only injure, and a second attack is needed to take someone out.';

export const SLOW_DANGER_HELP =
  'Small games (4–6 players): sabotage and each night push the danger meter up a bit less, so votes and night attacks decide more games than the meter does. Balance stays about the same.';

export const EARLY_FINISH_HELP =
  'On: once everyone has locked in, the next phase starts 5–15 minutes later; deadlines stay on the timetable. Off: every phase runs to its scheduled time.';

export const EXTRA_OPTIONS: Array<{ key: ExtraOption; label: string; help: string }> = [
  {
    key: 'ghostHaunting',
    label: 'Ghost hauntings',
    help: 'Once per game, each player who is out can send one anonymous message (60 characters) that appears in the next morning news.',
  },
  {
    key: 'comebacks',
    label: 'Catch-up help (the Tide)',
    help: 'Checked each morning from things everyone can see, and announced to all. Allies behind: at 60% danger clean missions cool the meter twice as much that day (three times from 80%), and if one more loss would leave them level with the Hidden, that night is calm (no strike or recruit). Hidden behind (half caught, or a cold meter from Day 3): fog, so that day’s mission results stay hidden until dawn, and sabotage counts 1.25x (1.5x when both). Up to twice per game for each side, never on Day 1.',
  },
  {
    key: 'nightChoice',
    label: 'Kill or recruit',
    help: "Once the Hidden have lost someone (and while the danger meter is under 60%), they can choose each night between a hit and recruiting a player to their side (1 recruit per game, 2 at 13+ players). The day's most-voted player can't be recruited.",
  },
];

/** Discussion aids are on unless the host switched them off. */
export function discussionAidOn(config: GameConfig, key: 'suspicionBoard' | 'missionChoices'): boolean {
  return (config as unknown as Record<string, unknown>)[key] !== false;
}

export const SUSPICION_BOARD_HELP =
  'Each morning, an anonymous count of last night\'s private "who do you suspect most" picks. Everyone makes that pick, Traitors included, so it never shows who is on which side.';
export const MISSION_CHOICES_HELP =
  'Once missions close, show what each player answered in their mission (never who sabotaged), so there is something to talk about before the vote.';
