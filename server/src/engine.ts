// Game engine entry points: dealing roles, advancing phases and win checks.
// The rest of the rules live in ./game/ and are re-exported here.
import type * as admin from 'firebase-admin';
import { computeActiveSquads, computeServerScaling } from './scaling.ts';
import { optionOn, potDeltaForSquad } from './moleTasks.ts';
import { enforceSetupLimits, normalizePreset, resolveGameRules } from './setupRules.ts';
import { DILEMMA_MISSIONS, generateSafehouseCoverHint, generateSafehouseHints, generateSafehouseLayout, pickDilemmaMissionId, resolveDilemmaMission, type DilemmaMissionId } from './dilemmaMissions.ts';
import { missionSquadOn, missionSquadPlan, parseWatchCall, pickOnMission, SQUAD_SIZE, WATCH_GOLD } from './missionSquad.ts';
import { discussionAidOn } from './extras.ts';
import { type AdvanceOptions, type AdvanceResult, CURRENT_RULES_VERSION, SMALL_TABLE_MAX, addPlayerNotice, applyDawnResults, applyShortPhaseAutoPause, compromisedPenalty, currencyWord, getDb, getServerActiveFeatures, pickWeightedHiddenUids, resolveTheme, resultsAtDawn, rulesVersionOf, shuffle, threePhaseDayOn, withPhaseLock } from './game/core.ts';
import { enterDebriefServer } from './game/endGame.ts';
import { ANONYMOUS_BALLOT_EVENTS, WILDCARD_IDS, cleanMissionReward, evaluateMissionPerformance, formatMissionChoice, isDilemmaMission, isSafeDilemmaChoice, isThresholdMission, missionAnswerReveal, missionEntry, missionStakesOn, splitMissionAnswers } from './game/missions.ts';
import { buildNightEntryExtras, ledgerList, resolveNightServer } from './game/night.ts';
import { REWIND_STACK_LIMIT, buildRewindSnapshot } from './game/rewind.ts';
import { PHASE_TIMING, computeNextScheduledTimeMs, computePhaseDeadline } from './game/schedule.ts';
export * from './game/core.ts';
export * from './game/closeFinished.ts';
export * from './game/schedule.ts';
export * from './game/missions.ts';
export * from './game/rewind.ts';
export * from './game/night.ts';
export * from './game/endGame.ts';
export * from './game/missionAdmin.ts';

function evaluateWinConditions(
  pub: Record<string, any>,
  secrets: Record<string, any>,
  isFinale = false,
  // A full Danger Meter only ends the game after an evening vote (the "last chance"): it is not
  // checked at dawn or when missions close.
  _dangerCounts = true
): { winner: string; reason: string } | null {
  if (pub.winner === 'NEUTRAL') {
    return { winner: 'NEUTRAL', reason: pub.winReason || 'Neutral Wildcard met win condition.' };
  }
  const players = Object.values(pub.players || {}) as Array<{ uid: string; status: string }>;
  const alive = players.filter((p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED');
  const hiddenAlive = alive.filter((p) => secrets[p.uid]?.faction === 'HIDDEN').length;
  const loyalAlive = alive.filter((p) => secrets[p.uid]?.faction === 'LOYAL').length;

  // Catching the last Hidden wins even when the meter is full: a meter that fills at the mission
  // makes that evening's vote the Allies' last chance (it used to be checked first, so a vote
  // that caught the last Hidden still lost the game).
  if (hiddenAlive === 0) {
    const anyHiddenAfk = players.some(
      (p) => p.status === 'AFK_REMOVED' && secrets[p.uid]?.faction === 'HIDDEN'
    );
    return {
      winner: 'LOYAL',
      reason: anyHiddenAfk
        ? 'No Hidden operatives remain in play (at least one was removed for inactivity).'
        : (pub.dangerMeter || 0) >= 100
        ? 'Red Alert triggered — and the vote caught the last Hidden operative!'
        : 'All Hidden operatives were eliminated!',
    };
  }
  if (hiddenAlive >= loyalAlive) {
    return { winner: 'HIDDEN', reason: 'Hidden operatives achieved numerical parity.' };
  }
  if (isFinale && hiddenAlive > 0) {
    return { winner: 'HIDDEN', reason: 'At least one Hidden operative survived the Final Tribunal.' };
  }
  return null;
}

async function dealRolesServer(gameRef: admin.database.Reference, game: any): Promise<void> {
  const pub = game.public || {};
  const config = game.config || {};
  const theme = resolveTheme(config.theme);
  const intakeSubs = game.submissions?.day_0?.intake || {};

  const allUids = shuffle(Object.keys(pub.players || {}));
  const scaling = computeServerScaling(allUids.length, {
    singleSquadWatchtower: config.singleSquadWatchtower,
  });
  const hiddenUids = pickWeightedHiddenUids(allUids, scaling.hiddenCount, intakeSubs);
  const hiddenSet = new Set(hiddenUids);
  const orderedUids = [...hiddenUids, ...shuffle(allUids.filter((u) => !hiddenSet.has(u)))];

  // Order: [Comparator, Inspector, Suppressor]
  const specialistPool =
    theme === 'mafia'
      ? ['accountant', 'wiretap', 'consigliere']
      : theme === 'pirates'
      ? ['quartermaster', 'lookout', 'navigator']
      : ['seer', 'eavesdropper', 'silencer'];

  const specEnabled = config.specialistsEnabled ?? (config.preset !== 'casual');
  const activeSpecs: string[] = [];
  if (specEnabled && scaling.loyalSpecialists > 0) {
    if (scaling.loyalSpecialists === 4) {
      // 17–23p: 1 of each + 1 extra Inspector
      activeSpecs.push(...shuffle([...specialistPool, specialistPool[1]]));
    } else if (scaling.loyalSpecialists >= 5) {
      // 24–30p: 1 of each + 1 extra Inspector + 1 extra Comparator
      activeSpecs.push(...shuffle([...specialistPool, specialistPool[1], specialistPool[0]]));
    } else {
      activeSpecs.push(...shuffle(specialistPool).slice(0, scaling.loyalSpecialists));
    }
    activeSpecs.length = scaling.loyalSpecialists;
  }

  const hiddenBase = theme === 'mafia' ? 'undercover' : theme === 'pirates' ? 'mole' : 'traitor';
  const loyalBase = theme === 'mafia' ? 'soldier' : theme === 'pirates' ? 'corsair' : 'faithful';
  const neutralRole =
    theme === 'mafia' ? 'freelancer' : theme === 'pirates' ? 'stowaway' : 'double_agent';

  const dealtSecrets: Record<string, any> = {};
  const includeNeutral = Boolean(config.neutralEnabled && orderedUids.length >= 10);

  orderedUids.forEach((uid, idx) => {
    if (idx < scaling.hiddenCount) {
      dealtSecrets[uid] = {
        faction: 'HIDDEN',
        roleId: hiddenBase,
        powerUsed: false,
        powerResults: [],
        isRecruited: false,
      };
    } else if (includeNeutral && idx === scaling.hiddenCount) {
      dealtSecrets[uid] = {
        faction: 'NEUTRAL',
        roleId: neutralRole,
        powerUsed: false,
        powerResults: [],
        isRecruited: false,
      };
    } else {
      const specIdx = idx - scaling.hiddenCount - (includeNeutral ? 1 : 0);
      dealtSecrets[uid] = {
        faction: 'LOYAL',
        roleId: activeSpecs[specIdx] ?? loyalBase,
        powerUsed: false,
        powerResults: [],
        isRecruited: false,
      };
    }
  });

  // Extras that don't work at this group size are switched off now the size is final
  const limitUpdates: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(enforceSetupLimits(config, orderedUids.length))) {
    limitUpdates[`config/${k}`] = v;
  }

  await gameRef.update({
    ...limitUpdates,
    'config/scaling': scaling,
    // A game takes the current rules when roles are dealt (it hasn't started yet)
    'config/rulesVersion': CURRENT_RULES_VERSION,
    secrets: dealtSecrets,
    'public/manifestRoleIds': specEnabled ? specialistPool : [],
    'public/flipUnlocked': orderedUids.length === 6,
  });
}

export async function advanceGamePhaseServer(
  gameId: string,
  options?: AdvanceOptions
): Promise<AdvanceResult> {
  const result = await withPhaseLock(gameId, () => advanceGamePhaseUnlocked(gameId, options));
  return result ?? { advanced: false, reason: 'busy' };
}

async function advanceGamePhaseUnlocked(
  gameId: string,
  options?: AdvanceOptions
): Promise<AdvanceResult> {
  const db = getDb();
  const gameRef = db.ref(`games/${gameId}`) as admin.database.Reference;
  const snap = await gameRef.get();
  if (!snap.exists()) throw new Error('Game not found');

  const game = snap.val();
  const pub = game.public || {};
  if (options?.expectedPhase !== undefined && pub.phase !== options.expectedPhase) {
    return { advanced: false, reason: 'stale' };
  }
  if (options?.expectedDay !== undefined && Number(pub.day || 0) !== options.expectedDay) {
    return { advanced: false, reason: 'stale' };
  }
  if (pub.paused && !options?.force) {
    return { advanced: false, reason: 'paused' };
  }
  if (pub.phase === 'DEBRIEF') {
    return { advanced: false, reason: 'stale' };
  }
  const stack: any[] = Array.isArray(game.serverMeta?.rewindStack)
    ? game.serverMeta.rewindStack.filter(Boolean)
    : [];
  await gameRef.update({
    'serverMeta/rewindStack': [...stack, buildRewindSnapshot(game)].slice(-REWIND_STACK_LIMIT),
  });
  await runPhaseTransition(gameRef, game);
  return { advanced: true };
}

async function runPhaseTransition(gameRef: admin.database.Reference, game: any): Promise<void> {
  const pub = game.public || {};
  const config = game.config || {};
  const secrets = game.secrets || {};
  const serverMeta = game.serverMeta || {};
  const theme = resolveTheme(config.theme);
  const now = Date.now();

  if (pub.phase === 'LOBBY') {
    await dealRolesServer(gameRef, game);
    const day0Hours = Math.max(1, Math.min(48, Number(config?.schedule?.day0Hours ?? 24)));
    const phaseEndsAt =
      day0Hours >= 12
        ? computeNextScheduledTimeMs(
            config?.schedule,
            'morning',
            now,
            Math.max(4, day0Hours - 12) * 3600_000
          )
        : now + day0Hours * 3600_000;
    await gameRef.update({
      'public/phase': 'DAY_0',
      'public/phaseEndsAt': phaseEndsAt,
      'serverMeta/earlyAdvanceAt': null,
      'serverMeta/jitterScheduledForPhase': null,
    });
    return;
  }

  if (pub.phase === 'DAY_0' || pub.phase === 'NIGHT') {
    if (pub.phase === 'DAY_0') {
      // Re-deal using Day-0 role preferences submitted during intake. Roles become final
      // here and are never dealt again (e.g. after the organiser goes Back to Day 0).
      if (!game.serverMeta?.rolesFinal) {
        await dealRolesServer(gameRef, game);
        await gameRef.update({
          'serverMeta/rolesFinal': true,
          // Anything said in the backroom under the provisional deal must not reach the
          // final Hidden team.
          'covert/messages': null,
        });
      }
    } else {
      await resolveNightServer(gameRef, await applyDawnResults(gameRef, game));
      const refreshed = (await gameRef.get()).val();
      const win = evaluateWinConditions(refreshed.public, refreshed.secrets, false, false);
      if (win) {
        await enterDebriefServer(gameRef, refreshed, win.winner, win.reason);
        return;
      }
      if ((refreshed.public.day || 1) >= (refreshed.config?.scaling?.targetDays || 5)) {
        const finaleDay = refreshed.public.day || 1;
        const finaleDaySubs = refreshed.submissions?.[`day_${finaleDay}`] || {};
        const finaleDeadline = computePhaseDeadline(config?.schedule, 'FINALE', now);
        const finaleUpdates: Record<string, any> = {
          'public/phase': 'FINALE',
          'public/phaseEndsAt': finaleDeadline,
          'public/firePitRunoffUids': null,
          'serverMeta/earlyAdvanceAt': null,
          'serverMeta/jitterScheduledForPhase': null,
          // The finale keeps the same day number, so its ballots share submissions/day_N/vote
          // with that day's evening vote. Archive the evening ballots and start the finale with
          // an empty ballot box; otherwise stale evening votes would be counted at the finale.
          [`submissions/day_${finaleDay}/vote`]: null,
        };
        applyShortPhaseAutoPause(finaleUpdates, 'FINALE', config, finaleDeadline, now, refreshed.public.players);
        if (finaleDaySubs.vote && !finaleDaySubs.eveningVote) {
          finaleUpdates[`submissions/day_${finaleDay}/eveningVote`] = finaleDaySubs.vote;
        }
        Object.keys(refreshed.public.players || {}).forEach((u) => {
          finaleUpdates[`public/players/${u}/hasSubmittedPhase`] = false;
        });
        await gameRef.update(finaleUpdates);
        return;
      }
    }

    const latest = (await gameRef.get()).val();
    const nextDay = latest.public.phase === 'DAY_0' ? 1 : (latest.public.day || 1) + 1;
    const features = getServerActiveFeatures(latest.config || {}, nextDay);
    let danger = latest.public.dangerMeter || 0;
    const delayedPending = latest.serverMeta?.delayedDangerPending || 0;
    if (delayedPending > 0) {
      danger = Math.min(100, danger + delayedPending);
    }

    const activeUids = shuffle(
      Object.values(latest.public.players || {})
        .filter((p: any) => p.status === 'ACTIVE' || p.status === 'COMPROMISED')
        .map((p: any) => p.uid)
    );

    // Dynamic squad floor: never create 2-player squads as players are eliminated.
    const squadPlan = missionSquadOn(latest.config) ? missionSquadPlan(activeUids.length) : null;
    const baseSquads = Number(
      latest.config?.scaling?.baseSquads ?? latest.config?.scaling?.dailySquads ?? 1
    );
    const resolvedDayRules = resolveGameRules(
      normalizePreset(latest.config?.preset),
      Object.keys(latest.public.players || {}).length,
      { singleSquadWatchtower: latest.config?.singleSquadWatchtower }
    );
    const squadCount = squadPlan
      ? squadPlan.squads
      : computeActiveSquads(
          baseSquads,
          activeUids.length,
          resolvedDayRules.singleSquadWatchtower
        );
    const recentMissions: string[] = latest.public.recentMissionIds || [];

    // Milestone 4: Assign today's Async Dilemma Mission (Day 1 always draws alibi_lineup; 4p excludes blackmail_file)
    const pickedBucket: 'SOCIAL' | 'PUZZLE' | 'STRATEGY' = 'SOCIAL';
    const pickedDilemmaId: DilemmaMissionId = pickDilemmaMissionId(
      nextDay,
      recentMissions,
      activeUids.length
    );
    recentMissions.push(pickedDilemmaId);

    const squads = Array.from({ length: squadCount }, (_, i) => ({
      squadId: `sq_${nextDay}_${i + 1}`,
      name:
        theme === 'mafia'
          ? `Crew ${String.fromCharCode(65 + i)}`
          : theme === 'pirates'
          ? `Longboat ${i + 1}`
          : `Team ${i + 1}`,
      memberUids: [] as string[],
      leadUid: null as string | null,
      missionId: pickedDilemmaId as string,
      triviaClue: null as Record<string, unknown> | null,
      twoTruthsClue: null as Record<string, unknown> | null,
      dilemmaNominees: null as string[] | null,
      dilemmaSpotlight: null as [string, string] | null,
    }));

    let observers: string[] = [];
    let onMissionUids = activeUids;
    if (squadPlan) {
      const draftSubs = latest.submissions?.[`day_${nextDay - 1}`]?.draft || {};
      const drafts: Record<string, string> = {};
      for (const [u, d] of Object.entries<any>(draftSubs)) if (d?.targetUid) drafts[u] = String(d.targetUid);
      const pick = pickOnMission(activeUids, drafts, squadPlan.squads * SQUAD_SIZE);
      onMissionUids = shuffle(pick.onMission);
      observers = pick.observers;
    }
    onMissionUids.forEach((uid, idx) => {
      const sq = squads[idx % squads.length];
      sq.memberUids.push(uid);
      if (!sq.leadUid) sq.leadUid = uid;
    });

    // Populate per-mission public targets (nominees / spotlight) and private Safehouse Drop hints
    const safehouseLayouts: Record<string, any> = {};
    const dilemmaSecrets: Record<string, any> = {};
    const factionsMap: Record<string, 'LOYAL' | 'HIDDEN' | 'NEUTRAL'> = {};
    for (const [uid, sec] of Object.entries<any>(latest.secrets || {})) {
      factionsMap[uid] = sec?.faction === 'HIDDEN' ? 'HIDDEN' : sec?.faction === 'NEUTRAL' ? 'NEUTRAL' : 'LOYAL';
    }
    // Clear stale Safehouse hints from previous days
    for (const uid of Object.keys(latest.secrets || {})) {
      dilemmaSecrets[`secrets/${uid}/safehouseHint`] = null;
    }

    for (const sq of squads) {
      const outsiders = shuffle(activeUids.filter((u) => !sq.memberUids.includes(u)));
      const nomineePool =
        outsiders.length >= 4
          ? outsiders
          : [...outsiders, ...shuffle(sq.memberUids)];
      if (sq.missionId === 'alibi_lineup') {
        sq.dilemmaNominees = nomineePool.slice(0, Math.min(4, activeUids.length));
      } else if (sq.missionId === 'blackmail_file') {
        const spotlightPool = outsiders.length >= 2 ? outsiders : nomineePool;
        if (spotlightPool.length >= 2) {
          sq.dilemmaSpotlight = [spotlightPool[0], spotlightPool[1]];
        }
      } else if (sq.missionId === 'safehouse_drop') {
        const layout = generateSafehouseLayout();
        safehouseLayouts[sq.squadId] = layout;
        const hints = generateSafehouseHints(sq.memberUids, factionsMap, layout);
        const coverHint = generateSafehouseCoverHint(layout);
        for (const [uid, text] of Object.entries(hints)) {
          dilemmaSecrets[`secrets/${uid}/safehouseHint`] = {
            day: nextDay,
            text,
            ...(factionsMap[uid] === 'HIDDEN' ? { coverText: coverHint } : {}),
          };
        }
      }
    }

    // Anonymous ballot events (Blackout / Fog / Candlelit) are restricted strictly to the
    // single Mid-Game Wildcard Event in Cutthroat.
    const midGameDay = Math.max(2, Math.ceil(Number(latest.config?.scaling?.targetDays || 5) / 2));
    const anonymousAlreadyUsed = Boolean(latest.serverMeta?.anonymousBallotUsed);
    let activeEventId: string | null = null;
    if (resolvedDayRules.midGameWildcardEvent && !anonymousAlreadyUsed && nextDay === midGameDay) {
      const anonPool = WILDCARD_IDS[theme].filter((id) => ANONYMOUS_BALLOT_EVENTS.has(id));
      activeEventId = anonPool[0] ?? WILDCARD_IDS[theme][0] ?? null;
    } else if (features.wildcards) {
      const nonAnonPool = WILDCARD_IDS[theme].filter((id) => !ANONYMOUS_BALLOT_EVENTS.has(id));
      activeEventId =
        nonAnonPool.length > 0
          ? nonAnonPool[Math.floor(Math.random() * nonAnonPool.length)]
          : null;
    }
    const isAnonToday = Boolean(activeEventId && ANONYMOUS_BALLOT_EVENTS.has(activeEventId));

    let captainUid = latest.public.captainUid || null;
    let lastCaptainUid = latest.public.lastCaptainUid || null;
    if (theme === 'pirates' && features.signatureMechanic) {
      const eligible = activeUids.filter((u) => u !== captainUid);
      if (eligible.length > 0) {
        lastCaptainUid = captainUid;
        captainUid = eligible[Math.floor(Math.random() * eligible.length)];
      }
    } else {
      captainUid = null;
    }

    const dawnPhase = 'MIDDAY';
    const split = splitMissionAnswers(squads);
    const dawnDeadline =
      pub.phase === 'NIGHT'
        ? computeNextScheduledTimeMs(latest.config?.schedule, 'evening', now, PHASE_TIMING.MIDDAY.minMs)
        : computePhaseDeadline(latest.config?.schedule, dawnPhase, now);
    const updates: Record<string, any> = {
      'public/phase': dawnPhase,
      'public/day': nextDay,
      'public/phaseEndsAt': dawnDeadline,
      'public/dangerMeter': danger,
      'public/activeEventId': activeEventId,
      ...(isAnonToday
        ? {
            'serverMeta/anonymousBallotUsed': true,
            'serverMeta/anonymousBallotDay': nextDay,
          }
        : {}),
      'public/captainUid': captainUid,
      'public/lastCaptainUid': lastCaptainUid,
      'public/currentSquads': split.squads,
      'public/currentObservers': observers.length > 0 ? observers : null,
      'serverMeta/missionAnswers': split.keys,
      [`serverMeta/safehouseLayouts/day_${nextDay}`]:
        Object.keys(safehouseLayouts).length > 0 ? safehouseLayouts : null,
      'public/recentMissionIds': recentMissions,
      'public/lastMissionBucket': pickedBucket,
      'serverMeta/delayedDangerPending': 0,
      'serverMeta/jitterScheduledForPhase': null,
      'serverMeta/earlyAdvanceAt': null,
      'serverMeta/nightCheckins': null,
      'serverMeta/handoff': null,
      ...dilemmaSecrets,
      'public/nightAllIn': false,
      [`public/history/days/${nextDay}`]: {
        day: nextDay,
        eventId: activeEventId,
        captainUid,
        squads: split.squads,
        observers: observers.length > 0 ? observers : null,
        squadResults: {},
        voteRevealOrder: [],
        eliminatedUid: null,
        eliminatedReason: null,
        nightSummary: null,
        gossipPrinted: [],
        dispatchHeadline: `Day ${nextDay} Dawn Briefing`,
      },
    };

    // Reset daily flags & Day-0 drop-off protection
    Object.keys(latest.public.players || {}).forEach((u) => {
      updates[`public/players/${u}/hasSubmittedPhase`] = false;
      updates[`public/players/${u}/busyToday`] = false;
      if (nextDay === 1 && !latest.public.players[u]?.day0Completed) {
        updates[`public/players/${u}/day0Completed`] = true;
      }
    });

    // A meter filled at dawn stays full (missions can't cool it) and the evening vote is the
    // last chance.
    applyShortPhaseAutoPause(updates, dawnPhase, latest.config, dawnDeadline, now, latest.public.players);
    await gameRef.update(updates);
    return;
  }

  if (pub.phase === 'MORNING') {
    const middayDeadline = computePhaseDeadline(config?.schedule, 'MIDDAY', now);
    const updates: Record<string, any> = {
      'public/phase': 'MIDDAY',
      'public/phaseEndsAt': middayDeadline,
      'serverMeta/earlyAdvanceAt': null,
      'serverMeta/jitterScheduledForPhase': null,
    };
    applyShortPhaseAutoPause(updates, 'MIDDAY', config, middayDeadline, now, pub.players);
    Object.keys(pub.players || {}).forEach((u) => {
      updates[`public/players/${u}/hasSubmittedPhase`] = false;
    });
    await gameRef.update(updates);
    return;
  }

  if (pub.phase === 'MIDDAY') {
    const missionSubs = game.submissions?.[`day_${pub.day}`]?.mission || {};
    let danger = pub.dangerMeter || 0;
    // Once full, the meter stays full until the evening's last-chance vote.
    const meterWasFull = danger >= 100;
    let sabCount = 0;
    let dailySabotageDangerAdded = 0;
    const MAX_DAILY_SABOTAGE_DANGER = 45;
    let delayedPending = serverMeta.delayedDangerPending || 0;
    let delayActive = Boolean(serverMeta.delaySabotageActive);
    // Twists that double the stakes
    const doubleStakes =
      pub.activeEventId === 'truce_night' ||
      pub.activeEventId === 'calm_seas' ||
      pub.activeEventId === 'truce_at_the_turret';
    const leakActive =
      pub.activeEventId === 'rat_on_the_wire' ||
      pub.activeEventId === 'whisper_in_the_hall';
    let leakUsed = false;
    const squadResults: Record<string, any> = {};
    const updates: Record<string, any> = {};
    const receipts: Record<string, Array<{ day: number; summary: string }>> = {};
    const addReceipt = (uid: string, summary: string) => {
      (receipts[uid] ||= []).push({ day: pub.day, summary });
    };

    const stakesOn = missionStakesOn(config);
    const middayFeatures = getServerActiveFeatures(config, pub.day || 1);
    const totalSquadsToday = Array.isArray(pub.currentSquads) ? pub.currentSquads.length : 1;
    const coolMultiplier = doubleStakes ? 2 : 1;
    const maxDailyCleanCool = stakesOn ? 20 * coolMultiplier : Infinity;
    let dailyCleanCoolUsed = 0;
    const shieldCandidates: Array<{ uid: string; squadId: string; squadName: string }> = [];
    let leakNote = '';
    const missionAnswers: Record<string, string> = game.serverMeta?.missionAnswers || {};
    const resolveCleanSquad = (
      sq: any,
      members: string[],
      isThreshold: boolean,
      perf?: { passed: boolean; qualifiedUids: string[]; detail: string }
    ) => {
      // Under missionStakes, 1–2 squads cool -10% each; 3+ squads (12–30p) cool -5% each and
      // total daily clean cooling is capped so 5–6 clean squads can't wipe the meter to 0 in one day.
      const baseCool = stakesOn ? (totalSquadsToday >= 3 ? -5 : -10) : -5;
      let cool = baseCool * coolMultiplier;
      let extraSummary = '';
      let thresholdHit = false;
      if (isThreshold && !(stakesOn && perf)) {
        const target = missionEntry(sq.missionId)?.thresholdTarget ?? { minPerPlayer: 4, maxPerPlayer: 6 };
        const nums = members.map((uid) => {
          const m = String(missionSubs[uid]?.choice || '').match(/^NUM:(\d+)/);
          return m ? Math.max(1, Math.min(10, Number(m[1]))) : 5;
        });
        const sum = nums.reduce((a, b) => a + b, 0);
        const low = target.minPerPlayer * Math.max(1, members.length);
        const high = target.maxPerPlayer * Math.max(1, members.length);
        thresholdHit = sum >= low && sum <= high;
        if (thresholdHit) {
          if (!stakesOn) cool -= 5;
          extraSummary = ` Hit threshold (${sum} in ${low}–${high}).`;
        } else {
          cool = 0;
          extraSummary = ` Missed threshold (${sum} outside ${low}–${high}).`;
        }
      } else if (stakesOn && perf) {
        thresholdHit = isThreshold ? perf.passed : false;
        if (perf.detail) extraSummary = ` ${perf.detail}`;
      }
      if (stakesOn && cool < 0) {
        const remainingCool = Math.max(0, maxDailyCleanCool - dailyCleanCoolUsed);
        const applied = Math.min(-cool, remainingCool);
        dailyCleanCoolUsed += applied;
        cool = -applied;
      }
      danger = meterWasFull ? 100 : Math.max(0, danger + cool);

      // Under missionStakes with Gold/Auction OFF: pool eligible participants from clean squads;
      // at most ONE player across the entire table secretly wins tonight's Shield after all squads resolve.
      if (stakesOn && !middayFeatures.signatureMechanic) {
        const submittedMembers = members.filter((u) => missionSubs[u] && pub.players?.[u]);
        const pool =
          perf && perf.qualifiedUids.length > 0
            ? perf.qualifiedUids.filter((u) => pub.players?.[u])
            : submittedMembers;
        for (const u of pool) {
          shieldCandidates.push({ uid: u, squadId: String(sq.squadId), squadName: String(sq.name) });
        }
      }

      for (const uid of members) {
        const pl = pub.players?.[uid];
        if (!pl) continue;
        // Only players who actually took part get paid; no-shows still count for the squad
        // (they can't be blamed for sabotage) but earn nothing.
        if (!missionSubs[uid] && rulesVersionOf(config) >= 2) {
          addReceipt(
            uid,
            stakesOn && !middayFeatures.signatureMechanic
              ? `${sq.name}: no mission submitted today.`
              : `${sq.name}: no mission submitted, so no pay today.`
          );
        } else if (compromisedPenalty(config, pl.status)) {
          addReceipt(uid, `${sq.name}: clean mission. No Gold while injured, but you're healed.`);
          addPlayerNotice(updates, uid, 'no_pay_injured', Number(pub.day || 1), { team: sq.name });
        } else if (stakesOn && !middayFeatures.signatureMechanic) {
          addReceipt(uid, `${sq.name}: mission won (${cool}% Danger).`);
        } else {
          const reward = cleanMissionReward(sq.missionId, missionSubs[uid]?.choice, {
            day: Number(pub.day || 1),
            squadId: String(sq.squadId || ''),
            thresholdHit,
            answer: missionAnswers[String(sq.squadId)],
            squadChoices: members.filter((u) => missionSubs[u]).map((u) => missionSubs[u]?.choice),
          });
          updates[`public/players/${uid}/dirtyCash`] = (pl.dirtyCash || 0) + reward;
          addReceipt(uid, `${sq.name}: clean mission, +${reward} ${currencyWord(resolveTheme(config.theme))}.`);
        }
      }
      return {
        cool,
        result: {
          squadId: sq.squadId,
          name: sq.name,
          missionId: sq.missionId,
          outcome: 'CLEAN',
          dangerDelta: cool,
          potDelta: potDeltaForSquad('CLEAN', isThreshold && !thresholdHit),
          summary: `${sq.name} completed without sabotage (${cool}% Danger).${extraSummary}${leakNote}`,
        },
      };
    };

    const uniformFailDelta = Number(
      config.scaling?.failDangerDelta ?? config.scaling?.sabotageDelta ?? 20
    );
    const dailyMissionCap = Number(
      config.scaling?.dailyMissionDangerCap ?? MAX_DAILY_SABOTAGE_DANGER
    );

    const claimMissionFailDanger = (mult = 1): number => {
      const raw = Math.round(uniformFailDelta * mult);
      const remaining = Math.max(0, dailyMissionCap - dailySabotageDangerAdded);
      const applied = Math.min(raw, remaining);
      dailySabotageDangerAdded += applied;
      return applied;
    };

    const dilemmaIds = new Set<string>(DILEMMA_MISSIONS.map((m) => m.id));
    const resolvedRules = resolveGameRules(
      normalizePreset(config.preset),
      Object.keys(pub.players || {}).length,
      { singleSquadWatchtower: config.singleSquadWatchtower }
    );
    const factionsMap: Record<string, 'LOYAL' | 'HIDDEN' | 'NEUTRAL'> = {};
    const playerNamesMap: Record<string, string> = {};
    const livingUidsList: string[] = [];
    for (const [uid, pl] of Object.entries<any>(pub.players || {})) {
      playerNamesMap[uid] = String(pl?.displayName || 'Player');
      if (pl?.status === 'ACTIVE' || pl?.status === 'COMPROMISED') livingUidsList.push(uid);
      const fac = secrets[uid]?.faction;
      factionsMap[uid] = fac === 'HIDDEN' ? 'HIDDEN' : fac === 'NEUTRAL' ? 'NEUTRAL' : 'LOYAL';
    }
    const daySurrenderedVotes: string[] = [];
    const dayNoProtection: string[] = [];

    const prevDayNum = Number(pub.day || 1) - 1;
    const prevDayHist = prevDayNum >= 1 ? pub.history?.days?.[String(prevDayNum)] : null;
    const yesterdayWasAnonymousBallot =
      prevDayNum >= 1 &&
      (Number(serverMeta.anonymousBallotDay || 0) === prevDayNum ||
        ANONYMOUS_BALLOT_EVENTS.has(String(prevDayHist?.eventId || '')));
    let yesterdayTopVoteUid: string | null = null;
    let yesterdayVotersForTop: string[] = [];
    if (!yesterdayWasAnonymousBallot && Array.isArray(prevDayHist?.voteRevealOrder)) {
      const tally: Record<string, number> = {};
      for (const b of prevDayHist.voteRevealOrder) {
        if (b?.targetUid) tally[b.targetUid] = (tally[b.targetUid] || 0) + (Number(b.weight) || 1);
      }
      const top = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
      if (top) {
        yesterdayTopVoteUid = top[0];
        yesterdayVotersForTop = prevDayHist.voteRevealOrder
          .filter((b: any) => b?.targetUid === yesterdayTopVoteUid && typeof b?.voterUid === 'string')
          .map((b: any) => b.voterUid);
      }
    }

    const hasDilemmaSquad = (pub.currentSquads || []).some((s: any) =>
      dilemmaIds.has(String(s.missionId))
    );
    const failedHistoryUids = new Set<string>();
    for (const dh of Object.values<any>(pub.history?.days || {})) {
      const sqs: any[] = Array.isArray(dh?.squads) ? dh.squads : [];
      for (const res of Object.values<any>(dh?.squadResults || {})) {
        if (res?.outcome === 'SABOTAGED') {
          const matchedSq = sqs.find((s) => s?.squadId === res.squadId);
          for (const m of matchedSq?.memberUids || []) failedHistoryUids.add(String(m));
        }
      }
    }
    const neverFailedUids = livingUidsList.filter((u) => !failedHistoryUids.has(u));
    const keptVoteUidsAllSquads: string[] = [];
    for (const sq of pub.currentSquads || []) {
      if (String(sq.missionId) !== 'silent_veto') continue;
      for (const uid of sq.memberUids || []) {
        const ch = missionSubs[uid]?.choice || 'keep';
        if (ch !== 'surrender' && ch !== 'surrender_vote') keptVoteUidsAllSquads.push(uid);
      }
    }
    // Pre-detect which dilemma squads suffered a Hidden-caused failure so The Courier can report on other squads
    const hiddenFailedSquadIds = new Set<string>();
    for (const sq of pub.currentSquads || []) {
      if (!dilemmaIds.has(String(sq.missionId))) continue;
      const probe = resolveDilemmaMission({
        missionId: sq.missionId as DilemmaMissionId,
        squadUids: sq.memberUids || [],
        submissions: missionSubs,
        factions: factionsMap,
        playerNames: playerNamesMap,
        rewardMode: resolvedRules.missionRewardMode,
        failDangerDelta: uniformFailDelta,
        livingUids: livingUidsList,
        safehouseLayout: serverMeta.safehouseLayouts?.[`day_${pub.day}`]?.[sq.squadId],
        spotlightPair: sq.dilemmaSpotlight ?? undefined,
        yesterdayTopVoteUid,
        yesterdayVotersForTop,
        yesterdayWasAnonymousBallot,
        neverFailedUids,
        keptVoteUidsAllSquads,
      });
      if (!probe.passed && probe.hiddenCausedFailure) hiddenFailedSquadIds.add(String(sq.squadId));
    }
    const pendingNightRewards: any[] = [];

    for (const sq of pub.currentSquads || []) {
      const members: string[] = sq.memberUids || [];

      if (dilemmaIds.has(String(sq.missionId))) {
        const otherSquadsHiddenFailed = Array.from(hiddenFailedSquadIds).some(
          (id) => id !== String(sq.squadId)
        );
        const res = resolveDilemmaMission({
          missionId: sq.missionId as DilemmaMissionId,
          squadUids: members,
          submissions: missionSubs,
          factions: factionsMap,
          playerNames: playerNamesMap,
          rewardMode: resolvedRules.missionRewardMode,
          failDangerDelta: uniformFailDelta,
          livingUids: livingUidsList,
          safehouseLayout: serverMeta.safehouseLayouts?.[`day_${pub.day}`]?.[sq.squadId],
          spotlightPair: sq.dilemmaSpotlight ?? undefined,
          yesterdayTopVoteUid,
          yesterdayVotersForTop,
          yesterdayWasAnonymousBallot,
          neverFailedUids,
          otherSquadsHiddenFailed,
          keptVoteUidsAllSquads,
        });

        let appliedDelta = 0;
        if (!res.passed) {
          sabCount++;
          const failMult = doubleStakes ? 2 : 1;
          appliedDelta = claimMissionFailDanger(failMult);
          danger = meterWasFull ? 100 : Math.min(100, danger + appliedDelta);
        }

        // Apply Economy Swap rewards (direct perks vs Bonus Gold for Black Market); defer survival-gated perks until dawn
        for (const r of res.rewards) {
          if (r.deferredUntilDawn) {
            pendingNightRewards.push({
              uid: r.uid,
              perk: r.perk ?? null,
              bonusGold: r.bonusGold ?? 0,
              note: r.note,
              requireAliveUid: r.requireAliveUid ?? null,
            });
            addReceipt(r.uid, `${sq.name}: ${r.note} (awarded at dawn if condition holds).`);
            continue;
          }
          if (r.perk === 'night_shield') {
            updates[`secrets/${r.uid}/activePerks/alibi`] = true;
            updates[`secrets/${r.uid}/activePerks/alibiExpiresDay`] = Number(pub.day || 1);
          } else if (r.perk === 'extra_ballot') {
            updates[`secrets/${r.uid}/activePerks/extraBallot`] = true;
          }
          if (r.bonusGold && r.bonusGold > 0) {
            const cur = Number(updates[`secrets/${r.uid}/bonusGold`] ?? secrets[r.uid]?.bonusGold ?? 0);
            updates[`secrets/${r.uid}/bonusGold`] = cur + r.bonusGold;
          }
          addReceipt(r.uid, `${sq.name}: ${r.note}`);
        }

        // Write private Blurry Intel strictly to secrets/{uid}/blurryIntel
        for (const [uid, clues] of Object.entries(res.privateIntelByUid)) {
          if (!clues || clues.length === 0) continue;
          const prev = Array.isArray(secrets[uid]?.blurryIntel) ? secrets[uid].blurryIntel : [];
          const nextEntries = [
            ...prev,
            ...clues.map((text) => ({ day: Number(pub.day || 1), text })),
          ];
          updates[`secrets/${uid}/blurryIntel`] = nextEntries;
          for (const text of clues) addReceipt(uid, `Blurry Intel: ${text}`);
        }

        for (const uid of res.surrenderedVoteUids) daySurrenderedVotes.push(uid);
        for (const uid of res.noProtectionUids) dayNoProtection.push(uid);

        for (const uid of members) {
          if (!receipts[uid]) {
            addReceipt(
              uid,
              res.passed
                ? `${sq.name}: mission passed.`
                : `${sq.name}: mission failed (+${appliedDelta}% Danger).`
            );
          }
        }

        squadResults[sq.squadId] = {
          squadId: sq.squadId,
          name: sq.name,
          missionId: sq.missionId,
          outcome: res.passed ? 'CLEAN' : 'SABOTAGED',
          dangerDelta: res.passed ? 0 : appliedDelta,
          potDelta: potDeltaForSquad(res.passed ? 'CLEAN' : 'SABOTAGED'),
          summary: res.passed
            ? `${sq.name}: ${res.publicSummary}`
            : `${sq.name}: ${res.publicSummary} (+${appliedDelta}% Danger).`,
          dilemmaReveals: res.publicReveals,
          choices: res.publicReveals.map((rev) => ({ name: rev.name, answer: rev.display })),
        };
        continue;
      }

      const hasSab = members.some((uid: string) => missionSubs[uid]?.sabotage && secrets[uid]?.faction === 'HIDDEN');
      const isDilemma = isDilemmaMission(sq.missionId);
      const isThreshold = isThresholdMission(sq.missionId);
      const perf =
        stakesOn
          ? evaluateMissionPerformance(sq, members, missionSubs, Number(pub.day || 1), missionAnswers[String(sq.squadId)])
          : undefined;
      // Optional Wildcard leak of 1 random player's mission choice
      leakNote = '';
      if (leakActive && !leakUsed) {
        const submittedMembers = members.filter((u) => missionSubs[u]?.choice);
        if (submittedMembers.length > 0) {
          const leakedUid = submittedMembers[Math.floor(Math.random() * submittedMembers.length)];
          const leakedName = pub.players?.[leakedUid]?.displayName || 'Someone';
          leakNote = ` [Leaked tip: ${leakedName} chose "${String(missionSubs[leakedUid].choice).slice(0, 32)}"]`;
          leakUsed = true;
        }
      }

      const failMult = doubleStakes ? 2 : 1;

      if (hasSab || (perf && !perf.passed)) {
        sabCount++;
        const delta = claimMissionFailDanger(failMult);

        // Safe dilemma choices are guaranteed, even on a failed squad
        if (isDilemma) {
          for (const uid of members) {
            const pl = pub.players?.[uid];
            const dilemma = missionEntry(sq.missionId)?.dilemma;
            if (pl && dilemma && isSafeDilemmaChoice(sq.missionId, missionSubs[uid]?.choice)) {
              updates[`public/players/${uid}/dirtyCash`] = (pl.dirtyCash || 0) + dilemma.safeCash;
              addReceipt(uid, `${sq.name}: mission failed, but your safe choice still paid +${dilemma.safeCash} ${currencyWord(resolveTheme(config.theme))}.`);
            }
          }
        }

        if (hasSab && delayActive) {
          delayActive = false;
          const clean = resolveCleanSquad(sq, members, isThreshold, perf);
          delayedPending += delta - clean.cool;
          squadResults[sq.squadId] = clean.result;
        } else {
          danger = meterWasFull ? 100 : Math.min(100, danger + delta);
          for (const uid of members) {
            if (!receipts[uid]) {
              addReceipt(
                uid,
                `${sq.name}: mission failed (+${delta}% Danger).`
              );
            }
          }
          squadResults[sq.squadId] = {
            squadId: sq.squadId,
            name: sq.name,
            missionId: sq.missionId,
            outcome: 'SABOTAGED',
            dangerDelta: delta,
            potDelta: potDeltaForSquad('SABOTAGED'),
            summary: `${sq.name} failed (+${delta}% Danger).${leakNote}`,
          };
        }
      } else {
        squadResults[sq.squadId] = resolveCleanSquad(sq, members, isThreshold, perf).result;
      }
      const reveal = missionAnswerReveal(
        sq,
        missionAnswers[String(sq.squadId)],
        members.filter((u) => missionSubs[u]).map((u) => missionSubs[u]?.choice)
      );
      if (reveal) squadResults[sq.squadId].answerReveal = reveal;
      // Who picked what (never who sabotaged): something to talk about at the vote
      if (discussionAidOn(config, 'missionChoices')) {
        const choices = members
          .filter((u) => missionSubs[u])
          .map((u) => ({
            name: String(pub.players?.[u]?.displayName || 'Someone'),
            answer: formatMissionChoice(sq.missionId, missionSubs[u]?.choice, Number(pub.day || 1), String(sq.squadId), pub.players || {}),
          }));
        if (choices.length > 0) squadResults[sq.squadId].choices = choices;
      }
    }
    if (stakesOn && !middayFeatures.signatureMechanic && !hasDilemmaSquad && shieldCandidates.length > 0) {
      const winner = shieldCandidates[Math.floor(Math.random() * shieldCandidates.length)];
      const alreadyHasPermanentShield =
        Boolean(secrets[winner.uid]?.activePerks?.alibi) &&
        !secrets[winner.uid]?.activePerks?.alibiExpiresDay;
      updates[`secrets/${winner.uid}/activePerks/alibi`] = true;
      if (!alreadyHasPermanentShield) {
        updates[`secrets/${winner.uid}/activePerks/alibiExpiresDay`] = Number(pub.day || 1);
      }
      addPlayerNotice(updates, winner.uid, 'mission_shield', Number(pub.day || 1), {
        team: winner.squadName,
      });
      const list = receipts[winner.uid];
      if (list && list.length > 0) {
        list[list.length - 1] = {
          day: pub.day,
          summary: `${winner.squadName}: mission won — you secretly earned tonight's Shield!`,
        };
      } else {
        addReceipt(winner.uid, `${winner.squadName}: mission won — you secretly earned tonight's Shield!`);
      }
      const winRes = squadResults[winner.squadId];
      if (winRes) {
        winRes.shieldAwarded = true;
        winRes.summary = `${winRes.summary} One teammate secretly won tonight's Shield!`;
      }
    }
    updates[`serverMeta/pendingNightRewards/day_${pub.day}`] =
      pendingNightRewards.length > 0 ? pendingNightRewards : null;
    updates['serverMeta/missionAnswers'] = null;
    updates['serverMeta/handoff'] = null;

    // Observers: score the Watchtower calls and keep their play-along answers. Both ride on the
    // first team's result, so "Results at dawn" holds them back with everything else.
    const watchers: string[] = Array.isArray(pub.currentObservers) ? pub.currentObservers : [];
    const firstSquadId = Object.keys(squadResults)[0];
    if (watchers.length > 0 && firstSquadId) {
      const anyDirty = Object.values(squadResults).some((r: any) => r?.outcome === 'SABOTAGED');
      const watch: Array<{ name: string; call: 'CLEAN' | 'DIRTY'; right: boolean }> = [];
      const asides: Array<{ name: string; answer: string }> = [];
      for (const uid of watchers) {
        const pl = pub.players?.[uid];
        if (!pl || (pl.status !== 'ACTIVE' && pl.status !== 'COMPROMISED')) continue;
        const name = String(pl.displayName || 'Someone');
        const sub = missionSubs[uid];
        const aside = typeof sub?.aside === 'string' ? sub.aside.trim().slice(0, 100) : '';
        if (aside) asides.push({ name, answer: aside });
        const call = parseWatchCall(sub?.choice);
        if (!call) continue;
        const right = (call === 'DIRTY') === anyDirty;
        watch.push({ name, call, right });
        if (right && !compromisedPenalty(config, pl.status)) {
          const key = `public/players/${uid}/dirtyCash`;
          updates[key] = Number(updates[key] ?? pl.dirtyCash ?? 0) + WATCH_GOLD;
          addReceipt(uid, `Watchtower: you called it right, +${WATCH_GOLD} ${currencyWord(resolveTheme(config.theme))}.`);
        } else {
          addReceipt(uid, right ? 'Watchtower: you called it right, but no pay while injured.' : 'Watchtower: your call was wrong this time.');
        }
      }
      if (watch.length > 0) squadResults[firstSquadId].watch = watch;
      if (asides.length > 0) squadResults[firstSquadId].observerAnswers = asides;
    }

    const redAlertActiveForEvening = Boolean(pub.redAlert) || danger >= 100;
    if (redAlertActiveForEvening) {
      updates[`serverMeta/surrenderedVotes/day_${pub.day}`] = null;
      for (const uid of daySurrenderedVotes) {
        addReceipt(uid, 'Red Alert active: your surrendered vote was restored for tonight’s sudden-death ballot.');
      }
    } else {
      updates[`serverMeta/surrenderedVotes/day_${pub.day}`] =
        daySurrenderedVotes.length > 0 ? daySurrenderedVotes : null;
    }
    updates[`serverMeta/noProtection/day_${pub.day}`] =
      dayNoProtection.length > 0 ? dayNoProtection : null;
    updates['public/dangerMeter'] = danger;
    if (danger >= 100) {
      updates['public/redAlert'] = true;
    }
    if (optionOn(config, 'prizePot')) {
      const potChange = Object.values(squadResults).reduce((t: number, r: any) => t + (r.potDelta || 0), 0);
      updates['public/prizePot'] = Math.max(0, Number(pub.prizePot || 0) + potChange);
    } else {
      Object.values(squadResults).forEach((r: any) => delete r.potDelta);
    }
    if (resultsAtDawn(config, Object.keys(pub.players || {}).length)) {
      // Hold back everything that would show which team was sabotaged until dawn: the team
      // results, pay (public Gold), healing, receipts and their pop-ups. Only the Danger Meter
      // (and the prize pot total) move now.
      const cashInc: Record<string, number> = {};
      const heal: Record<string, boolean> = {};
      const notices: Record<string, Record<string, any>> = {};
      for (const key of Object.keys(updates)) {
        let m = key.match(/^public\/players\/([^/]+)\/dirtyCash$/);
        if (m) {
          cashInc[m[1]] = Number(updates[key] || 0) - Number(pub.players?.[m[1]]?.dirtyCash || 0);
          delete updates[key];
          continue;
        }
        m = key.match(/^public\/players\/([^/]+)\/status$/);
        if (m) {
          heal[m[1]] = true;
          delete updates[key];
          continue;
        }
        m = key.match(/^secrets\/([^/]+)\/notices\/(.+)$/);
        if (m) {
          (notices[m[1]] ||= {})[m[2]] = updates[key];
          delete updates[key];
        }
      }
      updates['serverMeta/dawnResults'] = { day: pub.day, squadResults, cashInc, heal, receipts, notices };
      updates[`public/history/days/${pub.day}/resultsPending`] = {
        dangerChange: danger - Number(pub.dangerMeter || 0),
        teams: Object.keys(squadResults).length,
      };
    } else {
      updates[`public/history/days/${pub.day}/squadResults`] = squadResults;
      for (const [uid, entries] of Object.entries(receipts)) {
        if (!secrets[uid]) continue;
        updates[`secrets/${uid}/powerResults`] = [...ledgerList(secrets[uid]?.powerResults), ...entries];
      }
    }
    updates['serverMeta/delaySabotageActive'] = delayActive;
    updates['serverMeta/delayedDangerPending'] = delayedPending;
    updates['serverMeta/earlyAdvanceAt'] = null;
    updates['serverMeta/jitterScheduledForPhase'] = null;
    Object.keys(pub.players || {}).forEach((u) => {
      updates[`public/players/${u}/hasSubmittedPhase`] = false;
    });

    // A full meter no longer ends the game here: the evening vote is the last chance.
    const eveningDeadline = computePhaseDeadline(config?.schedule, 'EVENING', now);
    updates['public/phase'] = 'EVENING';
    updates['public/phaseEndsAt'] = eveningDeadline;
    applyShortPhaseAutoPause(updates, 'EVENING', config, eveningDeadline, now, pub.players);
    await gameRef.update(updates);
    return;
  }

  if (pub.phase === 'FINALE' && config.firePitFinale) {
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

  if (pub.phase === 'EVENING' || pub.phase === 'FINALE') {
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

    const isRedAlertEvening = !isFinale && (Boolean(pub.redAlert) || (pub.dangerMeter || 0) >= 100);
    const surrenderedToday = new Set<string>(
      !isRedAlertEvening && Array.isArray(serverMeta.surrenderedVotes?.[`day_${pub.day}`])
        ? serverMeta.surrenderedVotes[`day_${pub.day}`]
        : []
    );

    for (const p of activePlayers) {
      const sub = voteSubs[p.uid];
      const surrendered = surrenderedToday.has(p.uid);
      let targetUid: string | null = null;
      if (p.busyToday || surrendered) {
        updates[`public/players/${p.uid}/afkMisses`] = 0;
      } else if (sub) {
        // Ignore ballots for players who are out, unknown, or the voter themselves
        const t = typeof sub.targetUid === 'string' ? sub.targetUid : null;
        targetUid = t && t !== p.uid && aliveAll.some((a: any) => a.uid === t) ? t : null;
        updates[`public/players/${p.uid}/afkMisses`] = 0;
      } else {
        const misses = (p.afkMisses || 0) + 1;
        updates[`public/players/${p.uid}/afkMisses`] = misses;
        // One removal decides a small game, so small tables get one more missed vote
        const allowedMisses =
          Object.keys(pub.players || {}).length <= SMALL_TABLE_MAX ? 3 : 2;
        if (misses >= allowedMisses) {
          updates[`public/players/${p.uid}/status`] = 'AFK_REMOVED';
          addPlayerNotice(updates, p.uid, 'afk_removed', Number(pub.day || 1), { misses });
        } else if (misses === allowedMisses - 1) {
          addPlayerNotice(updates, p.uid, 'afk_warning', Number(pub.day || 1), { misses, allowed: allowedMisses });
        }
      }

      const nullified = suppressedUid === p.uid || surrendered;
      const extra = Boolean(secrets[p.uid]?.activePerks?.extraBallot);
      if (extra) updates[`secrets/${p.uid}/activePerks/extraBallot`] = false;
      const weight = nullified ? 0 : extra ? 2 : 1;

      if (targetUid && weight > 0) {
        tallies[targetUid] = (tallies[targetUid] || 0) + weight;
      }

      revealOrder.push({
        voterUid: p.uid,
        voterName: p.displayName,
        targetUid,
        targetName: targetUid ? pub.players[targetUid]?.displayName || 'Unknown' : 'No vote',
        weight,
        nullified,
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

    const isRedAlert = !isFinale && (Boolean(pub.redAlert) || (pub.dangerMeter || 0) >= 100);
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
    let reason = `No majority reached (+${tieDelta}% Danger).`;

    if (isRedAlert) {
      if (leaders.length === 0 || maxVotes === 0) {
        // Nobody cast a valid vote during Red Alert → Hidden wins
        await enterDebriefServer(
          gameRef,
          game,
          'HIDDEN',
          'Red Alert vote deadlocked with no valid ballots — Hidden operatives win!'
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
          'Red Alert runoff ended in a second tie — Hidden operatives win!'
        );
        return;
      }
      eliminatedUid = leaders[0];
      reason = `Red Alert banishment: ${pub.players[eliminatedUid]?.displayName} received ${maxVotes} vote${maxVotes === 1 ? '' : 's'}.`;
    } else if (leaders.length === 0) {
      // Nobody cast a counting ballot: same outcome as a tie (+5% Danger, exempt from daily mission cap)
      const nextDanger = Math.min(100, (pub.dangerMeter || 0) + tieDelta);
      updates['public/dangerMeter'] = nextDanger;
      if (nextDanger >= 100) updates['public/redAlert'] = true;
    } else if (leaders.length === 1 && maxVotes > 0) {
      eliminatedUid = leaders[0];
      reason = `${pub.players[eliminatedUid]?.displayName} received the most votes (${maxVotes}).`;
    } else if (leaders.length > 1) {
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
        reason = `Tied vote — no one was eliminated (+${tieDelta}% Danger).`;
      }
    }

    let redAlertOutcome: { winner: string; reason: string } | null = null;
    if (eliminatedUid && pub.players[eliminatedUid]) {
      const elimFaction = secrets[eliminatedUid]?.faction || 'LOYAL';
      updates[`public/players/${eliminatedUid}/status`] = 'ELIMINATED';
      updates[`public/players/${eliminatedUid}/eliminatedDay`] = pub.day;
      updates[`public/players/${eliminatedUid}/eliminatedBy`] = 'vote';
      addPlayerNotice(updates, eliminatedUid, 'voted_out', Number(pub.day || 1), { votes: maxVotes });
      if (!config.blindEliminations) {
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
              reason: `Red Alert banishment caught the last Hidden operative (${pub.players[eliminatedUid].displayName})!`,
            };
          } else {
            const resetTo = Number(config.scaling?.redAlertResetTo ?? 65);
            updates['public/dangerMeter'] = resetTo;
            reason = `Red Alert! ${pub.players[eliminatedUid].displayName} was Hidden — Danger Meter resets to ${resetTo}%.`;
          }
        } else {
          redAlertOutcome = {
            winner: 'HIDDEN',
            reason: `Red Alert banishment eliminated ${pub.players[eliminatedUid].displayName} (Loyal) — Hidden operatives win!`,
          };
        }
      }

      const totalPlayers = Object.keys(pub.players || {}).length;
      if (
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
      const win = evaluateWinConditions(refreshed.public, refreshed.secrets, isFinale);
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

  if (pub.phase === 'REVEAL') {
    const win = evaluateWinConditions(pub, secrets);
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
}
