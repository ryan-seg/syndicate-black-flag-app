// Six balanced variety missions across Camera, Mic, Drawing, Typing, and Tapping:
// - The Macro Crop (reuses Day 0 object photo with tight zoom)
// - The Reversed Tape (reuses Day 0 voice/SFX clip played backwards)
// - The Blind Sketch (fading-ink 15s canvas doodle + Ego Limit chicken)
// - Wavelength (1-word association cluster match + Wildcard pair / Ghost Word)
// - The Blind Stop (stopwatch fades at 2s; honest scoreboard)
// - The Dead Man's Switch (Squad hold-to-charge vault vs hidden Overload Point)
// Pure module: no Firebase imports, shared by server/ and src/.

export interface MacroCropCard {
  promptId: string;
  prompt: string;
  imageDataUrl: string;
  /** Percentage origin (25..75) for the zoomed crop window. */
  cropX: number;
  cropY: number;
  /** True when imageDataUrl is already pixel-cropped (no uncropped pixels sent to clients). */
  preCropped?: boolean;
  nominees: string[];
}

export interface ReversedTapeCard {
  promptId: string;
  prompt: string;
  audioDataUrl: string;
  mimeType: string;
  /** True when audioDataUrl is already reversed (no forward clip sent to clients). */
  preReversed?: boolean;
  nominees: string[];
}

export interface BlindSketchPublic {
  prompt: string;
}

export interface WavelengthPublic {
  trigger: string;
}

export interface MediaRevealPhoto {
  imageDataUrl: string;
  caption: string;
}

export interface MediaRevealAudio {
  audioDataUrl: string;
  mimeType: string;
  caption: string;
}

export const BLIND_SKETCH_PROMPTS: string[] = [
  'A giraffe on a skateboard',
  'A teapot pouring tea',
  'A pirate cat wearing an eyepatch',
  'A bicycle with square wheels',
  'A frog holding an umbrella',
  'A ghost eating spaghetti',
  'A lighthouse in a storm',
  'A penguin wearing a bow tie',
  'A dragon roasting a marshmallow',
  'An octopus juggling balls',
  'A snail racing a rocket',
  'A wizard riding a scooter',
  'A cactus wearing sunglasses',
  'A whale floating with balloons',
  'A crab waving a flag',
  'A cow jumping over the moon',
];

export const WAVELENGTH_PROMPTS: string[] = [
  'Midnight',
  'Holiday',
  'Sunday',
  'Breakfast',
  'Cinema',
  'Beach',
  'Kitchen',
  'Winter',
  'Birthday',
  'Rainy',
  'Coffee',
  'Airport',
  'Garden',
  'Music',
  'Storm',
  'Forest',
  'Market',
  'Island',
  'Castle',
  'Bakery',
  'Mountain',
  'Circus',
  'Train',
  'Summer',
];

function hashStr(s: string): number {
  let h = 0;
  for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return h;
}

export function blindSketchPrompt(gameId: string, day: number): string {
  const seed = hashStr(`${gameId}:${day}:blind_sketch`);
  return BLIND_SKETCH_PROMPTS[seed % BLIND_SKETCH_PROMPTS.length];
}

export function wavelengthPrompt(gameId: string, day: number): string {
  const seed = hashStr(`${gameId}:${day}:wavelength`);
  return WAVELENGTH_PROMPTS[seed % WAVELENGTH_PROMPTS.length];
}

export function blindSketchLimit(livingCount: number): number {
  if (livingCount >= 7 && livingCount <= 9) return 2;
  return Math.max(1, Math.floor(0.25 * livingCount));
}

const KEEPS_FINAL_S = /(ss|us|is|as)$/;
const PLURAL_AS = new Set(['pizzas', 'pyjamas', 'pajamas', 'sofas', 'cameras', 'pandas', 'umbrellas', 'bananas']);
const IE_WORDS = new Set(['cookies', 'movies', 'pies', 'ties', 'zombies', 'selfies', 'hoodies', 'smoothies', 'brownies']);

/** One lowercase word, accents removed and plurals folded, so near-identical answers match. */
export function normalizeWavelengthWord(raw: string): string {
  const cleaned = String(raw ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim();
  const word = (cleaned.split(/\s+/)[0] || '').slice(0, 24);
  if (word.length < 4 || !word.endsWith('s')) return word;
  if (word.endsWith('ies') && !IE_WORDS.has(word)) return `${word.slice(0, -3)}y`;
  if (/(ch|sh|x|ss|zz)es$/.test(word) || word === 'buses') return word.slice(0, -2);
  if (KEEPS_FINAL_S.test(word) && !PLURAL_AS.has(word)) return word;
  return word.slice(0, -1);
}

export function parseWavelengthChoice(
  choice: unknown
): { mode: 'sync' | 'wildcard' | 'ghost'; word: string } | null {
  const raw = String(choice ?? '');
  const idx = raw.indexOf(':');
  if (idx <= 0) return null;
  const mode = raw.slice(0, idx);
  if (mode !== 'sync' && mode !== 'wildcard' && mode !== 'ghost') return null;
  const word = normalizeWavelengthWord(raw.slice(idx + 1));
  if (!word) return null;
  return { mode, word };
}

export function wavelengthTarget(livingCount: number): number {
  return Math.max(2, Math.ceil(0.45 * livingCount));
}

export const BLIND_STOP_TARGET_MS = 5000;
export const BLIND_STOP_WINDOW_MS = 750;
export const BLIND_STOP_BULLSEYE_MS = 300;

export function parseBlindStopChoice(
  choice: unknown
): { mode: 'std' | 'bullseye'; ms: number } | null {
  const raw = String(choice ?? '');
  const idx = raw.indexOf(':');
  if (idx <= 0) return null;
  const mode = raw.slice(0, idx);
  if (mode !== 'std' && mode !== 'bullseye') return null;
  const num = Number(raw.slice(idx + 1));
  if (!Number.isFinite(num)) return null;
  const ms = Math.max(0, Math.min(15_000, Math.round(num)));
  return { mode, ms };
}

export function blindStopTarget(livingCount: number): number {
  return Math.max(2, Math.ceil(0.6 * livingCount));
}

export const DEAD_MANS_MAX_POINTS = 8;

export function deadMansTarget(squadSize: number): number {
  // Everyone releasing safely at 4 passes; with one saboteur, the others have to push to 5
  return Math.max(4, Math.round(3.4 * squadSize));
}

export function parseDeadMansChoice(
  choice: unknown
): { kind: 'bank'; pts: number } | { kind: 'bust' } | { kind: 'short_circuit' } | null {
  const raw = String(choice ?? '');
  if (raw === 'bust') return { kind: 'bust' };
  if (raw === 'short_circuit') return { kind: 'short_circuit' };
  if (raw.startsWith('bank:')) {
    const pts = Math.round(Number(raw.slice(5)));
    if (!Number.isFinite(pts)) return null;
    return { kind: 'bank', pts: Math.max(0, Math.min(DEAD_MANS_MAX_POINTS, pts)) };
  }
  return null;
}

export const ONE_SHOT_MISSIONS = new Set<string>(['dead_mans_switch', 'blind_stop']);
export const DEAD_MANS_MIN_HOLD_MS = 450;
export const DEAD_MANS_AUTO_RELEASE_CHARGE = 9;
/** 4 points is always safe. Each point above that is a bigger gamble. */
export const DEAD_MANS_OVERLOAD_VALUES = [5, 6, 7, 8, 9] as const;

export function rollDeadMansOverload(rng: () => number = Math.random): number {
  return DEAD_MANS_OVERLOAD_VALUES[Math.floor(rng() * DEAD_MANS_OVERLOAD_VALUES.length)];
}

export const BLIND_STOP_TARGETS_MS = [4500, 5000, 5500, 6000, 6500, 7000] as const;
export const BLIND_STOP_ARM_DELAY_MS = 400;
/** How much later than the tap a stop may reach the server: a slow phone connection isn't a miss. */
export const BLIND_STOP_LATENCY_TOLERANCE_MS = 5000;
export const BLIND_STOP_MAX_MS = 15_000;

export function rollBlindStopTargetMs(rng: () => number = Math.random): number {
  return BLIND_STOP_TARGETS_MS[Math.floor(rng() * BLIND_STOP_TARGETS_MS.length)];
}

export interface BlindStopRun {
  startedAt: number;
  targetMs: number;
  delayMs: number;
  restarted?: boolean;
}

/**
 * Starting again (after a reload, or a reply that never arrived) carries on the same clock. If that
 * clock ran out with nothing sent, the player gets one fresh start.
 */
export function nextBlindStopRun(cur: BlindStopRun | null | undefined, fresh: BlindStopRun, now: number): BlindStopRun {
  if (!cur) return fresh;
  if (!cur.restarted && now - cur.startedAt > BLIND_STOP_MAX_MS) {
    return { ...fresh, targetMs: cur.targetMs, restarted: true };
  }
  return cur;
}

export function resolveDeadMansCommit(input: {
  rawCharge: number;
  overloadAt: number;
  shortCircuit: boolean;
  isHidden: boolean;
}): { choice: string; outcome: 'bank' | 'bust' | 'short_circuit'; pts: number } {
  if (input.shortCircuit && input.isHidden) {
    return { choice: 'short_circuit', outcome: 'short_circuit', pts: 0 };
  }
  const raw = Number.isFinite(input.rawCharge) ? Math.max(0, Math.min(10, input.rawCharge)) : 0;
  if (raw >= input.overloadAt) {
    return { choice: 'bust', outcome: 'bust', pts: 0 };
  }
  const pts = Math.max(1, Math.min(DEAD_MANS_MAX_POINTS, Math.floor(raw)));
  return { choice: `bank:${pts}`, outcome: 'bank', pts };
}

export function resolveBlindStopCommit(input: {
  mode: string;
  clientMs: number;
  serverStartedAt: number;
  nowMs: number;
  targetMs: number;
}): { choice: string; finalMs: number; targetMs: number; hit: boolean } {
  const normMode: 'std' | 'bullseye' = input.mode === 'bullseye' ? 'bullseye' : 'std';
  const lateBy = input.nowMs - input.serverStartedAt - input.clientMs;
  const serverElapsed = Math.max(0, Math.min(15_000, Math.round(input.nowMs - input.serverStartedAt)));
  const clampedClient = Number.isFinite(input.clientMs)
    ? Math.max(0, Math.min(15_000, Math.round(input.clientMs)))
    : serverElapsed;
  const finalMs =
    lateBy >= -400 && lateBy <= BLIND_STOP_LATENCY_TOLERANCE_MS
      ? clampedClient
      : serverElapsed;
  const limit = normMode === 'bullseye' ? BLIND_STOP_BULLSEYE_MS : BLIND_STOP_WINDOW_MS;
  const hit = Math.abs(finalMs - input.targetMs) <= limit;
  return { choice: `${normMode}:${finalMs}`, finalMs, targetMs: input.targetMs, hit };
}
