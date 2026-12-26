// Six balanced variety missions across Camera, Mic, Drawing, Typing, and Tapping:
// - The Macro Crop (reuses Day 0 object photo with tight zoom)
// - The Reversed Tape (reuses Day 0 voice/SFX clip played backwards)
// - The Blind Sketch (fading-ink 15s canvas doodle + Ego Limit chicken)
// - Wavelength (1-word association cluster match + Wildcard pair / Ghost Word)
// - The Blind 5-Second Stop (stopwatch fades at 2s; honest scoreboard)
// - The Dead Man's Switch (Squad hold-to-charge vault vs hidden Overload Point)
// Pure module: no Firebase imports, shared by server/ and src/.

export interface MacroCropCard {
  promptId: string;
  prompt: string;
  imageDataUrl: string;
  /** Percentage origin (25..75) for the zoomed crop window. */
  cropX: number;
  cropY: number;
  nominees: string[];
}

export interface ReversedTapeCard {
  promptId: string;
  prompt: string;
  audioDataUrl: string;
  mimeType: string;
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

export function normalizeWavelengthWord(raw: string): string {
  const cleaned = String(raw ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim();
  const first = cleaned.split(/\s+/)[0] || '';
  const capped = first.slice(0, 24);
  if (capped.length >= 4 && capped.endsWith('s') && !capped.endsWith('ss')) {
    return capped.slice(0, -1);
  }
  return capped;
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
  return Math.max(2, Math.ceil(0.55 * livingCount));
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
  return 4 * Math.max(1, squadSize);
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
