import type { ThemeCopy } from '../config/themes';
import type { PublicGameState } from '../types/game';

/**
 * Night news saved before the "Injured" rename still says COMPROMISED / MARKED / PINCHED /
 * MAROONED. Show it with today's word, so players only ever see one name for it.
 */
export function modernNightText(text: string | null | undefined): string {
  if (!text) return '';
  return text.replace(/\b(COMPROMISED|MARKED|PINCHED|MAROONED)\b/g, 'INJURED');
}

function withArticle(rank: string): string {
  if (rank === 'Faithful' || rank === 'Loyal' || rank === 'Hidden') return rank;
  return /^[aeiou]/i.test(rank) ? `an ${rank}` : `a ${rank}`;
}

/** Returns the themed team or individual rank label for a raw faction id. */
export function factionLabel(
  faction: string | null | undefined,
  copy: Pick<ThemeCopy, 'loyalFaction' | 'loyalRank' | 'hiddenFaction' | 'hiddenRank' | 'neutralFaction'>,
  plural = false
): string {
  if (faction === 'HIDDEN') return plural ? copy.hiddenFaction : copy.hiddenRank;
  if (faction === 'LOYAL') return plural ? copy.loyalFaction : copy.loyalRank;
  if (faction === 'NEUTRAL') return copy.neutralFaction;
  return faction ? String(faction) : '';
}

/** Rewrites legacy/canonical saved strings (Hidden, Traitor, Loyal, Allies, Danger) into the active theme's wording. */
export function themeizeText(
  text: string | null | undefined,
  copy: Pick<ThemeCopy, 'loyalFaction' | 'loyalRank' | 'hiddenFaction' | 'hiddenRank' | 'dangerMeterName'>
): string {
  if (!text) return '';
  return modernNightText(text)
    .replace(/\bHidden operatives\b/gi, copy.hiddenFaction)
    .replace(/\bHidden operative\b/gi, copy.hiddenRank)
    .replace(/\bHidden players\b/gi, copy.hiddenFaction)
    .replace(/\bHidden player\b/gi, copy.hiddenRank)
    .replace(/\bthe Hidden team\b/gi, copy.hiddenFaction)
    .replace(/\bHidden team\b/gi, copy.hiddenFaction)
    .replace(/\bthe Hidden\b/g, copy.hiddenFaction)
    .replace(/\bis Hidden\b/g, `is ${withArticle(copy.hiddenRank)}`)
    .replace(/\bwas Hidden\b/g, `was ${withArticle(copy.hiddenRank)}`)
    .replace(/\bis Loyal\b/g, `is ${withArticle(copy.loyalRank)}`)
    .replace(/\bAt least one Traitor\b/g, `At least one ${copy.hiddenRank}`)
    .replace(/\bToo many Allies\b/g, `Too many of ${copy.loyalFaction}`)
    .replace(/\bEnough Allies\b/g, `Enough of ${copy.loyalFaction}`)
    .replace(/% Danger\b/g, `% ${copy.dangerMeterName}`)
    .replace(/\bNight Danger\b/g, copy.dangerMeterName)
    .replace(/\bDanger Meter\b/gi, copy.dangerMeterName)
    .replace(/\bDanger added\b/g, `${copy.dangerMeterName} added`);
}

/**
 * "Voted out" or "Killed": games saved before this was recorded work it out from the
 * vote history (a vote names who went out; a night attack never does).
 */
export function outLabel(pub: PublicGameState, uid: string, by?: 'vote' | 'night' | null): string {
  let how = by;
  if (!how) {
    const days = Object.values(pub.history?.days || {}) as Array<{ eliminatedUid?: string | null }>;
    how = days.some((d) => d?.eliminatedUid === uid) ? 'vote' : 'night';
  }
  return how === 'vote' ? 'VOTED OUT' : 'KILLED';
}
