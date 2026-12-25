// Split Clues: everyone still in gets one piece of the answer to a Cluedo-style mystery,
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
  /** Short Cluedo-style premise shown above the player's clue and used in WhatsApp shares. */
  caseLine: string;
  kinds: [SplitClueKind, SplitClueKind, SplitClueKind];
}

// Legacy/default pack — option IDs kept verbatim so any in-progress game keeps decoding identically.
export const DEFAULT_SPLIT_PACK: SplitCluePack = {
  id: 'classic',
  title: 'The Missing Jewels',
  caseLine: 'A thief struck last night — piece together where, when, and what was stolen.',
  kinds: [
    {
      id: 'where',
      label: 'Where',
      options: [
        { id: 'cellar', label: 'Cellar', text: 'the thief struck in the cellar' },
        { id: 'docks', label: 'Docks', text: 'the thief struck at the docks' },
        { id: 'tower', label: 'Tower', text: 'the thief struck in the tower' },
      ],
    },
    {
      id: 'when',
      label: 'When',
      options: [
        { id: 'dusk', label: 'Dusk', text: 'the crime happened at dusk' },
        { id: 'midnight', label: 'Midnight', text: 'the crime happened at midnight' },
        { id: 'dawn', label: 'Dawn', text: 'the crime happened at dawn' },
      ],
    },
    {
      id: 'what',
      label: 'Stolen',
      options: [
        { id: 'letters', label: 'Letters', text: 'the secret letters were stolen' },
        { id: 'keys', label: 'Keys', text: 'the master keys were stolen' },
        { id: 'jewels', label: 'Jewels', text: 'the jewels were stolen' },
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
    title: 'Murder at the Castle',
    caseLine: 'Lord Blackwood was found dead last night — solve the murder.',
    kinds: [
      {
        id: 'where',
        label: 'Where',
        options: [
          { id: 'chapel', label: 'Chapel', text: 'he was killed in the chapel' },
          { id: 'library', label: 'Library', text: 'he was killed in the library' },
          { id: 'turret', label: 'Turret', text: 'he was killed in the turret' },
        ],
      },
      {
        id: 'when',
        label: 'When',
        options: [
          { id: 'supper', label: 'Supper', text: 'the killer struck during supper' },
          { id: 'midnight', label: 'Midnight', text: 'the killer struck at midnight' },
          { id: 'sunrise', label: 'Sunrise', text: 'the killer struck at sunrise' },
        ],
      },
      {
        id: 'what',
        label: 'Stolen',
        options: [
          { id: 'signet', label: 'Signet', text: 'the signet ring was stolen from the body' },
          { id: 'deed', label: 'Deed', text: 'the castle deed was stolen from the body' },
          { id: 'goblet', label: 'Goblet', text: 'the poisoned goblet was left behind' },
        ],
      },
    ],
  },
  {
    id: 'castle_feast',
    theme: 'traitors',
    title: 'The Poisoned Goblet',
    caseLine: 'A servant was framed for the poisoning — find out who and how.',
    kinds: [
      {
        id: 'where',
        label: 'Framed',
        options: [
          { id: 'butler', label: 'Butler', text: 'the butler was framed' },
          { id: 'guard', label: 'Guard', text: 'the guard was framed' },
          { id: 'cook', label: 'Cook', text: 'the cook was framed' },
        ],
      },
      {
        id: 'when',
        label: 'Method',
        options: [
          { id: 'poison', label: 'Poison', text: 'poison was slipped into the wine' },
          { id: 'bribe', label: 'Bribe', text: 'a witness was bribed to lie' },
          { id: 'forgery', label: 'Forgery', text: 'a forged note sealed the plot' },
        ],
      },
      {
        id: 'what',
        label: 'Evidence',
        options: [
          { id: 'pantry', label: 'Pantry', text: 'the evidence was hidden in the pantry' },
          { id: 'armoury', label: 'Armoury', text: 'the evidence was hidden in the armoury' },
          { id: 'stable', label: 'Stable', text: 'the evidence was hidden in the stable' },
        ],
      },
    ],
  },
  {
    id: 'castle_gate',
    theme: 'traitors',
    title: 'The Midnight Theft',
    caseLine: 'The castle vault was robbed — trace the getaway before the trail goes cold.',
    kinds: [
      {
        id: 'where',
        label: 'Escape gate',
        options: [
          { id: 'north', label: 'North Gate', text: 'the thief fled via the north gate' },
          { id: 'river', label: 'River Gate', text: 'the thief fled via the river gate' },
          { id: 'garden', label: 'Garden Gate', text: 'the thief fled via the garden gate' },
        ],
      },
      {
        id: 'when',
        label: 'Signal',
        options: [
          { id: 'bell', label: 'Bell', text: 'a bell warned the thief' },
          { id: 'torch', label: 'Torch', text: 'a torch signalled the gate' },
          { id: 'horn', label: 'Horn', text: 'a horn sounded the getaway' },
        ],
      },
      {
        id: 'what',
        label: 'Stolen',
        options: [
          { id: 'horse', label: 'Horse', text: 'a prized horse was stolen' },
          { id: 'ledger', label: 'Ledger', text: 'the secret ledger was stolen' },
          { id: 'chest', label: 'Strongbox', text: 'the gold strongbox was stolen' },
        ],
      },
    ],
  },
  // The Syndicate (mafia)
  {
    id: 'mafia_drop',
    theme: 'mafia',
    title: 'The Backroom Heist',
    caseLine: 'The Family’s vault was cleaned out — piece together the heist.',
    kinds: [
      {
        id: 'where',
        label: 'Where',
        options: [
          { id: 'diner', label: 'Diner', text: 'the heist hit the diner' },
          { id: 'garage', label: 'Garage', text: 'the heist hit the garage' },
          { id: 'backroom', label: 'Backroom', text: 'the heist hit the backroom' },
        ],
      },
      {
        id: 'when',
        label: 'When',
        options: [
          { id: 'sunset', label: 'Sunset', text: 'the crew struck at sunset' },
          { id: 'midnight', label: 'Midnight', text: 'the crew struck at midnight' },
          { id: 'firstlight', label: 'First Light', text: 'the crew struck at first light' },
        ],
      },
      {
        id: 'what',
        label: 'Stolen',
        options: [
          { id: 'cash', label: 'Cash Bag', text: 'the cash bag was stolen' },
          { id: 'books', label: 'Books', text: 'the boss’s ledgers were stolen' },
          { id: 'passport', label: 'Passports', text: 'the fake passports were stolen' },
        ],
      },
    ],
  },
  {
    id: 'mafia_tip',
    theme: 'mafia',
    title: 'The Silenced Snitch',
    caseLine: 'An informant vanished before talking — uncover the hit.',
    kinds: [
      {
        id: 'where',
        label: 'Who vanished',
        options: [
          { id: 'driver', label: 'Driver', text: 'the driver was taken out' },
          { id: 'waiter', label: 'Waiter', text: 'the waiter was taken out' },
          { id: 'bookie', label: 'Bookie', text: 'the bookie was taken out' },
        ],
      },
      {
        id: 'when',
        label: 'Cover-up',
        options: [
          { id: 'delivery', label: 'Delivery', text: 'staged as a botched delivery' },
          { id: 'alibi', label: 'Fake Alibi', text: 'covered with a fake alibi' },
          { id: 'breakin', label: 'Break-In', text: 'disguised as a break-in' },
        ],
      },
      {
        id: 'what',
        label: 'Last seen',
        options: [
          { id: 'hotel', label: 'Hotel', text: 'last seen at the hotel' },
          { id: 'barber', label: 'Barber', text: 'last seen at the barber' },
          { id: 'station', label: 'Station', text: 'last seen at the station' },
        ],
      },
    ],
  },
  {
    id: 'mafia_wire',
    theme: 'mafia',
    title: 'The Planted Bug',
    caseLine: 'A mole bugged headquarters — find out where it was planted.',
    kinds: [
      {
        id: 'where',
        label: 'Bugged',
        options: [
          { id: 'radio', label: 'Radio', text: 'the wire was inside the radio' },
          { id: 'phone', label: 'Phone', text: 'the wire was inside the phone' },
          { id: 'car', label: 'Sedan', text: 'the wire was inside the sedan' },
        ],
      },
      {
        id: 'when',
        label: 'Night',
        options: [
          { id: 'tuesday', label: 'Tuesday', text: 'it was planted on Tuesday night' },
          { id: 'friday', label: 'Friday', text: 'it was planted on Friday night' },
          { id: 'sunday', label: 'Sunday', text: 'it was planted on Sunday night' },
        ],
      },
      {
        id: 'what',
        label: 'Target',
        options: [
          { id: 'safe', label: 'Safe', text: 'they listened in on the safe' },
          { id: 'tape', label: 'Tape', text: 'they stole the secret tape' },
          { id: 'manifest', label: 'Manifest', text: 'they copied the dock manifest' },
        ],
      },
    ],
  },
  // Black Flag (pirates)
  {
    id: 'pirates_hold',
    theme: 'pirates',
    title: 'Murder Below Deck',
    caseLine: 'The quartermaster was found slain — piece together the crime.',
    kinds: [
      {
        id: 'where',
        label: 'Where',
        options: [
          { id: 'bilge', label: 'Bilge', text: 'he was killed in the bilge' },
          { id: 'galley', label: 'Galley', text: 'he was killed in the galley' },
          { id: 'crowsnest', label: "Crow's Nest", text: "he was killed in the crow's nest" },
        ],
      },
      {
        id: 'when',
        label: 'When',
        options: [
          { id: 'dusk', label: 'Dusk', text: 'the ambush struck at dusk' },
          { id: 'lowtide', label: 'Low Tide', text: 'the ambush struck at low tide' },
          { id: 'dawn', label: 'Dawn', text: 'the ambush struck at dawn' },
        ],
      },
      {
        id: 'what',
        label: 'Stolen',
        options: [
          { id: 'chart', label: 'Chart', text: 'the sea chart was stolen' },
          { id: 'compass', label: 'Compass', text: 'the brass compass was stolen' },
          { id: 'doubloons', label: 'Doubloons', text: 'the doubloons were stolen' },
        ],
      },
    ],
  },
  {
    id: 'pirates_port',
    theme: 'pirates',
    title: 'The Mutiny Signal',
    caseLine: 'Someone tipped off the Navy at port — expose the plot.',
    kinds: [
      {
        id: 'where',
        label: 'Who signalled',
        options: [
          { id: 'cook', label: 'Cook', text: 'the cook tipped off the Navy' },
          { id: 'gunner', label: 'Gunner', text: 'the gunner tipped off the Navy' },
          { id: 'lookout', label: 'Lookout', text: 'the lookout tipped off the Navy' },
        ],
      },
      {
        id: 'when',
        label: 'Signal',
        options: [
          { id: 'lantern', label: 'Lantern', text: 'a lantern flashed the signal' },
          { id: 'whistle', label: 'Whistle', text: 'a whistle carried the signal' },
          { id: 'flag', label: 'Red Flag', text: 'a red flag raised the signal' },
        ],
      },
      {
        id: 'what',
        label: 'Rendezvous',
        options: [
          { id: 'tavern', label: 'Tavern', text: 'they met spies at the tavern' },
          { id: 'reef', label: 'Reef', text: 'they met spies past the reef' },
          { id: 'market', label: 'Market', text: 'they met spies at the market' },
        ],
      },
    ],
  },
  {
    id: 'pirates_chest',
    theme: 'pirates',
    title: 'The Stolen Treasure',
    caseLine: 'The crew’s buried chest was raided — track the smugglers.',
    kinds: [
      {
        id: 'where',
        label: 'Shore',
        options: [
          { id: 'northcove', label: 'North Cove', text: 'smugglers raided North Cove' },
          { id: 'sandbar', label: 'Sandbar', text: 'smugglers raided the sandbar' },
          { id: 'cliff', label: 'East Cliff', text: 'smugglers raided East Cliff' },
        ],
      },
      {
        id: 'when',
        label: 'Weather',
        options: [
          { id: 'fog', label: 'Fog', text: 'they struck under thick fog' },
          { id: 'squall', label: 'Squall', text: 'they struck during a squall' },
          { id: 'calm', label: 'Dead Calm', text: 'they struck in dead calm' },
        ],
      },
      {
        id: 'what',
        label: 'Stolen',
        options: [
          { id: 'logbook', label: 'Logbook', text: 'the captain’s logbook was stolen' },
          { id: 'seal', label: 'Seal', text: 'the captain’s seal was stolen' },
          { id: 'coins', label: 'Silver Coins', text: 'the silver coins were stolen' },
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
