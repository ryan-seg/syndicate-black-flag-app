// Builds a single high-signal "What Just Happened" popup whenever a notable public event occurs
// (banishment/elimination, overnight attack/injury, mission sabotage/clean sweep, Tide/Wildcard,
// or entering the Finale) so players immediately see it on opening the app.
import { causeUnknown, failureHeadline } from './missionResult.ts';
import { isOneVoteFinale } from '../../server/src/game/finalVote.ts';
import { isV10, isV11 } from '../config/unlocks.ts';
import { blindEliminationsOn } from '../../server/src/setupRules.ts';
import { WILDCARD_EVENTS } from '../config/events.ts';
import type { ThemeCopy } from '../config/themes';
import { getActiveFeatures } from '../config/unlocks.ts';
import type { DayHistory, GameConfig, PublicGameState } from '../types/game';
import { parseNight } from './clues.ts';
import { modernNightText } from './wording.ts';

export interface NotableEvent {
  /** Deterministic key stored in localStorage so each player sees each event once. */
  id: string;
  tone: 'danger' | 'accent' | 'good';
  eyebrow: string;
  title: string;
  lines: string[];
  canWatchReveal?: boolean;
  canShareDispatch?: boolean;
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join('');
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export function buildNotableEvent(
  pub: PublicGameState,
  config: GameConfig,
  copy: ThemeCopy
): NotableEvent | null {
  if (pub.phase === 'LOBBY' || pub.phase === 'DAY_0' || pub.phase === 'DEBRIEF') return null;

  const days = pub.history?.days ?? {};
  const today: DayHistory | undefined = days[String(pub.day)];
  const yesterday: DayHistory | undefined = pub.day > 1 ? days[String(pub.day - 1)] : undefined;
  const players = Object.values(pub.players ?? {});
  const stillIn = players.filter((p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED').length;
  const nameOf = (uid?: string | null) => (uid && pub.players?.[uid]?.displayName) || 'Someone';

  // 1. Entering the Finale (Fire Pit, Fire-Pit Revote Runoff, or Final Vote)
  if (pub.phase === 'FINALE') {
    const runoffUids =
      (config.firePitFinale || pub.endgameMode === 'fire_pit') && Array.isArray(pub.firePitRunoffUids) && pub.firePitRunoffUids.length > 1
        ? pub.firePitRunoffUids
        : null;
    if (runoffUids) {
      const tiedNames = joinNames(runoffUids.map(nameOf));
      return {
        id: `${pub.gameId}:finale-runoff:d${pub.day}:${runoffUids.join('_')}`,
        tone: 'danger',
        eyebrow: `DAY ${pub.day} • FIRE-PIT REVOTE RUNOFF`,
        title: `Tied vote! Revote between ${tiedNames}`,
        lines: [
          `The Fire-Pit banishment vote tied between ${tiedNames}.`,
          'Make your final plea in WhatsApp and vote again between the tied players only. If it ties again, a random draw decides.',
        ],
        canShareDispatch: false,
      };
    }
    if (pub.endgameMode === 'fire_pit' && Number(pub.firePitStep || 1) >= 2 && isV10(config)) {
      return {
        id: `${pub.gameId}:finale-step2:d${pub.day}`,
        tone: 'danger',
        eyebrow: `DAY ${pub.day} • FINAL CHOICE`,
        title: pub.firePitSecretUid ? `${nameOf(pub.firePitSecretUid)} is banished` : 'Nobody was banished',
        lines: [
          pub.firePitSecretUid ? 'Their side stays secret until the game ends.' : 'The first vote sent nobody out.',
          `Trust the Room if you think every ${copy.hiddenRank} is gone, or banish one more. A wrong call loses the game.`,
        ],
        canShareDispatch: false,
      };
    }
    if (pub.finaleRunoff) {
      const tied = pub.finaleRunoff.tiedUids;
      return {
        id: `${pub.gameId}:final-revote:d${pub.day}:${tied.join('_')}`,
        tone: 'danger',
        eyebrow: `DAY ${pub.day} • FINAL REVOTE`,
        title: `Tied! Vote again between ${joinNames(tied.map(nameOf))}`,
        lines: ['You have one hour. If it ties again, it’s decided at random.'],
        canShareDispatch: false,
      };
    }
    const oneVote = isOneVoteFinale(config);
    const left = Number(pub.dossierTargetCount || 1);
    const lines: string[] = [];
    const overnight = today?.nightSummary ? modernNightText(today.nightSummary) : null;
    if (overnight) lines.push(overnight);
    lines.push(
      oneVote
        ? `${stillIn} players left, and ${left} ${left === 1 ? `is a ${copy.hiddenRank}` : `are ${copy.hiddenRank}s`}. One vote decides it: name ${left === 1 ? 'your suspect' : `${left} suspects`}, and write a final plea if you want one.`
        : pub.endgameMode === 'fire_pit'
        ? `${stillIn} players left. It's the Fire Pit: vote to banish someone.`
        : pub.endgameMode === 'final_dossier'
        ? `${stillIn} players left. It's the Final Dossier: name your suspects, and the most-named are all arrested at once.`
        : config.firePitFinale
        ? `${stillIn} players left. Vote to Banish Again, or vote End Game if you believe every ${copy.hiddenRank} is gone.`
        : `${stillIn} players left. One final vote decides who wins.`
    );
    const hasCasualty = Boolean(overnight && /eliminated|injured/i.test(overnight));
    return {
      id: `${pub.gameId}:finale:d${pub.day}:${stillIn}`,
      tone: hasCasualty ? 'danger' : 'accent',
      eyebrow: `DAY ${pub.day} • FINALE`,
      title:
        oneVote
          ? 'The Final Vote is open!'
          : pub.endgameMode === 'final_dossier'
          ? 'The Final Dossier is open!'
          : config.firePitFinale || pub.endgameMode === 'fire_pit'
            ? 'The Fire-Pit Finale is live!'
            : 'The Final Vote is open!',
      lines,
      canShareDispatch: true,
    };
  }

  // 2. Vote result (REVEAL, or NIGHT right after vote in 3-phase / after reveal)
  if (
    pub.phase === 'REVEAL' ||
    (pub.phase === 'NIGHT' &&
      Boolean(today?.eliminatedUid || today?.warnedUid || today?.eliminatedReason || (today?.voteRevealOrder?.length ?? 0) > 0))
  ) {
    if (!today) return null;
    const canWatchReveal = (today.voteRevealOrder?.length ?? 0) > 0;
    const elimUid = today.eliminatedUid ?? null;
    const warnedUid = today.warnedUid ?? null;
    const lines: string[] = [];

    if (elimUid) {
      const elimName = nameOf(elimUid);
      const faction = pub.players?.[elimUid]?.revealedFaction;
      const blind = blindEliminationsOn(config, Number(pub.day || 1));
      if (!blind && faction) {
        const factionName =
          faction === 'HIDDEN'
            ? copy.hiddenFaction
            : faction === 'NEUTRAL'
              ? copy.neutralFaction
              : copy.loyalFaction;
        lines.push(`${elimName} was one of ${factionName}.`);
      } else if (blind) {
        lines.push('Their true allegiance stays hidden until the end of the game.');
      } else if (isV11(config)) {
        lines.push('Their side is revealed in the morning.');
      }
      if (today.eliminatedReason) lines.push(today.eliminatedReason);
      lines.push(`${stillIn} players still in play.`);
      return {
        id: `${pub.gameId}:d${pub.day}:vote:${elimUid}`,
        tone: faction === 'HIDDEN' ? 'good' : 'danger',
        eyebrow: `DAY ${pub.day} • ${copy.eveningPhase.toUpperCase()} RESULT`,
        title: `${elimName} was ${copy.eliminatedVerb.toLowerCase()}!`,
        lines,
        canWatchReveal,
        canShareDispatch: true,
      };
    }

    if (warnedUid) {
      const warnedName = nameOf(warnedUid);
      if (today.eliminatedReason) lines.push(today.eliminatedReason);
      lines.push('Day 1 warning vote — nobody leaves today, but they are officially on notice.');
      return {
        id: `${pub.gameId}:d${pub.day}:warn:${warnedUid}`,
        tone: 'accent',
        eyebrow: `DAY ${pub.day} • WARNING VOTE`,
        title: `${warnedName} is the top suspect!`,
        lines,
        canWatchReveal,
        canShareDispatch: true,
      };
    }

    if (today.eliminatedReason) {
      lines.push(today.eliminatedReason);
      lines.push(`${stillIn} players still in play.`);
      return {
        id: `${pub.gameId}:d${pub.day}:vote:none`,
        tone: 'accent',
        eyebrow: `DAY ${pub.day} • ${copy.eveningPhase.toUpperCase()} RESULT`,
        title: `No one was ${copy.eliminatedVerb.toLowerCase()} today`,
        lines,
        canWatchReveal,
        canShareDispatch: true,
      };
    }
    return null;
  }

  // 3. Morning / start of a new day (overnight news, dawn results, Tide, Wildcards)
  if (pub.phase === 'MORNING' || pub.phase === 'MIDDAY') {
    const nightEvents = parseNight(yesterday?.nightSummary);
    const killed = nightEvents.filter((e) => e.kind === 'killed' && e.name);
    const injured = nightEvents.filter((e) => e.kind === 'injured' && e.name);
    const silenced = nightEvents.filter((e) => e.kind === 'silenced' && e.name);
    const protectedEvt = nightEvents.filter((e) => e.kind === 'protected' && e.name);

    const dawnSab = yesterday?.resultsAtDawn
      ? Object.values(yesterday.squadResults ?? {}).filter((r) => r.outcome === 'SABOTAGED')
      : [];
    const features = getActiveFeatures(config, pub.day);
    const activeEvent =
      features.wildcards && pub.activeEventId
        ? WILDCARD_EVENTS.find((e) => e.id === pub.activeEventId)
        : undefined;
    const hasTide = Boolean(today?.highTide || today?.comeback?.secondWind || today?.comeback?.lastStand);
    const quietNight = pub.day >= 2 && Boolean(yesterday?.nightSummary);

    if (
      killed.length === 0 &&
      injured.length === 0 &&
      silenced.length === 0 &&
      protectedEvt.length === 0 &&
      dawnSab.length === 0 &&
      !hasTide &&
      !activeEvent &&
      !quietNight
    ) {
      return null;
    }

    let tone: NotableEvent['tone'] = 'accent';
    let title = `Day ${pub.day} Briefing`;
    const lines: string[] = [];

    if (killed.length > 0) {
      tone = 'danger';
      const names = joinNames(killed.map((k) => k.name!));
      title = `${names} ${killed.length === 1 ? 'was' : 'were'} eliminated overnight!`;
      if (yesterday?.nightSummary) lines.push(modernNightText(yesterday.nightSummary));
    } else if (injured.length > 0) {
      tone = 'danger';
      const names = joinNames(injured.map((k) => k.name!));
      title = `${names} ${injured.length === 1 ? 'was' : 'were'} injured overnight!`;
      if (yesterday?.nightSummary) lines.push(modernNightText(yesterday.nightSummary));
    } else if (silenced.length > 0) {
      tone = 'danger';
      title = `${joinNames(silenced.map((k) => k.name!))} ${silenced.length === 1 ? 'was' : 'were'} silenced overnight!`;
      lines.push('Still in the game, but no vote this evening. A second hit takes a player out.');
    } else if (protectedEvt.length > 0) {
      tone = 'good';
      const names = joinNames(protectedEvt.map((k) => k.name!));
      title = `${names} survived a night ambush!`;
      if (yesterday?.nightSummary) lines.push(modernNightText(yesterday.nightSummary));
    } else if (dawnSab.length > 0) {
      tone = 'danger';
      title = `Dawn reveal: ${joinNames(dawnSab.map((r) => r.name))} sabotaged!`;
      dawnSab.forEach((r) => lines.push(r.summary));
    } else if (today?.highTide) {
      tone = 'accent';
      title = 'High Tide: missions count double today!';
      lines.push('This is the final day before the Finale — clean wins and sabotage both count double.');
    } else if (today?.comeback?.secondWind || today?.comeback?.lastStand) {
      tone = 'accent';
      title = 'The Tide has turned today!';
      lines.push(
        today.comeback.secondWind
          ? `The Tide favours ${copy.loyalFaction} today.`
          : `The Tide favours ${copy.hiddenFaction} today.`
      );
    } else if (activeEvent) {
      tone = 'accent';
      title = `Today's Twist: ${activeEvent.title}`;
      lines.push(activeEvent.description);
    } else if (quietNight) {
      tone = 'good';
      title = 'A quiet night — nobody was attacked';
      if (yesterday?.nightSummary) lines.push(modernNightText(yesterday.nightSummary));
    }

    // Rules v11: yesterday's banished player's side comes out this morning
    const out = isV11(config) ? pub.players?.[yesterday?.eliminatedUid ?? ''] : undefined;
    if (out?.revealedFaction) {
      const caught = out.revealedFaction === 'HIDDEN';
      const side = `${out.displayName} was ${caught ? `one of ${copy.hiddenFaction}` : `one of ${copy.loyalFaction}`}`;
      if (title.startsWith('A quiet night')) {
        title = `${side}!`;
        tone = caught ? 'good' : 'danger';
      } else lines.unshift(`Voted out yesterday: ${side}.`);
    }

    if (dawnSab.length > 0 && (killed.length > 0 || injured.length > 0 || protectedEvt.length > 0)) {
      lines.push(`Yesterday's missions: ${joinNames(dawnSab.map((r) => r.name))} sabotaged.`);
    }
    if (today?.highTide && !title.startsWith('High Tide')) {
      lines.push('High Tide: missions count double today.');
    }
    if (activeEvent && !title.startsWith("Today's Twist")) {
      lines.push(`Twist — ${activeEvent.title}: ${activeEvent.description}`);
    }
    if (yesterday?.haunts && yesterday.haunts.length > 0) {
      lines.push(`Haunting from beyond: “${yesterday.haunts[0]}”`);
    }

    const sig = killed.length
      ? `kill_${killed.map((k) => k.name).join('_')}`
      : injured.length
        ? `inj_${injured.map((k) => k.name).join('_')}`
        : protectedEvt.length
          ? `prot_${protectedEvt.map((k) => k.name).join('_')}`
          : dawnSab.length
            ? 'dawn_sab'
            : activeEvent
              ? `evt_${activeEvent.id}`
              : today?.highTide
                ? 'hightide'
                : 'quiet';

    return {
      id: `${pub.gameId}:d${pub.day}:dawn:${sig}`,
      tone,
      eyebrow: `DAY ${pub.day} • OVERNIGHT NEWS`,
      title,
      lines: lines.slice(0, 4),
      canShareDispatch: true,
    };
  }

  // 4. Evening (missions just closed)
  if (pub.phase === 'EVENING' && today) {
    if (today.resultsPending) {
      const delta = Number(today.resultsPending.dangerChange || 0);
      return {
        id: `${pub.gameId}:d${pub.day}:mission:pending:${delta}`,
        tone: delta > 0 ? 'danger' : 'good',
        eyebrow: `DAY ${pub.day} • ${copy.middayPhase.toUpperCase()} CLOSED`,
        title:
          delta > 0
            ? `Sabotage detected! (${copy.dangerMeterName} +${delta}%)`
            : 'No sabotage detected today',
        lines: [
          delta > 0
            ? 'Which team was sabotaged stays hidden until dawn. Debate and cast your vote now.'
            : 'Team details reveal at dawn. Discuss in WhatsApp and cast your vote.',
        ],
        canShareDispatch: true,
      };
    }

    const results = Object.values(today.squadResults ?? {});
    if (results.length === 0) return null;
    const failed = results.filter((r) => r.outcome === 'SABOTAGED');

    if (failed.length > 0) {
      const allMissed = failed.every((r) => r.missedGoal);
      const unknown = failed.some(causeUnknown);
      const anyTempted = failed.some((r) => r.tempted);
      const names = joinNames(failed.map((r) => r.name));
      const lines = failed.map((r) => r.summary);
      if (!allMissed && !anyTempted && today.observers && today.observers.length > 0) {
        const obsNames = joinNames(today.observers.map(nameOf));
        lines.push(
          unknown
            ? `Observers (${obsNames}) watched, so they weren’t part of it.`
            : `Observers (${obsNames}) watched from outside and are cleared of this sabotage.`
        );
      }
      return {
        id: `${pub.gameId}:d${pub.day}:mission:fail:${failed.map((r) => r.squadId).join('_')}`,
        tone: allMissed ? 'accent' : 'danger',
        eyebrow: `DAY ${pub.day} • ${copy.middayPhase.toUpperCase()} REPORT`,
        title: unknown
          ? failureHeadline(failed, names)
          : allMissed
          ? `${names} missed the mission goal`
          : anyTempted
            ? `${names} came back dirty!`
            : `${names} ${failed.length === 1 ? 'was' : 'were'} sabotaged!`,
        lines: lines.slice(0, 4),
        canShareDispatch: true,
      };
    }

    const lines = results.map((r) => r.summary);
    if (results.some((r) => r.shieldAwarded)) {
      lines.push('1 teammate secretly drew tonight’s Night Shield.');
    }
    return {
      id: `${pub.gameId}:d${pub.day}:mission:clean`,
      tone: 'good',
      eyebrow: `DAY ${pub.day} • ${copy.middayPhase.toUpperCase()} REPORT`,
      title: 'Clean sweep — all missions succeeded!',
      lines: lines.slice(0, 4),
      canShareDispatch: true,
    };
  }

  return null;
}
