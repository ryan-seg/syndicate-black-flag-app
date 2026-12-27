// Day-start phase handlers: LOBBY -> DAY_0, DAY_0 / NIGHT -> Day Mission (or FINALE), and legacy MORNING -> MIDDAY.
import type * as admin from 'firebase-admin';
import { computeActiveSquads } from '../../scaling.ts';
import { normalizePreset, resolveGameRules } from '../../setupRules.ts';
import { pickDilemmaMissionId, type DilemmaMissionId } from '../../dilemmaMissions.ts';
import { leadSwapCutoffMs, pastMissionLeads, pickMissionLead } from '../missionLead.ts';
import { buildSquadTargets } from '../squadTargets.ts';
import { missionSquadOn, missionSquadPlan, pickOnMission, SQUAD_SIZE } from '../../missionSquad.ts';
import {
  applyDawnResults,
  applyShortPhaseAutoPause,
  getServerActiveFeatures,
  resolveTheme,
  rulesVersionOf,
  shuffle,
} from '../core.ts';
import { dealRolesServer } from '../dealRoles.ts';
import { enterDebriefServer } from '../endGame.ts';
import { ANONYMOUS_BALLOT_EVENTS, WILDCARD_IDS, splitMissionAnswers, twistForDay } from '../missions.ts';
import { resolveNightServer } from '../night.ts';
import { PHASE_TIMING, computeNextScheduledTimeMs, computePhaseDeadline } from '../schedule.ts';
import { evaluateWinConditions } from '../winConditions.ts';
import { isV8Rules } from '../shortlist.ts';
import { drawTwistPlan, isV10Rules } from '../rulesV10.ts';
import { isV11Rules } from '../rulesV11.ts';
import { seatLeaderTeam } from '../teamLeader.ts';
import { nameWheelOn, wheelSpin, type WheelSpin } from '../wheel.ts';
import { dealChestHands } from '../chest.ts';
import { hotSpotQuestion, type HotSpotSeat } from '../hotSpot.ts';
import { dealSplitClues } from '../splitClues.ts';
import {
  dealFakeArtist,
  pickEvidencePhotoCard,
  pickWiretapCard,
  type EvidenceLockerCard,
  type FakeArtistPublic,
  type WiretapCard,
} from '../mediaMissions.ts';
import {
  blindSketchPrompt,
  rollBlindStopTargetMs,
  rollDeadMansOverload,
  wavelengthPrompt,
  type BlindSketchPublic,
  type MacroCropCard,
  type ReversedTapeCard,
  type WavelengthPublic,
} from '../varietyMissions.ts';
import { finalVoteOuts, finaleClosesAt, isOneVoteFinale } from '../finalVote.ts';
import { WHOLE_LOBBY_MISSIONS, pickV11MissionForDay, pickV8MissionForDay, v11MissionOptions } from '../socialMissions.ts';
import { dossierArrestCount, dossierArrestCountV10, selectEndgameMode } from '../hybridEndgame.ts';
import { pickHotSeatCard, shouldEnableTwoTruths } from '../../day0Prompts.ts';

export async function handleLobbyToDay0(
  gameRef: admin.database.Reference,
  game: any,
  config: any,
  now: number
): Promise<void> {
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
  const day0Updates: Record<string, any> = {
    'public/phase': 'DAY_0',
    'public/phaseEndsAt': phaseEndsAt,
    'serverMeta/earlyAdvanceAt': null,
    'serverMeta/jitterScheduledForPhase': null,
  };
  if (typeof config?.twoTruthsEnabled !== 'boolean') {
    day0Updates['config/twoTruthsEnabled'] = shouldEnableTwoTruths();
  }
  await gameRef.update(day0Updates);
  return;
}

export async function handleDayStart(
  gameRef: admin.database.Reference,
  game: any,
  pub: any,
  config: any,
  theme: ReturnType<typeof resolveTheme>,
  now: number
): Promise<void> {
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
    const win = evaluateWinConditions(refreshed.public, refreshed.secrets, false, false, refreshed.config?.theme);
    if (win) {
      await enterDebriefServer(gameRef, refreshed, win.winner, win.reason);
      return;
    }
    if ((refreshed.public.day || 1) >= (refreshed.config?.scaling?.targetDays || 5)) {
      const finaleDay = refreshed.public.day || 1;
      const finaleDaySubs = refreshed.submissions?.[`day_${finaleDay}`] || {};
      const oneVote = isOneVoteFinale(refreshed.config);
      const finaleDeadline = finaleClosesAt(
        refreshed.config,
        refreshed.public,
        computePhaseDeadline(config?.schedule, 'FINALE', now),
        now
      );
      const aliveForFinale = Object.values(refreshed.public.players || {}).filter(
        (p: any) => p.status === 'ACTIVE' || p.status === 'COMPROMISED'
      ) as Array<any>;
      const hiddenForFinale = aliveForFinale.filter(
        (p) => refreshed.secrets?.[p.uid]?.faction === 'HIDDEN'
      ).length;
      const v8Finale = isV8Rules(refreshed.config);
      const endgameMode = oneVote
        ? 'final_dossier'
        : v8Finale
        ? selectEndgameMode(aliveForFinale.length, hiddenForFinale)
        : null;
      const finaleUpdates: Record<string, any> = {
        'public/phase': 'FINALE',
        'public/phaseEndsAt': finaleDeadline,
        'public/firePitRunoffUids': null,
        'public/firePitSecretUid': null,
        ...(oneVote
          ? {
              'public/finaleRunoff': null,
              'public/finalPleas': null,
              'public/finalPleasOutAt': null,
              // A time that no longer works is dropped, so nobody waits for it
              'public/finaleAt': finaleDeadline === refreshed.public.finaleAt ? finaleDeadline : null,
            }
          : {}),
        ...(isV11Rules(refreshed.config) ? { 'public/teamLeader': null, 'public/meetings': null } : {}),
        ...(v8Finale
          ? {
              'public/endgameMode': endgameMode,
              'public/firePitStep': endgameMode === 'fire_pit' ? 1 : null,
              'public/dossierTargetCount': endgameMode === 'final_dossier' ? hiddenForFinale : null,
              'public/dossierArrestCount':
                oneVote
                  ? (() => {
                      const baseSpare = Number(refreshed.config?.scaling?.dossierSpareArrests ?? 0);
                      const startCount = Object.keys(refreshed.public.players || {}).length;
                      const cutthroatBoost =
                        baseSpare === 0 &&
                        Boolean(refreshed.config?.blindEliminations) &&
                        startCount >= 10 &&
                        startCount <= 11
                          ? 1
                          : 0;
                      return finalVoteOuts(hiddenForFinale, aliveForFinale.length, baseSpare + cutthroatBoost);
                    })()
                  : endgameMode === 'final_dossier'
                  ? isV10Rules(refreshed.config)
                    ? dossierArrestCountV10(
                        hiddenForFinale,
                        aliveForFinale.length,
                        Number(refreshed.config?.scaling?.dossierSpareArrests ?? 1)
                      )
                    : dossierArrestCount(
                      hiddenForFinale,
                      rulesVersionOf(refreshed.config) >= 9
                        ? Object.keys(refreshed.public.players || {}).length
                        : 0
                    )
                  : null,
            }
          : {}),
        'serverMeta/earlyAdvanceAt': null,
        'serverMeta/jitterScheduledForPhase': null,
        // The finale keeps the same day number, so its ballots share submissions/day_N/vote
        // with that day's evening vote. Archive the evening ballots and start the finale with
        // an empty ballot box; otherwise stale evening votes would be counted at the finale.
        [`submissions/day_${finaleDay}/vote`]: null,
      };
      applyShortPhaseAutoPause(finaleUpdates, 'FINALE', config, finaleDeadline, now, refreshed.public.players);
      if (oneVote && finaleDeadline === refreshed.public.finaleAt) {
        // The host's live time runs on the clock, so it never waits for a ready check
        finaleUpdates['public/paused'] = false;
        finaleUpdates['public/autoPausedForReady'] = null;
        finaleUpdates['serverMeta/pausedAt'] = null;
      }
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
  const v9 = rulesVersionOf(latest.config) >= 9;
  const baseSquads = Number(
    latest.config?.scaling?.baseSquads ?? latest.config?.scaling?.dailySquads ?? 1
  );
  const resolvedDayRules = resolveGameRules(
    normalizePreset(latest.config?.preset),
    Object.keys(latest.public.players || {}).length,
    { singleSquadWatchtower: latest.config?.singleSquadWatchtower, rulesVersion: rulesVersionOf(latest.config) }
  );
  const startingPlayers = Object.keys(latest.public.players || {}).length;
  // Rules v9: every 4–7 player game uses squads of 3, however the lobby switches were saved
  const squadPlan =
    v9 && startingPlayers <= 7
      ? missionSquadPlan(activeUids.length, resolvedDayRules.singleSquadWatchtower)
      : missionSquadOn(latest.config)
        ? missionSquadPlan(activeUids.length)
        : null;
  const recentMissions: string[] = Array.isArray(latest.public.recentMissionIds)
    ? [...latest.public.recentMissionIds]
    : [];
  const v8 = isV8Rules(latest.config);

  // Pick today's mission (Rules v8 uses the 14-mission multi-day cadence; pre-v8 stays on M1–M8)
  const pickedBucket: 'SOCIAL' | 'PUZZLE' | 'STRATEGY' = 'SOCIAL';
  const v11 = isV11Rules(latest.config);
  const intakeSubs = latest.submissions?.day_0?.intake;
  const usedEvidenceAuthors: string[] = Object.values(latest.serverMeta?.evidenceAuthor || {}).filter(
    (v): v is string => typeof v === 'string' && v.length > 0
  );
  const usedWiretapAuthors: string[] = Object.values(latest.serverMeta?.wiretapAuthor || {}).filter(
    (v): v is string => typeof v === 'string' && v.length > 0
  );
  const hasEvidencePhoto = Boolean(pickEvidencePhotoCard(intakeSubs, activeUids, usedEvidenceAuthors));
  const hasVoiceClip = Boolean(pickWiretapCard(intakeSubs, activeUids, usedWiretapAuthors));
  const extras = {
    chest: latest.config?.scaling?.chest,
    chestDay: latest.config?.scaling?.chestDay,
    hotSpot: latest.config?.scaling?.hotSpot,
    hotSpotDay: latest.config?.scaling?.hotSpotDay,
    varietyDay: latest.config?.scaling?.varietyDay,
    hasEvidencePhoto,
    hasVoiceClip,
    fakeArtist: true,
    varietyMissions: true,
  };
  let missionOptions = v11
    ? v11MissionOptions(nextDay, startingPlayers, activeUids.length, recentMissions, extras)
    : [];
  let pickedDilemmaId: string = v11
    ? pickV11MissionForDay(nextDay, startingPlayers, activeUids.length, recentMissions, extras)
    : v8
    ? pickV8MissionForDay(
        nextDay,
        Number(latest.config?.scaling?.targetDays || 5),
        activeUids.length,
        recentMissions,
        Boolean(latest.config?.scaling?.splitClues)
      )
    : (pickDilemmaMissionId(nextDay, recentMissions, activeUids.length) as DilemmaMissionId);

  const isWholeLobby = v8 && WHOLE_LOBBY_MISSIONS.has(pickedDilemmaId);
  const rawSquadCount = isWholeLobby
    ? 1
    : squadPlan
      ? squadPlan.squads
      : computeActiveSquads(
          baseSquads,
          activeUids.length,
          resolvedDayRules.singleSquadWatchtower
        );
  // Guardrail: The Hand-Off requires squads of 4+ players
  if (Math.floor(activeUids.length / Math.max(1, rawSquadCount)) < 4) {
    const instead = recentMissions.includes('the_courier') ? 'safehouse_drop' : 'the_courier';
    const swap = (id: string) => (id === 'the_hand_off' ? instead : id);
    pickedDilemmaId = swap(pickedDilemmaId);
    missionOptions = [...new Set(missionOptions.map(swap))];
  }
  // Always recorded; the app skips it when the host turned the mission wheel off (`config.missionWheel`)
  const missionSpin = nameWheelOn(latest.config) ? wheelSpin('mission', missionOptions, [pickedDilemmaId], now) : null;
  const squadCount = rawSquadCount;
  recentMissions.push(pickedDilemmaId);

  const squads = Array.from({ length: squadCount }, (_, i) => ({
    squadId: `sq_${nextDay}_${i + 1}`,
    name: isWholeLobby
      ? 'Whole Lobby'
      : theme === 'mafia'
        ? `Crew ${String.fromCharCode(65 + i)}`
        : theme === 'pirates'
        ? `Longboat ${i + 1}`
        : `Team ${i + 1}`,
    memberUids: [] as string[],
    leadUid: null as string | null,
    missionId: pickedDilemmaId,
    triviaClue: null as Record<string, unknown> | null,
    twoTruthsClue: null as Record<string, unknown> | null,
    dilemmaNominees: null as string[] | null,
    dilemmaSpotlight: null as [string, string] | null,
    hotSeatCard: null as {
      promptId: string;
      question: string;
      answer: string;
      nominees: string[];
    } | null,
    evidenceLockerCard: null as EvidenceLockerCard | null,
    wiretapCard: null as WiretapCard | null,
    macroCropCard: null as MacroCropCard | null,
    reversedTapeCard: null as ReversedTapeCard | null,
    blindSketch: null as BlindSketchPublic | null,
    wavelength: null as WavelengthPublic | null,
    fakeArtist: null as FakeArtistPublic | null,
    hotSpot: null as HotSpotSeat | null,
  }));

  let observers: string[] = [];
  let onMissionUids = activeUids;
  const todaysLeader = v11 && !isWholeLobby ? latest.public.teamLeader ?? null : null;
  const leaderTeam: string[] = [];
  let teamSpin: WheelSpin | null = null;
  let hotSpotSpin: WheelSpin | null = null;
  if (todaysLeader?.uid && todaysLeader.forDay === nextDay) {
    // The leader's team is Team 1; the rest are shared out at random (small games leave Observers)
    const teamSize = squadPlan ? SQUAD_SIZE : Math.ceil(activeUids.length / squads.length);
    const { team, rest, drawn, pool } = seatLeaderTeam(todaysLeader, nextDay, activeUids, teamSize);
    if (nameWheelOn(latest.config)) teamSpin = wheelSpin('team', pool, drawn, now);
    leaderTeam.push(...team);
    const places = squadPlan ? (squadPlan.squads - 1) * SQUAD_SIZE : rest.length;
    onMissionUids = rest.slice(0, places);
    observers = rest.slice(places);
  } else if (squadPlan && !isWholeLobby) {
    const draftSubs = latest.submissions?.[`day_${nextDay - 1}`]?.draft || {};
    const drafts: Record<string, string> = {};
    for (const [u, d] of Object.entries<any>(draftSubs)) if (d?.targetUid) drafts[u] = String(d.targetUid);
    const pick = pickOnMission(activeUids, drafts, squadPlan.squads * SQUAD_SIZE);
    onMissionUids = shuffle(pick.onMission);
    observers = pick.observers;
  }
  const openSquads = leaderTeam.length > 0 ? squads.slice(1) : squads;
  if (leaderTeam.length > 0) {
    squads[0].memberUids = [...leaderTeam];
    squads[0].leadUid = leaderTeam[0];
  }
  onMissionUids.forEach((uid, idx) => {
    const sq = openSquads[idx % openSquads.length];
    sq.memberUids.push(uid);
    if (!sq.leadUid) sq.leadUid = uid;
  });

  // Populate per-mission public targets (nominees / spotlight / hot seat) and private Safehouse Drop hints
  const safehouseLayouts: Record<string, any> = {};
  const dilemmaSecrets: Record<string, any> = {};
  let hotSeatAuthorUid: string | null = null;
  let evidenceAuthorUid: string | null = null;
  let wiretapAuthorUid: string | null = null;
  let macroCropFullPhoto: string | null = null;
  let reversedTapeOriginal: { audioDataUrl: string; mimeType: string } | null = null;
  let deadMansOverload: Record<string, number> | null = null;
  let blindStopTargets: Record<string, number> | null = null;
  let fakeArtistWord: string | null = null;
  let splitAnswer: string | null = null;
  let splitPackId: string | null = null;
  const factionsMap: Record<string, 'LOYAL' | 'HIDDEN' | 'NEUTRAL'> = {};
  for (const [uid, sec] of Object.entries<any>(latest.secrets || {})) {
    factionsMap[uid] = sec?.faction === 'HIDDEN' ? 'HIDDEN' : sec?.faction === 'NEUTRAL' ? 'NEUTRAL' : 'LOYAL';
  }
  // Clear stale Safehouse hints from previous days
  for (const uid of Object.keys(latest.secrets || {})) {
    dilemmaSecrets[`secrets/${uid}/safehouseHint`] = null;
    dilemmaSecrets[`secrets/${uid}/splitClue`] = null;
    dilemmaSecrets[`secrets/${uid}/chestHand`] = null;
    dilemmaSecrets[`secrets/${uid}/hotSpotCard`] = null;
    dilemmaSecrets[`secrets/${uid}/fakeArtistCard`] = null;
  }

  for (const sq of squads) {
    if (sq.missionId === 'the_hot_seat') {
      const card = pickHotSeatCard(intakeSubs, activeUids);
      if (card) {
        hotSeatAuthorUid = card.authorUid;
        const decoys = shuffle(activeUids.filter((u) => u !== card.authorUid)).slice(0, 3);
        sq.hotSeatCard = {
          promptId: card.promptId,
          question: card.question,
          answer: card.answer,
          nominees: shuffle([card.authorUid, ...decoys]),
        };
        sq.dilemmaNominees = sq.hotSeatCard.nominees;
      } else {
        sq.dilemmaNominees = shuffle(activeUids).slice(0, Math.min(4, activeUids.length));
      }
    } else if (sq.missionId === 'evidence_locker') {
      const card = pickEvidencePhotoCard(intakeSubs, activeUids, usedEvidenceAuthors);
      if (card) {
        evidenceAuthorUid = card.authorUid;
        const decoys = shuffle(activeUids.filter((u) => u !== card.authorUid)).slice(0, 3);
        sq.evidenceLockerCard = {
          promptId: card.promptId,
          prompt: card.prompt,
          imageDataUrl: card.imageDataUrl,
          nominees: shuffle([card.authorUid, ...decoys]),
        };
        sq.dilemmaNominees = sq.evidenceLockerCard.nominees;
      } else {
        sq.dilemmaNominees = shuffle(activeUids).slice(0, Math.min(4, activeUids.length));
      }
    } else if (sq.missionId === 'macro_crop') {
      const card = pickEvidencePhotoCard(intakeSubs, activeUids, usedEvidenceAuthors);
      if (card) {
        evidenceAuthorUid = card.authorUid;
        macroCropFullPhoto = card.imageDataUrl;
        const decoys = shuffle(activeUids.filter((u) => u !== card.authorUid)).slice(0, 3);
        sq.macroCropCard = card.macroCropDataUrl
          ? {
              promptId: card.promptId,
              prompt: card.prompt,
              imageDataUrl: card.macroCropDataUrl,
              cropX: 50,
              cropY: 50,
              preCropped: true,
              nominees: shuffle([card.authorUid, ...decoys]),
            }
          : {
              promptId: card.promptId,
              prompt: card.prompt,
              imageDataUrl: card.imageDataUrl,
              cropX: 25 + Math.floor(Math.random() * 51),
              cropY: 25 + Math.floor(Math.random() * 51),
              preCropped: false,
              nominees: shuffle([card.authorUid, ...decoys]),
            };
        sq.dilemmaNominees = sq.macroCropCard.nominees;
      } else {
        sq.dilemmaNominees = shuffle(activeUids).slice(0, Math.min(4, activeUids.length));
      }
    } else if (sq.missionId === 'the_wiretap') {
      const card = pickWiretapCard(intakeSubs, activeUids, usedWiretapAuthors);
      if (card) {
        wiretapAuthorUid = card.authorUid;
        const decoys = shuffle(activeUids.filter((u) => u !== card.authorUid)).slice(0, 3);
        sq.wiretapCard = card.pitchedAudioDataUrl
          ? {
              promptId: card.promptId,
              prompt: card.prompt,
              audioDataUrl: card.pitchedAudioDataUrl,
              mimeType: 'audio/wav',
              pitchRate: 1,
              prePitched: true,
              nominees: shuffle([card.authorUid, ...decoys]),
            }
          : {
              promptId: card.promptId,
              prompt: card.prompt,
              audioDataUrl: card.audioDataUrl,
              mimeType: card.mimeType,
              pitchRate: card.pitchRate,
              nominees: shuffle([card.authorUid, ...decoys]),
            };
        sq.dilemmaNominees = sq.wiretapCard.nominees;
      } else {
        sq.dilemmaNominees = shuffle(activeUids).slice(0, Math.min(4, activeUids.length));
      }
    } else if (sq.missionId === 'reversed_tape') {
      const card = pickWiretapCard(intakeSubs, activeUids, usedWiretapAuthors);
      if (card) {
        wiretapAuthorUid = card.authorUid;
        reversedTapeOriginal = { audioDataUrl: card.audioDataUrl, mimeType: card.mimeType };
        const decoys = shuffle(activeUids.filter((u) => u !== card.authorUid)).slice(0, 3);
        sq.reversedTapeCard = card.reversedAudioDataUrl
          ? {
              promptId: card.promptId,
              prompt: card.prompt,
              audioDataUrl: card.reversedAudioDataUrl,
              mimeType: 'audio/wav',
              preReversed: true,
              nominees: shuffle([card.authorUid, ...decoys]),
            }
          : {
              promptId: card.promptId,
              prompt: card.prompt,
              audioDataUrl: card.audioDataUrl,
              mimeType: card.mimeType,
              preReversed: false,
              nominees: shuffle([card.authorUid, ...decoys]),
            };
        sq.dilemmaNominees = sq.reversedTapeCard.nominees;
      } else {
        sq.dilemmaNominees = shuffle(activeUids).slice(0, Math.min(4, activeUids.length));
      }
    } else if (sq.missionId === 'blind_sketch') {
      sq.blindSketch = { prompt: blindSketchPrompt(String(latest.public.gameId || ''), nextDay) };
    } else if (sq.missionId === 'wavelength') {
      sq.wavelength = { trigger: wavelengthPrompt(String(latest.public.gameId || ''), nextDay) };
    } else if (sq.missionId === 'dead_mans_switch') {
      deadMansOverload = deadMansOverload || {};
      for (const u of sq.memberUids) deadMansOverload[u] = rollDeadMansOverload();
    } else if (sq.missionId === 'blind_stop') {
      blindStopTargets = blindStopTargets || {};
      for (const u of sq.memberUids) blindStopTargets[u] = rollBlindStopTargetMs();
    } else if (sq.missionId === 'fake_artist') {
      const dealt = dealFakeArtist(sq.memberUids, factionsMap, String(latest.public.gameId || ''), nextDay);
      sq.fakeArtist = { category: dealt.category };
      fakeArtistWord = dealt.secretWord;
      for (const [uid, card] of Object.entries(dealt.cardsByUid)) {
        dilemmaSecrets[`secrets/${uid}/fakeArtistCard`] = card;
      }
    } else if (sq.missionId === 'split_clues') {
      const dealt = dealSplitClues(sq.memberUids, factionsMap, nextDay, Math.random, {
        theme: latest.config?.theme,
      });
      splitAnswer = dealt.answer;
      splitPackId = dealt.packId;
      for (const [uid, clue] of Object.entries(dealt.clues)) dilemmaSecrets[`secrets/${uid}/splitClue`] = clue;
    } else if (sq.missionId === 'hot_spot') {
      const uid = shuffle(sq.memberUids)[0];
      sq.hotSpot = { uid, question: hotSpotQuestion(String(latest.public.gameId || ''), nextDay) };
      // Dealt by chance, whichever side they're on
      dilemmaSecrets[`secrets/${uid}/hotSpotCard`] = { day: nextDay, bluff: Math.random() < 0.5 };
      hotSpotSpin = wheelSpin('hotspot', sq.memberUids, [uid], now);
    } else if (sq.missionId === 'the_chest') {
      for (const [uid, hand] of Object.entries(dealChestHands(sq.memberUids, factionsMap, nextDay))) {
        dilemmaSecrets[`secrets/${uid}/chestHand`] = hand;
      }
    } else {
      const t = buildSquadTargets(sq.missionId, sq.memberUids, activeUids, factionsMap, nextDay);
      sq.dilemmaNominees = t.dilemmaNominees;
      sq.dilemmaSpotlight = t.dilemmaSpotlight;
      if (t.safehouseLayout) safehouseLayouts[sq.squadId] = t.safehouseLayout;
      for (const [uid, hint] of Object.entries(t.safehouseHints)) {
        dilemmaSecrets[`secrets/${uid}/safehouseHint`] = hint;
      }
    }
  }

  // Tactical and Cutthroat at 8+: one player a day may swap two people between squads (rules v9)
  const missionLeadUid =
    v9 && !v11 && resolvedDayRules.dailyMissionLead && !isWholeLobby && squads.length > 1
      ? pickMissionLead(activeUids, pastMissionLeads(latest.public))
      : null;
  // Who is on the Hidden team, for that team only (also covers seats that changed sides)
  const covertTeam = Object.fromEntries(
    Object.keys(latest.secrets || {})
      .filter((u) => factionsMap[u] === 'HIDDEN')
      .map((u) => [u, true])
  );

  // Anonymous ballot events (Blackout / Fog / Candlelit) are restricted strictly to the
  // single Mid-Game Wildcard Event in Cutthroat.
  const midGameDay = Math.max(2, Math.ceil(Number(latest.config?.scaling?.targetDays || 5) / 2));
  const anonymousAlreadyUsed = Boolean(latest.serverMeta?.anonymousBallotUsed);
  let activeEventId: string | null = null;
  let newTwistPlan: Record<string, string> | null = null;
  if (isV10Rules(latest.config)) {
    if (resolvedDayRules.midGameWildcardEvent) {
      let plan = latest.serverMeta?.twistPlan as Record<string, string> | undefined;
      if (!plan) {
        plan = drawTwistPlan(theme, Number(latest.config?.scaling?.targetDays || 5));
        newTwistPlan = plan;
      }
      activeEventId = plan[`day_${nextDay}`] ?? null;
    }
  } else if (v9) {
    activeEventId = resolvedDayRules.midGameWildcardEvent
      ? twistForDay(theme, nextDay, Number(latest.config?.scaling?.targetDays || 5))
      : null;
  } else if (resolvedDayRules.midGameWildcardEvent && !anonymousAlreadyUsed && nextDay === midGameDay) {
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
    ...(newTwistPlan ? { 'serverMeta/twistPlan': newTwistPlan } : {}),
    'public/captainUid': captainUid,
    'public/lastCaptainUid': lastCaptainUid,
    'public/currentSquads': split.squads,
    'public/currentObservers': observers.length > 0 ? observers : null,
    'public/missionLead': missionLeadUid
      ? { uid: missionLeadUid, day: nextDay, cutoffMs: leadSwapCutoffMs(dawnDeadline - now) }
      : null,
    ...(v11 ? { 'public/teamLeader': null, 'public/meetings': null } : {}),
    'covert/team': covertTeam,
    'serverMeta/missionAnswers': split.keys,
    [`serverMeta/safehouseLayouts/day_${nextDay}`]:
      Object.keys(safehouseLayouts).length > 0 ? safehouseLayouts : null,
    [`serverMeta/hotSeatAuthor/day_${nextDay}`]: hotSeatAuthorUid,
    [`serverMeta/evidenceAuthor/day_${nextDay}`]: evidenceAuthorUid,
    [`serverMeta/wiretapAuthor/day_${nextDay}`]: wiretapAuthorUid,
    [`serverMeta/macroCropFull/day_${nextDay}`]: macroCropFullPhoto,
    [`serverMeta/reversedTapeOriginal/day_${nextDay}`]: reversedTapeOriginal,
    [`serverMeta/deadMansOverload/day_${nextDay}`]: deadMansOverload,
    [`serverMeta/blindStopTargets/day_${nextDay}`]: blindStopTargets,
    [`serverMeta/tactileRuns/day_${nextDay}`]: null,
    [`serverMeta/fakeArtistWord/day_${nextDay}`]: fakeArtistWord,
    [`serverMeta/fakeArtistSketches/day_${nextDay}`]: null,
    [`serverMeta/splitAnswer/day_${nextDay}`]: splitAnswer,
    [`serverMeta/splitPackId/day_${nextDay}`]: splitPackId,
    'public/recentMissionIds': recentMissions,
    'public/lastMissionBucket': pickedBucket,
    'serverMeta/delayedDangerPending': 0,
    'serverMeta/jitterScheduledForPhase': null,
    'serverMeta/earlyAdvanceAt': null,
    'serverMeta/nightCheckins': null,
    'serverMeta/handoff': null,
    ...dilemmaSecrets,
    'public/nightAllIn': false,
    'public/eveningRunoffUids': null,
    [`public/history/days/${nextDay}`]: {
      day: nextDay,
      eventId: activeEventId,
      captainUid,
      squads: split.squads,
      observers: observers.length > 0 ? observers : null,
      missionLeadUid,
      ...(todaysLeader?.uid ? { leaderUid: todaysLeader.uid, leaderPicked: Array.isArray(todaysLeader.pick) } : {}),
      ...(missionSpin || teamSpin || hotSpotSpin
        ? {
            spins: {
              ...(missionSpin ? { mission: missionSpin } : {}),
              ...(teamSpin ? { team: teamSpin } : {}),
              ...(hotSpotSpin ? { hotspot: hotSpotSpin } : {}),
            },
          }
        : {}),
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
    // Rules v10: hit last night, so no vote this evening
    const hitDay = Number(latest.public.players[u]?.hitDay || 0);
    if (hitDay) updates[`public/players/${u}/silenced`] = hitDay === nextDay - 1;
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

export async function handleMorningToMidday(
  gameRef: admin.database.Reference,
  pub: any,
  config: any,
  now: number
): Promise<void> {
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
