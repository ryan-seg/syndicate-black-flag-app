// Split Clues: everyone still in gets one piece of the answer to one question ("where was it?"),
// so nobody can solve it alone. The group has to compare pieces in WhatsApp, and Traitors, who can
// see the whole answer, can lie about theirs. Pure module: used by the engine, the app and bots.

export const SPLIT_CLUES_MIN = 4;
export const SPLIT_CLUES_MAX = 12;
/** Share of the answers locked in that must be right. */
export const SPLIT_CLUES_THRESHOLD = 0.6;

export interface SplitClueKind {
  id: 'where' | 'when' | 'what';
  label: string;
  options: Array<{ id: string; label: string; text: string }>;
}

const KINDS: SplitClueKind[] = [
  {
    id: 'where',
    label: 'Where',
    options: [
      { id: 'cellar', label: 'Cellar', text: 'it happened in the cellar' },
      { id: 'docks', label: 'Docks', text: 'it happened at the docks' },
      { id: 'tower', label: 'Tower', text: 'it happened in the tower' },
    ],
  },
  {
    id: 'when',
    label: 'When',
    options: [
      { id: 'dusk', label: 'Dusk', text: 'it happened at dusk' },
      { id: 'midnight', label: 'Midnight', text: 'it happened at midnight' },
      { id: 'dawn', label: 'Dawn', text: 'it happened at dawn' },
    ],
  },
  {
    id: 'what',
    label: 'What was taken',
    options: [
      { id: 'letters', label: 'Letters', text: 'the letters were taken' },
      { id: 'keys', label: 'Keys', text: 'the keys were taken' },
      { id: 'jewels', label: 'Jewels', text: 'the jewels were taken' },
    ],
  },
];

/** What a player is told privately. `answer` and `sameKind` are only ever given to Traitors. */
export interface SplitClueSecret {
  day: number;
  kind: SplitClueKind['id'];
  value: string;
  answer?: string;
  sameKind?: number;
}

/** Two questions up to 8 players, three from 9. */
export function splitClueKinds(players: number): SplitClueKind[] {
  return KINDS.slice(0, players >= 9 ? 3 : 2);
}

/** A kind of clue needs three holders before one of them may be wrong, so the room can outvote it. */
export function mayHaveBadTip(players: number): boolean {
  return Math.ceil(players / splitClueKinds(players).length) >= 3;
}

export function splitCluesNeeded(answered: number): number {
  return Math.max(2, Math.ceil(SPLIT_CLUES_THRESHOLD * answered - 1e-9));
}

/** "cellar_midnight" → "Cellar, Midnight"; null when it isn't a complete answer. */
export function splitAnswerLabel(answer: unknown, players: number): string | null {
  const parts = String(answer ?? '').split('_');
  const kinds = splitClueKinds(players);
  if (parts.length !== kinds.length) return null;
  const labels = kinds.map((k, i) => k.options.find((o) => o.id === parts[i])?.label);
  return labels.every(Boolean) ? labels.join(', ') : null;
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Deals the pieces. Who gets which, and who gets the wrong one, never depends on anyone's side. */
export function dealSplitClues(
  uids: string[],
  factions: Record<string, string>,
  day: number,
  random: () => number = Math.random
): { answer: string; clues: Record<string, SplitClueSecret> } {
  const kinds = splitClueKinds(uids.length);
  const pick = <T>(items: T[]): T => items[Math.floor(random() * items.length)];
  const truth = kinds.map((k) => pick(k.options).id);
  const answer = truth.join('_');
  // Which question gets the spare holders is random too
  const slots = shuffled(kinds.map((_, i) => i), random);
  const holders: string[][] = kinds.map(() => []);
  shuffled(uids, random).forEach((u, i) => holders[slots[i % slots.length]].push(u));

  const clues: Record<string, SplitClueSecret> = {};
  holders.forEach((group, i) => {
    for (const u of group) {
      clues[u] = {
        day,
        kind: kinds[i].id,
        value: truth[i],
        ...(factions[u] === 'HIDDEN' ? { answer, sameKind: group.length - 1 } : {}),
      };
    }
  });
  if (mayHaveBadTip(uids.length) && random() < 0.5) {
    const i = pick(holders.map((g, idx) => (g.length >= 3 ? idx : -1)).filter((idx) => idx >= 0));
    clues[pick(holders[i])].value = pick(kinds[i].options.filter((o) => o.id !== truth[i])).id;
  }
  return { answer, clues };
}
