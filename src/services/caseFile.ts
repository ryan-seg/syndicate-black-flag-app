import { causeUnknown } from './missionResult.ts';
import type { PublicGameState } from '../types/game';
import { WILDCARD_EVENTS } from '../config/events.ts';
import { missionQuestionText } from './missionQuestion.ts';
import { modernNightText } from './wording.ts';

export interface CaseFileDay {
  day: number;
  eventTitle?: string;
  captain?: string;
  mysteryPrize?: string;
  tideNote?: string;
  resultsPending?: string;
  squads: Array<{
    name: string;
    members: string[];
    outcome: 'CLEAN' | 'SABOTAGED' | null;
    question?: string;
    tempted?: boolean;
    missedGoal?: boolean;
    /** Failed, and the game never says whether it was sabotage */
    causeUnknown?: boolean;
    shieldAwarded?: boolean;
    handoff?: { courier: string; receiver: string; card: 'clean' | 'dirty'; random?: boolean };
    choices?: string[];
    summary: string | null;
  }>;
  observers?: string[];
  watch?: Array<{ name: string; call: 'CLEAN' | 'DIRTY'; right: boolean }>;
  observerAnswers?: string[];
  moleTasks?: string;
  vote: string | null;
  /** "Ana → Ben" lines; null on anonymous-ballot days */
  ballots: string[] | null;
  night: string | null;
  suspicion?: string[];
  haunts?: string[];
  gossip?: string[];
}

/**
 * The game so far, one day at a time, oldest first. Only public information: squads and their
 * results, active-setting evidence (Observers, Watchtower, Handoff, Wildcards, Tide, Suspicion
 * board, Secret tasks, Haunts, Gossip), the vote outcome and named ballots (except on
 * anonymous-ballot days), and night news.
 */
export function buildCaseFile(pub: PublicGameState): CaseFileDay[] {
  const nameOf = (uid: string) => pub.players?.[uid]?.displayName ?? 'Unknown';
  return Object.values(pub.history?.days ?? {})
    .filter((d) => d && typeof d.day === 'number' && d.day >= 1)
    .sort((a, b) => a.day - b.day)
    .map((d) => {
      const ballotsRaw = Array.isArray(d.voteRevealOrder) ? d.voteRevealOrder : [];
      const anonymous = ballotsRaw.some((b) => String(b.voterUid).startsWith('anon_'));

      const resultsList = Object.values(d.squadResults ?? {});
      const watch = resultsList.flatMap((r) => r.watch ?? []);
      const observerAnswers = resultsList.flatMap((r) =>
        (r.observerAnswers ?? []).map((a) => `${a.name}: ${a.answer}`)
      );
      const observers = Array.isArray(d.observers) && d.observers.length > 0 ? d.observers.map(nameOf) : [];
      const eventTitle = d.eventId
        ? WILDCARD_EVENTS.find((e) => e.id === d.eventId)?.title ?? d.eventId
        : undefined;
      const captain = d.captainUid ? nameOf(d.captainUid) : undefined;

      const tideParts: string[] = [];
      if (d.highTide) tideParts.push('High Tide (missions count double)');
      if (d.comeback?.secondWind) {
        tideParts.push(
          d.comeback.calmNight
            ? 'Allies Tide (calm night + stronger cooling)'
            : 'Allies Tide (stronger clean-mission cooling)'
        );
      }
      if (d.comeback?.lastStand) {
        tideParts.push(
          d.comeback.fog
            ? 'Hidden Tide (fog until dawn + boosted sabotage)'
            : 'Hidden Tide (boosted sabotage)'
        );
      }
      const tideNote = tideParts.length > 0 ? tideParts.join(' · ') : undefined;

      const resultsPending = d.resultsPending
        ? d.resultsPending.dangerChange > 0
          ? `Mission results held until dawn (Danger +${d.resultsPending.dangerChange}%)`
          : 'Mission results held until dawn (no sabotage)'
        : undefined;

      const suspicion =
        Array.isArray(d.suspicionBoard) && d.suspicionBoard.length > 0
          ? d.suspicionBoard.map((s) => `${s.name} (${s.count})`)
          : [];

      let moleTasks: string | undefined;
      if (d.moleTaskReport && (d.moleTaskReport.done > 0 || d.moleTaskReport.foiled > 0)) {
        const parts: string[] = [];
        if (d.moleTaskReport.done > 0) parts.push(`${d.moleTaskReport.done} completed`);
        if (d.moleTaskReport.foiled > 0) parts.push(`${d.moleTaskReport.foiled} foiled`);
        moleTasks = parts.join(', ');
      }

      const haunts = Array.isArray(d.haunts) && d.haunts.length > 0 ? d.haunts : [];
      const gossip = Array.isArray(d.gossipPrinted) && d.gossipPrinted.length > 0 ? d.gossipPrinted : [];

      return {
        day: d.day,
        ...(eventTitle ? { eventTitle } : {}),
        ...(captain ? { captain } : {}),
        ...(d.spins?.prize ? { mysteryPrize: d.spins.prize.winners.map(nameOf).join(', ') } : {}),
        ...(tideNote ? { tideNote } : {}),
        ...(resultsPending ? { resultsPending } : {}),
        squads: (d.squads ?? []).map((sq) => {
          const r = d.squadResults?.[sq.squadId];
          const question = r ? missionQuestionText(r, sq) : null;
          return {
            name: sq.name,
            members: (sq.memberUids ?? []).map(nameOf),
            outcome: r?.outcome ?? null,
            ...(question ? { question } : {}),
            ...(r?.tempted ? { tempted: true } : {}),
            ...(r?.missedGoal ? { missedGoal: true } : {}),
            ...(r?.outcome === 'SABOTAGED' && causeUnknown(r) ? { causeUnknown: true } : {}),
            ...(r?.shieldAwarded ? { shieldAwarded: true } : {}),
            ...(r?.handoff
              ? {
                  handoff: {
                    courier: nameOf(r.handoff.courierUid),
                    receiver: nameOf(r.handoff.receiverUid),
                    card: r.handoff.card,
                    ...(r.handoff.autoPass || r.handoff.autoPlay ? { random: true } : {}),
                  },
                }
              : {}),
            ...(r?.choices?.length ? { choices: r.choices.map((c) => `${c.name}: ${c.answer}`) } : {}),
            summary: r?.summary ?? null,
          };
        }),
        ...(observers.length ? { observers } : {}),
        ...(watch.length ? { watch } : {}),
        ...(observerAnswers.length ? { observerAnswers } : {}),
        ...(moleTasks ? { moleTasks } : {}),
        vote: d.eliminatedReason ?? null,
        ballots:
          anonymous || ballotsRaw.length === 0
            ? anonymous
              ? null
              : []
            : ballotsRaw.map((b) => `${b.voterName} → ${b.targetUid ? b.targetName : 'No vote'}`),
        night: d.nightSummary ? modernNightText(d.nightSummary) : null,
        ...(suspicion.length ? { suspicion } : {}),
        ...(haunts.length ? { haunts } : {}),
        ...(gossip.length ? { gossip } : {}),
      };
    });
}
