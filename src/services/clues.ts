// "What we know": the public facts of the game turned into plain clues, each with what it means,
// plus a question to get the group chat talking. Uses only what the app already shows everyone.
import { eveningStarter } from './talkStarters.ts';
import { causeUnknown } from './missionResult.ts';
import type { ThemeCopy } from '../config/themes';
import { isV11 } from '../config/unlocks.ts';
import { blindEliminationsOn } from '../../server/src/setupRules.ts';
import type { DayHistory, GameConfig, PublicGameState } from '../types/game';

export interface Clue {
  id: string;
  tone: 'alert' | 'good' | 'normal';
  /** What happened */
  fact: string;
  /** What it means for working out who the Traitors are */
  meaning: string;
}

export interface CluePack {
  /** How many Traitors there are, and how many are caught */
  countLine: string;
  clues: Clue[];
  /** Short deductions from the whole game so far (only with Evidence helpers on) */
  narrowing: string[];
  /** A question for the group chat */
  question: string;
}

const IN_PLAY = new Set(['ACTIVE', 'COMPROMISED']);
/** The Hidden side's name for use after "the": "The Traitors" → "Traitors", "Crown Spies" stays */
export const side = (copy: ThemeCopy) => copy.hiddenFaction.replace(/^the\s+/i, '');
/** "a Traitor", "an Undercover Agent" */
export const withArticle = (word: string) => `${/^[aeiou]/i.test(word) ? 'an' : 'a'} ${word}`;
const list = (names: string[]) =>
  names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

type NightEvent = { kind: 'injured' | 'killed' | 'protected' | 'silenced' | 'quiet'; name?: string };

/** Night news is stored as sentences; read them back (old wording included). */
export function parseNight(summary: string | null | undefined): NightEvent[] {
  if (!summary) return [];
  const out: NightEvent[] = [];
  for (const raw of summary.split(/(?<=[.!])\s+/)) {
    const s = raw.trim();
    let m: RegExpMatchArray | null;
    if ((m = s.match(/^(.+?) took a second hit and was eliminated/i))) out.push({ kind: 'killed', name: m[1] });
    else if ((m = s.match(/^(.+?) was eliminated in the night/i))) out.push({ kind: 'killed', name: m[1] });
    else if ((m = s.match(/^(.+?) was (?:injured|compromised|marked|pinched|marooned)\b/i)))
      out.push({ kind: 'injured', name: m[1] });
    else if ((m = s.match(/^(.+?) was silenced in the night/i))) out.push({ kind: 'silenced', name: m[1] });
    else if ((m = s.match(/^(.+?) survived an ambush/i))) out.push({ kind: 'protected', name: m[1] });
    else if (/quiet|calm night|no casualt/i.test(s)) out.push({ kind: 'quiet' });
  }
  return out;
}

function nightClues(h: DayHistory | undefined, pub: PublicGameState, copy: ThemeCopy): Clue[] {
  const events = parseNight(h?.nightSummary);
  const byName = (n?: string) => Object.values(pub.players || {}).find((p) => p.displayName === n);
  return events.map((e, i): Clue => {
    const id = `night_${h?.day}_${i}`;
    if (e.kind === 'injured')
      return {
        id,
        tone: 'good',
        fact: `${e.name} was attacked last night but survived (injured).`,
        meaning: `Only the ${side(copy)} attack, so ${e.name} is very likely innocent.`,
      };
    if (e.kind === 'silenced')
      return {
        id,
        tone: 'alert',
        fact: `${e.name} was silenced last night: no vote on Day ${Number(h?.day || 0) + 1}.`,
        meaning: `This doesn't clear ${e.name}. The ${side(copy)} can silence one of their own as a bluff.`,
      };
    if (e.kind === 'protected')
      return {
        id,
        tone: 'good',
        fact: `${e.name} was attacked last night, but protection saved them.`,
        meaning: `The ${side(copy)} went after ${e.name}, so ${e.name} is very likely innocent.`,
      };
    if (e.kind === 'killed') {
      const revealed = byName(e.name)?.revealedFaction;
      return {
        id,
        tone: 'alert',
        fact: `${e.name} was taken out last night.`,
        meaning:
          revealed === 'HIDDEN'
            ? `${e.name} was one of the ${side(copy)}.`
            : `Only the ${side(copy)} attack, so ${e.name} was almost certainly innocent. The ${side(copy)} are still among you.`,
      };
    }
    return {
      id,
      tone: 'normal',
      fact: 'A quiet night: nobody was attacked.',
      meaning: `The ${side(copy)} may be holding back so they don't give anything away. Look at the missions and votes instead.`,
    };
  });
}

function missionClues(h: DayHistory | undefined, pub: PublicGameState, copy: ThemeCopy, when: string): Clue[] {
  if (!h) return [];
  const name = (uid: string) => pub.players?.[uid]?.displayName ?? 'Someone';
  if (h.resultsPending) {
    const change = Number(h.resultsPending.dangerChange || 0);
    return [
      {
        id: `pending_${h.day}`,
        tone: change > 0 ? 'alert' : 'normal',
        fact:
          change > 0
            ? `Someone sabotaged a mission ${when} (${copy.dangerMeterName} +${change}%).`
            : `Nobody sabotaged a mission ${when}.`,
        meaning:
          change > 0
            ? 'Which team comes out at dawn. Until then, watch who is keen to talk about it, or to change the subject.'
            : `The team results come out at dawn. A quiet day can mean the ${side(copy)} are lying low.`,
      },
    ];
  }
  const results = Object.values(h.squadResults || {});
  if (results.length === 0) return [];
  const members = (squadId: string) =>
    (h.squads || []).find((s) => s.squadId === squadId)?.memberUids.map(name) ?? [];
  const clues: Clue[] = [];
  for (const r of results.filter((x) => x.outcome === 'SABOTAGED')) {
    const who = members(r.squadId);
    if (r.handoff) {
      const courier = name(r.handoff.courierUid);
      const receiver = name(r.handoff.receiverUid);
      const random = r.handoff.autoPass || r.handoff.autoPlay;
      clues.push({
        id: `sab_${h.day}_${r.squadId}`,
        tone: 'alert',
        fact: `${r.name}: a dirty card was played ${when}. ${courier} passed two cards to ${receiver}.`,
        meaning: random
          ? 'Someone ran out of time and a card was picked at random, so this one may be bad luck.'
          : `Every hand has a clean card, so ${courier} or ${receiver} chose the dirty one. Each will blame the other: who do you believe?`,
      });
      continue;
    }
    if (causeUnknown(r)) {
      const watching = h.observers ?? [];
      clues.push({
        id: `sab_${h.day}_${r.squadId}`,
        tone: 'alert',
        fact: `${r.name}${who.length ? ` (${list(who)})` : ''} failed ${when}.`,
        meaning: `It could be an honest slip or one of the ${side(copy)}. Compare what each of them chose.${
          watching.length > 0
            ? ` ${list(watching.map(name))} ${watching.length === 1 ? 'was' : 'were'} watching, so couldn't have caused it.`
            : ''
        }`,
      });
      continue;
    }
    if (r.missedGoal) {
      clues.push({
        id: `sab_${h.day}_${r.squadId}`,
        tone: 'alert',
        fact: `${r.name}${who.length ? ` (${list(who)})` : ''} missed the mission goal ${when}.`,
        meaning: `Nobody pressed sabotage — either the team made an honest mistake, or one of the ${side(copy)} quietly threw their answer.`,
      });
      continue;
    }
    clues.push({
      id: `sab_${h.day}_${r.squadId}`,
      tone: 'alert',
      fact: `${r.name}${who.length ? ` (${list(who)})` : ''} ${r.tempted ? 'came back dirty' : 'was sabotaged'} ${when}.`,
      meaning: r.tempted
        ? `Someone sabotaged it, or just grabbed extra Gold. Ask who will own up: one of the ${side(copy)} could hide behind greed.`
        : `At least one of them is probably one of the ${side(copy)}.${
            (h.observers?.length ?? 0) > 0
              ? ` ${list(h.observers!.map(name))} ${h.observers!.length === 1 ? 'was' : 'were'} watching, so couldn't have done it.`
              : ''
          }`,
    });
  }
  const clean = results.filter((x) => x.outcome === 'CLEAN');
  if (clean.length > 0) {
    clues.push({
      id: `clean_${h.day}`,
      tone: 'normal',
      fact: `${list(clean.map((r) => r.name))} came back clean ${when}.`,
      meaning:
        clues.length === 0
          ? clean.some(causeUnknown)
            ? `Nothing went wrong, but the ${side(copy)} may be lying low: watch the votes and the chat instead.`
            : `No sabotage at all. The ${side(copy)} may be lying low: watch the votes and the chat instead.`
          : `Clean doesn't clear anyone: one of the ${side(copy)} can play it clean to blend in.`,
    });
  }
  return clues;
}

function voteClue(h: DayHistory | undefined, pub: PublicGameState, config: GameConfig, copy: ThemeCopy, when: string): Clue[] {
  if (!h?.eliminatedReason) return [];
  const out = h.eliminatedUid ? pub.players?.[h.eliminatedUid] : undefined;
  const warned = h.warnedUid ? pub.players?.[h.warnedUid] : undefined;
  let meaning: string;
  if (out?.revealedFaction === 'HIDDEN') meaning = `Caught one of the ${side(copy)}! Check who voted for them, and who didn't.`;
  else if (out?.revealedFaction) meaning = `They were innocent. Whoever pushed hardest for that vote is worth a second look.`;
  else if (out && when === 'today' && isV11(config) && !blindEliminationsOn(config, h.day)) {
    meaning = 'Their side is revealed in the morning. Until then, look at who voted for them and who held back.';
  } else if (out) meaning = `Their side stays secret. If the sabotage stops, they may have been one of the ${side(copy)}.`;
  else if (warned) meaning = `${warned.displayName} stays in but is on notice as the top suspect.`;
  else meaning = 'Nobody went. Look at who split the vote.';
  return [{ id: `vote_${h.day}`, tone: out ? 'alert' : 'normal', fact: `${when === 'today' ? 'Today' : 'Yesterday'}'s vote: ${h.eliminatedReason}`, meaning }];
}

export function buildClues(pub: PublicGameState, config: GameConfig, copy: ThemeCopy): CluePack {
  const days = pub.history?.days ?? {};
  const today = days[String(pub.day)];
  const prev = pub.day > 1 ? days[String(pub.day - 1)] : undefined;
  const players = Object.values(pub.players || {});
  const phase = pub.phase;

  // How many there are to find
  const started = Number(config.scaling?.hiddenCount ?? 1);
  const caught = players.filter((p) => p.revealedFaction === 'HIDDEN' && !IN_PLAY.has(p.status)).length;
  const inGame = players.filter((p) => IN_PLAY.has(p.status)).length;
  // "At the start": later recruits are secret, so the count is only promised for the deal
  const countLine = `At the start, ${started} of the ${players.length} of you ${
    started === 1 ? `was made ${withArticle(copy.hiddenRank)}` : `were made ${side(copy)}`
  }. ${caught ? `${caught} caught so far.` : 'None caught yet.'} ${inGame} still in the game.`;

  // Newest first, at most three
  let clues: Clue[] = [];
  if (phase === 'NIGHT' || phase === 'FINALE') {
    clues = [...voteClue(today, pub, config, copy, 'today'), ...missionClues(today, pub, copy, 'today'), ...nightClues(prev, pub, copy)];
  } else if (phase === 'EVENING' || phase === 'REVEAL') {
    clues = [...missionClues(today, pub, copy, 'today'), ...nightClues(prev, pub, copy), ...voteClue(prev, pub, config, copy, 'yesterday')];
  } else if (phase === 'MORNING' || phase === 'MIDDAY') {
    clues = [...nightClues(prev, pub, copy), ...missionClues(prev, pub, copy, 'yesterday'), ...voteClue(prev, pub, config, copy, 'yesterday')];
  }
  clues = clues.slice(0, 3);

  // Deductions from the whole game (Evidence helpers only: they do some of the thinking for you)
  const narrowing: string[] = [];
  if (config.evidenceAids) {
    const attacked = new Set<string>();
    const sabotagedTeams: string[][] = [];
    const observerGroupsOnSabotage: string[][] = [];
    let anyDirty = false;
    for (let d = 1; d <= pub.day; d++) {
      const h = days[String(d)];
      if (!h) continue;
      for (const e of parseNight(h.nightSummary))
        if ((e.kind === 'injured' || e.kind === 'protected') && e.name) attacked.add(e.name);
      let dayHadGenuineSabotage = false;
      for (const r of Object.values(h.squadResults || {})) {
        if (r.outcome !== 'SABOTAGED') continue;
        if (r.missedGoal) continue;
        if (r.tempted) anyDirty = true;
        else dayHadGenuineSabotage = true;
        const sq = (h.squads || []).find((s) => s.squadId === r.squadId);
        if (r.handoff) {
          // Only the pair held the cards; a random play proves nothing
          if (!r.handoff.autoPass && !r.handoff.autoPlay) sabotagedTeams.push([r.handoff.courierUid, r.handoff.receiverUid]);
        } else if (sq) sabotagedTeams.push(sq.memberUids);
      }
      if (dayHadGenuineSabotage && Array.isArray(h.observers) && h.observers.length > 0) {
        observerGroupsOnSabotage.push(h.observers);
      }
    }
    const stillIn = (n: string) => players.some((p) => p.displayName === n && IN_PLAY.has(p.status));
    const safe = [...attacked].filter(stillIn);
    if (safe.length) narrowing.push(`Likely innocent (attacked at night): ${list(safe)}.`);
    if (sabotagedTeams.length > 0) {
      const common = sabotagedTeams
        .reduce((acc, team) => acc.filter((u) => team.includes(u)))
        .filter((u) => IN_PLAY.has(pub.players?.[u]?.status ?? ''))
        .map((u) => pub.players?.[u]?.displayName ?? '')
        .filter((n) => n && !safe.includes(n));
      if (common.length)
        narrowing.push(
          sabotagedTeams.length === 1
            ? `On the ${anyDirty ? 'dirty' : 'sabotaged'} team: ${list(common)}.`
            : `On every ${anyDirty ? 'sabotaged or dirty' : 'sabotaged'} team so far: ${list(common)}.`
        );
    }
    if (observerGroupsOnSabotage.length > 0) {
      const clearedObservers = observerGroupsOnSabotage
        .reduce((acc, grp) => acc.filter((u) => grp.includes(u)))
        .filter((u) => IN_PLAY.has(pub.players?.[u]?.status ?? ''))
        .map((u) => pub.players?.[u]?.displayName ?? '')
        .filter((n) => n && !safe.includes(n));
      if (clearedObservers.length) {
        narrowing.push(
          observerGroupsOnSabotage.length === 1
            ? `Cleared of that sabotage (Observer): ${list(clearedObservers)}.`
            : `Cleared of every sabotaged mission so far (Observer): ${list(clearedObservers)}.`
        );
      }
    }
    if (pub.recruitSpotlightUid) {
      const spot = pub.players?.[pub.recruitSpotlightUid];
      if (spot && IN_PLAY.has(spot.status)) {
        narrowing.push(`Under spotlight (cannot be recruited tonight): ${spot.displayName}.`);
      }
    }
    if (config.suspicionBoard !== false) {
      const latestBoard = today?.suspicionBoard?.length ? today.suspicionBoard : prev?.suspicionBoard;
      const top = latestBoard?.[0];
      if (top && top.count >= 2 && stillIn(top.name)) {
        narrowing.push(`Most suspected overnight: ${top.name} (${top.count} picks).`);
      }
    }
    if (config.moleTasks !== false) {
      const rep = today?.moleTaskReport ?? prev?.moleTaskReport;
      if (rep && (rep.done > 0 || rep.foiled > 0)) {
        const parts: string[] = [];
        if (rep.done > 0) parts.push(`${rep.done} completed`);
        if (rep.foiled > 0) parts.push(`${rep.foiled} foiled`);
        narrowing.push(`Secret tasks recently: ${parts.join(', ')}.`);
      }
    }
  }

  return { countLine, clues, narrowing, question: dailyQuestion(pub, copy) };
}

/** One question a day for the group chat, built from the latest events. */
export function dailyQuestion(pub: PublicGameState, copy: ThemeCopy): string {
  const days = pub.history?.days ?? {};
  const late = ['EVENING', 'REVEAL', 'NIGHT', 'FINALE'].includes(pub.phase);
  const missionDay = late ? days[String(pub.day)] : days[String(pub.day - 1)];
  const nightDay = days[String(pub.day - 1)];
  const name = (uid: string) => pub.players?.[uid]?.displayName ?? 'Someone';

  if (pub.phase === 'EVENING') {
    const starter = eveningStarter(pub);
    if (starter) return starter;
  }

  const sab = Object.values(missionDay?.squadResults || {}).find((r) => r.outcome === 'SABOTAGED');
  if (sab?.handoff) {
    const courier = name(sab.handoff.courierUid);
    const receiver = name(sab.handoff.receiverUid);
    return `${courier}, what did you pass? ${receiver}, what did you get? One of you played the dirty card.`;
  }
  if (sab) {
    const sq = (missionDay?.squads || []).find((s) => s.squadId === sab.squadId);
    const who = sq ? list(sq.memberUids.map(name)) : sab.name;
    if (causeUnknown(sab)) return `${who}: your mission failed. What did you each choose?`;
    return sab.tempted
      ? `${who}: your mission came back dirty. Did anyone grab the extra Gold?`
      : `${who}: your mission was sabotaged. What did you each answer?`;
  }
  const attacked = parseNight(nightDay?.nightSummary).find((e) => e.kind === 'injured' || e.kind === 'protected' || e.kind === 'killed');
  if (attacked?.name && !late)
    return `${attacked.name} was attacked last night. Why do we think the ${side(copy)} went for ${attacked.name}?`;
  const top = nightDay?.suspicionBoard?.[0];
  if (top && !late) return `${top.name} got the most suspicion overnight. ${top.name}, want to make your case?`;
  const voteDay = late && pub.phase !== 'EVENING' ? days[String(pub.day)] : days[String(pub.day - 1)];
  const ballot = (voteDay?.voteRevealOrder || []).find((b) => b.targetUid && !String(b.voterUid).startsWith('anon_'));
  if (ballot) return `${ballot.voterName}, you voted for ${ballot.targetName}. What made you suspicious?`;
  if (pub.day <= 1 && !late) return 'First impressions: who do you trust least so far, and why?';
  return 'Who has been quietest in the chat today, and why might that be?';
}

/** Short tips on how to read the clues (the same for everyone, tailored to active game settings). */
export function spotTips(copy: ThemeCopy, config?: GameConfig): string[] {
  const tips = [
    `Sabotaged missions: someone on that team is probably one of the ${side(copy)}. Who keeps turning up on sabotaged teams?`,
    `Night attacks: only the ${side(copy)} attack, so whoever is attacked is almost certainly innocent.`,
    'Votes: who voted for whom is shown at the reveal and in Records. Who votes together? Who avoids voting for someone?',
    'The chat: who goes quiet, who changes the subject, who defends someone too quickly?',
    `The ${side(copy)} can play missions clean to blend in, so one clean result clears nobody.`,
  ];
  if (config?.missionSquad) {
    tips.push('Mission squad of 3: Observers are cleared whenever a mission is sabotaged, and Watchtower calls can show who reads the room well.');
  }
  if (config?.missionStakes) {
    tips.push(`Real mission stakes: a missed goal can be an honest mistake OR a ${copy.hiddenRank} quietly throwing their answer — check who picked what.`);
  }
  if (config?.blindEliminations) {
    tips.push('Blind eliminations: late in the game, sides stay hidden when someone goes out — watch whether sabotage stops afterwards.');
  }
  return tips;
}
