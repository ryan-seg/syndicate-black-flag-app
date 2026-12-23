// Game setup: the base game plus optional extras, with recommendations by group size and
// experience. Pure (no Firebase), shared in spirit with src/config/gameSetup.ts; a test keeps the
// two tables in step.

export type Experience = 'new' | 'settling' | 'some' | 'veteran';

export type SetupKey =
  | 'progressiveUnlocks'
  | 'missionSquad'
  | 'dyingDeclarationsEnabled'
  | 'firePitFinale'
  | 'prizePot'
  | 'wildcardsEnabled'
  | 'specialistsEnabled'
  | 'signatureMechanicEnabled'
  | 'nightChoice'
  | 'blindEliminations'
  | 'neutralEnabled';

export interface SetupRule {
  key: SetupKey;
  /** Below this many players the extra is switched off when roles are dealt. */
  minPlayers: number;
  /** Above this many players the extra doesn't apply (e.g. missionSquad is 4–7 only). */
  maxPlayers?: number;
  /** Least experience at which it is recommended ('new' = everyone). */
  level: Experience;
  /** Recommended only from this many players. */
  recommendFrom: number;
  /** Optional upper group size for recommendations. */
  recommendMax?: number;
  /** Optional earlier experience stage at which larger groups get this extra (e.g. Specialists at 17+). */
  earlyLevel?: Experience;
  earlyRecommendFrom?: number;
  /** Recommended only up to this experience (evidence helpers are a learner aid). */
  upTo?: Experience;
}

export const SETUP_RULES: SetupRule[] = [
  { key: 'progressiveUnlocks', minPlayers: 4, level: 'new', recommendFrom: 4, upTo: 'some' },
  { key: 'missionSquad', minPlayers: 4, maxPlayers: 7, level: 'new', recommendFrom: 4, recommendMax: 7 },
  { key: 'dyingDeclarationsEnabled', minPlayers: 4, level: 'new', recommendFrom: 4 },
  { key: 'firePitFinale', minPlayers: 4, level: 'settling', recommendFrom: 4 },
  { key: 'prizePot', minPlayers: 4, level: 'settling', recommendFrom: 4 },
  {
    key: 'specialistsEnabled',
    minPlayers: 4,
    level: 'some',
    recommendFrom: 4,
    earlyLevel: 'settling',
    earlyRecommendFrom: 17,
  },
  { key: 'wildcardsEnabled', minPlayers: 4, level: 'some', recommendFrom: 4 },
  { key: 'signatureMechanicEnabled', minPlayers: 4, level: 'some', recommendFrom: 6 },
  { key: 'nightChoice', minPlayers: 6, level: 'veteran', recommendFrom: 8 },
  { key: 'blindEliminations', minPlayers: 6, level: 'veteran', recommendFrom: 8 },
  { key: 'neutralEnabled', minPlayers: 10, level: 'veteran', recommendFrom: 10 },
];

const RANK: Record<Experience, number> = { new: 0, settling: 1, some: 2, veteran: 3 };

export function resolveExperience(raw: unknown): Experience {
  return raw === 'new' || raw === 'settling' || raw === 'veteran' ? raw : 'some';
}

/** Every extra off: missions, votes, nights and the danger meter only. */
export function baseGameSetup(): Record<SetupKey, boolean> {
  const out = {} as Record<SetupKey, boolean>;
  for (const r of SETUP_RULES) out[r.key] = false;
  return out;
}

export function recommendSetup(players: number, experience: Experience): Record<SetupKey, boolean> {
  const out = {} as Record<SetupKey, boolean>;
  const rank = RANK[experience];
  for (const r of SETUP_RULES) {
    const withinRange =
      players >= r.minPlayers &&
      (r.maxPlayers === undefined || players <= r.maxPlayers) &&
      (r.recommendMax === undefined || players <= r.recommendMax);
    const meetsNormal = players >= r.recommendFrom && rank >= RANK[r.level];
    const meetsEarly =
      r.earlyLevel !== undefined &&
      r.earlyRecommendFrom !== undefined &&
      players >= r.earlyRecommendFrom &&
      rank >= RANK[r.earlyLevel];
    const belowCap = r.upTo === undefined || rank <= RANK[r.upTo];
    out[r.key] = withinRange && (meetsNormal || meetsEarly) && belowCap;
  }
  return out;
}

/**
 * Called when roles are dealt: extras that don't work at this size are switched off, so every
 * combination a host picks stays playable. Returns config updates (relative keys).
 */
export function enforceSetupLimits(config: any, players: number): Record<string, boolean> {
  const updates: Record<string, boolean> = {};
  for (const r of SETUP_RULES) {
    if (players < r.minPlayers && config?.[r.key] !== false) updates[r.key] = false;
    if (r.maxPlayers !== undefined && players > r.maxPlayers && config?.[r.key] === true) {
      updates[r.key] = false;
    }
  }
  return updates;
}

// ---- Milestone 3: Core Game + 3 Host Presets (Classic / Tactical / Cutthroat) ----

export type GamePreset = 'classic' | 'tactical' | 'cutthroat';
export type MissionRewardMode = 'direct_perks' | 'gold_for_auction';
/** Rules v9: what one point of mission Gold is worth, against the 100 everyone starts with. */
export const MISSION_GOLD_UNIT = 25;
export function missionGold(points: number, config: { rulesVersion?: number } | null | undefined): number {
  return Number(config?.rulesVersion || 1) >= 9 ? points * MISSION_GOLD_UNIT : points;
}
export type ActiveRoleArchetype = 'comparator' | 'inspector' | 'suppressor';

export interface ResolvedGameRules {
  requestedPreset: GamePreset;
  preset: GamePreset;
  playerCount: number;
  singleSquadWatchtower: boolean;
  // Always-on core
  threePhaseLoop: true;
  caseFileLog: true;
  autoSuspectSolver: false;
  firePitFinale: true;
  ghostVotesEnabled: false;
  dyingDeclarations: true;
  ghostDetective: true;
  busyMaxUses: 2;
  // Preset-controlled
  missionRewardMode: MissionRewardMode;
  dailyMissionLead: boolean;
  enabledRoles: ActiveRoleArchetype[];
  lastStandRecruit: boolean;
  blackMarketAuction: boolean;
  blindEliminationsLastTwoDays: boolean;
  neutralWildcard: boolean;
  midGameWildcardEvent: boolean;
}

/**
 * Maps stored preset names to the 3 v8 presets.
 * Legacy `'standard'` / `'hardcore'` aliases remain solely for reading pre-v8 database records;
 * new games always persist `'classic' | 'tactical' | 'cutthroat'`.
 */
export function normalizePreset(raw: unknown): GamePreset {
  if (raw === 'tactical' || raw === 'cutthroat' || raw === 'classic') return raw;
  if (raw === 'hardcore') return 'cutthroat';
  if (raw === 'standard') return 'tactical';
  return 'classic';
}

/**
 * Resolve effective game rules for a preset and player count, enforcing automatic
 * player-count downgrade guardrails:
 * - cutthroat requires >= 8 players (downgrades to tactical at 7p, classic at 4–6p)
 * - tactical requires >= 7 players (downgrades to classic at 4–6p)
 */
export function resolveGameRules(
  requested: GamePreset,
  playerCount: number,
  opts?: { singleSquadWatchtower?: boolean; rulesVersion?: number }
): ResolvedGameRules {
  const n = Math.max(4, Math.min(30, playerCount));
  let effective: GamePreset = requested;
  if (effective === 'cutthroat' && n < 8) {
    effective = n >= 7 ? 'tactical' : 'classic';
  }
  if (effective === 'tactical' && n < 7) {
    effective = 'classic';
  }

  const singleSquadWatchtower =
    (n === 6 || n === 7) && Boolean(opts?.singleSquadWatchtower);

  const core = {
    requestedPreset: requested,
    preset: effective,
    playerCount: n,
    singleSquadWatchtower,
    threePhaseLoop: true as const,
    caseFileLog: true as const,
    autoSuspectSolver: false as const,
    firePitFinale: true as const,
    ghostVotesEnabled: false as const,
    dyingDeclarations: true as const,
    ghostDetective: true as const,
    busyMaxUses: 2 as const,
  };

  if (effective === 'classic') {
    return {
      ...core,
      missionRewardMode: 'direct_perks',
      dailyMissionLead: false,
      enabledRoles: [],
      lastStandRecruit: false,
      blackMarketAuction: false,
      blindEliminationsLastTwoDays: false,
      neutralWildcard: false,
      midGameWildcardEvent: false,
    };
  }

  if (effective === 'tactical') {
    return {
      ...core,
      missionRewardMode: 'direct_perks',
      dailyMissionLead: n >= 8,
      // Rules v10: nobody starts with a Specialist power; games dealt earlier keep theirs
      enabledRoles: [],
      lastStandRecruit: false,
      blackMarketAuction: false,
      blindEliminationsLastTwoDays: false,
      neutralWildcard: false,
      midGameWildcardEvent: false,
    };
  }

  // Rules v11 dropped Gold and the auction. Games dealt earlier keep them (no version = a new game)
  const auction = (opts?.rulesVersion ?? 99) < 11;
  // cutthroat (8–30p) — Rules v8.1 Pure Alliances (no recruitment or third-party wildcard)
  return {
    ...core,
    missionRewardMode: auction ? 'gold_for_auction' : 'direct_perks',
    dailyMissionLead: true,
    // Rules v10: nobody starts with a Specialist power; games dealt earlier keep theirs
      enabledRoles: [],
    lastStandRecruit: false,
    blackMarketAuction: auction,
    blindEliminationsLastTwoDays: true,
    neutralWildcard: false,
    midGameWildcardEvent: true,
  };
}

/**
 * Whether someone who goes out on this day keeps their side secret. From rules v9 that is only
 * the final two days; games dealt earlier keep it for the whole game.
 */
export function blindEliminationsOn(
  config: { blindEliminations?: boolean; rulesVersion?: number; scaling?: { targetDays?: number } } | null | undefined,
  day: number
): boolean {
  if (!config?.blindEliminations) return false;
  if (Number(config.rulesVersion || 1) < 9) return true;
  return day >= Number(config.scaling?.targetDays || 5) - 1;
}
