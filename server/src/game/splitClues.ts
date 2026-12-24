// Split Clues: everyone still in gets one piece of the answer to a shared mystery,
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

export interface SplitCluePack {
  id: string;
  theme?: 'traitors' | 'mafia' | 'pirates';
  title: string;
  kinds: [SplitClueKind, SplitClueKind, SplitClueKind];
}

// Legacy/default pack — kept verbatim so any game dealt before themed packs keeps decoding identically.
export const DEFAULT_SPLIT_PACK: SplitCluePack = {
  id: 'classic',
  title: 'The Incident',
  kinds: [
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
  ],
};

export const SPLIT_CLUE_PACKS: SplitCluePack[] = [
  DEFAULT_SPLIT_PACK,
  // The Castle (traitors)
  {
    id: 'castle_vault',
    theme: 'traitors',
    title: 'The Missing Heirloom',
    kinds: [
      {
        id: 'where',
        label: 'Where',
        options: [
          { id: 'chapel', label: 'Chapel', text: 'it happened in the chapel' },
          { id: 'library', label: 'Library', text: 'it happened in the library' },
          { id: 'turret', label: 'Turret', text: 'it happened in the turret' },
        ],
      },
      {
        id: 'when',
        label: 'When',
        options: [
          { id: 'supper', label: 'Supper', text: 'it happened during supper' },
          { id: 'midnight', label: 'Midnight', text: 'it happened at midnight' },
          { id: 'sunrise', label: 'Sunrise', text: 'it happened at sunrise' },
        ],
      },
      {
        id: 'what',
        label: 'What was taken',
        options: [
          { id: 'signet', label: 'Signet', text: 'the signet ring was taken' },
          { id: 'deed', label: 'Deed', text: 'the castle deed was taken' },
          { id: 'goblet', label: 'Goblet', text: 'the gold goblet was taken' },
        ],
      },
    ],
  },
  {
    id: 'castle_feast',
    theme: 'traitors',
    title: 'The Banquet Plot',
    kinds: [
      {
        id: 'where',
        label: 'Who was blamed',
        options: [
          { id: 'butler', label: 'Butler', text: 'the butler was blamed' },
          { id: 'guard', label: 'Guard', text: 'the guard was blamed' },
          { id: 'cook', label: 'Cook', text: 'the cook was blamed' },
        ],
      },
      {
        id: 'when',
        label: 'How',
        options: [
          { id: 'poison', label: 'Poison', text: 'it was done with poison' },
          { id: 'bribe', label: 'Bribe', text: 'it was done with a bribe' },
          { id: 'forgery', label: 'Forgery', text: 'it was done with a forgery' },
        ],
      },
      {
        id: 'what',
        label: 'Where found',
        options: [
          { id: 'pantry', label: 'Pantry', text: 'the clue was in the pantry' },
          { id: 'armoury', label: 'Armoury', text: 'the clue was in the armoury' },
          { id: 'stable', label: 'Stable', text: 'the clue was in the stable' },
        ],
      },
    ],
  },
  {
    id: 'castle_gate',
    theme: 'traitors',
    title: 'The Night Escape',
    kinds: [
      {
        id: 'where',
        label: 'Which gate',
        options: [
          { id: 'north', label: 'North Gate', text: 'they used the north gate' },
          { id: 'river', label: 'River Gate', text: 'they used the river gate' },
          { id: 'garden', label: 'Garden Gate', text: 'they used the garden gate' },
        ],
      },
      {
        id: 'when',
        label: 'Signal used',
        options: [
          { id: 'bell', label: 'Bell', text: 'the signal was a bell' },
          { id: 'torch', label: 'Torch', text: 'the signal was a torch' },
          { id: 'horn', label: 'Horn', text: 'the signal was a horn' },
        ],
      },
      {
        id: 'what',
        label: 'What vanished',
        options: [
          { id: 'horse', label: 'Horse', text: 'a horse vanished' },
          { id: 'ledger', label: 'Ledger', text: 'the ledger vanished' },
          { id: 'chest', label: 'Chest', text: 'the strongbox vanished' },
        ],
      },
    ],
  },
  // The Syndicate (mafia)
  {
    id: 'mafia_drop',
    theme: 'mafia',
    title: 'The Pier 9 Drop',
    kinds: [
      {
        id: 'where',
        label: 'Where',
        options: [
          { id: 'diner', label: 'Diner', text: 'the drop was at the diner' },
          { id: 'garage', label: 'Garage', text: 'the drop was at the garage' },
          { id: 'backroom', label: 'Backroom', text: 'the drop was in the backroom' },
        ],
      },
      {
        id: 'when',
        label: 'When',
        options: [
          { id: 'sunset', label: 'Sunset', text: 'the drop was at sunset' },
          { id: 'midnight', label: 'Midnight', text: 'the drop was at midnight' },
          { id: 'firstlight', label: 'First Light', text: 'the drop was at first light' },
        ],
      },
      {
        id: 'what',
        label: 'What moved',
        options: [
          { id: 'cash', label: 'Cash Bag', text: 'the cash bag was moved' },
          { id: 'books', label: 'Books', text: 'the ledgers were moved' },
          { id: 'passport', label: 'Passports', text: 'the passports were moved' },
        ],
      },
    ],
  },
  {
    id: 'mafia_tip',
    theme: 'mafia',
    title: 'The Bad Tip-Off',
    kinds: [
      {
        id: 'where',
        label: 'Who talked',
        options: [
          { id: 'driver', label: 'Driver', text: 'the driver talked' },
          { id: 'waiter', label: 'Waiter', text: 'the waiter talked' },
          { id: 'bookie', label: 'Bookie', text: 'the bookie talked' },
        ],
      },
      {
        id: 'when',
        label: 'Cover story',
        options: [
          { id: 'delivery', label: 'Delivery', text: 'the cover was a delivery' },
          { id: 'alibi', label: 'Fake Alibi', text: 'the cover was a fake alibi' },
          { id: 'breakin', label: 'Break-In', text: 'the cover was a break-in' },
        ],
      },
      {
        id: 'what',
        label: 'Where they met',
        options: [
          { id: 'hotel', label: 'Hotel', text: 'they met at the hotel' },
          { id: 'barber', label: 'Barber', text: 'they met at the barber' },
          { id: 'station', label: 'Station', text: 'they met at the station' },
        ],
      },
    ],
  },
  {
    id: 'mafia_wire',
    theme: 'mafia',
    title: 'The Hidden Wire',
    kinds: [
      {
        id: 'where',
        label: 'Where hidden',
        options: [
          { id: 'radio', label: 'Radio', text: 'it was hidden in the radio' },
          { id: 'phone', label: 'Phone', text: 'it was hidden in the phone' },
          { id: 'car', label: 'Sedan', text: 'it was hidden in the sedan' },
        ],
      },
      {
        id: 'when',
        label: 'Which night',
        options: [
          { id: 'tuesday', label: 'Tuesday', text: 'it was planted on Tuesday' },
          { id: 'friday', label: 'Friday', text: 'it was planted on Friday' },
          { id: 'sunday', label: 'Sunday', text: 'it was planted on Sunday' },
        ],
      },
      {
        id: 'what',
        label: 'Target',
        options: [
          { id: 'safe', label: 'Safe', text: 'they targeted the safe' },
          { id: 'tape', label: 'Tape', text: 'they targeted the tape' },
          { id: 'manifest', label: 'Manifest', text: 'they targeted the manifest' },
        ],
      },
    ],
  },
  // Black Flag (pirates)
  {
    id: 'pirates_hold',
    theme: 'pirates',
    title: 'The Missing Cargo',
    kinds: [
      {
        id: 'where',
        label: 'Where',
        options: [
          { id: 'bilge', label: 'Bilge', text: 'it happened in the bilge' },
          { id: 'galley', label: 'Galley', text: 'it happened in the galley' },
          { id: 'crowsnest', label: "Crow's Nest", text: "it happened in the crow's nest" },
        ],
      },
      {
        id: 'when',
        label: 'When',
        options: [
          { id: 'dusk', label: 'Dusk', text: 'it happened at dusk' },
          { id: 'lowtide', label: 'Low Tide', text: 'it happened at low tide' },
          { id: 'dawn', label: 'Dawn', text: 'it happened at dawn' },
        ],
      },
      {
        id: 'what',
        label: 'What was taken',
        options: [
          { id: 'chart', label: 'Chart', text: 'the sea chart was taken' },
          { id: 'compass', label: 'Compass', text: 'the compass was taken' },
          { id: 'doubloons', label: 'Doubloons', text: 'the doubloons were taken' },
        ],
      },
    ],
  },
  {
    id: 'pirates_port',
    theme: 'pirates',
    title: 'The Port Signal',
    kinds: [
      {
        id: 'where',
        label: 'Who signalled',
        options: [
          { id: 'cook', label: 'Cook', text: 'the cook signalled the shore' },
          { id: 'gunner', label: 'Gunner', text: 'the gunner signalled the shore' },
          { id: 'lookout', label: 'Lookout', text: 'the lookout signalled the shore' },
        ],
      },
      {
        id: 'when',
        label: 'Signal used',
        options: [
          { id: 'lantern', label: 'Lantern', text: 'the signal was a lantern' },
          { id: 'whistle', label: 'Whistle', text: 'the signal was a whistle' },
          { id: 'flag', label: 'Flag', text: 'the signal was a red flag' },
        ],
      },
      {
        id: 'what',
        label: 'Which spot',
        options: [
          { id: 'tavern', label: 'Tavern', text: 'they met at the tavern' },
          { id: 'reef', label: 'Reef', text: 'they met past the reef' },
          { id: 'market', label: 'Market', text: 'they met at the market' },
        ],
      },
    ],
  },
  {
    id: 'pirates_chest',
    theme: 'pirates',
    title: 'The Cove Landing',
    kinds: [
      {
        id: 'where',
        label: 'Which shore',
        options: [
          { id: 'northcove', label: 'North Cove', text: 'they landed at North Cove' },
          { id: 'sandbar', label: 'Sandbar', text: 'they landed on the sandbar' },
          { id: 'cliff', label: 'East Cliff', text: 'they landed below East Cliff' },
        ],
      },
      {
        id: 'when',
        label: 'What weather',
        options: [
          { id: 'fog', label: 'Fog', text: 'they came under thick fog' },
          { id: 'squall', label: 'Squall', text: 'they came during a squall' },
          { id: 'calm', label: 'Dead Calm', text: 'they came in dead calm' },
        ],
      },
      {
        id: 'what',
        label: 'What vanished',
        options: [
          { id: 'logbook', label: 'Logbook', text: 'the logbook vanished' },
          { id: 'seal', label: 'Seal', text: 'the captain’s seal vanished' },
          { id: 'coins', label: 'Coins', text: 'the silver coins vanished' },
        ],
      },
    ],
  },
];

/** What a player is told privately. `answer` and `sameKind` are only ever given to Traitors. */
export interface SplitClueSecret {
  day: number;
  kind: SplitClueKind['id'];
  value: string;
  packId?: string;
  answer?: string;
  sameKind?: number;
}

export function getSplitCluePack(packId?: string | null): SplitCluePack {
  if (!packId) return DEFAULT_SPLIT_PACK;
  return SPLIT_CLUE_PACKS.find((p) => p.id === packId) ?? DEFAULT_SPLIT_PACK;
}

export function pickSplitCluePack(theme?: string | null, random: () => number = Math.random): SplitCluePack {
  const pool = SPLIT_CLUE_PACKS.filter((p) => theme && p.theme === theme);
  const candidates = pool.length > 0 ? pool : SPLIT_CLUE_PACKS;
  return candidates[Math.floor(random() * candidates.length)];
}

/** Two questions up to 8 players, three from 9. */
export function splitClueKinds(players: number, packId?: string | null): SplitClueKind[] {
  return getSplitCluePack(packId).kinds.slice(0, players >= 9 ? 3 : 2);
}

/** A kind of clue needs three holders before one of them may be wrong, so the room can outvote it. */
export function mayHaveBadTip(players: number, packId?: string | null): boolean {
  return Math.ceil(players / splitClueKinds(players, packId).length) >= 3;
}

export function splitCluesNeeded(answered: number): number {
  return Math.max(2, Math.ceil(SPLIT_CLUES_THRESHOLD * answered - 1e-9));
}

/** "cellar_midnight" → "Cellar, Midnight"; null when it isn't a complete answer. */
export function splitAnswerLabel(answer: unknown, players: number, packId?: string | null): string | null {
  const parts = String(answer ?? '').split('_');
  const tryPack = (pid?: string | null): string | null => {
    const kinds = splitClueKinds(players, pid);
    if (parts.length !== kinds.length) return null;
    const labels = kinds.map((k, i) => k.options.find((o) => o.id === parts[i])?.label);
    return labels.every(Boolean) ? labels.join(', ') : null;
  };
  if (packId) return tryPack(packId);
  const classic = tryPack(DEFAULT_SPLIT_PACK.id);
  if (classic) return classic;
  for (const pack of SPLIT_CLUE_PACKS) {
    if (pack.id === DEFAULT_SPLIT_PACK.id) continue;
    const matched = tryPack(pack.id);
    if (matched) return matched;
  }
  return null;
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
  random: () => number = Math.random,
  opts?: { theme?: string | null; packId?: string | null }
): { answer: string; packId: string; clues: Record<string, SplitClueSecret> } {
  const pack = opts?.packId
    ? getSplitCluePack(opts.packId)
    : opts?.theme
    ? pickSplitCluePack(opts.theme, random)
    : DEFAULT_SPLIT_PACK;
  const kinds = splitClueKinds(uids.length, pack.id);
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
        packId: pack.id,
        ...(factions[u] === 'HIDDEN' ? { answer, sameKind: group.length - 1 } : {}),
      };
    }
  });
  if (mayHaveBadTip(uids.length, pack.id) && random() < 0.5) {
    const i = pick(holders.map((g, idx) => (g.length >= 3 ? idx : -1)).filter((idx) => idx >= 0));
    clues[pick(holders[i])].value = pick(kinds[i].options.filter((o) => o.id !== truth[i])).id;
  }
  return { answer, packId: pack.id, clues };
}
