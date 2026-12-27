// Inventive media & sketch missions:
// - The Evidence Locker (optional Day 0 object photo guess)
// - The Wiretap (optional Day 0 2-second pitch-shifted voice/SFX clip guess)
// - The Fake Artist (15-second HTML5 canvas finger doodle, zero camera/mic required)
// Pure module: no Firebase imports, shared by server/ and src/.

export const FAKE_ARTIST_MIN = 4;

export interface EvidencePhotoIntake {
  promptId: string;
  prompt: string;
  imageDataUrl: string;
  /** Pre-baked tight square crop used by Macro Crop so full photo never hits public/. */
  macroCropDataUrl?: string | null;
}

export interface VoiceClipIntake {
  promptId: string;
  prompt: string;
  audioDataUrl: string;
  mimeType: string;
  /** Pre-baked reversed mono WAV clip for Reversed Tape. */
  reversedAudioDataUrl?: string | null;
  /** Pre-baked pitch-shifted mono WAV clip for The Wiretap. */
  pitchedAudioDataUrl?: string | null;
}

export interface EvidenceLockerCard {
  promptId: string;
  prompt: string;
  imageDataUrl: string;
  nominees: string[];
}

export interface WiretapCard {
  promptId: string;
  prompt: string;
  audioDataUrl: string;
  mimeType: string;
  pitchRate: number;
  /** True when audioDataUrl is already pitch-shifted. */
  prePitched?: boolean;
  nominees: string[];
}

export interface FakeArtistPublic {
  category: string;
  /** Who has locked in a drawing. The drawings stay private until you've locked in your own. */
  drawn?: Record<string, boolean>;
}

export interface FakeArtistCard {
  day: number;
  category: string;
  word: string | null;
  candidates: string[] | null;
}

export interface SketchEntry {
  uid: string;
  name: string;
  dataUrl: string;
}

export const EVIDENCE_PHOTO_PROMPTS: Array<{ id: string; prompt: string }> = [
  { id: 'photo_mug', prompt: 'Your go-to mug or glass right now' },
  { id: 'photo_desk', prompt: 'The most interesting object within arm’s reach' },
  { id: 'photo_keys', prompt: 'Something that lives on your keychain or by your door' },
  { id: 'photo_fridge', prompt: 'One random item from your fridge or cupboard' },
  { id: 'photo_window', prompt: 'A close-up of the view through the nearest window' },
  { id: 'photo_shoes', prompt: 'The pair of shoes you wore most recently' },
  { id: 'photo_book', prompt: 'The corner of a book, magazine, or box nearby' },
  { id: 'photo_snack', prompt: 'Your closest snack or drink' },
  { id: 'photo_lamp', prompt: 'A lamp, switch, or ceiling texture in this room' },
  { id: 'photo_plant', prompt: 'Something green or growing near you' },
  { id: 'photo_texture', prompt: 'A zoomed-in texture from a blanket, sofa, or rug' },
  { id: 'photo_pen', prompt: 'Your favourite pen, tool, or gadget on hand' },
];

export const WIRETAP_PROMPTS: Array<{ id: string; prompt: string; kind: 'line' | 'sfx' }> = [
  { id: 'sfx_door', prompt: 'Make the sound of a slow, creaking door', kind: 'sfx' },
  { id: 'sfx_gasp', prompt: 'Do your most dramatic soap-opera gasp', kind: 'sfx' },
  { id: 'sfx_owl', prompt: 'Do your best midnight owl hoot', kind: 'sfx' },
  { id: 'sfx_car', prompt: 'Make a getaway car tyre screech', kind: 'sfx' },
  { id: 'sfx_faint', prompt: 'Sound like someone dramatically fainting', kind: 'sfx' },
  { id: 'sfx_sneak', prompt: 'Make cartoon tiptoeing footsteps', kind: 'sfx' },
  { id: 'line_not_me', prompt: 'Say: “Honestly, it wasn’t me.”', kind: 'line' },
  { id: 'line_vault', prompt: 'Whisper: “Check the vault.”', kind: 'line' },
  { id: 'line_alibi', prompt: 'Say dramatically: “My alibi is airtight.”', kind: 'line' },
  { id: 'line_tea', prompt: 'Say calmly: “I was just making tea.”', kind: 'line' },
  { id: 'line_trust', prompt: 'Say suspiciously: “You can trust me.”', kind: 'line' },
  { id: 'line_late', prompt: 'Say: “I didn’t see a thing.”', kind: 'line' },
];

export const FAKE_ARTIST_PACKS: Array<{ category: string; words: [string, string, string, string] }> = [
  { category: 'Transport', words: ['Pirate Ship', 'Submarine', 'Bicycle', 'Helicopter'] },
  { category: 'Kitchen', words: ['Teapot', 'Toaster', 'Rolling Pin', 'Frying Pan'] },
  { category: 'Animal', words: ['Octopus', 'Flamingo', 'Snail', 'Kangaroo'] },
  { category: 'Food', words: ['Pizza Slice', 'Ice Cream Cone', 'Pineapple', 'Fried Egg'] },
  { category: 'Weather & Sky', words: ['Tornado', 'Rainbow', 'Lightning Bolt', 'Crescent Moon'] },
  { category: 'Building', words: ['Lighthouse', 'Castle', 'Igloo', 'Windmill'] },
  { category: 'Music', words: ['Guitar', 'Drum Kit', 'Trumpet', 'Vinyl Record'] },
  { category: 'Clothing', words: ['Top Hat', 'Sunglasses', 'Wellington Boot', 'Bow Tie'] },
  { category: 'Outdoor', words: ['Campfire', 'Tent', 'Cactus', 'Palm Tree'] },
  { category: 'Tool', words: ['Hammer', 'Scissors', 'Padlock', 'Telescope'] },
  { category: 'Sport', words: ['Tennis Racket', 'Bowling Pin', 'Dartboard', 'Football Goal'] },
  { category: 'Spooky', words: ['Ghost', 'Spiderweb', 'Bat', 'Skeleton Key'] },
  { category: 'Desk', words: ['Paperclip', 'Hourglass', 'Desk Lamp', 'Envelope'] },
  { category: 'Sea', words: ['Anchor', 'Jellyfish', 'Shark Fin', 'Message Bottle'] },
  { category: 'Space', words: ['Rocket', 'Saturn', 'UFO', 'Astronaut Helmet'] },
  { category: 'Party', words: ['Birthday Cake', 'Balloons', 'Crown', 'Disco Ball'] },
];

export const SKETCH_MAX_LEN = 60_000;

/** A drawing as it is stored: '' means the player skipped. Null if it isn't a usable image. */
export function readSketch(raw: unknown): string | null {
  if (raw === '') return '';
  const s = typeof raw === 'string' ? raw : '';
  return /^data:image\/(png|jpeg);base64,/.test(s) && s.length < SKETCH_MAX_LEN ? s : null;
}

/** Everyone's drawings, for a player who has locked in their own. Anyone else gets nothing. */
export function sketchGallery(
  stored: Record<string, string> | null | undefined,
  viewerUid: string,
  members: string[],
  names: Record<string, string>
): { locked: boolean; sketches: SketchEntry[] } {
  if (typeof stored?.[viewerUid] !== 'string') return { locked: false, sketches: [] };
  return {
    locked: true,
    sketches: members
      .filter((u) => stored[u])
      .map((u) => ({ uid: u, name: names[u] || 'Player', dataUrl: stored[u] })),
  };
}

function pickFrom<T>(items: T[], rng: () => number): T {
  return items[Math.floor(rng() * items.length)];
}

function shuffleWith<T>(items: T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function pickEvidencePhotoPrompt(excludeId?: string): { id: string; prompt: string } {
  const pool = excludeId
    ? EVIDENCE_PHOTO_PROMPTS.filter((p) => p.id !== excludeId)
    : EVIDENCE_PHOTO_PROMPTS;
  const src = pool.length > 0 ? pool : EVIDENCE_PHOTO_PROMPTS;
  return pickFrom(src, Math.random);
}

export function pickWiretapPrompt(
  excludeId?: string
): { id: string; prompt: string; kind: 'line' | 'sfx' } {
  const pool = excludeId ? WIRETAP_PROMPTS.filter((p) => p.id !== excludeId) : WIRETAP_PROMPTS;
  const src = pool.length > 0 ? pool : WIRETAP_PROMPTS;
  return pickFrom(src, Math.random);
}

/** Picks an optional Day 0 object photo from a living player, never one already used. */
export function pickEvidencePhotoCard(
  intakeSubs: Record<string, any> | undefined,
  livingUids: string[],
  usedAuthors: string[] = [],
  rng: () => number = Math.random
): {
  authorUid: string;
  promptId: string;
  prompt: string;
  imageDataUrl: string;
  macroCropDataUrl?: string | null;
} | null {
  if (!intakeSubs) return null;
  const used = new Set(usedAuthors);
  const all: Array<{
    authorUid: string;
    promptId: string;
    prompt: string;
    imageDataUrl: string;
    macroCropDataUrl?: string | null;
  }> = [];
  for (const uid of livingUids) {
    const photo = intakeSubs[uid]?.evidencePhoto;
    const url = typeof photo?.imageDataUrl === 'string' ? photo.imageDataUrl : '';
    if (!url.startsWith('data:image/') || url.length >= 220_000) continue;
    const rawCrop = typeof photo?.macroCropDataUrl === 'string' ? photo.macroCropDataUrl : '';
    const macroCropDataUrl =
      rawCrop.startsWith('data:image/') && rawCrop.length < 120_000 ? rawCrop : null;
    all.push({
      authorUid: uid,
      promptId: String(photo?.promptId || 'photo_custom').slice(0, 60),
      prompt: String(photo?.prompt || 'Mystery object photo').slice(0, 200),
      imageDataUrl: url,
      ...(macroCropDataUrl ? { macroCropDataUrl } : {}),
    });
  }
  if (all.length === 0) return null;
  const fresh = all.filter((c) => !used.has(c.authorUid));
  // Never one shown before: its owner has already been named
  return fresh.length > 0 ? pickFrom(fresh, rng) : null;
}

/** Picks an optional Day 0 voice/SFX clip from a living player, never one already used. */
export function pickWiretapCard(
  intakeSubs: Record<string, any> | undefined,
  livingUids: string[],
  usedAuthors: string[] = [],
  rng: () => number = Math.random
): {
  authorUid: string;
  promptId: string;
  prompt: string;
  audioDataUrl: string;
  mimeType: string;
  pitchRate: number;
  reversedAudioDataUrl?: string | null;
  pitchedAudioDataUrl?: string | null;
} | null {
  if (!intakeSubs) return null;
  const used = new Set(usedAuthors);
  const all: Array<{
    authorUid: string;
    promptId: string;
    prompt: string;
    audioDataUrl: string;
    mimeType: string;
    reversedAudioDataUrl?: string | null;
    pitchedAudioDataUrl?: string | null;
  }> = [];
  for (const uid of livingUids) {
    const clip = intakeSubs[uid]?.voiceClip;
    const url = typeof clip?.audioDataUrl === 'string' ? clip.audioDataUrl : '';
    if (!url.startsWith('data:audio/') || url.length >= 220_000) continue;
    const rawRev = typeof clip?.reversedAudioDataUrl === 'string' ? clip.reversedAudioDataUrl : '';
    const reversedAudioDataUrl =
      rawRev.startsWith('data:audio/') && rawRev.length < 160_000 ? rawRev : null;
    const rawPitch = typeof clip?.pitchedAudioDataUrl === 'string' ? clip.pitchedAudioDataUrl : '';
    const pitchedAudioDataUrl =
      rawPitch.startsWith('data:audio/') && rawPitch.length < 160_000 ? rawPitch : null;
    all.push({
      authorUid: uid,
      promptId: String(clip?.promptId || 'wiretap_custom').slice(0, 60),
      prompt: String(clip?.prompt || '2-second mystery sound clip').slice(0, 200),
      audioDataUrl: url,
      mimeType: String(clip?.mimeType || 'audio/webm').slice(0, 80),
      ...(reversedAudioDataUrl ? { reversedAudioDataUrl } : {}),
      ...(pitchedAudioDataUrl ? { pitchedAudioDataUrl } : {}),
    });
  }
  if (all.length === 0) return null;
  const fresh = all.filter((c) => !used.has(c.authorUid));
  if (fresh.length === 0) return null;
  const picked = pickFrom(fresh, rng);
  const pitchRate = rng() < 0.5 ? 0.82 : 1.22;
  return { ...picked, pitchRate };
}

/** Deals The Fake Artist randomly via rng: Loyal see the exact word; Hidden see 4 candidates. */
export function dealFakeArtist(
  memberUids: string[],
  factions: Record<string, 'LOYAL' | 'HIDDEN' | 'NEUTRAL'>,
  _gameId: string,
  day: number,
  rng: () => number = Math.random
): {
  category: string;
  secretWord: string;
  cardsByUid: Record<string, FakeArtistCard>;
} {
  const pack = pickFrom(FAKE_ARTIST_PACKS, rng);
  const secretWord = pickFrom(pack.words, rng);
  const shuffledCandidates = shuffleWith([...pack.words], rng);
  const cardsByUid: Record<string, FakeArtistCard> = {};
  for (const uid of memberUids) {
    if (factions[uid] === 'HIDDEN') {
      cardsByUid[uid] = {
        day,
        category: pack.category,
        word: null,
        candidates: shuffledCandidates,
      };
    } else {
      cardsByUid[uid] = {
        day,
        category: pack.category,
        word: secretWord,
        candidates: null,
      };
    }
  }
  return { category: pack.category, secretWord, cardsByUid };
}
