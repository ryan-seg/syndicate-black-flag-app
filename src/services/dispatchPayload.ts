import { causeUnknown } from './missionResult.ts';
import type { ThemeCopy } from '../config/themes';
import type { DayHistory, PublicGameState } from '../types/game';
import { dailyQuestion } from './clues.ts';
import { modernNightText } from './wording.ts';

export interface DispatchPayload {
  headline: string;
  bodyLines: string[];
  stampText: string;
  /** Rules v11: games of 4-7 have no Danger meter to report */
  hideMeter?: boolean;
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

  if (pub.phase === 'REVEAL' || (pub.phase === 'NIGHT' && (today?.voteRevealOrder?.length ?? 0) > 0)) {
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

  if (pub.phase === 'FINALE') {
    const lines: string[] = [];
    const overnight = today?.nightSummary ? modernNightText(today.nightSummary) : null;
    if (overnight) lines.push(`Overnight: ${overnight}`);
    lines.push(`${stillIn} players remain for the final vote.`);
    lines.push(`Question of the day: ${dailyQuestion(pub, copy)}`);
    lines.push('Cast your final vote in the app before the deadline.');
    return {
      headline: `Day ${pub.day} — The Finale`,
      bodyLines: lines.map(clip).slice(0, 5),
      stampText: highAlert ? 'HIGH ALERT' : 'FINALE',
    };
  }

  if (pub.phase === 'EVENING') {
    const lines: string[] = [];
    if (today?.resultsPending) {
      const delta = Number(today.resultsPending.dangerChange || 0);
      lines.push(
        delta > 0
          ? `Sabotage detected (${copy.dangerMeterName} +${delta}%) — team revealed at dawn.`
          : 'No sabotage detected today — team details reveal at dawn.'
      );
    } else {
      const results = Object.values(today?.squadResults ?? {});
      if (results.length > 0) {
        results.slice(0, 2).forEach((r) => lines.push(r.summary));
      }
    }
    lines.push(`Question of the day: ${dailyQuestion(pub, copy)}`);
    lines.push(`${copy.eveningPhase} voting is open — lock your vote in the app.`);
    const failedToday = Object.values(today?.squadResults ?? {}).filter((r) => r.outcome === 'SABOTAGED');
    const anySab = Object.values(today?.squadResults ?? {}).some((r) => r.outcome === 'SABOTAGED') ||
      Number(today?.resultsPending?.dangerChange || 0) > 0;
    return {
      headline: `Day ${pub.day} — ${copy.eveningPhase}`,
      bodyLines: lines.map(clip).slice(0, 5),
      stampText: highAlert ? 'HIGH ALERT' : anySab ? (failedToday.some(causeUnknown) ? 'MISSION FAILED' : 'SABOTAGE') : copy.clearedStamp,
    };
  }

  // MORNING / MIDDAY (and any other phase it's opened from)
  const lines: string[] = [];
  const overnight =
    pub.day <= 1 ? "First dawn — everyone's still standing." : yesterday?.nightSummary ? modernNightText(yesterday.nightSummary) : yesterday?.nightSummary;
  if (overnight) lines.push(`Overnight: ${overnight}`);
  const out = pub.players?.[yesterday?.eliminatedUid ?? ''];
  if (out?.revealedFaction) {
    lines.push(`Voted out yesterday: ${out.displayName} was ${out.revealedFaction === 'HIDDEN' ? `one of ${copy.hiddenFaction}` : `one of ${copy.loyalFaction}`}.`);
  }
  if (yesterday?.resultsAtDawn) {
    // "Results at dawn": yesterday's team results arrive with the morning news
    const failedRes = Object.values(yesterday.squadResults ?? {}).filter((r) => r.outcome === 'SABOTAGED');
    const failed = failedRes.map((r) => r.name);
    const dirtyWord = failedRes.every((r) => r.missedGoal)
      ? 'missed the goal'
      : failedRes.some((r) => r.tempted)
        ? 'came back dirty'
        : 'sabotaged';
    lines.push(failed.length ? `Yesterday's missions: ${failed.join(', ')} ${dirtyWord}.` : "Yesterday's missions: all clean.");
  }
  const board = yesterday?.suspicionBoard ?? [];
  if (board.length) lines.push(`Most suspected overnight: ${board.map((b) => `${b.name} (${b.count})`).join(', ')}`);
  if (eventTitle) lines.push(`Today's twist: ${eventTitle}`);
  lines.push(`Question of the day: ${dailyQuestion(pub, copy)}`);
  lines.push(`${stillIn} still in play.`);
  lines.push(
    pub.phase === 'MIDDAY'
      ? `${copy.middayPhase} is open now — lock in your mission in the app.`
      : `${copy.middayPhase} opens soon — check your squad in the app.`
  );
  const casualties = /eliminated|injured|compromised/i.test(overnight ?? '');
  return {
    headline: today?.dispatchHeadline || `Day ${pub.day} Dawn Briefing`,
    bodyLines: lines.map(clip).slice(0, 5),
    stampText: highAlert ? 'HIGH ALERT' : casualties ? 'BAD NIGHT' : copy.clearedStamp,
  };
}
