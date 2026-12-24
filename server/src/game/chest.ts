// The Chest (scaling.chest): everyone is dealt three private cards, secretly adds one to the chest
// and tells the group what it was, truthfully or not. An Ally can be dealt nothing but bad cards,
// and nobody has a side-only option, so neither a card nor a claim ever proves a side.
// Pure module: used by the engine, the app and bots.

export type ChestCard = 'treasure' | 'dud' | 'curse';

export const CHEST_CARDS: Array<{ id: ChestCard; label: string; points: number; text: string }> = [
  { id: 'treasure', label: 'Treasure', points: 1, text: '+1' },
  { id: 'dud', label: 'Dud', points: 0, text: '0' },
  { id: 'curse', label: 'Curse', points: -2, text: '−2' },
];

/** Fewest players left for The Chest to be dealt. */
export const CHEST_MIN = 4;

export interface ChestHand {
  day: number;
  cards: ChestCard[];
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** How often an Ally's best card is only a Dud, or only a Curse. */
const ONLY_DUDS = 0.2;
const ONLY_CURSES = 0.05;

export const chestCard = (id: unknown) => CHEST_CARDS.find((c) => c.id === id);
export const chestCardLabel = (id: unknown): string | null => {
  const card = chestCard(id);
  return card ? `${card.label} (${card.text})` : null;
};

/** The total needed when this many cards go in. An all-honest group makes it 75-90% of the time. */
export function chestTarget(cards: number): number {
  return Math.max(1, Math.round(0.6 * cards) - 1);
}

/** One submission carries both halves, so the database rules need no new field. */
export const chestChoice = (card: ChestCard, claim: ChestCard): string => `${card}>${claim}`;

export function readChestChoice(choice: unknown): { card: ChestCard; claim: ChestCard } | null {
  const [card, claim] = String(choice ?? '').split('>');
  return chestCard(card) && chestCard(claim) ? { card: card as ChestCard, claim: claim as ChestCard } : null;
}

export function dealChestHands(
  uids: string[],
  factions: Record<string, string>,
  day: number,
  random: () => number = Math.random
): Record<string, ChestHand> {
  const any = (pool: ChestCard[]) => pool[Math.floor(random() * pool.length)];
  const hands: Record<string, ChestHand> = {};
  for (const uid of uids) {
    let cards: ChestCard[];
    if (factions[uid] === 'HIDDEN') {
      // Always a real choice, and always a hand an Ally could hold too
      cards = ['treasure', 'curse', any(['treasure', 'dud', 'curse'])];
    } else {
      const roll = random();
      if (roll < ONLY_CURSES) cards = ['curse', 'curse', 'curse'];
      else if (roll < ONLY_CURSES + ONLY_DUDS) cards = ['dud', any(['dud', 'curse']), any(['dud', 'curse'])];
      else cards = ['treasure', any(['treasure', 'dud', 'curse']), any(['treasure', 'dud', 'curse'])];
    }
    hands[uid] = { day, cards: shuffled(cards, random) };
  }
  return hands;
}

/** What the Spyglass shows: up to three of the other players' cards, never all of them, and no names. */
export function spyglassView(
  winner: string,
  played: Array<{ uid: string; card: ChestCard }>,
  random: () => number = Math.random
): ChestCard[] {
  const others = played.filter((p) => p.uid !== winner).map((p) => p.card);
  return shuffled(others, random).slice(0, Math.max(0, Math.min(3, others.length - 1)));
}
