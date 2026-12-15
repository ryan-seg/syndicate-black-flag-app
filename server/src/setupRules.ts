// Game setup: the base game plus optional extras, with recommendations by group size and
// experience. Pure (no Firebase), shared in spirit with src/config/gameSetup.ts; a test keeps the
// two tables in step.

export type Experience = 'new' | 'some' | 'veteran';

export type SetupKey =
  | 'progressiveUnlocks'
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
  /** Least experience at which it is recommended ('new' = everyone). */
  level: Experience;
  /** Recommended only from this many players. */
  recommendFrom: number;
  /** Recommended only up to this experience (evidence helpers are a learner aid). */
  upTo?: Experience;
}

export const SETUP_RULES: SetupRule[] = [
  { key: 'progressiveUnlocks', minPlayers: 4, level: 'new', recommendFrom: 4, upTo: 'some' },
  { key: 'dyingDeclarationsEnabled', minPlayers: 4, level: 'new', recommendFrom: 4 },
  { key: 'firePitFinale', minPlayers: 4, level: 'new', recommendFrom: 4 },
  { key: 'prizePot', minPlayers: 4, level: 'new', recommendFrom: 4 },
  { key: 'comebacks', minPlayers: 4, level: 'new', recommendFrom: 4 },
  { key: 'ghostHaunting', minPlayers: 4, level: 'new', recommendFrom: 6 },
  { key: 'evidenceAids', minPlayers: 4, level: 'new', recommendFrom: 4, upTo: 'new' },
  { key: 'wildcardsEnabled', minPlayers: 4, level: 'some', recommendFrom: 4 },
  { key: 'specialistsEnabled', minPlayers: 4, level: 'some', recommendFrom: 4 },
  { key: 'signatureMechanicEnabled', minPlayers: 4, level: 'some', recommendFrom: 6 },
  { key: 'gossipEnabled', minPlayers: 6, level: 'some', recommendFrom: 6 },
  { key: 'moleTasks', minPlayers: 5, level: 'some', recommendFrom: 6 },
  { key: 'nightChoice', minPlayers: 6, level: 'veteran', recommendFrom: 8 },
  { key: 'blindEliminations', minPlayers: 6, level: 'veteran', recommendFrom: 8 },
  { key: 'neutralEnabled', minPlayers: 10, level: 'veteran', recommendFrom: 10 },
  { key: 'handoff', minPlayers: 4, level: 'veteran', recommendFrom: 5 },
  { key: 'temptation', minPlayers: 5, level: 'veteran', recommendFrom: 6 },
];

const RANK: Record<Experience, number> = { new: 0, some: 1, veteran: 2 };

export function resolveExperience(raw: unknown): Experience {
  return raw === 'new' || raw === 'veteran' ? raw : 'some';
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
    out[r.key] =
      players >= r.minPlayers &&
      players >= r.recommendFrom &&
      rank >= RANK[r.level] &&
      (r.upTo === undefined || rank <= RANK[r.upTo]);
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
  }
  return updates;
}
