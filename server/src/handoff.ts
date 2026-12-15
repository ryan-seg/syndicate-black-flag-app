// The handoff mission ("The Drop"): one player (the courier) is dealt three cards, clean or dirty,
// throws one away and passes the other two to a teammate (the receiver), who plays one. A dirty
// card spoils the mission. Every hand has at least one clean card, so two Allies can always play
// clean: a dirty card means one of the pair chose it, and each can blame the other.
// Other team members are lookouts: they say which of the two they trust more.

export type Card = 'C' | 'D';

export interface HandoffMeta {
  courierUid: string;
  receiverUid: string;
  hand: Card[];
  /** The two cards the courier passed on, once they have */
  passed?: Card[] | null;
}

export interface HandoffOutcome {
  passed: Card[];
  played: Card;
  /** The courier didn't pass in time, so a random card was thrown away */
  autoPass: boolean;
  /** The receiver didn't play in time, so a random card was played */
  autoPlay: boolean;
}

/** Every other day from Day 2 (one team), when the host has switched it on. */
export function handoffDay(config: any, day: number): boolean {
  return config?.handoff === true && day >= 2 && day % 2 === 0;
}

export function isHandoffMissionId(missionId: unknown): boolean {
  return typeof missionId === 'string' && missionId.startsWith('handoff_');
}

export function handoffMissionId(theme: string): string {
  return `handoff_${theme}`;
}

/** Two dirty and one clean, or one dirty and two clean, in random order. */
export function dealHand(rand: () => number = Math.random): Card[] {
  const hand: Card[] = rand() < 0.5 ? ['C', 'D', 'D'] : ['C', 'C', 'D'];
  for (let i = hand.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [hand[i], hand[j]] = [hand[j], hand[i]];
  }
  return hand;
}

export function parseIndex(choice: unknown, prefix: 'DISCARD' | 'PLAY', size: number): number | null {
  const m = String(choice ?? '').match(new RegExp(`^${prefix}:(\\d)$`));
  if (!m) return null;
  const i = Number(m[1]);
  return i >= 0 && i < size ? i : null;
}

export function passCards(hand: Card[], discard: number): Card[] {
  return hand.filter((_, i) => i !== discard);
}

/** Work out what was played at mission close, filling in for anyone who didn't act in time. */
export function resolveHandoff(
  meta: HandoffMeta,
  courierChoice: unknown,
  receiverChoice: unknown,
  rand: () => number = Math.random
): HandoffOutcome {
  let passed = Array.isArray(meta.passed) && meta.passed.length === 2 ? meta.passed : null;
  let autoPass = false;
  if (!passed) {
    const chosen = parseIndex(courierChoice, 'DISCARD', 3);
    if (chosen === null) autoPass = true;
    passed = passCards(meta.hand, chosen ?? Math.floor(rand() * 3));
  }
  const pick = parseIndex(receiverChoice, 'PLAY', 2);
  const autoPlay = pick === null;
  const played = passed[pick ?? Math.floor(rand() * 2)];
  return { passed, played, autoPass, autoPlay };
}

/** What each player did, in words safe to show everyone (never which cards they held). */
export function handoffChoiceText(
  uid: string,
  meta: { courierUid: string; receiverUid: string },
  choice: unknown,
  players: Record<string, any>
): string {
  if (uid === meta.courierUid) return 'passed two cards on';
  if (uid === meta.receiverUid) return 'played a card';
  const m = String(choice ?? '').match(/^TRUST:(.+)$/);
  const name = m ? players?.[m[1]]?.displayName : null;
  return name ? `trusted ${name} more` : 'kept watch';
}
