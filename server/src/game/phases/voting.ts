// Voting & finale phase handlers: Fire Pit finale, EVENING/FINALE banishment votes, and legacy REVEAL -> NIGHT.
import { reasonForBallot } from '../voteReasons.ts';
import { countFinalVote, FINAL_REVOTE_MS, isOneVoteFinale, namesPerBallot, publishPleas } from '../finalVote.ts';
import { blindEliminationsOn } from '../../setupRules.ts';
import type * as admin from 'firebase-admin';
import {
  SMALL_TABLE_MAX,
  addPlayerNotice,
  applyShortPhaseAutoPause,
  resolveTheme,
  shuffle,
  threePhaseDayOn,
} from '../core.ts';
import { enterDebriefServer } from '../endGame.ts';
import { ANONYMOUS_BALLOT_EVENTS, RUNOFF_EVENTS } from '../missions.ts';
import { scorePredictions } from '../predictions.ts';
import { isV10Rules, runoffCandidates } from '../rulesV10.ts';
import { dayOneLean, isV11Rules } from '../rulesV11.ts';
import { teamLeaderUpdates } from '../teamLeader.ts';
import { nameWheelOn, spinPath, wheelSpin } from '../wheel.ts';
import { buildNightEntryExtras } from '../night.ts';
import { computePhaseDeadline } from '../schedule.ts';
import { applyDangerReload, isV8Rules } from '../shortlist.ts';
import {
  resolveFinalDossier,
  resolveFirePitStep2,
  selectEndgameMode,
} from '../hybridEndgame.ts';
import { evaluateWinConditions } from '../winConditions.ts';
import { themeTerms, withRankArticle } from '../themeWords.ts';

export async function handleFirePitFinale(
  gameRef: admin.database.Reference,
  game: any,
  pub: any,
  config: any,
  secrets: Record<string, any>,
  theme: ReturnType<typeof resolveTheme>,
  now: number
): Promise<void> {
  const voteSubs = game.submissions?.[`day_${pub.day}`]?.vote || {};
  const active = Object.values(pub.players || {}).filter(
    (p: any) => p.status === 'ACTIVE' || p.status === 'COMPROMISED'
  ) as Array<any>;
  const activeRunoff: string[] = Array.isArray(pub.firePitRunoffUids)
    ? pub.firePitRunoffUids.filter((u: string) => active.some((a) => a.uid === u))
    : [];
  const inRunoff = activeRunoff.length > 1;

  const tallies: Record<string, number> = {};
  let banishCount = 0;
  let endVotes = 0;
  for (const p of active) {
    const sub = voteSubs[p.uid];
    if (!sub) continue;
    const target = typeof sub.targetUid === 'string' ? sub.targetUid : null;
    if (inRunoff) {
      if (target && target !== p.uid && activeRunoff.includes(target)) {
        banishCount++;
        tallies[target] = (tallies[target] || 0) + 1;
      }
    } else if (target && target !== p.uid && active.some((a) => a.uid === target)) {
      banishCount++;
      tallies[target] = (tallies[target] || 0) + 1;
    } else if (!target) {
      endVotes++;
    }
  }

  if (!inRunoff && banishCount === 0) {
    // Every ballot said "End Game" — or nobody voted at all, which ends it the same way
    // rather than looping the Fire Pit forever.
    const hiddenAlive = active.filter((p) => secrets[p.uid]?.faction === 'HIDDEN').length;
    const how = endVotes > 0 ? 'Unanimous vote to End Game at the Fire Pit' : 'No banishment votes at the Fire Pit';
    await enterDebriefServer(
      gameRef,
      game,
      hiddenAlive > 0 ? 'HIDDEN' : 'LOYAL',
      hiddenAlive > 0
        ? `${how} — a Hidden player remained!`
        : `${how} — all Hidden players were eliminated!`
    );
    return;
  }

  const tiedTop =
    inRunoff && banishCount === 0
      ? activeRunoff
      : (() => {
          const maxFireVotes = Math.max(...Object.values(tallies));
          return Object.entries(tallies)
            .filter(([, cnt]) => cnt === maxFireVotes)
            .map(([uid]) => uid);
        })();

  // First tie at the Fire Pit: open a revote runoff restricted to the tied players
  // instead of immediately breaking the tie at random.
  if (!inRunoff && tiedTop.length > 1) {
    const runoffDeadline = now + 1800_000;
    const runoffUpdates: Record<string, any> = {
      [`submissions/day_${pub.day}/vote`]: null,
      'public/firePitRunoffUids': tiedTop,
      'public/phaseEndsAt': runoffDeadline,
      'public/graceFor': null,
      'serverMeta/earlyAdvanceAt': null,
      'serverMeta/jitterScheduledForPhase': null,
    };
    applyShortPhaseAutoPause(runoffUpdates, 'FINALE', config, runoffDeadline, now, pub.players);
    Object.keys(pub.players || {}).forEach((u) => {
      runoffUpdates[`public/players/${u}/hasSubmittedPhase`] = false;
    });
    await gameRef.update(runoffUpdates);
    return;
  }

  let topUid = tiedTop[Math.floor(Math.random() * tiedTop.length)];
  if (tiedTop.length > 1 && theme === 'pirates' && pub.captainUid && !tiedTop.includes(pub.captainUid)) {
    const capPick = voteSubs[pub.captainUid]?.targetUid;
    if (capPick && tiedTop.includes(capPick)) topUid = capPick;
  }
  if (topUid && pub.players?.[topUid]) {
    const existingFinaleRounds = Array.isArray(game.serverMeta?.finaleBallots?.[`day_${pub.day}`])
      ? [...game.serverMeta.finaleBallots[`day_${pub.day}`]]
      : [];
    const roundBallots = active
      .map((p) => ({
        voterUid: p.uid,
        targetUid: typeof voteSubs[p.uid]?.targetUid === 'string' ? voteSubs[p.uid].targetUid : null,
        weight: 1,
      }))
      .filter((b) => Boolean(b.targetUid));
    existingFinaleRounds.push({ eliminatedUid: topUid, ballots: roundBallots });

    const firePitUpdates: Record<string, any> = {
      [`public/players/${topUid}/status`]: 'ELIMINATED',
      [`public/players/${topUid}/eliminatedDay`]: pub.day,
      [`public/players/${topUid}/eliminatedBy`]: 'vote',
      [`public/players/${topUid}/revealedFaction`]: secrets[topUid]?.faction || 'LOYAL',
      'public/firePitRunoffUids': null,
      [`serverMeta/finaleBallots/day_${pub.day}`]: existingFinaleRounds,
    };
    addPlayerNotice(firePitUpdates, topUid, 'voted_out', Number(pub.day || 1), { finale: true });
    await gameRef.update(firePitUpdates);
  }

  const refreshed = (await gameRef.get()).val();
  const remaining = Object.values(refreshed.public.players || {}).filter(
    (p: any) => p.status === 'ACTIVE' || p.status === 'COMPROMISED'
  ) as Array<any>;
  const hiddenLeft = remaining.filter((p) => refreshed.secrets?.[p.uid]?.faction === 'HIDDEN').length;

  if (hiddenLeft === 0 || remaining.length <= 2) {
    await enterDebriefServer(
      gameRef,
      refreshed,
      hiddenLeft > 0 ? 'HIDDEN' : 'LOYAL',
      hiddenLeft > 0
        ? 'Down to the final two — a Hidden player survived the Fire Pit!'
        : 'Final Fire Pit banishment eliminated the last Hidden player!'
    );
  } else {
    const nextRoundDeadline = now + 1800_000;
    const resetUpdates: Record<string, any> = {
      [`submissions/day_${pub.day}/vote`]: null,
      'public/firePitRunoffUids': null,
      'public/phaseEndsAt': nextRoundDeadline,
      'public/graceFor': null,
      'serverMeta/earlyAdvanceAt': null,
      'serverMeta/jitterScheduledForPhase': null,
    };
    applyShortPhaseAutoPause(resetUpdates, 'FINALE', config, nextRoundDeadline, now, refreshed.public.players);
    Object.keys(refreshed.public.players || {}).forEach((u) => {
      resetUpdates[`public/players/${u}/hasSubmittedPhase`] = false;
    });
    await gameRef.update(resetUpdates);
  }
  return;
}

export async function handleEveningVote(
  gameRef: admin.database.Reference,
  game: any,
  pub: any,
  config: any,
  secrets: Record<string, any>,
  serverMeta: Record<string, any>,
  theme: ReturnType<typeof resolveTheme>,
  now: number
): Promise<void> {
  const isFinale = pub.phase === 'FINALE';
  const voteSubs = game.submissions?.[`day_${pub.day}`]?.vote || {};
  const suppressedUid = serverMeta.suppressedUid || null;
  const aliveAll = Object.values(pub.players || {}).filter(
    (p: any) => p.status === 'ACTIVE' || p.status === 'COMPROMISED'
  ) as Array<any>;
  // Compromised players keep their vote at small tables (all games): losing one of 4–7
  // votes skews the evening, and can leave the last Hidden impossible to vote out.
  const allowCompromisedVote =
    isFinale ||
    aliveAll.length <= 3 ||
    Object.keys(pub.players || {}).length <= SMALL_TABLE_MAX;
  const activePlayers = aliveAll.filter(
    (p: any) => p.status === 'ACTIVE' || allowCompromisedVote
  );

  const tallies: Record<string, number> = {};
  const revealOrder: any[] = [];
  const updates: Record<string, any> = {
    'serverMeta/suppressedUid': null,
    'serverMeta/jitterScheduledForPhase': null,
  };

  const v8 = isV8Rules(config);
  const isRedAlertEvening = !v8 && !isFinale && (Boolean(pub.redAlert) || (pub.dangerMeter || 0) >= 100);
  const v11 = isV11Rules(config);
  // Voting before a revote counts as turning up, even if the revote itself was missed
  const votedBefore: Record<string, boolean> =
    (v11 && !isFinale && serverMeta.votedBeforeRunoff?.[`day_${pub.day}`]) || {};
  const surrenderedToday = new Set<string>(
    !isRedAlertEvening && Array.isArray(serverMeta.surrenderedVotes?.[`day_${pub.day}`])
      ? serverMeta.surrenderedVotes[`day_${pub.day}`]
      : []
  );

  for (const p of activePlayers) {
    // Rules v10: silenced last night. No vote, no missed-vote strike, and an Extra Ballot is kept
    if (p.silenced && !isFinale) continue;
    const sub = voteSubs[p.uid];
    const surrendered = surrenderedToday.has(p.uid);
    let targetUid: string | null = null;
    if (p.busyToday || surrendered || (!sub && votedBefore[p.uid])) {
      updates[`public/players/${p.uid}/afkMisses`] = 0;
    } else if (sub) {
      // Ignore ballots for players who are out, unknown, or the voter themselves
      const t = typeof sub.targetUid === 'string' ? sub.targetUid : null;
      targetUid = t && t !== p.uid && aliveAll.some((a: any) => a.uid === t) ? t : null;
      updates[`public/players/${p.uid}/afkMisses`] = 0;
    } else {
      const misses = (p.afkMisses || 0) + 1;
      updates[`public/players/${p.uid}/afkMisses`] = misses;
      // Rules v8 uses 3 missed votes across all sizes; pre-v8 keeps 3 at small tables / 2 at 8+p.
      const allowedMisses =
        v8 || Object.keys(pub.players || {}).length <= SMALL_TABLE_MAX ? 3 : 2;
      if (misses >= allowedMisses) {
        updates[`public/players/${p.uid}/status`] = 'AFK_REMOVED';
        addPlayerNotice(updates, p.uid, 'afk_removed', Number(pub.day || 1), { misses });
      } else if (misses === allowedMisses - 1) {
        addPlayerNotice(updates, p.uid, 'afk_warning', Number(pub.day || 1), { misses, allowed: allowedMisses });
      }
    }

    const nullified = suppressedUid === p.uid || surrendered;
    // Kept for Day 2 when Day 1 is lean: with 5 players a doubled vote lets two people send someone out
    const extra = !dayOneLean(config, pub.day) && Boolean(secrets[p.uid]?.activePerks?.extraBallot);
    if (extra) updates[`secrets/${p.uid}/activePerks/extraBallot`] = false;
    const weight = nullified ? 0 : extra ? 2 : 1;

    if (targetUid && weight > 0) {
      tallies[targetUid] = (tallies[targetUid] || 0) + weight;
    }

    // Only beside a ballot that was really cast as they wrote it
    const why =
      sub && !p.busyToday && !surrendered && (sub.targetUid ?? null) === targetUid
        ? reasonForBallot({ config, public: pub, secrets }, p.uid, targetUid)
        : null;
    revealOrder.push({
      voterUid: p.uid,
      voterName: p.displayName,
      targetUid,
      targetName: targetUid ? pub.players[targetUid]?.displayName || 'Unknown' : 'No vote',
      weight,
      nullified,
      ...(why ? { reason: why } : {}),
    });
  }

  // Ghost ballots only count for today: the voter must actually be eliminated and the target
  // must still be in play. They are cleared after every tally so yesterday's pick never
  // carries over into later days.
  const colBallots = Object.entries(game.eliminatedChat?.collectiveBallots || {})
    .filter(([voterUid, target]) => {
      if (typeof target !== 'string' || !target) return false;
      if (pub.players?.[voterUid]?.status !== 'ELIMINATED') return false;
      const st = pub.players?.[target]?.status;
      return st === 'ACTIVE' || st === 'COMPROMISED';
    })
    .map(([, target]) => target as string);
  updates['eliminatedChat/collectiveBallots'] = null;
  const colWeight = config.scaling?.eliminatedCollectiveVoteWeight || 0;
  if (colBallots.length > 0 && colWeight > 0) {
    const counts: Record<string, number> = {};
    colBallots.forEach((t) => {
      if (t) counts[t] = (counts[t] || 0) + 1;
    });
    const topCol = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (topCol) tallies[topCol] = (tallies[topCol] || 0) + colWeight;
  }

  // Nothing else from the first ballot is kept, so an Extra Ballot still counts in the runoff
  const openRunoff = async (candidates: string[]) => {
    const runoffDeadline = now + 3600_000;
    const runoffUpdates: Record<string, any> = {
      [`submissions/day_${pub.day}/vote`]: null,
      'public/eveningRunoffUids': candidates,
      'public/phaseEndsAt': runoffDeadline,
      'public/graceFor': null,
      'serverMeta/earlyAdvanceAt': null,
      'serverMeta/jitterScheduledForPhase': null,
    };
    if (v11) {
      runoffUpdates[`serverMeta/votedBeforeRunoff/day_${pub.day}`] = Object.fromEntries(
        activePlayers.filter((p: any) => voteSubs[p.uid]).map((p: any) => [p.uid, true])
      );
    }
    applyShortPhaseAutoPause(runoffUpdates, 'EVENING', config, runoffDeadline, now, pub.players);
    Object.keys(pub.players || {}).forEach((u) => {
      runoffUpdates[`public/players/${u}/hasSubmittedPhase`] = false;
    });
    await gameRef.update(runoffUpdates);
  };

  // Runoff twist (rules v10): no outright majority sends the top suspects to a second ballot
  const v10 = isV10Rules(config);
  const eveningRunoff: string[] =
    v10 && !isFinale && Array.isArray(pub.eveningRunoffUids) ? pub.eveningRunoffUids : [];
  if (eveningRunoff.length > 1) {
    for (const uid of Object.keys(tallies)) if (!eveningRunoff.includes(uid)) delete tallies[uid];
    updates['public/eveningRunoffUids'] = null;
  } else if (v10 && !isFinale && Number(pub.day || 1) > 1 && RUNOFF_EVENTS.has(String(pub.activeEventId))) {
    const candidates = runoffCandidates(tallies);
    if (candidates) {
      await openRunoff(candidates);
      return;
    }
  }

  let maxVotes = 0;
  let leaders: string[] = [];
  Object.entries(tallies).forEach(([uid, cnt]) => {
    if (cnt > maxVotes) {
      maxVotes = cnt;
      leaders = [uid];
    } else if (cnt === maxVotes) {
      leaders.push(uid);
    }
  });

  // Rules v11: a tie goes to a one-hour revote between the tied players, once
  if (v11 && !isFinale && Number(pub.day || 1) > 1 && leaders.length > 1 && eveningRunoff.length <= 1) {
    await openRunoff(leaders);
    return;
  }

  const isRedAlert = !v8 && !isFinale && (Boolean(pub.redAlert) || (pub.dangerMeter || 0) >= 100);
  const activeRedAlertRunoff: string[] =
    isRedAlert && Array.isArray(pub.redAlertRunoffUids) ? pub.redAlertRunoffUids : [];
  const inRedAlertRunoff = activeRedAlertRunoff.length > 1;
  const tieDelta = Number(config.scaling?.tieVoteDangerDelta ?? 5);

  // During a Red Alert runoff, only count votes cast for the runoff candidates
  if (inRedAlertRunoff) {
    maxVotes = 0;
    leaders = [];
    Object.entries(tallies).forEach(([uid, cnt]) => {
      if (!activeRedAlertRunoff.includes(uid)) return;
      if (cnt > maxVotes) {
        maxVotes = cnt;
        leaders = [uid];
      } else if (cnt === maxVotes) {
        leaders.push(uid);
      }
    });
  }

  let eliminatedUid: string | null = null;
  const terms = themeTerms(config.theme);
  const dangerLabel = config.theme ? terms.dangerMeter : 'Danger';
  const hiddenMany = config.theme ? terms.hiddenFaction : 'Hidden operatives';
  const hiddenOne = config.theme ? terms.hiddenRank : 'Hidden operative';
  const loyalOne = config.theme ? terms.loyalRank : 'Loyal';
  const tieCost = tieDelta > 0 ? ` (+${tieDelta}% ${dangerLabel})` : '';
  let reason = v11 ? `Nobody was voted for${tieCost}.` : `No majority reached (+${tieDelta}% ${dangerLabel}).`;

  const applyV8TieDanger = () => {
    if (tieDelta <= 0) return;
    const isFinalDay = Number(pub.day || 1) >= Number(config.scaling?.targetDays || 5);
    const rel = applyDangerReload(Number(pub.dangerMeter || 0), tieDelta, isFinalDay);
    updates['public/dangerMeter'] = rel.danger;
    if (rel.piercingEarned > 0) {
      const nextPiercing = Number(serverMeta.piercingBullets || 0) + rel.piercingEarned;
      updates['serverMeta/piercingBullets'] = nextPiercing;
      updates['covert/piercingBullets'] = nextPiercing;
      updates['public/piercingBulletReady'] = true;
    }
    if (rel.finalDayTraitorEdge) updates['public/finalDayTraitorEdge'] = true;
  };

  if (v8 && !isFinale && Number(pub.day || 1) === 1) {
    // Rules v8 Day 1 Majority Rule: strict >50% of living players required to banish.
    // Otherwise no banishment, 0% Danger added, and all ballots are revealed to fuel Day 2.
    const needed = Math.floor(aliveAll.length / 2) + 1;
    if (leaders.length === 1 && maxVotes >= needed) {
      eliminatedUid = leaders[0];
      reason = `${pub.players[eliminatedUid]?.displayName} reached a Day 1 majority (${maxVotes}/${aliveAll.length}).`;
    } else {
      reason = `Day 1 ended with no strict majority (needed ${needed}/${aliveAll.length}) — no one banished${tieCost ? `, 0% ${dangerLabel} added` : ''}. All ballots revealed.`;
    }
  } else if (isRedAlert) {
    if (leaders.length === 0 || maxVotes === 0) {
      // Nobody cast a valid vote during Red Alert → Hidden wins
      await enterDebriefServer(
        gameRef,
        game,
        'HIDDEN',
        `Red Alert vote deadlocked with no valid ballots — ${hiddenMany} win!`
      );
      return;
    }
    if (leaders.length > 1) {
      if (!inRedAlertRunoff) {
        // First Red Alert tie → immediate 1-hour Runoff between tied candidates
        const runoffDeadline = now + 3600_000;
        const runoffUpdates: Record<string, any> = {
          [`submissions/day_${pub.day}/vote`]: null,
          'public/redAlert': true,
          'public/redAlertRunoffUids': leaders,
          'public/phaseEndsAt': runoffDeadline,
          'public/graceFor': null,
          'serverMeta/earlyAdvanceAt': null,
          'serverMeta/jitterScheduledForPhase': null,
        };
        Object.keys(pub.players || {}).forEach((u) => {
          runoffUpdates[`public/players/${u}/hasSubmittedPhase`] = false;
        });
        await gameRef.update(runoffUpdates);
        return;
      }
      // Second tie in Red Alert runoff → Hidden wins immediately
      await enterDebriefServer(
        gameRef,
        game,
        'HIDDEN',
        `Red Alert runoff ended in a second tie — ${hiddenMany} win!`
      );
      return;
    }
    eliminatedUid = leaders[0];
    reason = `Red Alert banishment: ${pub.players[eliminatedUid]?.displayName} received ${maxVotes} vote${maxVotes === 1 ? '' : 's'}.`;
  } else if (leaders.length === 0) {
    if (eveningRunoff.length > 1) {
      reason = `No runoff votes counted${tieCost}.`;
    }
    // Nobody cast a counting ballot: same outcome as a tie (+5% Danger, exempt from daily mission cap)
    if (v8) {
      applyV8TieDanger();
    } else {
      const nextDanger = Math.min(100, (pub.dangerMeter || 0) + tieDelta);
      updates['public/dangerMeter'] = nextDanger;
      if (nextDanger >= 100) updates['public/redAlert'] = true;
    }
  } else if (leaders.length === 1 && maxVotes > 0) {
    eliminatedUid = leaders[0];
    reason = `${pub.players[eliminatedUid]?.displayName} received the most votes (${maxVotes}).`;
  } else if (leaders.length > 1) {
    if (v8 && isFinale && pub.finalDayTraitorEdge) {
      const loyalLeader = leaders.find((u) => secrets[u]?.faction !== 'HIDDEN');
      eliminatedUid = loyalLeader ?? leaders[0];
      reason = `Tie broken by ${dangerLabel}-Reloaded Final Day edge — ${pub.players[eliminatedUid]?.displayName} banished.`;
    } else if (v8) {
      applyV8TieDanger();
      reason = v11
        ? `The revote tied too, so nobody goes${tieCost}.`
        : `Tied vote — no one was eliminated (+${tieDelta}% ${dangerLabel}).`;
    } else {
      const capVote =
        theme === 'pirates' && pub.captainUid && !leaders.includes(pub.captainUid)
          ? voteSubs[pub.captainUid]?.targetUid
          : null;
      if (capVote && leaders.includes(capVote)) {
        eliminatedUid = capVote;
        reason = `Tie broken by Captain ${pub.players[pub.captainUid]?.displayName}.`;
      } else {
        const nextDanger = Math.min(100, (pub.dangerMeter || 0) + tieDelta);
        updates['public/dangerMeter'] = nextDanger;
        if (nextDanger >= 100) updates['public/redAlert'] = true;
        reason = `Tied vote — no one was eliminated (+${tieDelta}% ${dangerLabel}).`;
      }
    }
  }

  let redAlertOutcome: { winner: string; reason: string } | null = null;
  if (eliminatedUid && pub.players[eliminatedUid]) {
    const elimFaction = secrets[eliminatedUid]?.faction || 'LOYAL';
    updates[`public/players/${eliminatedUid}/status`] = 'ELIMINATED';
    updates[`public/players/${eliminatedUid}/eliminatedDay`] = pub.day;
    updates[`public/players/${eliminatedUid}/eliminatedBy`] = 'vote';
    addPlayerNotice(updates, eliminatedUid, 'voted_out', Number(pub.day || 1), { votes: maxVotes });
    // Rules v11 shows the side in the morning (dawnSideReveals)
    if (!v11 && !blindEliminationsOn(config, Number(pub.day || 1))) {
      updates[`public/players/${eliminatedUid}/revealedFaction`] = elimFaction;
    }

    if (isRedAlert) {
      updates['public/redAlert'] = false;
      updates['public/redAlertRunoffUids'] = null;
      if (elimFaction === 'HIDDEN') {
        const remainingHidden = Object.values(pub.players || {}).filter(
          (p: any) =>
            p.uid !== eliminatedUid &&
            (p.status === 'ACTIVE' || p.status === 'COMPROMISED') &&
            secrets[p.uid]?.faction === 'HIDDEN'
        ).length;
        if (remainingHidden === 0) {
          redAlertOutcome = {
            winner: 'LOYAL',
            reason: `Red Alert banishment caught the last ${hiddenOne} (${pub.players[eliminatedUid].displayName})!`,
          };
        } else {
          const resetTo = Number(config.scaling?.redAlertResetTo ?? 65);
          updates['public/dangerMeter'] = resetTo;
          reason = `Red Alert! ${pub.players[eliminatedUid].displayName} was ${withRankArticle(hiddenOne)} — ${dangerLabel} resets to ${resetTo}%.`;
        }
      } else {
        redAlertOutcome = {
          winner: 'HIDDEN',
          reason: `Red Alert banishment eliminated ${pub.players[eliminatedUid].displayName} (${loyalOne}) — ${hiddenMany} win!`,
        };
      }
    }

    const totalPlayers = Object.keys(pub.players || {}).length;
    if (
      !v11 &&
      pub.day === 1 &&
      totalPlayers >= 8 &&
      totalPlayers <= 11 &&
      elimFaction === 'HIDDEN' &&
      !serverMeta.flipUsed
    ) {
      updates['public/flipUnlocked'] = true;
    }

    if (elimFaction === 'NEUTRAL' && pub.day >= 2 && pub.day <= 4) {
      updates['public/neutralWinnerUid'] = eliminatedUid;
      updates['public/neutralWinnerReason'] = `${pub.players[eliminatedUid].displayName} completed their Neutral Wildcard objective on Day ${pub.day} and earned the Bonus Trophy!`;
    }
  }

  // On anonymous-ballot days (Blackout / Fog / Candlelit) the public record must not name
  // voters: the UI hid them, but anyone could read them from the database. The real order is
  // kept server-side for Ballot Inspect.
  const shuffledReveal = shuffle(revealOrder);
  const anonymousBallots = ANONYMOUS_BALLOT_EVENTS.has(pub.activeEventId);
  updates[`serverMeta/ballots/day_${pub.day}`] = shuffledReveal;
  updates[`public/history/days/${pub.day}/voteRevealOrder`] = anonymousBallots
    ? shuffledReveal.map((b, i) => ({
        ...b,
        voterUid: `anon_${i + 1}`,
        voterName: `Ballot #${i + 1}`,
      }))
    : shuffledReveal;
  updates[`public/history/days/${pub.day}/eliminatedUid`] = eliminatedUid;
  updates[`public/history/days/${pub.day}/eliminatedReason`] = reason;
  if (v10 && !isFinale) Object.assign(updates, scorePredictions(game, 'vote', eliminatedUid));
  // Tomorrow's leader was voted out, or left: name another
  const leaderUid = pub.teamLeader?.uid;
  const gone = leaderUid && (leaderUid === eliminatedUid || updates[`public/players/${leaderUid}/status`] === 'AFK_REMOVED');
  if (v11 && !isFinale && gone) Object.assign(updates, teamLeaderUpdates(config, pub, now, [leaderUid]));
  const fastNight = threePhaseDayOn(config) && !isFinale;
  const nextPhaseName = fastNight ? 'NIGHT' : 'REVEAL';
  const nextDeadline = fastNight
    ? computePhaseDeadline(config?.schedule, 'NIGHT', now)
    : now + 1800_000;
  updates['public/phase'] = nextPhaseName;
  updates['public/phaseEndsAt'] = nextDeadline;
  if (fastNight) {
    updates['public/nightAllIn'] = false;
    updates['serverMeta/nightCheckins'] = null;
    Object.keys(pub.players || {}).forEach((u) => {
      updates[`public/players/${u}/hasSubmittedPhase`] = false;
    });
  }
  updates['serverMeta/earlyAdvanceAt'] = null;
  updates['serverMeta/jitterScheduledForPhase'] = null;
  applyShortPhaseAutoPause(updates, nextPhaseName, config, nextDeadline, now, pub.players);

  await gameRef.update(updates);

  if (redAlertOutcome) {
    const refreshed = (await gameRef.get()).val();
    await enterDebriefServer(gameRef, refreshed, redAlertOutcome.winner, redAlertOutcome.reason);
    return;
  }

  if (isFinale || fastNight) {
    const refreshed = (await gameRef.get()).val();
    // Rules v11: ending now would give away the side of whoever was voted out, so it waits for dawn
    const win = v11 && !isFinale ? null : evaluateWinConditions(refreshed.public, refreshed.secrets, isFinale, true, refreshed.config?.theme);
    if (win) {
      await enterDebriefServer(gameRef, refreshed, win.winner, win.reason);
    } else if (fastNight) {
      const nightExtras = buildNightEntryExtras(refreshed, pub.day);
      if (Object.keys(nightExtras).length > 0) {
        await gameRef.update(nightExtras);
      }
    }
  }
  return;
}

export async function handleRevealToNight(
  gameRef: admin.database.Reference,
  game: any,
  pub: any,
  config: any,
  secrets: Record<string, any>,
  now: number
): Promise<void> {
  const win = isV11Rules(config) ? null : evaluateWinConditions(pub, secrets, false, true, config.theme);
  if (win) {
    await enterDebriefServer(gameRef, game, win.winner, win.reason);
    return;
  }
  const nightDeadline = computePhaseDeadline(config?.schedule, 'NIGHT', now);
  const updates: Record<string, any> = {
    'public/phase': 'NIGHT',
    'public/phaseEndsAt': nightDeadline,
    'public/nightAllIn': false,
    'serverMeta/nightCheckins': null,
    'serverMeta/earlyAdvanceAt': null,
    'serverMeta/jitterScheduledForPhase': null,
  };
  applyShortPhaseAutoPause(updates, 'NIGHT', config, nightDeadline, now, pub.players);
  Object.keys(pub.players || {}).forEach((u) => {
    updates[`public/players/${u}/hasSubmittedPhase`] = false;
  });
  Object.assign(updates, buildNightEntryExtras(game, pub.day));
  await gameRef.update(updates);
}

/** The one-vote finale: count the ballots, hold one revote if the last places tie, then end the game. */
async function handleFinalVote(
  gameRef: admin.database.Reference,
  game: any,
  livingUids: string[],
  hiddenUids: string[],
  playerNames: Record<string, string>,
  now: number
): Promise<void> {
  const pub = game.public || {};
  const outs = Math.max(1, Number(pub.dossierArrestCount || hiddenUids.length));
  const result = countFinalVote({
    livingUids,
    voteSubs: game.submissions?.[`day_${pub.day}`]?.vote || {},
    names: namesPerBallot(pub),
    outs,
    runoff: pub.finaleRunoff,
    sparedOnTie: pub.finalDayTraitorEdge ? hiddenUids : [],
  });
  if (result.kind === 'runoff') {
    const updates: Record<string, any> = {
      ...publishPleas(game, now),
      [`submissions/day_${pub.day}/vote`]: null,
      'public/finaleRunoff': result.runoff,
      'public/phaseEndsAt': now + FINAL_REVOTE_MS,
      'serverMeta/earlyAdvanceAt': null,
      'serverMeta/jitterScheduledForPhase': null,
    };
    for (const u of Object.keys(pub.players || {})) updates[`public/players/${u}/hasSubmittedPhase`] = false;
    await gameRef.update(updates);
    return;
  }
  const missed = hiddenUids.filter((u) => !result.outUids.includes(u));
  const winner = missed.length === 0 ? 'LOYAL' : 'HIDDEN';
  const terms = themeTerms(game.config?.theme);
  const hiddenOne = game.config?.theme ? terms.hiddenRank : 'Hidden player';
  const hiddenMany = game.config?.theme ? terms.hiddenFaction : 'the Hidden';
  const names = result.outUids.map((u) => playerNames[u] || u).join(', ');
  const reason = names
    ? `The final vote sent out ${names}. ${
        missed.length === 0
          ? `Every ${hiddenOne} was caught!`
          : missed.length === 1
          ? `1 ${hiddenOne} got away!`
          : `${missed.length} of ${hiddenMany} got away!`
      }`
    : `Nobody voted in the finale, so ${hiddenMany} got away!`;
  const updates: Record<string, any> = {
    'public/finaleRunoff': null,
    'public/dossierResult': {
      arrestedUids: result.outUids,
      arrestCount: outs,
      requiredHiddenCount: hiddenUids.length,
      tallies: result.tallies,
      oneVote: true,
    },
  };
  if (nameWheelOn(game.config) && result.draw) {
    updates[spinPath(Number(pub.day || 1), 'finale')] = wheelSpin('finale', result.draw.uids, result.draw.winners, now);
  }
  // Sides are published with everyone else's when the game ends, so the reveal isn't spoiled
  for (const uid of result.outUids) {
    updates[`public/players/${uid}/status`] = 'ELIMINATED';
    updates[`public/players/${uid}/eliminatedDay`] = pub.day;
    updates[`public/players/${uid}/eliminatedBy`] = 'vote';
    addPlayerNotice(updates, uid, 'voted_out', Number(pub.day || 1), { finale: true });
  }
  await gameRef.update(updates);
  await enterDebriefServer(gameRef, (await gameRef.get()).val(), winner, reason);
}

/**
 * Rules v8.1 Hybrid Endgame handler:
 * - `final_dossier`: 1 sealed vote naming N suspects; Top N (or N+1 when N >= 3) arrested simultaneously.
 * - `fire_pit` Step 1: 1 standard Final Evening Banishment (with 1-hour tie runoff). If >=3 remain afterwards, advance to Step 2.
 * - `fire_pit` Step 2: Trust the Room (>50% reveals immediately) vs. 1 Final Suspect (banish & reveal).
 */
export async function handleV8HybridFinale(
  gameRef: admin.database.Reference,
  game: any,
  pub: any,
  config: any,
  secrets: Record<string, any>,
  now: number
): Promise<void> {
  const voteSubs = game.submissions?.[`day_${pub.day}`]?.vote || {};
  const alive = Object.values(pub.players || {}).filter(
    (p: any) => p.status === 'ACTIVE' || p.status === 'COMPROMISED'
  ) as Array<any>;
  const livingUids = alive.map((p) => p.uid as string);
  const hiddenUids = livingUids.filter((u) => secrets[u]?.faction === 'HIDDEN');
  const playerNames: Record<string, string> = {};
  for (const [uid, pl] of Object.entries<any>(pub.players || {})) {
    playerNames[uid] = String(pl?.displayName || uid);
  }
  const mode = pub.endgameMode || selectEndgameMode(livingUids.length, hiddenUids.length);
  const traitorEdge = Boolean(pub.finalDayTraitorEdge);

  if (isOneVoteFinale(config)) {
    await handleFinalVote(gameRef, game, livingUids, hiddenUids, playerNames, now);
    return;
  }

  if (mode === 'final_dossier') {
    const res = resolveFinalDossier({
      livingUids,
      hiddenUids,
      voteSubs,
      playerNames,
      finalDayTraitorEdge: traitorEdge,
      arrestCount: pub.dossierArrestCount,
      theme: config.theme,
    });
    const dossierUpdates: Record<string, any> = {
      'public/dossierResult': {
        arrestedUids: res.arrestedUids,
        arrestCount: res.arrestCount,
        requiredHiddenCount: res.requiredHiddenCount,
        tallies: res.tallies,
      },
    };
    for (const uid of res.arrestedUids) {
      dossierUpdates[`public/players/${uid}/status`] = 'ELIMINATED';
      dossierUpdates[`public/players/${uid}/eliminatedDay`] = pub.day;
      dossierUpdates[`public/players/${uid}/eliminatedBy`] = 'vote';
      dossierUpdates[`public/players/${uid}/revealedFaction`] = secrets[uid]?.faction || 'LOYAL';
      addPlayerNotice(dossierUpdates, uid, 'voted_out', Number(pub.day || 1), { finale: true });
    }
    await gameRef.update(dossierUpdates);
    const refreshed = (await gameRef.get()).val();
    await enterDebriefServer(gameRef, refreshed, res.winner, res.reason);
    return;
  }

  // 2-Step Fire Pit
  const step = Number(pub.firePitStep || 1);
  const v10 = isV10Rules(config);
  if (step >= 2) {
    const res = resolveFirePitStep2({
      livingUids,
      hiddenUids,
      voteSubs,
      playerNames,
      finalDayTraitorEdge: traitorEdge,
      secretStep1: v10,
      theme: config.theme,
    });
    if (res.eliminatedUid && pub.players?.[res.eliminatedUid]) {
      const elimUpdates: Record<string, any> = {
        [`public/players/${res.eliminatedUid}/status`]: 'ELIMINATED',
        [`public/players/${res.eliminatedUid}/eliminatedDay`]: pub.day,
        [`public/players/${res.eliminatedUid}/eliminatedBy`]: 'vote',
        [`public/players/${res.eliminatedUid}/revealedFaction`]:
          secrets[res.eliminatedUid]?.faction || 'LOYAL',
      };
      addPlayerNotice(elimUpdates, res.eliminatedUid, 'voted_out', Number(pub.day || 1), { finale: true });
      await gameRef.update(elimUpdates);
    }
    const refreshed = (await gameRef.get()).val();
    await enterDebriefServer(gameRef, refreshed, res.winner, res.reason);
    return;
  }

  // Step 1: Standard Final Evening Banishment (with 1-hour tie runoff)
  const runoff: string[] = Array.isArray(pub.firePitRunoffUids)
    ? pub.firePitRunoffUids.filter((u: string) => livingUids.includes(u))
    : [];
  const inRunoff = runoff.length > 1;
  const tallies: Record<string, number> = {};
  for (const uid of livingUids) {
    const sub = voteSubs[uid];
    if (!sub) continue;
    const t = typeof sub.targetUid === 'string' ? sub.targetUid : null;
    if (!t || t === uid || !livingUids.includes(t)) continue;
    if (inRunoff && !runoff.includes(t)) continue;
    const extra = Boolean(secrets[uid]?.activePerks?.extraBallot);
    tallies[t] = (tallies[t] || 0) + (extra ? 2 : 1);
  }
  const maxVotes = Object.values(tallies).length > 0 ? Math.max(...Object.values(tallies)) : 0;
  const tiedTop =
    maxVotes > 0
      ? Object.entries(tallies)
          .filter(([, c]) => c === maxVotes)
          .map(([u]) => u)
      : [];

  if (!inRunoff && tiedTop.length > 1) {
    const runoffDeadline = now + 3600_000;
    const runoffUpdates: Record<string, any> = {
      [`submissions/day_${pub.day}/vote`]: null,
      'public/firePitRunoffUids': tiedTop,
      'public/phaseEndsAt': runoffDeadline,
      'serverMeta/earlyAdvanceAt': null,
      'serverMeta/jitterScheduledForPhase': null,
    };
    applyShortPhaseAutoPause(runoffUpdates, 'FINALE', config, runoffDeadline, now, pub.players);
    Object.keys(pub.players || {}).forEach((u) => {
      runoffUpdates[`public/players/${u}/hasSubmittedPhase`] = false;
    });
    await gameRef.update(runoffUpdates);
    return;
  }

  let elimUid: string | null = null;
  if (tiedTop.length === 1) {
    elimUid = tiedTop[0];
  } else if (tiedTop.length > 1) {
    if (traitorEdge) {
      elimUid = tiedTop.find((u) => secrets[u]?.faction !== 'HIDDEN') ?? tiedTop[0];
    } else {
      elimUid = shuffle(tiedTop)[0];
    }
  }

  if (elimUid && pub.players?.[elimUid]) {
    const step1Updates: Record<string, any> = {
      [`public/players/${elimUid}/status`]: 'ELIMINATED',
      [`public/players/${elimUid}/eliminatedDay`]: pub.day,
      [`public/players/${elimUid}/eliminatedBy`]: 'vote',
      'public/firePitRunoffUids': null,
    };
    // Rules v10: their side stays secret until the end, so the second vote is a real decision
    if (v10) step1Updates['public/firePitSecretUid'] = elimUid;
    else step1Updates[`public/players/${elimUid}/revealedFaction`] = secrets[elimUid]?.faction || 'LOYAL';
    addPlayerNotice(step1Updates, elimUid, 'voted_out', Number(pub.day || 1), { finale: true });
    await gameRef.update(step1Updates);
  }

  const refreshed = (await gameRef.get()).val();
  const remaining = Object.values(refreshed.public.players || {}).filter(
    (p: any) => p.status === 'ACTIVE' || p.status === 'COMPROMISED'
  ) as Array<any>;
  const hiddenLeft = remaining.filter((p) => refreshed.secrets?.[p.uid]?.faction === 'HIDDEN').length;

  // Rules v10: with 3+ left the second vote always happens. Ending early would give the result away.
  if ((hiddenLeft === 0 && !v10) || remaining.length <= 2) {
    const terms = themeTerms(config.theme);
    const hiddenOne = config.theme ? terms.hiddenRank : 'Hidden operative';
    await enterDebriefServer(
      gameRef,
      refreshed,
      hiddenLeft > 0 ? 'HIDDEN' : 'LOYAL',
      hiddenLeft > 0
        ? `Final Fire Pit banishment left ${withRankArticle(hiddenOne)} standing!`
        : `Final Fire Pit banishment caught the last ${hiddenOne}!`
    );
    return;
  }

  // >= 3 remain: move to Fire Pit Step 2 (Trust the Room vs. 1 Final Suspect)
  const step2Deadline = now + 1800_000;
  const step2Updates: Record<string, any> = {
    [`submissions/day_${pub.day}/vote`]: null,
    'public/firePitRunoffUids': null,
    'public/firePitStep': 2,
    'public/phaseEndsAt': step2Deadline,
    'serverMeta/earlyAdvanceAt': null,
    'serverMeta/jitterScheduledForPhase': null,
  };
  applyShortPhaseAutoPause(step2Updates, 'FINALE', config, step2Deadline, now, refreshed.public.players);
  Object.keys(refreshed.public.players || {}).forEach((u) => {
    step2Updates[`public/players/${u}/hasSubmittedPhase`] = false;
  });
  await gameRef.update(step2Updates);
}
