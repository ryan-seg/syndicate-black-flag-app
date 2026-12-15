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
