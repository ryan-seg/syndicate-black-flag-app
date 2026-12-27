// MIDDAY -> EVENING mission resolution handler (dilemma missions, legacy missions, Watchtower observers, dawn holdback).
import type * as admin from 'firebase-admin';
import { optionOn, potDeltaForSquad } from '../../moleTasks.ts';
import { missionGold, normalizePreset, resolveGameRules } from '../../setupRules.ts';
import { DILEMMA_MISSIONS, resolveDilemmaMission, silentVetoQuota, type DilemmaMissionId } from '../../dilemmaMissions.ts';
import { parseWatchCall, WATCH_BALLOT_CHANCE, WATCH_GOLD } from '../../missionSquad.ts';
import { discussionAidOn } from '../../extras.ts';
import {
  addPlayerNotice,
  applyShortPhaseAutoPause,
  compromisedPenalty,
  currencyWord,
  getServerActiveFeatures,
  resolveTheme,
  resultsAtDawn,
  rulesVersionOf,
} from '../core.ts';
import {
  ANONYMOUS_BALLOT_EVENTS,
  cleanMissionReward,
  evaluateMissionPerformance,
  formatMissionChoice,
  isDilemmaMission,
  isSafeDilemmaChoice,
  isThresholdMission,
  missionAnswerReveal,
  missionEntry,
  missionStakesOn,
} from '../missions.ts';
import { ledgerList } from '../night.ts';
import { computePhaseDeadline } from '../schedule.ts';
import { publishReads } from '../reads.ts';
import { applyDangerReload, isV8Rules } from '../shortlist.ts';
import { scorePredictions } from '../predictions.ts';
import { isV10Rules, missionFailDanger } from '../rulesV10.ts';
import { isV11Rules } from '../rulesV11.ts';
import { teamLeaderUpdates } from '../teamLeader.ts';
import { nameWheelOn, spinPath } from '../wheel.ts';
import { V8_MISSION_META, resolveV8Mission, type V8MissionId } from '../socialMissions.ts';
import {
  applyToolGrantToUpdates,
  buildAlternatingBlurryIntel,
  listHeldToolLabels,
  type BlurryIntelPolarity,
} from '../tools.ts';
import { themeTerms } from '../themeWords.ts';

export async function handleMiddayResolution(
  gameRef: admin.database.Reference,
  game: any,
  pub: any,
  config: any,
  secrets: Record<string, any>,
  serverMeta: Record<string, any>,
  now: number
): Promise<void> {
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
    // Rules v8: Danger ratchets up only (clean missions never lower Danger)
    const v8 = isV8Rules(config);
    if (v8) cool = 0;
    if (stakesOn && cool < 0) {
      const remainingCool = Math.max(0, maxDailyCleanCool - dailyCleanCoolUsed);
      const applied = Math.min(-cool, remainingCool);
      dailyCleanCoolUsed += applied;
      cool = -applied;
    }
    danger = v8 ? danger : meterWasFull ? 100 : Math.max(0, danger + cool);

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
        addReceipt(uid, `${sq.name}: mission won (${cool}% ${config.theme ? themeTerms(config.theme).dangerMeter : 'Danger'}).`);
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
        summary: `${sq.name} completed without sabotage (${cool}% ${config.theme ? themeTerms(config.theme).dangerMeter : 'Danger'}).${extraSummary}${leakNote}`,
      },
    };
  };

  const dangerLabel = config.theme ? themeTerms(config.theme).dangerMeter : 'Danger';
  const uniformFailDelta = Number(
    config.scaling?.failDangerDelta ?? config.scaling?.sabotageDelta ?? 20
  );
  const dailyMissionCap = Number(
    config.scaling?.dailyMissionDangerCap ?? MAX_DAILY_SABOTAGE_DANGER
  );

  /** What a failure cost, for games that have a Danger meter */
  const dangerTag = (delta: number, near = false): string =>
    config.scaling?.dangerMeter === false ? '' : ` (${near ? 'Near miss: ' : ''}+${delta}% ${dangerLabel})`;
  const claimMissionFailDanger = (mult = 1, nearMiss = false): number => {
    const raw = missionFailDanger(Math.round(uniformFailDelta * mult), nearMiss, config);
    const remaining = Math.max(0, dailyMissionCap - dailySabotageDangerAdded);
    const applied = Math.min(raw, remaining);
    dailySabotageDangerAdded += applied;
    return applied;
  };

  const dilemmaIds = new Set<string>(DILEMMA_MISSIONS.map((m) => m.id));
  const v8MissionIds = new Set<string>(V8_MISSION_META.map((m) => m.id));
  let lastBlurryPolarity: BlurryIntelPolarity | null =
    (serverMeta.lastBlurryIntelPolarity as BlurryIntelPolarity | null) ?? null;
  const resolvedRules = resolveGameRules(
    normalizePreset(config.preset),
    Object.keys(pub.players || {}).length,
    { singleSquadWatchtower: config.singleSquadWatchtower, rulesVersion: rulesVersionOf(config) }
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

  const hasDilemmaSquad = (pub.currentSquads || []).some(
    (s: any) => dilemmaIds.has(String(s.missionId)) || v8MissionIds.has(String(s.missionId))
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
    const team: string[] = sq.memberUids || [];
    const gaveUp = (uid: string) => ['surrender', 'surrender_vote'].includes(missionSubs[uid]?.choice);
    const passes = team.filter(gaveUp).length >= silentVetoQuota(team.length);
    for (const uid of team) {
      // On a pass a fake surrender costs the vote too, so the clue counts them as shown
      const faked = passes && missionSubs[uid]?.choice === 'phantom_martyr' && factionsMap[uid] === 'HIDDEN';
      if (!gaveUp(uid) && !faked) keptVoteUidsAllSquads.push(uid);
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
      nominees: sq.dilemmaNominees ?? null,
      yesterdayTopVoteUid,
      yesterdayVotersForTop,
      yesterdayWasAnonymousBallot,
      neverFailedUids,
      keptVoteUidsAllSquads,
      discreetClues: rulesVersionOf(config) >= 9,
      retunedMissions: Boolean(config.scaling?.retunedMissions),
      theme: config.theme,
    });
    if (!probe.passed && probe.hiddenCausedFailure) hiddenFailedSquadIds.add(String(sq.squadId));
  }
  // Mission Gold is worked out in points; pay what they are worth in this game's rules
  const payReward = <T extends { bonusGold?: number; note: string }>(r: T): T => {
    const gold = missionGold(Number(r.bonusGold || 0), config);
    return gold > 0
      ? { ...r, bonusGold: gold, note: r.note.replace(`+${r.bonusGold} Bonus Gold`, `+${gold} Bonus Gold`) }
      : r;
  };
  const pendingNightRewards: any[] = [];
  let meetingPassAwarded = false;
  const maybeAwardMeetingPass = (members: string[], squadName: string) => {
    if (!config.scaling?.earnedMeetings || meetingPassAwarded) return;
    const eligible = members.filter(
      (uid) =>
        !secrets[uid]?.activePerks?.meetingPass &&
        updates[`secrets/${uid}/activePerks/meetingPass`] !== true
    );
    if (eligible.length === 0) return;
    const winner = eligible[Math.floor(Math.random() * eligible.length)];
    updates[`secrets/${winner}/activePerks/meetingPass`] = true;
    meetingPassAwarded = true;
    addReceipt(winner, `${squadName}: Earned a private Meeting Pass (1-on-1 WhatsApp chat).`);
  };
  const v9 = rulesVersionOf(config) >= 9;
  const v10 = isV10Rules(config);
  // With one Traitor among 6, a Day 1 clue decides too many games
  const cluesHeld =
    v9 && Number(pub.day || 1) === 1 && Object.keys(pub.players || {}).length === 6;

  for (const sq of pub.currentSquads || []) {
    const members: string[] = sq.memberUids || [];

    if (v8MissionIds.has(String(sq.missionId))) {
      const res = resolveV8Mission({
        missionId: sq.missionId as V8MissionId,
        squadUids: members,
        submissions: missionSubs,
        factions: factionsMap,
        playerNames: playerNamesMap,
        rewardMode: resolvedRules.missionRewardMode,
        failDangerDelta: uniformFailDelta,
        dailyMissionCap,
        livingUids: livingUidsList,
        hotSeatAuthorUid: serverMeta.hotSeatAuthor?.[`day_${pub.day}`] ?? null,
        evidenceAuthorUid: serverMeta.evidenceAuthor?.[`day_${pub.day}`] ?? null,
        wiretapAuthorUid: serverMeta.wiretapAuthor?.[`day_${pub.day}`] ?? null,
        fakeArtistSketches: serverMeta.fakeArtistSketches?.[`day_${pub.day}`] ?? null,
        fakeArtistWord: serverMeta.fakeArtistWord?.[`day_${pub.day}`] ?? null,
        macroCropReveal: sq.macroCropCard
          ? {
              imageDataUrl:
                serverMeta.macroCropFull?.[`day_${pub.day}`] || sq.macroCropCard.imageDataUrl,
              caption: `${sq.macroCropCard.prompt} — snapped by ${
                playerNamesMap[serverMeta.evidenceAuthor?.[`day_${pub.day}`] || ''] || 'Unknown'
              }`,
            }
          : null,
        reversedTapeReveal: sq.reversedTapeCard
          ? {
              audioDataUrl:
                serverMeta.reversedTapeOriginal?.[`day_${pub.day}`]?.audioDataUrl ||
                sq.reversedTapeCard.audioDataUrl,
              mimeType:
                serverMeta.reversedTapeOriginal?.[`day_${pub.day}`]?.mimeType ||
                sq.reversedTapeCard.mimeType,
              caption: `${sq.reversedTapeCard.prompt} — recorded by ${
                playerNamesMap[serverMeta.wiretapAuthor?.[`day_${pub.day}`] || ''] || 'Unknown'
              }`,
            }
          : null,
        blindStopTargets: serverMeta.blindStopTargets?.[`day_${pub.day}`] ?? null,
        splitAnswer: serverMeta.splitAnswer?.[`day_${pub.day}`] ?? null,
        splitPackId: serverMeta.splitPackId?.[`day_${pub.day}`] ?? null,
        chestHands: Object.fromEntries(
          members.map((u) => [u, secrets[u]?.chestHand?.day === pub.day ? secrets[u].chestHand.cards : null])
        ),
        hotSpot: sq.hotSpot
          ? { uid: sq.hotSpot.uid, bluff: Boolean(secrets[sq.hotSpot.uid]?.hotSpotCard?.bluff) }
          : null,
        nominees: sq.dilemmaNominees ?? null,
        currentShortlistSize: Array.isArray(pub.shortlistUids) ? pub.shortlistUids.length : 3,
        v10,
        // Everyone still in: with Split Clues that is the whole group
        mysteryPrizeUids: nameWheelOn(config) ? livingUidsList : null,
        now,
        theme: config.theme,
        buildBlurryIntel: () => {
          const clue = buildAlternatingBlurryIntel(
            members,
            livingUidsList,
            factionsMap,
            playerNamesMap,
            lastBlurryPolarity,
            v9,
            config.theme
          );
          if (cluesHeld) return clue.text;
          lastBlurryPolarity = clue.polarity;
          updates['serverMeta/lastBlurryIntelPolarity'] = clue.polarity;
          return clue.text;
        },
      });

      let appliedDelta = 0;
      if (!res.passed) {
        sabCount++;
        const failMult = doubleStakes ? 2 : 1;
        const remaining = Math.max(0, dailyMissionCap - dailySabotageDangerAdded);
        appliedDelta = Math.min(
          missionFailDanger(Math.round(res.dangerDelta * failMult), res.nearMiss, config),
          remaining
        );
        dailySabotageDangerAdded += appliedDelta;
        danger = isV8Rules(config)
          ? danger + appliedDelta
          : meterWasFull
            ? 100
            : Math.min(100, danger + appliedDelta);
      }

      for (const raw of res.rewards) {
        const r = payReward(raw);
        if (r.perk) {
          applyToolGrantToUpdates(
            updates,
            r.uid,
            r.perk,
            resolvedRules.preset,
            resolvedRules.missionRewardMode,
            secrets[r.uid],
            Number(pub.day || 1),
            r.bonusGold
          );
          // Nobody can be shot on Night 1, so a Shield won on Day 1 lasts until Night 2
          const expires = `secrets/${r.uid}/activePerks/alibiExpiresDay`;
          if (r.mystery && updates[expires] === 1) updates[expires] = 2;
        } else if (r.bonusGold && r.bonusGold > 0) {
          const cur = Number(updates[`secrets/${r.uid}/bonusGold`] ?? secrets[r.uid]?.bonusGold ?? 0);
          updates[`secrets/${r.uid}/bonusGold`] = cur + r.bonusGold;
        }
        addReceipt(r.uid, `${sq.name}: ${r.note}`);
      }

      for (const [uid, clues] of Object.entries(res.privateIntelByUid)) {
        if (!clues || clues.length === 0) continue;
        if (cluesHeld) {
          addReceipt(uid, `${sq.name}: clues start on Day 2 with 6 players.`);
          continue;
        }
        const prev = Array.isArray(secrets[uid]?.blurryIntel) ? secrets[uid].blurryIntel : [];
        updates[`secrets/${uid}/blurryIntel`] = [
          ...prev,
          ...clues.map((text) => ({ day: Number(pub.day || 1), text })),
        ];
        for (const text of clues) addReceipt(uid, text.startsWith('Spyglass:') ? text : `Blurry Intel: ${text}`);
      }

      if (res.freezeTonightDanger) {
        updates[`serverMeta/freezeTonightDanger/day_${pub.day}`] = true;
      }
      if (res.shrinkNextShortlist) {
        updates['serverMeta/shrinkNextShortlist'] = true;
      }
      if (res.prizeSpin) updates[spinPath(Number(pub.day || 1), 'prize')] = res.prizeSpin;
      if (res.publicRoomClue) {
        updates[`public/history/days/${pub.day}/publicRoomClue`] = res.publicRoomClue;
      }
      if (res.caughtUids && res.caughtUids.length > 0) {
        const lines = res.caughtUids.map((u) => {
          const tools = listHeldToolLabels(secrets[u]);
          return `${playerNamesMap[u] || u}: ${tools.length > 0 ? tools.join(', ') : 'No Tools'}`;
        });
        updates[`covert/messages/recon_harbour_${pub.day}`] = {
          id: `recon_harbour_${pub.day}`,
          uid: 'system',
          senderName: 'Intel',
          text: `Safe Harbour Raid Recon (Day ${pub.day}): ${lines.join(' · ')}`,
          timestamp: now,
        };
      }

      if (res.passed) {
        maybeAwardMeetingPass(members, sq.name);
      }

      for (const uid of members) {
        if (!receipts[uid]) {
          addReceipt(
            uid,
            res.passed
              ? `${sq.name}: mission passed.`
              : `${sq.name}: mission failed${dangerTag(appliedDelta)}.`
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
          : `${sq.name}: ${res.publicSummary}${dangerTag(appliedDelta, v10 && res.nearMiss)}.`,
        dilemmaReveals: res.publicReveals,
        choices: res.publicReveals.map((rev) => ({ name: rev.name, answer: rev.display })),
        ...(res.sketches && res.sketches.length > 0 ? { sketches: res.sketches } : {}),
        ...(res.revealPhoto ? { revealPhoto: res.revealPhoto } : {}),
        ...(res.revealAudio ? { revealAudio: res.revealAudio } : {}),
      };
      continue;
    }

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
        nominees: sq.dilemmaNominees ?? null,
        yesterdayTopVoteUid,
        yesterdayVotersForTop,
        yesterdayWasAnonymousBallot,
        neverFailedUids,
        otherSquadsHiddenFailed:
          (pub.currentSquads || []).length > 1 ? otherSquadsHiddenFailed : undefined,
        keptVoteUidsAllSquads,
        discreetClues: rulesVersionOf(config) >= 9,
        retunedMissions: Boolean(config.scaling?.retunedMissions),
        theme: config.theme,
      });

      let appliedDelta = 0;
      if (!res.passed) {
        sabCount++;
        const failMult = doubleStakes ? 2 : 1;
        appliedDelta = claimMissionFailDanger(failMult, res.nearMiss);
        danger = isV8Rules(config)
          ? danger + appliedDelta
          : meterWasFull
            ? 100
            : Math.min(100, danger + appliedDelta);
      }

      // Apply Economy Swap rewards (direct perks vs Bonus Gold for Black Market); defer survival-gated perks until dawn
      for (const raw of res.rewards) {
        const r = payReward(raw);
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
        if (isV8Rules(config) && r.perk) {
          applyToolGrantToUpdates(
            updates,
            r.uid,
            r.perk,
            resolvedRules.preset,
            resolvedRules.missionRewardMode,
            secrets[r.uid],
            Number(pub.day || 1),
            r.bonusGold
          );
        } else {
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
        }
        addReceipt(r.uid, `${sq.name}: ${r.note}`);
      }

      // Write private Blurry Intel strictly to secrets/{uid}/blurryIntel
      for (const [uid, clues] of Object.entries(res.privateIntelByUid)) {
        if (!clues || clues.length === 0) continue;
        if (cluesHeld) {
          addReceipt(uid, `${sq.name}: clues start on Day 2 with 6 players.`);
          continue;
        }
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

      if (res.passed) {
        maybeAwardMeetingPass(members, sq.name);
      }

      for (const uid of members) {
        if (!receipts[uid]) {
          addReceipt(
            uid,
            res.passed
              ? `${sq.name}: mission passed.`
              : `${sq.name}: mission failed${dangerTag(appliedDelta)}.`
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
          : `${sq.name}: ${res.publicSummary}${dangerTag(appliedDelta, v10 && res.nearMiss)}.`,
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
        danger = isV8Rules(config)
          ? danger + delta
          : meterWasFull
            ? 100
            : Math.min(100, danger + delta);
        for (const uid of members) {
          if (!receipts[uid]) {
            addReceipt(
              uid,
              `${sq.name}: mission failed${dangerTag(delta)}.`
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
          summary: `${sq.name} failed${dangerTag(delta)}.${leakNote}`,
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
  // Rules v10: a day with no failed mission holds Danger still overnight
  if (v10) Object.assign(updates, scorePredictions(game, 'missions', sabCount === 0 ? 'CLEAN' : 'DIRTY'));
  if (v10 && sabCount === 0 && Object.keys(squadResults).length > 0) {
    updates[`serverMeta/freezeTonightDanger/day_${pub.day}`] = true;
    updates[`public/history/days/${pub.day}/cleanDay`] = true;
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
    // Rules v9: Gold buys nothing without an auction, so a right call can win an Extra Ballot
    const ballotPrize = v9 && resolvedRules.missionRewardMode === 'direct_perks';
    const rightCallers: string[] = [];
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
      if (ballotPrize) {
        if (right) rightCallers.push(uid);
        else addReceipt(uid, 'Watchtower: your call was wrong this time.');
      } else if (right && !compromisedPenalty(config, pl.status)) {
        const key = `public/players/${uid}/dirtyCash`;
        updates[key] = Number(updates[key] ?? pl.dirtyCash ?? 0) + WATCH_GOLD;
        addReceipt(uid, `Watchtower: you called it right, +${WATCH_GOLD} ${currencyWord(resolveTheme(config.theme))}.`);
      } else {
        addReceipt(uid, right ? 'Watchtower: you called it right, but no pay while injured.' : 'Watchtower: your call was wrong this time.');
      }
    }
    const ballotWinner =
      rightCallers.length > 0 && Math.random() < WATCH_BALLOT_CHANCE
        ? rightCallers[Math.floor(Math.random() * rightCallers.length)]
        : null;
    for (const uid of rightCallers) {
      if (uid === ballotWinner) {
        applyToolGrantToUpdates(
          updates,
          uid,
          'extra_ballot',
          resolvedRules.preset,
          resolvedRules.missionRewardMode,
          secrets[uid],
          Number(pub.day || 1)
        );
        addReceipt(uid, 'Watchtower: you called it right. Your next vote counts double (Extra Ballot).');
      } else {
        addReceipt(uid, 'Watchtower: you called it right, but no double vote this time (Extra Ballot).');
      }
    }
    if (watch.length > 0) squadResults[firstSquadId].watch = watch;
    if (asides.length > 0) squadResults[firstSquadId].observerAnswers = asides;
  }

  const v8End = isV8Rules(config);
  if (v8End) {
    const isFinalDay = Number(pub.day || 1) >= Number(config.scaling?.targetDays || 5);
    const added = Math.max(0, danger - Number(pub.dangerMeter || 0));
    const rel = applyDangerReload(Number(pub.dangerMeter || 0), added, isFinalDay);
    updates['public/dangerMeter'] = rel.danger;
    if (rel.piercingEarned > 0) {
      const nextPiercing = Number(serverMeta.piercingBullets || 0) + rel.piercingEarned;
      updates['serverMeta/piercingBullets'] = nextPiercing;
      updates['covert/piercingBullets'] = nextPiercing;
      updates['public/piercingBulletReady'] = true;
    }
    if (rel.finalDayTraitorEdge) {
      updates['public/finalDayTraitorEdge'] = true;
    }
    updates[`serverMeta/surrenderedVotes/day_${pub.day}`] =
      daySurrenderedVotes.length > 0 ? daySurrenderedVotes : null;
  } else {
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
    updates['public/dangerMeter'] = danger;
    if (danger >= 100) {
      updates['public/redAlert'] = true;
    }
  }
  updates[`serverMeta/noProtection/day_${pub.day}`] =
    dayNoProtection.length > 0 ? dayNoProtection : null;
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

  if (isV10Rules(config)) Object.assign(updates, publishReads({ config, public: pub, secrets }));
  if (isV11Rules(config)) Object.assign(updates, teamLeaderUpdates(config, pub, now));

  // A full meter no longer ends the game here: the evening vote is the last chance.
  const eveningDeadline = computePhaseDeadline(config?.schedule, 'EVENING', now);
  updates['public/phase'] = 'EVENING';
  updates['public/phaseEndsAt'] = eveningDeadline;
  applyShortPhaseAutoPause(updates, 'EVENING', config, eveningDeadline, now, pub.players);
  await gameRef.update(updates);
  return;
}
