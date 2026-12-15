import type { PublicGameState } from '../types/game';
import { modernNightText } from './wording.ts';

export interface CaseFileDay {
  day: number;
  squads: Array<{
    name: string;
    members: string[];
    outcome: 'CLEAN' | 'SABOTAGED' | null;
    tempted?: boolean;
    missedGoal?: boolean;
    summary: string | null;
  }>;
  vote: string | null;
  /** "Ana → Ben" lines; null on anonymous-ballot days */
  ballots: string[] | null;
  night: string | null;
}

/**
 * The game so far, one day at a time, oldest first. Only public information: squads and their
 * results, the vote outcome and named ballots (except on anonymous-ballot days), night news.
 */
export function buildCaseFile(pub: PublicGameState): CaseFileDay[] {
  const nameOf = (uid: string) => pub.players?.[uid]?.displayName ?? 'Unknown';
  return Object.values(pub.history?.days ?? {})
    .filter((d) => d && typeof d.day === 'number' && d.day >= 1)
    .sort((a, b) => a.day - b.day)
    .map((d) => {
      const ballotsRaw = Array.isArray(d.voteRevealOrder) ? d.voteRevealOrder : [];
      const anonymous = ballotsRaw.some((b) => String(b.voterUid).startsWith('anon_'));
      return {
        day: d.day,
        squads: (d.squads ?? []).map((sq) => {
          const r = d.squadResults?.[sq.squadId];
          return {
            name: sq.name,
            members: (sq.memberUids ?? []).map(nameOf),
            outcome: r?.outcome ?? null,
            ...(r?.tempted ? { tempted: true } : {}),
            ...(r?.missedGoal ? { missedGoal: true } : {}),
            summary: r?.summary ?? null,
          };
        }),
        vote: d.eliminatedReason ?? null,
        ballots:
          anonymous || ballotsRaw.length === 0
            ? anonymous
              ? null
              : []
            : ballotsRaw.map((b) => `${b.voterName} → ${b.targetUid ? b.targetName : 'No vote'}`),
        night: d.nightSummary ? modernNightText(d.nightSummary) : null,
      };
    });
}
