// Daily reads (rules v10): during the day everyone still in privately names one player they trust
// and one they suspect. All the picks are shown together when the vote opens, so what people said
// can be held against how they vote. Private until then; nothing here depends on anyone's side.
import { isV10Rules } from './rulesV10.ts';
import { dayOneLean } from './rulesV11.ts';

export interface Read {
  trust: string;
  suspect: string;
}

const inPlay = (p: any) => p?.status === 'ACTIVE' || p?.status === 'COMPROMISED';

/** Checks one player's picks. Returns database updates relative to the game, or an error to show. */
export function readUpdates(
  game: any,
  uid: string,
  input: { trust?: unknown; suspect?: unknown }
): { updates: Record<string, unknown> } | { error: string } {
  const pub = game?.public || {};
  const { trust, suspect } = input;
  if (!isV10Rules(game?.config)) return { error: 'This game was dealt before daily reads were added' };
  if (dayOneLean(game?.config, pub.day)) return { error: 'Trust and suspect picks start on Day 2' };
  if (!inPlay(pub.players?.[uid])) return { error: 'Only players still in the game can do this' };
  if (pub.phase !== 'MORNING' && pub.phase !== 'MIDDAY') return { error: "Today's picks are closed" };
  if (typeof trust !== 'string' || typeof suspect !== 'string') return { error: 'Pick someone to trust and someone to suspect' };
  if (trust === suspect) return { error: 'Pick two different players' };
  for (const t of [trust, suspect]) {
    if (t === uid) return { error: 'You can\'t pick yourself' };
    if (!inPlay(pub.players?.[t])) return { error: 'Pick players still in the game' };
  }
  return { updates: { [`secrets/${uid}/reads/day_${Number(pub.day || 0)}`]: { trust, suspect } } };
}

/** Everyone's picks for today, published together when the vote opens. */
export function publishReads(game: any): Record<string, unknown> {
  const pub = game?.public || {};
  const day = Number(pub.day || 0);
  if (dayOneLean(game?.config, day)) return {};
  const reads: Record<string, Read> = {};
  for (const [uid, p] of Object.entries<any>(pub.players || {})) {
    const r = game?.secrets?.[uid]?.reads?.[`day_${day}`];
    if (inPlay(p) && r?.trust && r?.suspect) reads[uid] = { trust: r.trust, suspect: r.suspect };
  }
  return Object.keys(reads).length > 0 ? { [`public/history/days/${day}/reads`]: reads } : {};
}
