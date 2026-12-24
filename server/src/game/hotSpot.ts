// Hot Spot (scaling.hotSpot): the wheel puts one player on the spot. A card tells only them whether
// to answer the question truthfully or make something up, then everyone else calls it.
// The card is dealt by chance and shown to everyone afterwards, and a wrong call is something anyone
// could make, so nothing here proves a side. Pure module: used by the engine, the app and bots.

/** Fewest players left for Hot Spot to be dealt. */
export const HOT_SPOT_MIN = 4;

export interface HotSpotCard {
  day: number;
  bluff: boolean;
}

/** On the public squad: who is on the spot and what they're asked. */
export interface HotSpotSeat {
  uid: string;
  question: string;
}

export const HOT_SPOT_QUESTIONS = [
  'What’s the strangest thing you’ve ever eaten?',
  'What’s the worst haircut you’ve ever had?',
  'Which famous person have you met or stood next to?',
  'What’s the oddest job or chore you’ve ever done?',
  'What’s the most lost you’ve ever been?',
  'What’s the best thing you’ve ever won?',
  'What’s the worst present you’ve ever been given?',
  'What’s the strangest place you’ve ever fallen asleep?',
  'What’s the silliest thing you were scared of as a child?',
  'What hidden talent do you have?',
  'What’s the worst meal you’ve ever cooked?',
  'What’s the most ridiculous thing you’ve bought online?',
  'What’s the longest you’ve ever queued for something, and why?',
  'What’s your best encounter with a wild animal?',
  'What did you get told off for at school?',
  'What’s the worst thing you’ve ever worn to an event?',
  'What’s the closest you’ve come to missing a flight or train?',
  'What’s the oddest thing you’ve ever found?',
  'What’s the most embarrassing thing you’ve said to a stranger?',
  'What’s the strangest thing a neighbour has ever done?',
];

/** The same question for everyone in a game on a given day. */
export function hotSpotQuestion(gameId: string, day: number): string {
  let start = 0;
  for (const ch of String(gameId)) start = (start * 31 + ch.charCodeAt(0)) % 9973;
  return HOT_SPOT_QUESTIONS[(start + Math.max(0, day)) % HOT_SPOT_QUESTIONS.length];
}

export type HotSpotCall = 'believe' | 'doubt';
export const readHotSpotCall = (choice: unknown): HotSpotCall | null =>
  choice === 'believe' || choice === 'doubt' ? choice : null;

/** Right calls needed when this many are made: half, rounded up. */
export const hotSpotNeeded = (calls: number): number => Math.max(1, Math.ceil(calls / 2));
