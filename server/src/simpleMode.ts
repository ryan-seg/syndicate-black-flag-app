// Simple mode: one switch that puts a game back to the core game plus the clue helpers, and puts
// the extras back exactly as they were when it's switched off. A copy lives in
// src/services/simpleMode.ts for the offline demo; tests/simple-mode.test.ts keeps them in step.

/** Extras switched off in Simple mode */
export const SIMPLE_OFF = [
  'moleTasks',
  'prizePot',
  'ghostHaunting',
  'comebacks',
  'tide',
  'highTide',
  'nightChoice',
  'resultsAtDawn',
  'blindEliminations',
  'specialistsEnabled',
  'wildcardsEnabled',
  'signatureMechanicEnabled',
  'gossipEnabled',
  'temptation',
  'handoff',
] as const;

/** Clue helpers switched on in Simple mode */
export const SIMPLE_ON = ['evidenceAids', 'suspicionBoard', 'missionChoices'] as const;

/** Stands in for "not set" in the saved copy (the database can't store undefined) */
const UNSET = 'unset';

/** The config writes (paths under the game) that switch Simple mode on or off. */
export function simpleModeUpdates(config: Record<string, any>, on: boolean): Record<string, any> {
  const up: Record<string, any> = {};
  if (on) {
    // Already on: keep the first saved copy, so switching on twice can't lose the originals
    if (!config.simpleMode || !config.simpleModeSaved) {
      const saved: Record<string, any> = {};
      for (const k of [...SIMPLE_OFF, ...SIMPLE_ON]) saved[k] = config[k] === undefined || config[k] === null ? UNSET : config[k];
      up['config/simpleModeSaved'] = saved;
    }
    for (const k of SIMPLE_OFF) up[`config/${k}`] = false;
    for (const k of SIMPLE_ON) up[`config/${k}`] = true;
    up['config/simpleMode'] = true;
    return up;
  }
  const saved = config.simpleModeSaved as Record<string, any> | undefined;
  if (saved) {
    for (const k of [...SIMPLE_OFF, ...SIMPLE_ON]) {
      if (!(k in saved)) continue;
      up[`config/${k}`] = saved[k] === UNSET ? null : saved[k];
    }
  }
  up['config/simpleModeSaved'] = null;
  up['config/simpleMode'] = false;
  return up;
}
