// Demo bots: fill in plausible submissions for every seat the person at the keyboard isn't
// playing, written to the same database paths a real phone would use. The real engine then
// resolves them, so the demo follows exactly the live rules.
import {
  evaluateMissionPerformance,
  SUBMISSION_TYPE_FOR_PHASE,
  wordleTargetFor,
} from '../../../server/src/engine.ts';
import { answerMeeting, askToMeet, meetingCap, meetingsOpen, pairsToday } from '../../../server/src/game/meetings.ts';
import { isV11Rules, nextShortlistSize } from '../../../server/src/game/rulesV11.ts';
import { voteReasonsOpen } from '../../../server/src/game/voteReasons.ts';
import { isOneVoteFinale, namesPerBallot } from '../../../server/src/game/finalVote.ts';
import { shortStrawQuota } from '../../../server/src/dilemmaMissions.ts';
import { chestChoice, type ChestCard } from '../../../server/src/game/chest.ts';
import { splitClueKinds } from '../../../server/src/game/splitClues.ts';
import { MISSION_CATALOG } from '../../../server/src/missionCatalog.ts';

const pick = <T,>(a: T[]): T | undefined => a[Math.floor(Math.random() * a.length)];

/** Chance a Hidden bot sabotages a mission it is on. */
const SABOTAGE_RATE = 0.5;

const DEMO_TWO_TRUTHS: Array<{ truths: [string, string]; lie: string }> = [
  { truths: ['I have been to Iceland', 'I can juggle'], lie: 'I have never seen the sea' },
  { truths: ['I play the guitar', 'I hate olives'], lie: 'I was born on a boat' },
  { truths: ['I ran a half marathon', 'I collect mugs'], lie: 'I have met the King' },
  { truths: ['I can speak French', 'I own a kayak'], lie: 'I have never eaten pizza' },
];
const DEMO_DAY0_ANSWERS = [
  'Always late to meetings',
  'Left the stove on twice',
  'Never loses at poker',
  'Secretly loves karaoke',
  'Over-explains every story',
  'Drinks espresso at midnight',
];

const DEMO_PLEAS = [
  'I voted out a real one. Check the records',
  'Every team I was on passed',
  'Why would I still be arguing if I was guilty?',
  'You will regret it if you send me out',
];
const DEMO_VOTE_REASONS = [
  'Too quiet today',
  'Changed their story since this morning',
  'Defended the wrong person',
  'Just a hunch',
  'Their mission answer made no sense',
];

/** A finished Day 0 form for a bot seat. */
export function botIntake(index: number): Record<string, unknown> {
  return {
    avatarUrl: '',
    answers: { '0': DEMO_DAY0_ANSWERS[index % DEMO_DAY0_ANSWERS.length] },
    rolePreference: 'either',
    twoTruths: DEMO_TWO_TRUTHS[index % DEMO_TWO_TRUTHS.length],
    completedAt: Date.now(),
  };
}

/** An answer that passes a single-player mission check, if one of the usual forms works. */
function passingChoice(sq: any, uid: string, day: number, game: any): string {
  const entry: any = (MISSION_CATALOG as any)[sq.missionId] || {};
  const answer = game.serverMeta?.missionAnswers?.[String(sq.squadId)];
  const candidates = [
    answer,
    `SOLVED:${wordleTargetFor(sq.missionId, day, String(sq.squadId || ''))}`,
    entry.answer,
    `SOLVED_${entry.connectionsCount ?? 3}_OF_${entry.connectionsCount ?? 3}`,
    entry.estimate ? `EST:${entry.estimate.answer}` : null,
    'NUM:5',
    'A',
  ].filter(Boolean);
  for (const c of candidates) {
    const r = evaluateMissionPerformance(sq, [uid], { [uid]: { choice: c } }, day, answer);
    if (r.passed && r.qualifiedUids.includes(uid)) return String(c);
  }
  return 'A';
}

/** Team-choice missions need the squad to coordinate, as real players would in the chat. */
function dilemmaChoice(sq: any, uid: string, sabotage: boolean, livingUids: string[], safehouse?: any, retuned = false, stopTargetMs = 5000): Record<string, unknown> | null {
  const members = [...(sq.memberUids || [])].sort();
  const idx = members.indexOf(uid);
  // Retuned Short Straw: aim one point over, so one slip doesn't sink the team
  const aim = shortStrawQuota(members.length, retuned) + (retuned ? 1 : 0);
  switch (sq.missionId) {
    case 'alibi_lineup':
      return sabotage ? { choice: 'split_ballot' } : { choice: 'team_vote', targetUid: [...livingUids].sort()[0] };
    case 'watch_duty':
      return sabotage ? { choice: 'ghost_shift' } : { choice: idx === 0 ? 'run_supplies' : 'keep_watch' };
    case 'short_straw':
      return sabotage ? { choice: 'skim' } : { choice: idx < aim - members.length ? 'carry' : 'steady' };
    case 'the_courier':
      // The team settles on one Courier in the chat; that player votes for someone else
      return {
        choice: sabotage ? (retuned ? 'sink_delivery' : 'cut') : 'back',
        targetUid: idx === 0 ? members[1] : members[0],
      };
    case 'silent_veto': {
      const needSurrender = members.length <= 3 ? 1 : 2;
      if (sabotage) return { choice: 'phantom_martyr' };
      return { choice: idx < needSurrender ? 'surrender' : 'keep' };
    }
    case 'blackmail_file':
      return sabotage ? { choice: 'shield_a' } : { choice: 'expose_both' };
    case 'scapegoat_pact':
      return sabotage ? { choice: 'skim' } : { choice: 'clean' };
    case 'safehouse_drop':
      // Real teams share their hints; the bots go straight by the layout
      if (!safehouse) return {};
      return { choice: sabotage ? safehouse.trap : safehouse.safe[Math.floor(Math.random() * safehouse.safe.length)] };
    case 'pecking_order': {
      const nom = (sq.dilemmaNominees || livingUids)[0];
      return sabotage
        ? { choice: 'spoil_ballot', targetUid: nom }
        : { choice: 'lock_group', targetUid: nom };
    }
    case 'the_hand_off': {
      const mate = members.find((m) => m !== uid) ?? members[0];
      return sabotage
        ? { choice: 'rig_crate', targetUid: mate }
        : { choice: 'back_teammate', targetUid: mate };
    }
    case 'the_stash':
      if (sabotage) return { choice: 'double_dip' };
      return { choice: idx === 0 ? 'reach' : idx === 1 ? 'guard' : 'hold_back' };
    case 'the_hot_seat': {
      const nom = (sq.hotSeatCard?.nominees || sq.dilemmaNominees || livingUids)[0];
      return sabotage ? { choice: 'muddy', targetUid: nom } : { choice: 'crowd', targetUid: nom };
    }
    case 'evidence_locker': {
      const nom = (sq.evidenceLockerCard?.nominees || sq.dilemmaNominees || livingUids)[0];
      return sabotage ? { choice: 'muddy', targetUid: nom } : { choice: 'crowd', targetUid: nom };
    }
    case 'the_wiretap': {
      const nom = (sq.wiretapCard?.nominees || sq.dilemmaNominees || livingUids)[0];
      return sabotage ? { choice: 'muddy', targetUid: nom } : { choice: 'crowd', targetUid: nom };
    }
    case 'fake_artist': {
      const target = pick(livingUids.filter((u) => u !== uid)) ?? livingUids[0];
      return { choice: 'accuse', targetUid: target };
    }
    case 'macro_crop': {
      const nom = (sq.macroCropCard?.nominees || sq.dilemmaNominees || livingUids)[0];
      return sabotage ? { choice: 'muddy', targetUid: nom } : { choice: 'crowd', targetUid: nom };
    }
    case 'reversed_tape': {
      const nom = (sq.reversedTapeCard?.nominees || sq.dilemmaNominees || livingUids)[0];
      return sabotage ? { choice: 'muddy', targetUid: nom } : { choice: 'crowd', targetUid: nom };
    }
    case 'blind_sketch':
      return sabotage
        ? { choice: 'smudge' }
        : { choice: idx === 0 ? 'best_in_show' : 'straight' };
    case 'wavelength': {
      const word = idx % 3 === 0 ? 'coffee' : 'toast';
      return sabotage
        ? { choice: `ghost:${word}` }
        : { choice: `sync:${word}` };
    }
    case 'blind_stop': {
const off = sabotage ? (Math.random() < 0.5 ? -1100 : 1100) : Math.round((Math.random() - 0.5) * 1400);
      const ms = stopTargetMs + off;
      return { choice: `std:${ms}` };
    }
    case 'dead_mans_switch':
      if (sabotage) return { choice: 'short_circuit' };
      // Some push to 5, which overloads one time in five
      if (Math.random() < 0.7) return { choice: 'bank:4' };
      return { choice: Math.random() < 0.2 ? 'bust' : 'bank:5' };
    case 'the_dragnet': {
      const target = pick(livingUids.filter((u) => u !== uid)) ?? livingUids[0];
      return { choice: 'tag', targetUid: target };
    }
    case 'the_safe_harbour': {
      const hCount = livingUids.length <= 5 ? 3 : livingUids.length <= 11 ? 4 : 5;
      const houseId = `house_${(idx % hCount) + 1}`;
      return sabotage
        ? { choice: houseId, targetUid: `house_${Math.floor(Math.random() * hCount) + 1}` }
        : { choice: houseId };
    }
    default:
      return null;
  }
}

/** Bots can't chat, so an Ally bot simply gets it right most of the time. */
function splitClueGuess(
  sq: any,
  answer: string | undefined,
  sabotage: boolean,
  packId?: string | null
): string {
  if (answer && !sabotage && Math.random() < 0.85) return answer;
  const [first, ...rest] = String(answer || '').split('_');
  const kind = splitClueKinds((sq.memberUids || []).length, packId)[0];
  return [pick(kind.options.filter((o) => o.id !== first))!.id, ...rest].join('_');
}

/** Allies add their best card and mostly own up to it; a Traitor out to spoil it adds a Curse and says Treasure. */
function chestPlay(cards: ChestCard[], sabotage: boolean): string {
  if (sabotage && cards.includes('curse')) return chestChoice('curse', 'treasure');
  const best = (['treasure', 'dud', 'curse'] as const).find((c) => cards.includes(c)) ?? 'dud';
  return chestChoice(best, best === 'curse' && Math.random() < 0.5 ? 'dud' : best);
}

/** Bots can't read each other, so a call is a guess that's a bit better than chance, and worse against a Traitor who means to mislead. */
function hotSpotPlay(sq: any, uid: string, sabotage: boolean, secrets: Record<string, any>): string {
  const spot = sq.hotSpot?.uid;
  if (uid === spot) return 'answered';
  const bluff = Boolean(secrets[spot]?.hotSpotCard?.bluff);
  const misled = secrets[spot]?.faction === 'HIDDEN';
  const right = !sabotage && Math.random() < (misled ? 0.45 : 0.62);
  return right === bluff ? 'doubt' : 'believe';
}

/**
 * Multi-path updates (relative to `games/{gameId}`) that submit for every listed bot that
 * hasn't acted yet in the current phase.
 */
export function botSubmissions(game: any, botUids: string[]): Record<string, unknown> {
  const pub = game?.public || {};
  const phase = String(pub.phase || '');
  const day = Number(pub.day || 0);
  const types = SUBMISSION_TYPE_FOR_PHASE[phase] || [];
  const players: Record<string, any> = pub.players || {};
  const secrets: Record<string, any> = game?.secrets || {};
  const daySubs = game?.submissions?.[`day_${day}`] || {};
  const living = Object.values(players).filter((p: any) => p.status === 'ACTIVE' || p.status === 'COMPROMISED');
  const livingUids = living.map((p: any) => p.uid as string);
  const isHidden = (uid: string) => secrets[uid]?.faction === 'HIDDEN';
  const loyalUids = livingUids.filter((u) => !isHidden(u));
  const updates: Record<string, unknown> = {};
  const bots = botUids.filter((u) => livingUids.includes(u) || (phase === 'DAY_0' && players[u]));

  if (types.includes('intake')) {
    bots.forEach((uid, i) => {
      if (daySubs.intake?.[uid]) return;
      updates[`submissions/day_0/intake/${uid}`] = botIntake(i + 1);
      updates[`public/players/${uid}/day0Completed`] = true;
      updates[`public/players/${uid}/hasSubmittedPhase`] = true;
    });
  }

  const v11 = isV11Rules(game?.config);
  if (v11 && phase === 'MIDDAY') {
    // One pair of bots meets on most days (unless that would use up the only meeting), and another bot asks the person playing
    const [a, b, c] = [...bots].sort(() => Math.random() - 0.5);
    const human = livingUids.find((u) => !botUids.includes(u));
    const none = pairsToday(pub).length === 0;
    if (none && b && meetingsOpen(game?.config, pub) && meetingCap(livingUids.length, game?.config) > 1 && day % 3 !== 0) {
      const asked = { ...game, secrets: { ...secrets, [b]: { ...secrets[b], meetingRequests: { [a]: day } } } };
      const met = answerMeeting(asked, b, a, true);
      if ('updates' in met) Object.assign(updates, met.updates);
    }
    if (none && c && human && !Object.keys(secrets[human]?.meetingRequests || {}).length) {
      const ask = askToMeet(game, c, human);
      if ('updates' in ask) Object.assign(updates, ask.updates);
    }
  }
  const leader = pub.teamLeader;
  if (v11 && (phase === 'EVENING' || phase === 'NIGHT') && leader?.uid && !leader.pick && bots.includes(leader.uid)) {
    const others = livingUids.filter((u) => u !== leader.uid).sort(() => Math.random() - 0.5);
    updates['public/teamLeader/pick'] = [leader.uid, ...others].slice(0, leader.size);
  }

  if (types.includes('mission')) {
    const squads: any[] = Array.isArray(pub.currentSquads) ? pub.currentSquads : [];
    for (const uid of bots) {
      if (daySubs.mission?.[uid]) continue;
      const sq = squads.find((s) => (s.memberUids || []).includes(uid));
      if (!sq) {
        // An Observer: make a Watchtower call and draft someone for tomorrow
        updates[`submissions/day_${day}/mission/${uid}`] = {
          choice: `WATCH:${Math.random() < 0.5 ? 'CLEAN' : 'DIRTY'}`,
          sabotage: false,
          updatedAt: Date.now(),
        };
      } else {
        const sabotage = isHidden(uid) && Math.random() < SABOTAGE_RATE;
        const dilemma =
          sq.missionId === 'split_clues'
            ? {
                choice: splitClueGuess(
                  sq,
                  game?.serverMeta?.splitAnswer?.[`day_${day}`],
                  sabotage,
                  game?.serverMeta?.splitPackId?.[`day_${day}`]
                ),
              }
            : sq.missionId === 'hot_spot'
            ? { choice: hotSpotPlay(sq, uid, sabotage, secrets) }
            : sq.missionId === 'the_chest'
            ? { choice: chestPlay(secrets[uid]?.chestHand?.cards || [], sabotage) }
            : dilemmaChoice(sq, uid, sabotage, livingUids, game?.serverMeta?.safehouseLayouts?.[`day_${day}`]?.[sq.squadId], Boolean(game?.config?.scaling?.retunedMissions), Number(game?.serverMeta?.blindStopTargets?.[`day_${day}`]?.[uid]) || undefined);
        updates[`submissions/day_${day}/mission/${uid}`] = {
          ...(dilemma ?? { choice: passingChoice(sq, uid, day, game) }),
          sabotage,
          updatedAt: Date.now(),
        };
      }
      const draft = pick(livingUids.filter((u) => u !== uid));
      if (!v11 && draft && !daySubs.draft?.[uid]) {
        updates[`submissions/day_${day}/draft/${uid}`] = { targetUid: draft, updatedAt: Date.now() };
      }
      updates[`public/players/${uid}/hasSubmittedPhase`] = true;
      const [trust, suspect] = livingUids.filter((u) => u !== uid).sort(() => Math.random() - 0.5);
      if (Number(game?.config?.rulesVersion) >= 10 && suspect && !secrets[uid]?.reads?.[`day_${day}`]) {
        updates[`secrets/${uid}/reads/day_${day}`] = { trust, suspect };
      }
    }
  }

  if (types.includes('vote')) {
    const isFinalDossier = phase === 'FINALE' && pub.endgameMode === 'final_dossier';
    const isFirePitStep2 =
      phase === 'FINALE' && pub.endgameMode === 'fire_pit' && Number(pub.firePitStep || 1) >= 2;
    const oneVote = isOneVoteFinale(game?.config);
    const dossierN = oneVote
      ? namesPerBallot(pub)
      : Math.max(1, Number(pub.dossierTargetCount || livingUids.filter((u) => isHidden(u)).length || 2));
    const tied: string[] | null = pub.finaleRunoff?.tiedUids ?? null;
    if (oneVote && phase === 'FINALE' && !pub.finalPleasOutAt) {
      for (const uid of bots) if (!secrets[uid]?.finalPlea) updates[`secrets/${uid}/finalPlea`] = pick(DEMO_PLEAS);
    }
    const activeRunoff: string[] | null =
      phase === 'EVENING' && Array.isArray(pub.eveningRunoffUids) && pub.eveningRunoffUids.length > 1
        ? pub.eveningRunoffUids
        : phase === 'EVENING' && Array.isArray(pub.redAlertRunoffUids) && pub.redAlertRunoffUids.length > 1
        ? pub.redAlertRunoffUids
        : phase === 'FINALE' && Array.isArray(pub.firePitRunoffUids) && pub.firePitRunoffUids.length > 1
        ? pub.firePitRunoffUids
        : null;
    // Evidence-weighted heat from past sabotaged squads so large bot games actually banish players
    const sabHeat: Record<string, number> = {};
    for (const u of livingUids) sabHeat[u] = 0;
    for (const dayRec of Object.values<any>(pub.history?.days || {})) {
      const results = dayRec?.squadResults || {};
      for (const sq of dayRec?.squads || []) {
        if (results[sq.squadId]?.outcome !== 'SABOTAGED') continue;
        for (const m of sq.memberUids || []) {
          if (m in sabHeat) sabHeat[m] += 1;
        }
      }
    }
    const hiddenFocusTarget = pick(loyalUids) ?? null;

    for (const uid of bots) {
      if (daySubs.vote?.[uid] || (phase === 'EVENING' && players[uid]?.silenced)) continue;
      const basePool = isHidden(uid) ? loyalUids.filter((u) => u !== uid) : livingUids.filter((u) => u !== uid);
      let pool: string[];
      if (activeRunoff) {
        const runoffLiving = activeRunoff.filter((u) => u !== uid && livingUids.includes(u));
        const hiddenSafe = isHidden(uid) ? runoffLiving.filter((u) => !isHidden(u)) : runoffLiving;
        pool = hiddenSafe.length > 0 ? hiddenSafe : runoffLiving;
      } else {
        pool = basePool;
      }
      if (isFinalDossier) {
        // Traitors keep off each other unless a revote leaves them no one else
        const open = tied ? livingUids.filter((u) => u !== uid && tied.includes(u)) : basePool;
        const picks = [...open].sort(() => Math.random() - 0.5).slice(0, dossierN);
        updates[`submissions/day_${day}/vote/${uid}`] = {
          targetUid: picks[0] ?? null,
          targetUids: picks,
          changesCount: 1,
          updatedAt: Date.now(),
        };
      } else if (isFirePitStep2) {
        const trust = Math.random() < 0.35;
        updates[`submissions/day_${day}/vote/${uid}`] = {
          targetUid: trust ? null : pick(pool) ?? null,
          trustTheRoom: trust,
          changesCount: 1,
          updatedAt: Date.now(),
        };
      } else {
        let target: string | null = null;
        if (!activeRunoff && phase === 'EVENING' && pool.length > 1) {
          if (isHidden(uid) && hiddenFocusTarget && pool.includes(hiddenFocusTarget) && Math.random() < 0.65) {
            target = hiddenFocusTarget;
          } else if (!isHidden(uid) && Math.random() < 0.65) {
            const ranked = [...pool].sort((a, b) => (sabHeat[b] || 0) - (sabHeat[a] || 0));
            const topHeat = sabHeat[ranked[0]] || 0;
            if (topHeat > 0) {
              target = pick(ranked.slice(0, 3)) ?? ranked[0];
            } else {
              target = pick(pool) ?? null;
            }
          } else {
            target = pick(pool) ?? null;
          }
        } else {
          target = pick(pool) ?? null;
        }
        updates[`submissions/day_${day}/vote/${uid}`] = {
          targetUid: target,
          changesCount: 1,
          updatedAt: Date.now(),
        };
        if (target && voteReasonsOpen(game?.config, pub) && Math.random() < 0.6) {
          updates[`secrets/${uid}/voteReasons/day_${day}`] = { target, text: pick(DEMO_VOTE_REASONS) };
        }
      }
      updates[`public/players/${uid}/hasSubmittedPhase`] = true;
    }
  }

  if (types.includes('night')) {
    // The Hidden bots agree on one target (from the public Shortlist under v8) and nominate a fresh Shortlist
    const shortlistNow: string[] = Array.isArray(pub.shortlistUids) ? pub.shortlistUids : [];
    const shortlistedLoyals = loyalUids.filter((u) => shortlistNow.includes(u));
    const target = pick(shortlistedLoyals.length > 0 ? shortlistedLoyals : loyalUids);
    const slSize = v11 ? nextShortlistSize(game.config, pub, livingUids.length) : livingUids.length <= 5 ? 2 : 3;
    // Allies guess: on Night 1 anyone may be listed, later only the Shortlist can be hit
    const guessPool = v11 && day > 1 ? shortlistNow.filter((u) => livingUids.includes(u)) : livingUids;
    const nextShortlist = [...loyalUids].sort(() => Math.random() - 0.5).slice(0, slSize);
    for (const uid of bots) {
      if (daySubs.night?.[uid]) continue;
      updates[`submissions/day_${day}/night/${uid}`] = isHidden(uid)
        ? {
            targetUid: target ?? null,
            fireBullet: day >= 2 && Boolean(target),
            shortlistUids: nextShortlist,
            updatedAt: Date.now(),
          }
        : { targetUid: null, suspectPick: pick(guessPool.filter((u) => v11 || u !== uid)) ?? null, updatedAt: Date.now() };
      updates[`serverMeta/nightCheckins/${uid}`] = true;
    }
  }

  return updates;
}

/** A practice bot's scribble for The Fake Artist. */
export function botSketch(): string {
  const at = () => 30 + Math.floor(Math.random() * 180);
  const line = Array.from({ length: 7 }, () => `${at()},${at()}`).join(' ');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><rect width="240" height="240" fill="#faf7f0"/><polyline points="${line}" fill="none" stroke="#1e1b18" stroke-width="4" stroke-linejoin="round"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
