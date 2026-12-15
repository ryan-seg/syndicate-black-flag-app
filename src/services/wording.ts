/**
 * Night news saved before the "Injured" rename still says COMPROMISED / MARKED / PINCHED /
 * MAROONED. Show it with today's word, so players only ever see one name for it.
 */
export function modernNightText(text: string | null | undefined): string {
  if (!text) return '';
  return text.replace(/\b(COMPROMISED|MARKED|PINCHED|MAROONED)\b/g, 'INJURED');
}
