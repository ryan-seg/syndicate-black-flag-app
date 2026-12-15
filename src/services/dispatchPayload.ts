import type { ThemeCopy } from '../config/themes';
import type { DayHistory, PublicGameState } from '../types/game';
import { dailyQuestion } from './clues.ts';

export interface DispatchPayload {
  headline: string;
  bodyLines: string[];
  stampText: string;
}

/** Longest body line kept, so one long squad summary can't push the rest off the card. */
const MAX_LINE = 120;
const clip = (s: string) => (s.length > MAX_LINE ? `${s.slice(0, MAX_LINE - 1).trimEnd()}…` : s);

/**
 * What the shareable dispatch says. Only uses what is already public in the app: night news,
 * squad results, the vote outcome and, when eliminations aren't blind, the revealed faction.
 *
 * Morning reads the PREVIOUS day's history, because the night summary is written to the day
 * that just ended; today's history is still empty at dawn.
 */
export function buildDispatchPayload(
  pub: PublicGameState,
  copy: ThemeCopy,
  eventTitle?: string | null
): DispatchPayload {
  const days = pub.history?.days ?? {};
  const today: DayHistory | undefined = days[String(pub.day)];
  const yesterday: DayHistory | undefined = days[String(pub.day - 1)];
  const players = Object.values(pub.players ?? {});
  const stillIn = players.filter((p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED').length;
  const nameOf = (uid: string | null | undefined) =>
    (uid && pub.players?.[uid]?.displayName) || 'Someone';
  const highAlert = pub.dangerMeter >= 75;

  if (pub.phase === 'REVEAL') {
    const lines: string[] = [];
    const elim = today?.eliminatedUid ?? null;
    const warned = today?.warnedUid ?? null;
    let headline: string;
    if (elim) {
      headline = `${nameOf(elim)} ${copy.eliminatedVerb}!`;
      const faction = pub.players?.[elim]?.revealedFaction;
      if (faction) {
        const factionName =
          faction === 'HIDDEN'
            ? copy.hiddenFaction
            : faction === 'NEUTRAL'
              ? copy.neutralFaction
              : copy.loyalFaction;
        lines.push(`${nameOf(elim)} was one of ${factionName}.`);
      }
    } else if (warned) {
      headline = `${nameOf(warned)} is on notice`;
    } else {
      headline = `No one ${copy.eliminatedVerb.toLowerCase()} today`;
    }
    if (today?.eliminatedReason) lines.push(today.eliminatedReason);
    Object.values(today?.squadResults ?? {}).forEach((r) => lines.push(r.summary));
    lines.push(`${stillIn} still in play.`);
    return {
      headline,
      bodyLines: lines.map(clip).slice(0, 5),
      stampText: elim ? copy.eliminatedStamp : highAlert ? 'HIGH ALERT' : copy.clearedStamp,
    };
  }

  // MORNING (and any other phase it's opened from)
  const lines: string[] = [];
  const overnight =
    pub.day <= 1 ? "First dawn — everyone's still standing." : yesterday?.nightSummary;
  if (overnight) lines.push(`Overnight: ${overnight}`);
  if (yesterday?.resultsAtDawn) {
    // "Results at dawn": yesterday's team results arrive with the morning news
    const failed = Object.values(yesterday.squadResults ?? {})
      .filter((r) => r.outcome === 'SABOTAGED')
      .map((r) => r.name);
    const dirtyWord = Object.values(yesterday.squadResults ?? {}).some((r) => r.tempted) ? 'came back dirty' : 'sabotaged';
    lines.push(failed.length ? `Yesterday's missions: ${failed.join(', ')} ${dirtyWord}.` : "Yesterday's missions: all clean.");
  }
  const board = yesterday?.suspicionBoard ?? [];
  if (board.length) lines.push(`Most suspected overnight: ${board.map((b) => `${b.name} (${b.count})`).join(', ')}`);
  if (eventTitle) lines.push(`Today's twist: ${eventTitle}`);
  lines.push(`Question of the day: ${dailyQuestion(pub, copy)}`);
  lines.push(`${stillIn} still in play.`);
  lines.push(`${copy.middayPhase} opens soon — check your squad in the app.`);
  const casualties = /eliminated|injured|compromised/i.test(overnight ?? '');
  return {
    headline: today?.dispatchHeadline || `Day ${pub.day} Dawn Briefing`,
    bodyLines: lines.map(clip).slice(0, 5),
    stampText: highAlert ? 'HIGH ALERT' : casualties ? 'BAD NIGHT' : copy.clearedStamp,
  };
}
