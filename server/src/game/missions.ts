// Mission catalog helpers, answers, pay and pass/fail checks.
import { MISSION_CATALOG, type MissionCatalogEntry } from '../missionCatalog.ts';
import { type ServerThemeId, shuffle } from './core.ts';

export const WILDCARD_IDS: Record<ServerThemeId, string[]> = {
  mafia: ['citywide_blackout', 'grand_jury_subpoena', 'truce_night', 'rat_on_the_wire'],
  pirates: ['thick_fog', 'calm_seas', 'storm_surge'],
  traitors: ['candlelit_table', 'high_stakes_table', 'truce_at_the_turret', 'whisper_in_the_hall'],
};

// Mission data comes from the generated catalog (scripts/gen-mission-catalog.ts), so the
// server's mission pool, categories and payouts always match what the app shows.
export const MISSION_IDS: Record<ServerThemeId, string[]> = {
  mafia: [],
  pirates: [],
  traitors: [],
};
for (const [id, m] of Object.entries(MISSION_CATALOG)) MISSION_IDS[m.theme].push(id);

export function missionEntry(missionId: string): MissionCatalogEntry | undefined {
  return MISSION_CATALOG[missionId];
}

export const ANONYMOUS_BALLOT_EVENTS = new Set(['citywide_blackout', 'thick_fog', 'candlelit_table']);

export const isTriviaMission = (id: string) => missionEntry(id)?.gameKind === 'player_quiz';
export const isTwoTruthsMission = (id: string) => missionEntry(id)?.gameKind === 'two_truths_lie';

/**
 * Two Truths & a Lie: pick whose three statements a team gets. Prefers someone who isn't on
 * that team (so nobody guesses their own lie) and who hasn't been used by another team today.
 * Falls back to a team member only when nobody else filled in their Day 0 facts.
 */
export function buildTwoTruthsClueFor(
  intakeSubs: Record<string, any>,
  players: Record<string, any>,
  teamUids: string[],
  usedToday: Set<string>
): Record<string, unknown> | null {
  const entries = Object.entries(intakeSubs || {}).filter(
    ([, prof]: [string, any]) =>
      prof?.twoTruths?.truths?.[0] && prof?.twoTruths?.truths?.[1] && prof?.twoTruths?.lie
  ) as Array<[string, any]>;
  if (entries.length === 0) return null;
  const team = new Set(teamUids);
  const outside = entries.filter(([uid]) => !team.has(uid));
  const fresh = outside.filter(([uid]) => !usedToday.has(uid));
  const pool = fresh.length > 0 ? fresh : outside.length > 0 ? outside : entries;
  const [uid, prof] = pool[Math.floor(Math.random() * pool.length)];
  usedToday.add(uid);
  const tt = prof.twoTruths;
  return {
    playerName: players?.[uid]?.displayName || 'A Player',
    subjectUid: uid,
    statements: shuffle([tt.truths[0], tt.truths[1], tt.lie]),
    [ANSWER_KEY]: String(tt.lie),
  };
}

/**
 * Player quizzes and Two Truths & a Lie: the right answer (who wrote it, which one is the lie)
 * is kept server-side while the mission is open, then revealed with the results.
 */
export const ANSWER_KEY = '__answer';
export function splitMissionAnswers(squads: any[]): { squads: any[]; keys: Record<string, string> } {
  const keys: Record<string, string> = {};
  const out = squads.map((sq) => {
    const copy = { ...sq };
    for (const field of ['triviaClue', 'twoTruthsClue']) {
      const clue = copy[field];
      if (clue && typeof clue === 'object' && ANSWER_KEY in clue) {
        const { [ANSWER_KEY]: answer, ...rest } = clue;
        if (answer) keys[String(sq.squadId)] = String(answer);
        copy[field] = rest;
      }
    }
    return copy;
  });
  return { squads: out, keys };
}

/** Estimates: "EST:12.5" within the mission's tolerance of the true value. */
export function estimateRight(missionId: string, choice: unknown): boolean {
  const est = missionEntry(missionId)?.estimate;
  const m = String(choice ?? '').match(/^EST:(-?\d+(?:\.\d+)?)/);
  return Boolean(est && m && Math.abs(Number(m[1]) - est.answer) <= est.tolerance + 1e-9);
}

/** Group Sync: the squad's most-picked name, if more than half of those who took part chose it. */
export function syncPick(choices: Array<unknown>): { pick: string; matched: number } | null {
  const counts: Record<string, number> = {};
  for (const c of choices) {
    const k = String(c ?? '').trim();
    if (k) counts[k] = (counts[k] || 0) + 1;
  }
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  if (top.length === 0) return null;
  if (top[1] && top[1][1] === top[0][1]) return { pick: '', matched: 0 };
  return top[0][1] * 2 > choices.length ? { pick: top[0][0], matched: top[0][1] } : { pick: '', matched: 0 };
}

/** What the squad learns once its mission closes: the answer and how many got it right. */
export function missionAnswerReveal(
  sq: any,
  answer: string | undefined,
  choices: Array<unknown>
): Record<string, unknown> | null {
  const entry = missionEntry(sq.missionId);
  const total = choices.length;
  if (entry?.gameKind === 'estimation_blitz' && entry.estimate) {
    const guesses = choices
      .map((c) => String(c ?? '').match(/^EST:(-?\d+(?:\.\d+)?)/))
      .filter(Boolean)
      .map((m) => Number(m![1]));
    const closest = guesses.length
      ? guesses.reduce((b, g) => (Math.abs(g - entry.estimate!.answer) < Math.abs(b - entry.estimate!.answer) ? g : b))
      : null;
    return {
      kind: 'estimate',
      answer: entry.estimate.answer,
      unit: entry.estimate.unit,
      closest,
      correct: choices.filter((c) => estimateRight(sq.missionId, c)).length,
      total,
    };
  }
  if (entry?.gameKind === 'consensus_vote') {
    const sync = syncPick(choices);
    return { kind: 'sync', pick: sync?.pick || '', matched: sync?.matched || 0, total };
  }
  if ((entry?.gameKind === 'cipher_puzzle' || entry?.gameKind === 'emoji_cryptogram') && entry.answer) {
    return {
      kind: 'code',
      answer: entry.answer,
      correct: choices.filter((c) => isVerifiedSolve(sq.missionId, c, 0, '')).length,
      total,
    };
  }
  if (!answer) return null;
  const correct = choices.filter((c) => String(c ?? '') === answer).length;
  if (sq.triviaClue) {
    return { kind: 'quiz', prompt: sq.triviaClue.prompt, answer: sq.triviaClue.answer, writer: answer, correct, total: choices.length };
  }
  if (sq.twoTruthsClue) {
    return { kind: 'two_truths', playerName: sq.twoTruthsClue.playerName, lie: answer, correct, total: choices.length };
  }
  return null;
}
/**
 * One player's mission answer in plain words, for "who picked what" once missions close.
 * Never says anything about sabotage: that is a separate tickbox and is not part of the choice.
 */
export function formatMissionChoice(
  missionId: string,
  choice: unknown,
  day: number,
  squadId: string,
  players: Record<string, any>
): string {
  const entry = missionEntry(missionId);
  const c = String(choice ?? '').trim();
  if (!c) return 'no answer';
  switch (entry?.gameKind) {
    case 'wordle_puzzle':
      return isVerifiedSolve(missionId, c, day, squadId) ? 'solved it' : 'did not solve it';
    case 'cipher_puzzle':
    case 'emoji_cryptogram':
      if (c === 'NO_CODE') return 'no answer';
      return isVerifiedSolve(missionId, c, day, squadId) ? 'cracked it' : `"${c.slice(0, 24)}" (wrong)`;
    case 'connections_puzzle': {
      const m = c.match(/^SOLVED_(\d+)_OF_(\d+)$/);
      return m ? `${m[1]} of ${m[2]} groups` : 'no answer';
    }
    default:
      break;
  }
  const num = c.match(/^(?:NUM|EST):(-?\d+(?:\.\d+)?)$/);
  if (num) return entry?.estimate ? `${num[1]} ${entry.estimate.unit}` : num[1];
  if (players?.[c]?.displayName) return String(players[c].displayName);
  return c.length > 48 ? `${c.slice(0, 47)}…` : c;
}

export const isDilemmaMission = (id: string) => missionEntry(id)?.gameKind === 'secret_dilemma';
export const isThresholdMission = (id: string) => missionEntry(id)?.gameKind === 'threshold_sum';

export function getServerMissionBucket(missionId: string): 'SOCIAL' | 'PUZZLE' | 'STRATEGY' {
  return missionEntry(missionId)?.bucket ?? 'SOCIAL';
}

export function isSafeDilemmaChoice(missionId: string, choice: unknown): boolean {
  const dilemma = missionEntry(missionId)?.dilemma;
  if (dilemma) return String(choice ?? '') !== dilemma.boldOption;
  return true;
}

export const normaliseAnswer = (v: unknown) =>
  String(v ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/** Wordle target exactly as MissionRunner derives it. */
export function wordleTargetFor(missionId: string, day: number, squadId: string): string | null {
  const words = missionEntry(missionId)?.wordleWords;
  if (!words || words.length === 0) return null;
  return words[(day * 31 + squadId.length) % words.length].toUpperCase();
}

/**
 * Whether a puzzle submission is a verified solve. Wordle, cipher and emoji answers are
 * checked against the catalog. Connections can't be verified server-side (the client only
 * reports how many groups it found), so its claim is trusted.
 */
export function isVerifiedSolve(
  missionId: string,
  choice: unknown,
  day: number,
  squadId: string
): boolean {
  const entry = missionEntry(missionId);
  if (!entry) return false;
  const c = String(choice ?? '');
  switch (entry.gameKind) {
    case 'wordle_puzzle':
      return c === `SOLVED:${wordleTargetFor(missionId, day, squadId)}`;
    case 'cipher_puzzle':
    case 'emoji_cryptogram':
      return Boolean(entry.answer) && normaliseAnswer(c) === normaliseAnswer(entry.answer);
    case 'connections_puzzle': {
      const n = entry.connectionsCount ?? 3;
      return c === `SOLVED_${n}_OF_${n}`;
    }
    default:
      return false;
  }
}

export const PUZZLE_KINDS = new Set(['wordle_puzzle', 'cipher_puzzle', 'emoji_cryptogram', 'connections_puzzle']);
/** Unsolved puzzles still pay most of the reward: everyone who turns up gets paid. */
export const UNSOLVED_PUZZLE_SHARE = 0.75;
export const MISSED_THRESHOLD_SHARE = 0.4;

/** Per-player payout for a squad that finished its mission without sabotage. */
export function cleanMissionReward(
  missionId: string,
  choice: unknown,
  ctx: { day: number; squadId: string; thresholdHit: boolean; answer?: string; squadChoices?: unknown[] }
): number {
  const entry = missionEntry(missionId);
  const base = entry?.cleanRewardCash ?? 100;
  if (!entry) return base;
  if (entry.dilemma) {
    return isSafeDilemmaChoice(missionId, choice) ? entry.dilemma.safeCash : entry.dilemma.boldCash;
  }
  if (entry.gameKind === 'threshold_sum') {
    return ctx.thresholdHit ? base : Math.round(base * MISSED_THRESHOLD_SHARE);
  }
  if (PUZZLE_KINDS.has(entry.gameKind)) {
    return isVerifiedSolve(missionId, choice, ctx.day, ctx.squadId)
      ? base
      : Math.round(base * UNSOLVED_PUZZLE_SHARE);
  }
  // Quizzes with a recorded answer: a right guess pays in full, a wrong one most of it
  if (ctx.answer && (entry.gameKind === 'player_quiz' || entry.gameKind === 'two_truths_lie')) {
    return String(choice ?? '') === ctx.answer ? base : Math.round(base * UNSOLVED_PUZZLE_SHARE);
  }
  if (entry.gameKind === 'estimation_blitz' && entry.estimate) {
    return estimateRight(missionId, choice) ? base : Math.round(base * UNSOLVED_PUZZLE_SHARE);
  }
  // Group Sync: full pay for picking the name most of the squad picked
  if (entry.gameKind === 'consensus_vote' && ctx.squadChoices) {
    const sync = syncPick(ctx.squadChoices);
    return sync?.pick && String(choice ?? '').trim() === sync.pick ? base : Math.round(base * UNSOLVED_PUZZLE_SHARE);
  }
  return base;
}

export function missionStakesOn(config: any): boolean {
  return config?.missionStakes === true;
}

/**
 * Evaluate whether a squad's actual mission answers met the mission goal.
 * Gives every player a real reason to play the mission and gives Hidden players
 * plausible deniability ("I picked wrong by mistake!").
 */
export function evaluateMissionPerformance(
  sq: any,
  members: string[],
  missionSubs: Record<string, any>,
  day: number,
  answer?: string
): { passed: boolean; qualifiedUids: string[]; detail: string } {
  const entry = missionEntry(sq.missionId);
  const submittedUids = members.filter((u) => missionSubs[u] && String(missionSubs[u]?.choice ?? '').trim() !== '');
  if (submittedUids.length === 0) {
    return { passed: false, qualifiedUids: [], detail: 'Nobody locked in a mission answer.' };
  }
  if (!entry) return { passed: true, qualifiedUids: submittedUids, detail: '' };
  const needed = Math.ceil(submittedUids.length / 2);

  switch (entry.gameKind) {
    case 'player_quiz':
    case 'two_truths_lie': {
      if (!answer) return { passed: true, qualifiedUids: submittedUids, detail: '' };
      const right = submittedUids.filter((u) => String(missionSubs[u]?.choice ?? '') === answer);
      return {
        passed: right.length >= needed,
        qualifiedUids: right,
        detail: `${right.length} of ${submittedUids.length} guessed right (needed ${needed}).`,
      };
    }
    case 'consensus_vote':
    case 'tactical_choice': {
      const counts = new Map<string, string[]>();
      for (const u of submittedUids) {
        const pick = String(missionSubs[u]?.choice ?? '').trim();
        const arr = counts.get(pick) || [];
        arr.push(u);
        counts.set(pick, arr);
      }
      let bestPick = '';
      let bestUids: string[] = [];
      for (const [pick, uids] of counts.entries()) {
        if (uids.length > bestUids.length) {
          bestPick = pick;
          bestUids = uids;
        }
      }
      const needAgree = submittedUids.length === 1 ? 1 : Math.max(2, needed);
      return {
        passed: bestUids.length >= needAgree,
        qualifiedUids: bestUids,
        detail:
          bestUids.length >= needAgree
            ? `${bestUids.length} of ${submittedUids.length} agreed on "${bestPick}".`
            : `Split team — only ${bestUids.length} of ${submittedUids.length} agreed (needed ${needAgree}).`,
      };
    }
    case 'threshold_sum': {
      const target = entry.thresholdTarget ?? { minPerPlayer: 4, maxPerPlayer: 6 };
      const nums = submittedUids.map((u) => {
        const m = String(missionSubs[u]?.choice || '').match(/^NUM:(\d+)/);
        return m ? Math.max(1, Math.min(10, Number(m[1]))) : 5;
      });
      const sum = nums.reduce((a, b) => a + b, 0);
      const low = target.minPerPlayer * Math.max(1, submittedUids.length);
      const high = target.maxPerPlayer * Math.max(1, submittedUids.length);
      const hit = sum >= low && sum <= high;
      return {
        passed: hit,
        qualifiedUids: submittedUids,
        detail: hit ? `Hit target (${sum} in ${low}–${high}).` : `Missed target (${sum}, needed ${low}–${high}).`,
      };
    }
    case 'estimation_blitz': {
      if (!entry.estimate) return { passed: true, qualifiedUids: submittedUids, detail: '' };
      const nums: Array<{ uid: string; val: number }> = [];
      for (const u of submittedUids) {
        const m = String(missionSubs[u]?.choice ?? '').match(/^EST:(-?\d+(?:\.\d+)?)$/);
        if (m) nums.push({ uid: u, val: Number(m[1]) });
      }
      if (nums.length === 0) return { passed: false, qualifiedUids: [], detail: 'No estimates submitted.' };
      const avg = nums.reduce((s, x) => s + x.val, 0) / nums.length;
      const right = nums
        .filter((x) => Math.abs(x.val - entry.estimate!.answer) <= entry.estimate!.tolerance)
        .map((x) => x.uid);
      const avgHit = Math.abs(avg - entry.estimate.answer) <= entry.estimate.tolerance;
      const passed = avgHit || right.length >= needed;
      return {
        passed,
        qualifiedUids: right.length > 0 ? right : submittedUids,
        detail: `Team average ${avg.toFixed(1)} ${entry.estimate.unit} vs ${entry.estimate.answer} ${entry.estimate.unit}.`,
      };
    }
    case 'secret_dilemma': {
      const bold = submittedUids.filter((u) => !isSafeDilemmaChoice(sq.missionId, missionSubs[u]?.choice));
      const safe = submittedUids.filter((u) => isSafeDilemmaChoice(sq.missionId, missionSubs[u]?.choice));
      const maxBold = submittedUids.length <= 2 ? 1 : Math.floor(submittedUids.length / 2);
      const passed = bold.length <= maxBold;
      return {
        passed,
        qualifiedUids: safe.length > 0 ? safe : submittedUids,
        detail: passed
          ? `${bold.length} risked bold, ${safe.length} played safe — haul secured.`
          : `Too many gambled (${bold.length} of ${submittedUids.length}) — the haul collapsed!`,
      };
    }
    case 'wordle_puzzle':
    case 'cipher_puzzle':
    case 'emoji_cryptogram':
    case 'connections_puzzle': {
      const solved = submittedUids.filter((u) =>
        isVerifiedSolve(sq.missionId, missionSubs[u]?.choice, day, String(sq.squadId || ''))
      );
      return {
        passed: solved.length >= needed,
        qualifiedUids: solved,
        detail: `${solved.length} of ${submittedUids.length} cracked it (needed ${needed}).`,
      };
    }
    default:
      return { passed: true, qualifiedUids: submittedUids, detail: '' };
  }
}

/** The "double stakes, no Bullets tonight" twist in each theme. */
export const DOUBLE_STAKES_EVENT: Record<ServerThemeId, string> = {
  mafia: 'truce_night',
  pirates: 'calm_seas',
  traitors: 'truce_at_the_turret',
};

/** The "no majority means a runoff" twist in each theme (rules v10; see rulesV10.ts). */
export const RUNOFF_EVENT: Record<ServerThemeId, string> = {
  mafia: 'grand_jury_subpoena',
  pirates: 'broadside_runoff',
  traitors: 'high_stakes_table',
};
export const RUNOFF_EVENTS = new Set<string>(Object.values(RUNOFF_EVENT));

/**
 * Cutthroat's one-day twists (rules v9): an anonymous ballot halfway through, plus double stakes
 * late in games of 6+ days. Double stakes lands on a squad mission day (5 or 7), because
 * whole-lobby missions already cost the full daily cap and can't be doubled.
 */
export function twistForDay(theme: ServerThemeId, day: number, targetDays: number): string | null {
  if (day === Math.max(2, Math.ceil(targetDays / 2))) {
    return WILDCARD_IDS[theme].find((id) => ANONYMOUS_BALLOT_EVENTS.has(id)) ?? null;
  }
  const doubleStakesDay = targetDays >= 7 ? 7 : targetDays === 6 ? 5 : 0;
  return day === doubleStakesDay ? DOUBLE_STAKES_EVENT[theme] : null;
}
