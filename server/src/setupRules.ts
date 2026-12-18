// Game setup: the base game plus optional extras, with recommendations by group size and
// experience. Pure (no Firebase), shared in spirit with src/config/gameSetup.ts; a test keeps the
// two tables in step.

export type Experience = 'new' | 'settling' | 'some' | 'veteran';

export type SetupKey =
  | 'progressiveUnlocks'
  | 'missionSquad'
  | 'dyingDeclarationsEnabled'
  | 'firePitFinale'
  | 'ghostHaunting'
  | 'prizePot'
  | 'comebacks'
  | 'evidenceAids'
  | 'wildcardsEnabled'
  | 'specialistsEnabled'
  | 'signatureMechanicEnabled'
  | 'gossipEnabled'
  | 'moleTasks'
  | 'nightChoice'
  | 'blindEliminations'
  | 'neutralEnabled'
  | 'handoff'
  | 'temptation';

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
  { key: 'evidenceAids', minPlayers: 4, level: 'new', recommendFrom: 4, upTo: 'settling' },
  { key: 'firePitFinale', minPlayers: 4, level: 'settling', recommendFrom: 4 },
  { key: 'prizePot', minPlayers: 4, level: 'settling', recommendFrom: 4 },
  { key: 'comebacks', minPlayers: 4, level: 'settling', recommendFrom: 4 },
  { key: 'ghostHaunting', minPlayers: 4, level: 'settling', recommendFrom: 6 },
  { key: 'gossipEnabled', minPlayers: 6, level: 'settling', recommendFrom: 6 },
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
  { key: 'moleTasks', minPlayers: 5, level: 'some', recommendFrom: 6 },
  { key: 'handoff', minPlayers: 4, level: 'some', recommendFrom: 5 },
  { key: 'nightChoice', minPlayers: 6, level: 'veteran', recommendFrom: 8 },
  { key: 'blindEliminations', minPlayers: 6, level: 'veteran', recommendFrom: 8 },
  { key: 'neutralEnabled', minPlayers: 10, level: 'veteran', recommendFrom: 10 },
  { key: 'temptation', minPlayers: 5, level: 'veteran', recommendFrom: 6 },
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
  opts?: { singleSquadWatchtower?: boolean }
): ResolvedGameRules {
  const n = Math.max(4, Math.min(30, playerCount));
  let effective: GamePreset = requested;
  if (effective === 'cutthroat' && n < 8) {
    effective = n >= 7 ? 'tactical' : 'classic';
  }
  if (effective === 'tactical' && n < 7) {
    effective = 'classic';
  }

  const singleSquadWatchtower = Boolean(opts?.singleSquadWatchtower) && n >= 6 && n <= 7;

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
      enabledRoles: ['comparator', 'inspector', 'suppressor'],
      lastStandRecruit: n >= 8,
      blackMarketAuction: false,
      blindEliminationsLastTwoDays: false,
      neutralWildcard: false,
      midGameWildcardEvent: false,
    };
  }

  // cutthroat (8–30p)
  return {
    ...core,
    missionRewardMode: 'gold_for_auction',
    dailyMissionLead: true,
    enabledRoles: ['comparator', 'inspector', 'suppressor'],
    lastStandRecruit: true,
    blackMarketAuction: true,
    blindEliminationsLastTwoDays: true,
    neutralWildcard: n >= 10,
    midGameWildcardEvent: true,
  };
}
