// Lobby game setup: the base game, the optional extras grouped by how much they add to learn,
// and recommendations by group size and experience. The size limits and recommendations come
// from the server's table so the two can't drift apart.
import {
  SETUP_RULES,
  baseGameSetup,
  normalizePreset,
  recommendSetup,
  resolveExperience,
  resolveGameRules,
  type Experience,
  type GamePreset,
  type ResolvedGameRules,
  type SetupKey,
} from '../../server/src/setupRules.ts';
import type { GameConfig, ThemeId } from '../types/game';
import { MISSION_SQUAD_HELP } from '../services/options.ts';

export {
  baseGameSetup,
  normalizePreset,
  recommendSetup,
  resolveExperience,
  resolveGameRules,
  SETUP_RULES,
};
export type { Experience, GamePreset, ResolvedGameRules, SetupKey };

export const PRESET_CARDS: Array<{
  id: GamePreset;
  label: string;
  minPlayers: number;
  bullets: [string, string, string];
}> = [
  {
    id: 'classic',
    label: 'Classic',
    minPlayers: 4,
    bullets: [
      'Core Loop, public Shortlist, Bullet Economy & 14 Dilemma Missions.',
      'Earned Tools: Night Shield & Extra Ballot (from greedy choices or Watchtower).',
      'Pure deduction — no Auction, no Blind Eliminations, no Twists.',
    ],
  },
  {
    id: 'tactical',
    label: 'Tactical',
    minPlayers: 7,
    bullets: [
      'Adds full 4-Tool Kit: Night Shield, Extra Ballot, The Audit & The Ledger.',
      'At 8+ players: Daily Mission Lead swaps 2 players across squads.',
      'Direct earned Tools (max 1 investigative tool held; Pure Alliances).',
    ],
  },
  {
    id: 'cutthroat',
    label: 'Cutthroat',
    minPlayers: 8,
    bullets: [
      'All 4 Tools via Bonus Gold & the overnight Black Market Auction.',
      'Blind Eliminations on the final 2 days + 1–2 readable 1-day Twists.',
      'Includes Daily Mission Lead · Pure Alliances (no recruitment or wildcard).',
    ],
  },
];

export function setupStateForPreset(
  preset: GamePreset,
  players: number,
  opts?: { singleSquadWatchtower?: boolean }
): SetupState {
  const rules = resolveGameRules(preset, players, opts);
  const out = baseGameSetup();
  out.firePitFinale = true;
  out.dyingDeclarationsEnabled = true;
  out.missionSquad = players <= 5 || (players <= 7 && rules.singleSquadWatchtower);
  out.specialistsEnabled = rules.enabledRoles.length > 0;
  out.nightChoice = rules.lastStandRecruit;
  out.signatureMechanicEnabled = rules.blackMarketAuction;
  out.blindEliminations = rules.blindEliminationsLastTwoDays;
  out.neutralEnabled = rules.neutralWildcard;
  out.wildcardsEnabled = rules.midGameWildcardEvent;
  return out;
}

export type SetupState = Record<SetupKey, boolean>;

export const EXPERIENCE_OPTIONS: Array<{ id: Experience; label: string; hint: string }> = [
  { id: 'new', label: 'First games', hint: 'Games 1–2 · core + clues' },
  { id: 'settling', label: 'Settling in', hint: 'Games 3–4 · drama & Tide' },
  { id: 'some', label: 'Experienced', hint: 'Games 5–7 · powers & Gold' },
  { id: 'veteran', label: 'Veteran', hint: 'Games 8+ · every twist' },
];

/** The extras the lobby can switch, besides the pacing setting (progressiveUnlocks). */
export const SETUP_GROUPS: Array<{ id: string; title: string; hint: string; keys: SetupKey[] }> = [
  {
    id: 'light',
    title: 'Easy extras',
    hint: 'Nothing new to learn. Good for any group.',
    keys: [
      'missionSquad',
      'dyingDeclarationsEnabled',
      'firePitFinale',
      'prizePot',
    ],
  },
  {
    id: 'medium',
    title: 'More to play with',
    hint: 'Each adds one new thing to think about.',
    keys: ['wildcardsEnabled', 'specialistsEnabled', 'signatureMechanicEnabled'],
  },
  {
    id: 'advanced',
    title: 'For experienced groups',
    hint: 'Bigger twists. Best once everyone knows the base game.',
    keys: ['nightChoice', 'blindEliminations', 'neutralEnabled'],
  },
];

/** Extras that add something for players to learn (the easy ones run in the background). */
const LEARNING_KEYS = new Set<SetupKey>(SETUP_GROUPS.slice(1).flatMap((g) => g.keys));

export function setupLabel(key: SetupKey, theme: ThemeId): string {
  switch (key) {
    case 'progressiveUnlocks':
      return 'Ease in (unlock extras on Days 2–3)';
    case 'missionSquad':
      return 'Mission squad of 3';
    case 'dyingDeclarationsEnabled':
      return 'Last words';
    case 'firePitFinale':
      return 'Fire-pit finale';
    case 'prizePot':
      return 'Prize pot';
    case 'wildcardsEnabled':
      return 'Daily wildcards';
    case 'specialistsEnabled':
      return 'Specialist powers';
    case 'signatureMechanicEnabled':
      return theme === 'pirates'
        ? 'The Helm (rotating captain)'
        : theme === 'traitors'
        ? 'The Armoury (silent bid)'
        : 'The Envelope (silent bid)';
    case 'nightChoice':
      return 'Kill or recruit';
    case 'blindEliminations':
      return 'Blind eliminations';
    case 'neutralEnabled':
      return 'Wildcard player (Neutral)';
  }
}

export function setupHelp(key: SetupKey, theme: ThemeId): string {
  switch (key) {
    case 'progressiveUnlocks':
      return 'Day 1 is the base game only; the extras you pick switch on over Days 2–3, so nobody learns everything at once.';
    case 'missionSquad':
      return MISSION_SQUAD_HELP;
    case 'dyingDeclarationsEnabled':
      return 'Anyone voted out writes a short last message for the group.';
    case 'firePitFinale':
      return 'At the end, the last players vote to end the game or banish once more, until everyone agrees or two are left.';
    case 'prizePot':
      return 'Clean missions add to a shared pot, sabotage takes from it. The winners share it at the end. Nobody can spend it.';
    case 'wildcardsEnabled':
      return 'A random twist each morning, such as anonymous ballots or double mission stakes.';
    case 'specialistsEnabled':
      return 'A few Allies get a one-use power: check a player, shield someone, or cancel a vote.';
    case 'signatureMechanicEnabled':
      return theme === 'pirates'
        ? 'Each morning a captain picks the squads and breaks tied votes.'
        : 'Earn Gold from clean missions and bid it in secret for one-use perks.';
    case 'nightChoice':
      return 'Once they have lost someone, the Traitors can recruit a player to their side instead of a night kill.';
    case 'blindEliminations':
      return 'Nobody learns which side a voted-out player was on until the end.';
    case 'neutralEnabled':
      return 'One player is on neither side and wins by getting voted out at the right time.';
  }
}

export function ruleFor(key: SetupKey) {
  return SETUP_RULES.find((r) => r.key === key)!;
}

/** What the lobby shows for a game: its saved choices, with the server's defaults for any gaps. */
export function setupFromConfig(config: GameConfig): SetupState {
  const c = config as unknown as Record<string, unknown>;
  const fallback: Record<SetupKey, boolean> = {
    progressiveUnlocks: true,
    missionSquad: false,
    dyingDeclarationsEnabled: config.preset !== 'casual',
    firePitFinale: config.theme === 'traitors',
    prizePot: true,
    wildcardsEnabled: config.preset !== 'casual',
    specialistsEnabled: config.preset !== 'casual',
    signatureMechanicEnabled: config.preset !== 'casual',
    nightChoice: true,
    blindEliminations: config.preset === 'hardcore',
    neutralEnabled: Boolean(config.neutralEnabled),
  };
  const out = {} as SetupState;
  for (const r of SETUP_RULES) {
    out[r.key] = typeof c[r.key] === 'boolean' ? (c[r.key] as boolean) : fallback[r.key];
  }
  return out;
}

export function isBaseGame(s: SetupState): boolean {
  return SETUP_GROUPS.every((g) => g.keys.every((k) => !s[k]));
}

export function sameSetup(a: SetupState, b: SetupState): boolean {
  return SETUP_RULES.every((r) => a[r.key] === b[r.key]);
}

/** Old preset field, kept for older servers and the demo: base → casual, advanced extras → hardcore. */
export function presetFor(s: SetupState): 'casual' | 'standard' | 'hardcore' {
  if (isBaseGame(s)) return 'casual';
  return s.blindEliminations || s.neutralEnabled ? 'hardcore' : 'standard';
}

/** Short warnings so a host doesn't build a lopsided or overwhelming game by accident. */
export function setupWarnings(s: SetupState, players: number, experience: Experience): string[] {
  const out: string[] = [];
  const learning = [...LEARNING_KEYS].filter((k) => s[k] && players >= ruleFor(k).minPlayers).length;
  const limit = experience === 'new' ? 2 : experience === 'settling' ? 3 : experience === 'some' ? 6 : 99;
  if (learning > limit) {
    out.push(
      experience === 'new'
        ? `That's ${learning} extras to learn for new players. Two at most is a gentler first game.`
        : `That's ${learning} extras to learn. Consider "Ease in" or fewer extras.`
    );
  }
  if (s.blindEliminations && !s.specialistsEnabled) {
    out.push('Blind eliminations without specialist powers leaves the Allies very few clues.');
  }
  if (s.nightChoice && players >= 6 && players < 8) {
    out.push('Kill or recruit swings games under 8 players a lot.');
  }
  const off = SETUP_RULES.filter((r) => s[r.key] && players < r.minPlayers).map((r) => r.key);
  if (off.length) {
    out.push(
      `Switched off at the start unless more people join: ${off
        .map((k) => `${setupLabel(k, 'mafia').replace(/ \(.*\)$/, '')} (${ruleFor(k).minPlayers}+)`)
        .join(', ')}.`
    );
  }
  return out;
}
