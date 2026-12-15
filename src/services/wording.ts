import type { PublicGameState } from '../types/game';

/**
 * Night news saved before the "Injured" rename still says COMPROMISED / MARKED / PINCHED /
 * MAROONED. Show it with today's word, so players only ever see one name for it.
 */
export function modernNightText(text: string | null | undefined): string {
  if (!text) return '';
  return text.replace(/\b(COMPROMISED|MARKED|PINCHED|MAROONED)\b/g, 'INJURED');
}

/**
 * "Voted out" or "Out at night": games saved before this was recorded work it out from the
 * vote history (a vote names who went out; a night attack never does).
 */
export function outLabel(pub: PublicGameState, uid: string, by?: 'vote' | 'night' | null): string {
  let how = by;
  if (!how) {
    const days = Object.values(pub.history?.days || {}) as Array<{ eliminatedUid?: string | null }>;
    how = days.some((d) => d?.eliminatedUid === uid) ? 'vote' : 'night';
  }
  return how === 'vote' ? 'VOTED OUT' : 'OUT AT NIGHT';
}
