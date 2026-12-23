import { causeUnknown } from './missionResult.ts';
import type { PublicGameState } from '../types/game';

export interface EvidenceChip {
  text: string;
  tone: 'bad' | 'good' | 'neutral';
}

/**
 * Public facts about a player that help decide a vote, most recent first. Only uses what the
 * app already shows everyone: squad results, named ballots (never anonymous-ballot days) and
 * public marks such as a warning or being compromised.
 */
export function playerEvidence(pub: PublicGameState, uid: string, max = 3): EvidenceChip[] {
  const chips: EvidenceChip[] = [];
  const player = pub.players?.[uid];
  if (!player) return chips;
  if (player.status === 'COMPROMISED') chips.push({ text: 'Injured', tone: 'neutral' });
  if (player.warnedDay) chips.push({ text: `Top suspect Day ${player.warnedDay}`, tone: 'bad' });
  if (pub.recruitSpotlightUid === uid) {
    chips.push({ text: "Under spotlight (can't be recruited)", tone: 'neutral' });
  }

  const days = pub.history?.days ?? {};
  for (let d = pub.day; d >= 1 && chips.length < max; d--) {
    const h = days[String(d)];
    if (!h) continue;
    const squad = (h.squads ?? []).find((s) => (s.memberUids ?? []).includes(uid));
    const result = squad ? h.squadResults?.[squad.squadId] : undefined;
    const inPair = !result?.handoff || result.handoff.courierUid === uid || result.handoff.receiverUid === uid;
    if (squad && result && !inPair) {
      // A lookout on the handoff never held the cards
      chips.push({ text: `Day ${d}: lookout on ${squad.name}'s handoff`, tone: 'neutral' });
    } else if (squad && result) {
      chips.push(
        result.handoff && result.outcome === 'SABOTAGED'
          ? { text: `Day ${d}: in the pair that played a dirty card`, tone: 'bad' }
          : result.outcome === 'SABOTAGED' && result.missedGoal
          ? { text: `Day ${d}: ${squad.name} missed goal`, tone: 'neutral' }
          : result.outcome === 'SABOTAGED' && causeUnknown(result)
          ? { text: `Day ${d}: ${squad.name} failed`, tone: 'bad' }
          : result.outcome === 'SABOTAGED'
          ? { text: `Day ${d}: ${squad.name} ${result.tempted ? 'came back dirty' : 'sabotaged'}`, tone: 'bad' }
          : { text: `Day ${d}: ${squad.name} clean`, tone: 'good' }
      );
    } else if (!squad && Array.isArray(h.observers) && h.observers.includes(uid)) {
      const dayResults = Object.values(h.squadResults ?? {});
      const hadGenuineSabotage = dayResults.some(
        (r) => r.outcome === 'SABOTAGED' && !r.missedGoal && !r.tempted
      );
      const watchEntry = dayResults
        .flatMap((r) => r.watch ?? [])
        .find((w) => w.name === player.displayName);
      if (hadGenuineSabotage) {
        chips.push({
          text: dayResults.some(causeUnknown) ? `Day ${d}: watched the failed mission` : `Day ${d}: Observer (cleared of sabotage)`,
          tone: 'good',
        });
      } else if (watchEntry) {
        chips.push({
          text: `Day ${d}: Watchtower called ${watchEntry.call === 'CLEAN' ? 'clean' : 'sabotaged'} ${watchEntry.right ? '✓' : '✗'}`,
          tone: 'neutral',
        });
      } else if (dayResults.length > 0) {
        chips.push({ text: `Day ${d}: Observer`, tone: 'neutral' });
      }
    }
    if (chips.length >= max) break;

    if (h.captainUid === uid) {
      chips.push({ text: `Day ${d}: Captain`, tone: 'neutral' });
    }
    if (chips.length >= max) break;

    const ballot = (h.voteRevealOrder ?? []).find((b) => b.voterUid === uid);
    if (ballot && !String(ballot.voterUid).startsWith('anon_')) {
      chips.push({
        text: ballot.targetUid ? `Day ${d}: voted ${ballot.targetName}` : `Day ${d}: didn't vote for anyone`,
        tone: 'neutral',
      });
    }
    if (chips.length >= max) break;

    const susp = (h.suspicionBoard ?? []).find((s) => s.uid === uid && s.count >= 2);
    if (susp) {
      chips.push({ text: `Night ${d}: suspected by ${susp.count}`, tone: 'neutral' });
    }
  }
  return chips.slice(0, max);
}
