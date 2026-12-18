import * as admin from 'firebase-admin';
import { computeActiveSquads, computeServerScaling, getNightKillLimit } from './scaling.ts';
import { MISSION_CATALOG, type MissionCatalogEntry } from './missionCatalog.ts';
import {
  assignMoleTasks,
  optionOn,
  potDeltaForSquad,
  settleMoleTasks,
  splitPrizePot,
  TASK_REWARD_GOLD,
} from './moleTasks.ts';
import { buildAwards, buildHiddenReveal, buildHighlights } from './debrief.ts';
import { openRematch, REMATCH_PENDING_PATH } from './rematch.ts';
import { enforceSetupLimits, normalizePreset, resolveGameRules } from './setupRules.ts';
import {
  DILEMMA_MISSIONS,
  generateSafehouseHints,
  generateSafehouseLayout,
  pickDilemmaMissionId,
  resolveDilemmaMission,
  type DilemmaMissionId,
} from './dilemmaMissions.ts';
import {
  handoffChoiceText,
  isHandoffMissionId,
  parseIndex,
  passCards,
  resolveHandoff,
  type HandoffMeta,
} from './handoff.ts';
import { missionSquadOn, missionSquadPlan, parseWatchCall, pickOnMission, SQUAD_SIZE, WATCH_GOLD } from './missionSquad.ts';
import {
  comebackForDay,
  tideForDay,
  LAST_STAND_MULTIPLIER,
  newGameOptionOn,
  publishHaunts,
  recruitCap,
  recruitOpen,
  spotlightUid,
  discussionAidOn,
  tallySuspicion,
} from './extras.ts';
import { shouldAutoPauseShortPhase } from './readyCheck.ts';

function applyShortPhaseAutoPause(
  updates: Record<string, any>,
  phase: string,
  config: any,
  phaseEndsAt: number,
  now: number,
  players: Record<string, any> | null | undefined
): void {
  updates['public/readyCheck'] = null;
  if (
    shouldAutoPauseShortPhase(
      phase,
      config?.schedule,
      phaseEndsAt,
      now,
      players,
      Boolean(config?.threePhaseDay)
    )
  ) {
    updates['public/paused'] = true;
    updates['serverMeta/pausedAt'] = now;
    updates['public/autoPausedForReady'] = true;
  } else {
    updates['public/autoPausedForReady'] = null;
  }
}

// The engine talks to RTDB through this provider so tests can run it against an in-memory
// fake. Production code never calls setEngineDatabase and gets the Admin SDK database.
type EngineDatabase = Pick<admin.database.Database, 'ref'>;
let databaseProvider: () => EngineDatabase = () => admin.database();

export function setEngineDatabase(provider: (() => EngineDatabase) | null): void {
  databaseProvider = provider ?? (() => admin.database());
}

function getDb(): EngineDatabase {
  return databaseProvider();
}

/** The database the engine uses (the fake one in tests). */
export function getEngineDb(): EngineDatabase {
  return databaseProvider();
}

export interface AdvanceOptions {
  /** Ignore the paused flag (organiser override). */
  force?: boolean;
  /** Only advance if the game is still in this phase (guards double clicks and racing ticks). */
  expectedPhase?: string;
  /** Only advance if the game is still on this day. */
  expectedDay?: number;
}

export interface AdvanceResult {
  advanced: boolean;
  reason?: 'busy' | 'stale' | 'paused';
}

// Phase transitions are read-modify-write sequences spanning several awaits. Two of them
// running for the same game (scheduler tick + organiser click, overlapping ticks, a second
// server instance during a redeploy) would e.g. resolve the same night twice. Every mutation
// therefore holds both an in-process lock and an RTDB lease for the game.
const PHASE_LOCK_TTL_MS = 2 * 60_000;
const localPhaseLocks = new Set<string>();

async function withPhaseLock<T>(gameId: string, fn: () => Promise<T>): Promise<T | null> {
  if (localPhaseLocks.has(gameId)) return null;
  localPhaseLocks.add(gameId);
  const token = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const lockRef = getDb().ref(`games/${gameId}/serverMeta/phaseLock`);
  let acquired = false;
  try {
    const now = Date.now();
    const tx = await lockRef.transaction((current: any) => {
      if (current && typeof current.at === 'number' && now - current.at < PHASE_LOCK_TTL_MS) {
        return undefined; // held by someone else: abort
      }
      return { token, at: now };
    });
    acquired = Boolean(tx.committed && tx.snapshot.val()?.token === token);
    if (!acquired) return null;
    return await fn();
  } finally {
    if (acquired) {
      // Only release our own lease. A transaction may first run against a stale local null:
      // answer null there too (not undefined, which would abort without asking the server);
      // the server then re-runs it with the real value if that differs.
      await lockRef
        .transaction((current: any) =>
          current == null || current.token === token ? null : undefined
        )
        .catch(() => undefined);
    }
    localPhaseLocks.delete(gameId);
  }
}

type ServerThemeId = 'mafia' | 'pirates' | 'traitors';

/** The theme's money word, for receipts */
function currencyWord(theme: ServerThemeId): string {
  return theme === 'mafia' ? 'Dirty Cash' : theme === 'pirates' ? 'Doubloons' : 'Gold';
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export interface ServerScheduleConfig {
  morning?: string;
  midday?: string;
  evening?: string;
  night?: string;
  day0Hours?: number;
  timezone?: string;
  utcOffsetMinutes?: number;
}

const DEFAULT_SCHEDULE_TIMES: Record<'morning' | 'midday' | 'evening' | 'night', string> = {
  morning: '07:30',
  midday: '08:00',
  evening: '13:30',
  night: '19:30',
};

function parseHm(raw: string | undefined, fallback: string): [number, number] {
  const str = typeof raw === 'string' && /^\d{1,2}:\d{2}$/.test(raw.trim()) ? raw.trim() : fallback;
  const [h, m] = str.split(':').map(Number);
  return [
    Number.isFinite(h) && h >= 0 && h <= 23 ? h : 7,
    Number.isFinite(m) && m >= 0 && m <= 59 ? m : 30,
  ];
}

function getZonedParts(ms: number, timeZone: string): { year: number; month: number; day: number; hour: number; minute: number } {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = dtf.formatToParts(new Date(ms));
  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = Number(p.value);
  }
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    minute: map.minute,
  };
}

function zonedWallClockToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string | undefined,
  fallbackOffsetMin: number
): number {
  const baseUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  if (timeZone) {
    try {
      let guess = baseUtc;
      for (let i = 0; i < 2; i++) {
        const zp = getZonedParts(guess, timeZone);
        const zpAsUtc = Date.UTC(zp.year, zp.month - 1, zp.day, zp.hour, zp.minute, 0, 0);
        const diff = baseUtc - zpAsUtc;
        if (diff === 0) break;
        guess += diff;
      }
      return guess;
    } catch {
      // Invalid IANA timezone; fall back to fixed offset
    }
  }
  return baseUtc - fallbackOffsetMin * 60_000;
}

export function computeNextScheduledTimeMs(
  schedule: ServerScheduleConfig | undefined,
  targetKey: 'morning' | 'midday' | 'evening' | 'night',
  nowMs: number = Date.now(),
  minDelayMs: number = 15 * 60_000
): number {
  const [hh, mm] = parseHm(schedule?.[targetKey], DEFAULT_SCHEDULE_TIMES[targetKey]);
  const timeZone = typeof schedule?.timezone === 'string' && schedule.timezone ? schedule.timezone : undefined;
  const offsetMin = Number.isFinite(schedule?.utcOffsetMinutes) ? Number(schedule!.utcOffsetMinutes) : 0;

  let baseDate: { year: number; month: number; day: number };
  if (timeZone) {
    try {
      const p = getZonedParts(nowMs, timeZone);
      baseDate = { year: p.year, month: p.month, day: p.day };
    } catch {
      const d = new Date(nowMs + offsetMin * 60_000);
      baseDate = { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
    }
  } else {
    const d = new Date(nowMs + offsetMin * 60_000);
    baseDate = { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
  }

  for (let dayOffset = 0; dayOffset <= 3; dayOffset++) {
    const norm = new Date(Date.UTC(baseDate.year, baseDate.month - 1, baseDate.day + dayOffset));
    const candidate = zonedWallClockToUtcMs(
      norm.getUTCFullYear(),
      norm.getUTCMonth() + 1,
      norm.getUTCDate(),
      hh,
      mm,
      timeZone,
      offsetMin
    );
    if (candidate >= nowMs + minDelayMs) {
      return candidate;
    }
  }
  return nowMs + Math.max(minDelayMs, 3600_000);
}

/**
 * The deadline after the organiser un-pauses. The daily timetable wins: a pause doesn't push
 * the deadline (or the rest of the day) later. Players still get back the time they had left
 * when the pause began, up to the phase's catch-up window, if the deadline is now too close
 * or has already passed. Phases after it then snap back onto the usual times.
 */
export function deadlineAfterResume(
  phase: string,
  prevEndsAt: number,
  pausedAt: number,
  now: number
): number {
  const catchUp = PHASE_TIMING[phase]?.catchUpMs ?? 30 * 60_000;
  const leftAtPause = pausedAt > 0 && prevEndsAt > 0 ? Math.max(0, prevEndsAt - pausedAt) : catchUp;
  const owed = Math.max(15 * 60_000, Math.min(leftAtPause, catchUp));
  return Math.max(prevEndsAt || 0, now + owed);
}

type SlotKey = 'morning' | 'midday' | 'evening' | 'night';
const SLOT_ORDER: SlotKey[] = ['morning', 'midday', 'evening', 'night'];

/** How each timed phase ends: its schedule slot, the least time it gets, and the short
 * window it gets when it starts too late for today's slot. */
export const PHASE_TIMING: Record<string, { endKey: SlotKey; minMs: number; catchUpMs: number }> = {
  MORNING: { endKey: 'midday', minMs: 15 * 60_000, catchUpMs: 30 * 60_000 },
  MIDDAY: { endKey: 'evening', minMs: 30 * 60_000, catchUpMs: 90 * 60_000 },
  EVENING: { endKey: 'night', minMs: 30 * 60_000, catchUpMs: 60 * 60_000 },
  FINALE: { endKey: 'night', minMs: 60 * 60_000, catchUpMs: 60 * 60_000 },
  NIGHT: { endKey: 'morning', minMs: 60 * 60_000, catchUpMs: 120 * 60_000 },
};

/**
 * When a phase starting now should end, keeping the game on its daily timetable.
 *
 * Normally that's the phase's next schedule slot. But if the phase starts too late for today's
 * slot (after a pause, a server restart, a late manual Advance or a grace extension), the next
 * slot is tomorrow and a whole day would be lost. In that case the phase gets a short catch-up
 * window instead (at most half the time left before the following slot), and the phases after
 * it snap back onto the usual times.
 */
export function computePhaseDeadline(
  schedule: ServerScheduleConfig | undefined,
  phase: string,
  now: number = Date.now()
): number {
  const t = PHASE_TIMING[phase];
  if (!t) return now + 30 * 60_000;
  const natural = computeNextScheduledTimeMs(schedule, t.endKey, now, t.minMs);
  // The Finale is the end of the game: never crush it into a 1-hour overnight catch-up window
  // if it opens in the evening; always let players vote until the next scheduled evening deadline.
  if (phase === 'FINALE') return natural;
  const followKey = SLOT_ORDER[(SLOT_ORDER.indexOf(t.endKey) + 1) % SLOT_ORDER.length];
  const following = computeNextScheduledTimeMs(schedule, followKey, now, 0);
  if (natural <= following) return natural;
  return now + Math.max(t.minMs, Math.min(t.catchUpMs, Math.floor((following - now) / 2)));
}

const WILDCARD_IDS: Record<ServerThemeId, string[]> = {
  mafia: ['citywide_blackout', 'grand_jury_subpoena', 'truce_night', 'rat_on_the_wire'],
  pirates: ['thick_fog', 'calm_seas', 'mutinous_whispers', 'storm_surge'],
  traitors: ['candlelit_table', 'high_stakes_table', 'truce_at_the_turret', 'whisper_in_the_hall'],
};

// Mission data comes from the generated catalog (scripts/gen-mission-catalog.ts), so the
// server's mission pool, categories and payouts always match what the app shows.
const MISSION_IDS: Record<ServerThemeId, string[]> = {
  mafia: [],
  pirates: [],
  traitors: [],
};
// The handoff mission is only ever dealt on its own days (see handoff.ts)
for (const [id, m] of Object.entries(MISSION_CATALOG)) if (m.gameKind !== 'handoff') MISSION_IDS[m.theme].push(id);

function missionEntry(missionId: string): MissionCatalogEntry | undefined {
  return MISSION_CATALOG[missionId];
}

const ANONYMOUS_BALLOT_EVENTS = new Set(['citywide_blackout', 'thick_fog', 'candlelit_table']);

const isTriviaMission = (id: string) => missionEntry(id)?.gameKind === 'player_quiz';
const isTwoTruthsMission = (id: string) => missionEntry(id)?.gameKind === 'two_truths_lie';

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
const ANSWER_KEY = '__answer';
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
function estimateRight(missionId: string, choice: unknown): boolean {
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

const isDilemmaMission = (id: string) => missionEntry(id)?.gameKind === 'secret_dilemma';
const isThresholdMission = (id: string) => missionEntry(id)?.gameKind === 'threshold_sum';

function getServerMissionBucket(missionId: string): 'SOCIAL' | 'PUZZLE' | 'STRATEGY' {
  return missionEntry(missionId)?.bucket ?? 'SOCIAL';
}

function isSafeDilemmaChoice(missionId: string, choice: unknown): boolean {
  const dilemma = missionEntry(missionId)?.dilemma;
  if (dilemma) return String(choice ?? '') !== dilemma.boldOption;
  return true;
}

const normaliseAnswer = (v: unknown) =>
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

const PUZZLE_KINDS = new Set(['wordle_puzzle', 'cipher_puzzle', 'emoji_cryptogram', 'connections_puzzle']);
/** Unsolved puzzles still pay most of the reward: everyone who turns up gets paid. */
const UNSOLVED_PUZZLE_SHARE = 0.75;
const MISSED_THRESHOLD_SHARE = 0.4;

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

/**
 * Rules version of a game. Balance changes that would alter a game already being played are
 * only used by games dealt after they shipped: a game keeps the rules it started with.
 *  1 (or missing): games dealt before the small-game update
 *  2: payouts only for submitted missions, earlier unlocks, small squads at 4–5 players,
 *     Day-1 warning vote at 4–6 players
 */
/*
 *  3: ghost hauntings, catch-up help (Second Wind / Last Stand) and the nightly kill-or-recruit
 *     choice are on by default (hosts can switch each one on or off in any game)
 *  4: being Compromised costs something: no mission Gold, no silent bids and no special power
 *     until a clean mission clears it
 *  5: 5-player games reveal mission results at dawn instead of when missions close
 *  6: catch-up help is the Tide (from public facts, up to twice per side), and the planned last
 *     day is High Tide (missions count double)
 */
export const CURRENT_RULES_VERSION = 6;

/**
 * Catch-up help is on: the host's "Catch-up help" switch, which from rules v6 (or once switched
 * in a running game) is the Tide. Older games that had it on keep the earlier Second Wind /
 * Last Stand until the host switches it.
 */
export function catchUpOn(config: any): boolean {
  if (typeof config?.tide === 'boolean') return config.tide;
  return newGameOptionOn(config, 'comebacks');
}
function tideMode(config: any): boolean {
  return config?.tide === true || rulesVersionOf(config) >= 6;
}
/** High Tide: on the planned last day missions count double (host switch; default from rules v6). */
export function highTideOn(config: any): boolean {
  if (typeof config?.highTide === 'boolean') return config.highTide;
  return rulesVersionOf(config) >= 6;
}
/** Rules version 4+: a Compromised player is held back until a clean mission clears them. */
/** Universal 3-phase daily loop: Day (Mission) -> Evening (Vote) -> Night. */
export function threePhaseDayOn(_config: any): boolean {
  return true;
}

/** Real mission stakes: answers decide pass/fail, unified 4–5p squad, and Shield draw when Gold is off. */
/**
 * 4–5 players split into two teams of 2–3, so a sabotaged team narrows the suspects. On by
 * default from rules v2 (unless Real Mission Stakes plays one table mission); older games can
 * switch it on mid-game from Organiser Controls.
 */
export function smallTeamsOn(config: any): boolean {
  if (typeof config?.smallTeams === 'boolean') return config.smallTeams;
  return !missionStakesOn(config) && rulesVersionOf(config) >= 2;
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

/**
 * "Results at dawn": which team was sabotaged, who was paid and who was healed stay secret until
 * the next morning. The Danger Meter still moves when missions close, so everyone knows that
 * evening whether someone sabotaged, but not which team. Host switch; on by default for 5-player
 * games dealt under rules v5 (a lone Hidden on a team of 2 was exposed straight away), unless
 * missionStakes is enabled (which replaces 2-player squads with a unified 4–5p table mission).
 */
export function resultsAtDawn(config: any, playerCount: number): boolean {
  if (typeof config?.resultsAtDawn === 'boolean') return config.resultsAtDawn;
  if (missionStakesOn(config)) return false;
  return rulesVersionOf(config) >= 5 && playerCount === 5;
}

/**
 * Publish mission results held back by "Results at dawn": team outcomes, pay, healing, receipts
 * and the matching pop-ups. Runs at the start of the night's resolution (so healing counts
 * before the night's attacks, as it would have at mission close) and before any debrief.
 * Returns the refreshed game.
 */
async function applyDawnResults(gameRef: admin.database.Reference, game: any): Promise<any> {
  const p = game?.serverMeta?.dawnResults;
  if (!p) return game;
  const players = game.public?.players || {};
  const day = Number(p.day || game.public?.day || 1);
  const updates: Record<string, any> = {
    'serverMeta/dawnResults': null,
    [`public/history/days/${day}/squadResults`]: p.squadResults || {},
    [`public/history/days/${day}/resultsPending`]: null,
    [`public/history/days/${day}/resultsAtDawn`]: true,
  };
  for (const [uid, inc] of Object.entries<any>(p.cashInc || {})) {
    if (players[uid]) updates[`public/players/${uid}/dirtyCash`] = (players[uid].dirtyCash || 0) + Number(inc || 0);
  }
  for (const uid of Object.keys(p.heal || {})) {
    if (players[uid]?.status === 'COMPROMISED') updates[`public/players/${uid}/status`] = 'ACTIVE';
  }
  for (const [uid, entries] of Object.entries<any>(p.receipts || {})) {
    if (!game.secrets?.[uid]) continue;
    updates[`secrets/${uid}/powerResults`] = [...ledgerList(game.secrets[uid]?.powerResults), ...ledgerList(entries)];
  }
  for (const [uid, notices] of Object.entries<any>(p.notices || {})) {
    for (const [key, value] of Object.entries<any>(notices || {})) updates[`secrets/${uid}/notices/${key}`] = value;
  }
  await gameRef.update(updates);
  return (await gameRef.get()).val();
}

/**
 * The handoff: when the courier locks in which card to throw away, the other two go to the
 * receiver straight away (their private screen). The pass is final. Returns the receiver to alert.
 */
export async function passHandoffCardsServer(gameId: string, uid: string): Promise<string | null> {
  const db = getDb();
  const [metaSnap, daySnap] = await Promise.all([
    db.ref(`games/${gameId}/serverMeta/handoff`).get(),
    db.ref(`games/${gameId}/public/day`).get(),
  ]);
  const all = (metaSnap.val() || {}) as Record<string, HandoffMeta>;
  for (const [squadId, meta] of Object.entries(all)) {
    if (meta?.courierUid !== uid || (Array.isArray(meta.passed) && meta.passed.length === 2)) continue;
    const day = Number(daySnap.val() || 0);
    const sub = (await db.ref(`games/${gameId}/submissions/day_${day}/mission/${uid}`).get()).val();
    const idx = parseIndex(sub?.choice, 'DISCARD', 3);
    if (idx === null) return null;
    const passed = passCards(meta.hand, idx);
    await db.ref(`games/${gameId}`).update({
      [`serverMeta/handoff/${squadId}/passed`]: passed,
      [`secrets/${meta.receiverUid}/handoff/hand`]: passed,
    });
    return meta.receiverUid;
  }
  return null;
}

/** Ally temptation: anyone on a mission can grab extra Gold, which leaves the team "dirty". */
export const GREED_GOLD = 150;
export const GREED_DANGER = 10;
export function temptationOn(config: any): boolean {
  return config?.temptation === true;
}

function dirtySummary(team: string, leakNote = ''): string {
  return `${team} came back dirty: someone sabotaged it or grabbed extra Gold.${leakNote}`;
}

export function compromisedPenalty(config: any, status: unknown): boolean {
  if (status !== 'COMPROMISED') return false;
  if (typeof config?.compromisedPenalty === 'boolean') return config.compromisedPenalty;
  return rulesVersionOf(config) >= 4;
}

/**
 * Something happened to a player that they should hear about (injured, healed, voted out...).
 * Stored privately; the app shows it as a pop-up the next time they open it, until dismissed.
 * The app writes the wording, so it can use the game's theme and never names anyone's side.
 */
export type PlayerNoticeType =
  | 'injured'
  | 'healed'
  | 'protected'
  | 'killed'
  | 'voted_out'
  | 'warned'
  | 'afk_warning'
  | 'afk_removed'
  | 'recruited'
  | 'no_pay_injured'
  | 'bid_ignored'
  | 'power_blocked'
  | 'mission_shield';
export function addPlayerNotice(
  updates: Record<string, any>,
  uid: string,
  type: PlayerNoticeType,
  day: number,
  params: Record<string, string | number | boolean> = {}
): void {
  updates[`secrets/${uid}/notices/d${day}_${type}`] = { type, day, params, at: Date.now() };
}
export function rulesVersionOf(config: any): number {
  const v = Number(config?.rulesVersion);
  return Number.isFinite(v) && v > 0 ? v : 1;
}

/** Fairness rules for small tables that are safe to apply to any game, including live ones. */
export const SMALL_TABLE_MAX = 7;

function resolveTheme(raw: unknown): ServerThemeId {
  if (raw === 'pirates' || raw === 'traitors') return raw;
  return 'mafia';
}

function getServerActiveFeatures(config: Record<string, any>, day: number) {
  const prog = config.progressiveUnlocks ?? true;
  const targetDays = config.scaling?.targetDays ?? 5;
  const v2 = rulesVersionOf(config) >= 2;
  // v2: most games planned for 5 days or fewer finish around day 3, so the auction and gossip
  // open on day 2; games planned for 4 days or fewer (4–7 players) get specialist powers from
  // the first night, since they often end before day 2 is over.
  const tier2Day = v2 && targetDays <= 4 ? 1 : 2;
  const tier3Day = targetDays <= (v2 ? 5 : 3) ? 2 : 3;

  const specEnabled = config.specialistsEnabled ?? (config.preset !== 'casual');
  const wildEnabled = config.wildcardsEnabled ?? (config.preset !== 'casual');
  const sigEnabled = config.signatureMechanicEnabled ?? (config.preset !== 'casual');
  const gossipEnabled = config.gossipEnabled ?? (config.preset !== 'casual');

  return {
    specialists: specEnabled && (!prog || day >= tier2Day),
    // Daily events stay off on day 1 so the first day is just the core game
    wildcards: wildEnabled && (!prog || day >= 2),
    signatureMechanic: sigEnabled && (!prog || day >= tier3Day),
    gossip: gossipEnabled && (!prog || day >= tier3Day),
  };
}

function pickWeightedHiddenUids(
  uids: string[],
  count: number,
  intakeSubs: Record<string, any>
): string[] {
  const pool = [...uids];
  const chosen: string[] = [];
  const weightFor = (uid: string) => {
    const p = intakeSubs?.[uid]?.rolePreference;
    return p === 'yes' ? 3 : p === 'no' ? 0.15 : 1;
  };
  while (chosen.length < count && pool.length > 0) {
    const total = pool.reduce((sum, u) => sum + weightFor(u), 0);
    let r = Math.random() * total;
    let pickedIdx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      r -= weightFor(pool[i]);
      if (r <= 0) {
        pickedIdx = i;
        break;
      }
    }
    chosen.push(pool.splice(pickedIdx, 1)[0]);
  }
  return chosen;
}

export function computeEarlyAdvanceJitterMs(): number {
  const minMs = 5 * 60 * 1000;
  const maxMs = 15 * 60 * 1000;
  return minMs + Math.floor(Math.random() * (maxMs - minMs + 1));
}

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
    singleSquadWatchtower: Boolean(config.singleSquadWatchtower),
  });
  const hiddenUids = pickWeightedHiddenUids(allUids, scaling.hiddenCount, intakeSubs);
  const hiddenSet = new Set(hiddenUids);
  const orderedUids = [...hiddenUids, ...shuffle(allUids.filter((u) => !hiddenSet.has(u)))];

  const specialistPool =
    theme === 'mafia'
      ? ['accountant', 'wiretap', 'consigliere']
      : theme === 'pirates'
      ? ['quartermaster', 'lookout', 'navigator']
      : ['seer', 'eavesdropper', 'silencer'];

  const specEnabled = config.specialistsEnabled ?? (config.preset !== 'casual');
  const activeSpecs: string[] = [];
  if (specEnabled) {
    while (activeSpecs.length < scaling.loyalSpecialists) {
      activeSpecs.push(...shuffle(specialistPool));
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

export async function rewindGamePhaseServer(gameId: string): Promise<{ phase: string; day: number }> {
  const result = await withPhaseLock(gameId, () => rewindGamePhaseUnlocked(gameId));
  if (!result) throw new Error('Another phase change is in progress — try again in a moment');
  return result;
}

// ---------------------------------------------------------------------------------------
// Rewind ("Back") works from snapshots: before every phase transition the engine stores the
// state that transition may change, and Back restores the latest one. This undoes everything
// a transition did (night kills, mission payouts, danger, squads, history) instead of
// guessing at a partial undo.
// ---------------------------------------------------------------------------------------
const REWIND_STACK_LIMIT = 6;
const SNAPSHOT_META_KEYS = [
  'delayedDangerPending',
  'delaySabotageActive',
  'suppressedUid',
  'spoofedUid',
  'flipUsed',
  'ballots',
  'nightCheckins',
  'missionAnswers',
  'dawnResults',
] as const;
/** Per-player fields that belong to the device/player rather than to the game clock. */
const LIVE_PLAYER_FIELDS = ['avatarUrl', 'hasPin', 'newDeviceAlert', 'dyingDeclaration', 'ghostPredictionUid'];
/** Public fields that organisers change outside phase transitions. */
const LIVE_PUBLIC_FIELDS = ['paused', 'coHostUids', 'title', 'roomCode', 'joinCode', 'hostUid'];

function phaseDeadlineAfterRewind(config: any, phase: string, now: number): number {
  if (phase === 'DAY_0') return computeNextScheduledTimeMs(config?.schedule, 'morning', now, 8 * 3600_000);
  return computePhaseDeadline(config?.schedule, phase, now);
}

function buildRewindSnapshot(game: any): Record<string, any> {
  const pub = game.public || {};
  const players: Record<string, any> = {};
  Object.entries<any>(pub.players || {}).forEach(([uid, p]) => {
    const copy = { ...p };
    delete copy.avatarUrl; // large, and never changed by a transition
    players[uid] = copy;
  });
  const meta: Record<string, any> = {};
  SNAPSHOT_META_KEYS.forEach((k) => {
    if (game.serverMeta?.[k] !== undefined) meta[k] = game.serverMeta[k];
  });
  const day = Number(pub.day || 0);
  const daySubs = game.submissions?.[`day_${day}`] || {};
  return {
    phase: pub.phase,
    day,
    takenAt: Date.now(),
    rolesFinal: Boolean(game.serverMeta?.rolesFinal),
    public: { ...pub, players },
    secrets: game.secrets || null,
    meta,
    collectiveBallots: game.eliminatedChat?.collectiveBallots || null,
    // The only submissions a transition rewrites are the day's ballots (finale archiving)
    votes: { vote: daySubs.vote || null, eveningVote: daySubs.eveningVote || null },
  };
}

async function rewindGamePhaseUnlocked(gameId: string): Promise<{ phase: string; day: number }> {
  const db = getDb();
  const gameRef = db.ref(`games/${gameId}`) as admin.database.Reference;
  const snap = await gameRef.get();
  if (!snap.exists()) throw new Error('Game not found');
  const game = snap.val();
  const pub = game.public || {};
  if (pub.phase === 'LOBBY' || pub.phase === 'DAY_0' || pub.phase === 'DEBRIEF') {
    throw new Error(`Cannot move back from ${pub.phase}`);
  }

  const stack: any[] = Array.isArray(game.serverMeta?.rewindStack)
    ? game.serverMeta.rewindStack.filter(Boolean)
    : [];
  const target = stack[stack.length - 1];
  if (!target) {
    throw new Error('Nothing to go back to — Back works for phases reached after this update was deployed.');
  }
  if (target.phase === 'LOBBY') {
    throw new Error('Cannot move back to the lobby once roles are dealt');
  }
  const snapUids = Object.keys(target.public?.players || {}).sort();
  const liveUids = Object.keys(pub.players || {}).sort();
  if (snapUids.join(',') !== liveUids.join(',')) {
    throw new Error('Players changed seats or left since that phase, so it can no longer be restored.');
  }

  const now = Date.now();
  const lastManualAdvanceAt = Number(game.serverMeta?.lastManualAdvanceAt || 0);
  if (lastManualAdvanceAt > 0 && now - lastManualAdvanceAt > 5 * 60_000) {
    throw new Error('Undo is only available within 5 minutes of a manual phase advance.');
  }
  if (game.serverMeta?.privateResultsViewed === true) {
    throw new Error('Cannot undo after private Night or Reveal results have been viewed.');
  }

  const restoredPublic: Record<string, any> = { ...target.public };
  LIVE_PUBLIC_FIELDS.forEach((k) => {
    if (pub[k] !== undefined) restoredPublic[k] = pub[k];
    else delete restoredPublic[k];
  });
  const restoredPlayers: Record<string, any> = {};
  Object.entries<any>(target.public.players || {}).forEach(([uid, p]) => {
    const merged = { ...p };
    LIVE_PLAYER_FIELDS.forEach((k) => {
      const live = pub.players?.[uid]?.[k];
      if (live !== undefined) merged[k] = live;
      else delete merged[k];
    });
    restoredPlayers[uid] = merged;
  });
  restoredPublic.players = restoredPlayers;
  restoredPublic.phaseEndsAt = phaseDeadlineAfterRewind(game.config, target.phase, now);
  // Inside the restored public tree: Firebase rejects an update that writes both "public" and a
  // path under it, so a separate public/history/... key made every Back fail.
  const dayKey = String(target.day);
  const history = { ...(restoredPublic.history || {}) };
  const days = { ...(history.days || {}) };
  days[dayKey] = {
    ...(days[dayKey] || {}),
    hostNotice: `Host undid an accidental phase advance back to ${target.phase} (Day ${target.day}).`,
  };
  history.days = days;
  restoredPublic.history = history;

  const updates: Record<string, any> = {
    public: restoredPublic,
    'serverMeta/rewindStack': stack.slice(0, -1),
    'serverMeta/lastManualAdvanceAt': null,
    'serverMeta/earlyAdvanceAt': null,
    'serverMeta/jitterScheduledForPhase': null,
    'eliminatedChat/collectiveBallots': target.collectiveBallots ?? null,
    [`submissions/day_${target.day}/vote`]: target.votes?.vote ?? null,
    [`submissions/day_${target.day}/eveningVote`]: target.votes?.eveningVote ?? null,
  };
  SNAPSHOT_META_KEYS.forEach((k) => {
    updates[`serverMeta/${k}`] = target.meta?.[k] ?? null;
  });
  // Final roles are never swapped back to the provisional Day-0 deal
  if (target.rolesFinal || !game.serverMeta?.rolesFinal) {
    updates.secrets = target.secrets ?? null;
  }
  await gameRef.update(updates);
  return { phase: target.phase, day: target.day };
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
    const squadCount = squadPlan
      ? squadPlan.squads
      : computeActiveSquads(
          baseSquads,
          activeUids.length,
          Boolean(latest.config?.singleSquadWatchtower)
        );
    const recentMissions: string[] = latest.public.recentMissionIds || [];

    // Milestone 4: Assign today's Async Dilemma Mission (Day 1 always draws alibi_lineup)
    const pickedBucket: 'SOCIAL' | 'PUZZLE' | 'STRATEGY' = 'SOCIAL';
    const pickedDilemmaId: DilemmaMissionId = pickDilemmaMissionId(nextDay, recentMissions);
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
      const nomineePool = outsiders.length >= 2 ? outsiders : shuffle(activeUids);
      if (sq.missionId === 'alibi_lineup') {
        sq.dilemmaNominees = nomineePool.slice(0, 4);
      } else if (sq.missionId === 'blackmail_file' && nomineePool.length >= 2) {
        sq.dilemmaSpotlight = [nomineePool[0], nomineePool[1]];
      } else if (sq.missionId === 'safehouse_drop') {
        const layout = generateSafehouseLayout();
        safehouseLayouts[sq.squadId] = layout;
        const hints = generateSafehouseHints(sq.memberUids, factionsMap, layout);
        for (const [uid, text] of Object.entries(hints)) {
          dilemmaSecrets[`secrets/${uid}/safehouseHint`] = { day: nextDay, text };
        }
      }
    }

    const activeEventId = features.wildcards
      ? WILDCARD_IDS[theme][Math.floor(Math.random() * WILDCARD_IDS[theme].length)]
      : null;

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

    // Ghost hauntings written yesterday appear in this morning's news
    // (written inside the new day's record: a separate path under it would clash with it)
    const dayRecord = updates[`public/history/days/${nextDay}`];
    if (optionOn(latest.config, 'ghostHaunting')) {
      const haunts = publishHaunts(latest.serverMeta?.pendingHaunts, nextDay);
      if (haunts[`public/history/days/${nextDay}/haunts`]) {
        dayRecord.haunts = haunts[`public/history/days/${nextDay}/haunts`];
        updates['serverMeta/pendingHaunts'] = null;
      }
    }
    // High Tide: the planned last day before the final vote, missions count double
    const targetDays = Number(latest.config?.scaling?.targetDays || 5);
    const highTideToday = highTideOn(latest.config) && nextDay >= 2 && nextDay === targetDays;
    if (highTideToday) dayRecord.highTide = true;
    // Catch-up help for whichever side is behind
    if (catchUpOn(latest.config) && tideMode(latest.config)) {
      // The Tide: from public facts only, never on High Tide day (stakes are already doubled)
      const all = Object.values<any>(latest.public.players || {});
      const hiddenCaught = all.filter(
        (p) => (p.status === 'ELIMINATED' || p.status === 'AFK_REMOVED') && p.revealedFaction === 'HIDDEN'
      ).length;
      const uses = latest.serverMeta?.tideUses || {};
      const tide = highTideToday
        ? null
        : tideForDay({
            danger: Number(latest.public.dangerMeter || 0),
            day: nextDay,
            hiddenCount: Number(latest.config?.scaling?.hiddenCount || 1),
            hiddenCaught,
            alive: all.filter((p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED').length,
            uses,
          });
      if (tide) {
        dayRecord.comeback = {
          tide: true,
          secondWind: tide.side === 'LOYAL',
          lastStand: tide.side === 'HIDDEN',
          level: tide.level,
          reason: tide.reason,
          ...(tide.secondWindFactor ? { secondWindFactor: tide.secondWindFactor } : {}),
          ...(tide.sabotageFactor ? { sabotageFactor: tide.sabotageFactor } : {}),
          ...(tide.calmNight ? { calmNight: true } : {}),
          ...(tide.fog ? { fog: true } : {}),
        };
        updates[`serverMeta/tideUses/${tide.side}`] = Number(uses[tide.side] || 0) + 1;
      }
    } else if (latest.config?.tide !== false && newGameOptionOn(latest.config, 'comebacks')) {
      // Earlier catch-up help (games dealt before rules v6): once per game each
      const all = Object.values<any>(latest.public.players || {});
      const hiddenAll = all.filter((p) => latest.secrets?.[p.uid]?.faction === 'HIDDEN');
      const cb = comebackForDay({
        danger: Number(latest.public.dangerMeter || 0),
        hiddenTotal: hiddenAll.length,
        hiddenAlive: hiddenAll.filter((p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED').length,
        secondWindUsed: Boolean(latest.serverMeta?.secondWindUsed),
        lastStandUsed: Boolean(latest.serverMeta?.lastStandUsed),
        day: nextDay,
        totalPlayers: all.length,
      });
      if (cb.secondWind || cb.lastStand) {
        dayRecord.comeback = cb;
        if (cb.secondWind) updates['serverMeta/secondWindUsed'] = nextDay;
        if (cb.lastStand) updates['serverMeta/lastStandUsed'] = nextDay;
      }
    }

    // Secret tasks for the moles (host option, on unless switched off)
    if (optionOn(latest.config, 'moleTasks')) {
      const taskUpdates = assignMoleTasks(latest.public.players || {}, latest.secrets || {}, nextDay);
      Object.assign(updates, taskUpdates);
      // A Ledger line points the mole at their task. Loyal players get their own morning Ledger
      // line from last night's suspect pick, so a new-entry dot doesn't single anyone out.
      for (const [path, task] of Object.entries(taskUpdates)) {
        const uid = path.match(/^secrets\/([^/]+)\/moleTask$/)?.[1];
        if (!uid || !task || latest.secrets?.[uid]?.moleTask?.day === nextDay) continue;
        updates[`secrets/${uid}/powerResults`] = [
          ...ledgerList(latest.secrets?.[uid]?.powerResults),
          { day: nextDay, summary: `Secret task for today: ${(task as any).text}` },
        ];
      }
    }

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
    // Catch-up help announced this morning (Second Wind / Last Stand)
    const todayComeback = pub.history?.days?.[String(pub.day)]?.comeback || null;
    // Twists that double the stakes, and High Tide on the planned last day (never more than 2x)
    const doubleStakes =
      pub.activeEventId === 'truce_night' ||
      pub.activeEventId === 'calm_seas' ||
      pub.activeEventId === 'truce_at_the_turret' ||
      Boolean(pub.history?.days?.[String(pub.day)]?.highTide);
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
    const coolMultiplier =
      (doubleStakes ? 2 : 1) * (todayComeback?.secondWind ? Number(todayComeback.secondWindFactor || 2) : 1);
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
      { singleSquadWatchtower: Boolean(config.singleSquadWatchtower) }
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

    for (const sq of pub.currentSquads || []) {
      const members: string[] = sq.memberUids || [];

      if (dilemmaIds.has(String(sq.missionId))) {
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
        });

        let appliedDelta = 0;
        if (!res.passed) {
          sabCount++;
          const failMult =
            (doubleStakes ? 2 : 1) *
            (todayComeback?.lastStand ? Number(todayComeback.sabotageFactor || LAST_STAND_MULTIPLIER) : 1);
          appliedDelta = claimMissionFailDanger(failMult);
          danger = meterWasFull ? 100 : Math.min(100, danger + appliedDelta);
        }

        // Apply Economy Swap rewards (direct perks vs Bonus Gold for Black Market)
        for (const r of res.rewards) {
          if (r.perk === 'night_shield') {
            updates[`secrets/${r.uid}/activePerks/alibi`] = true;
            updates[`secrets/${r.uid}/activePerks/alibiExpiresDay`] = Number(pub.day || 1);
          } else if (r.perk === 'extra_ballot') {
            updates[`secrets/${r.uid}/activePerks/extraBallot`] = true;
          } else if (r.perk === 'spyglass') {
            updates[`secrets/${r.uid}/activePerks/spyglass`] = true;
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

      // The handoff: the card played decides it (the usual sabotage switch isn't shown)
      const hoMeta: HandoffMeta | null = isHandoffMissionId(sq.missionId) ? serverMeta.handoff?.[sq.squadId] ?? null : null;
      const hoOutcome = hoMeta
        ? resolveHandoff(hoMeta, missionSubs[hoMeta.courierUid]?.choice, missionSubs[hoMeta.receiverUid]?.choice)
        : null;
      const hasSab = hoOutcome
        ? hoOutcome.played === 'D'
        : members.some((uid: string) => missionSubs[uid]?.sabotage && secrets[uid]?.faction === 'HIDDEN');
      const isDilemma = isDilemmaMission(sq.missionId);
      const isThreshold = isThresholdMission(sq.missionId);
      const perf =
        stakesOn && !hoMeta
          ? evaluateMissionPerformance(sq, members, missionSubs, Number(pub.day || 1), missionAnswers[String(sq.squadId)])
          : undefined;
      // Ally temptation: anyone (either side) may have grabbed extra Gold (not on the handoff)
      const tempted = temptationOn(config) && !hoMeta;
      const grabbers = tempted ? members.filter((u) => missionSubs[u]?.grab === true) : [];
      const payGrabbers = () => {
        for (const uid of grabbers) {
          const pl = pub.players?.[uid];
          if (!pl) continue;
          if (compromisedPenalty(config, pl.status)) {
            addReceipt(uid, `${sq.name}: you grabbed extra Gold, but you get none while injured.`);
          } else {
            const key = `public/players/${uid}/dirtyCash`;
            updates[key] = Number(updates[key] ?? pl.dirtyCash ?? 0) + GREED_GOLD;
            addReceipt(uid, `${sq.name}: you grabbed +${GREED_GOLD} ${currencyWord(resolveTheme(config.theme))}. Your team came back dirty.`);
          }
        }
      };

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

      const failMult =
        (doubleStakes ? 2 : 1) *
        (todayComeback?.lastStand ? Number(todayComeback.sabotageFactor || LAST_STAND_MULTIPLIER) : 1);

      if (hasSab || grabbers.length > 0 || (perf && !perf.passed)) {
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
          if (grabbers.length > 0) payGrabbers();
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
      if (hoMeta && hoOutcome) {
        const courier = String(pub.players?.[hoMeta.courierUid]?.displayName || 'Someone');
        const receiver = String(pub.players?.[hoMeta.receiverUid]?.displayName || 'Someone');
        const r = squadResults[sq.squadId];
        const late = [
          hoOutcome.autoPass ? `${courier} didn't pass in time, so a random card was thrown away.` : '',
          hoOutcome.autoPlay ? `${receiver} didn't play in time, so a card was played at random.` : '',
        ].filter(Boolean).join(' ');
        r.handoff = {
          courierUid: hoMeta.courierUid,
          receiverUid: hoMeta.receiverUid,
          card: hoOutcome.played === 'D' ? 'dirty' : 'clean',
          autoPass: hoOutcome.autoPass,
          autoPlay: hoOutcome.autoPlay,
        };
        r.summary =
          r.outcome === 'SABOTAGED'
            ? `${sq.name}: a dirty card was played. ${courier} passed two cards to ${receiver}.${late ? ` ${late}` : ''}`
            : `${r.summary} A clean card was played (${courier} passed to ${receiver}).${late ? ` ${late}` : ''}`;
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
            answer: hoMeta
              ? handoffChoiceText(u, hoMeta, missionSubs[u]?.choice, pub.players || {})
              : formatMissionChoice(sq.missionId, missionSubs[u]?.choice, Number(pub.day || 1), String(sq.squadId), pub.players || {}),
          }));
        if (choices.length > 0) squadResults[sq.squadId].choices = choices;
      }
    }
    if (stakesOn && !middayFeatures.signatureMechanic && shieldCandidates.length > 0) {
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

    updates[`serverMeta/surrenderedVotes/day_${pub.day}`] =
      daySurrenderedVotes.length > 0 ? daySurrenderedVotes : null;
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
    if (resultsAtDawn(config, Object.keys(pub.players || {}).length) || todayComeback?.fog) {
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

    const surrenderedToday = new Set<string>(
      Array.isArray(serverMeta.surrenderedVotes?.[`day_${pub.day}`])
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
    const colWeight =
      pub.activeEventId === 'mutinous_whispers'
        ? (config.scaling?.eliminatedCollectiveVoteWeight || 0) * 2
        : config.scaling?.eliminatedCollectiveVoteWeight || 0;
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

function buildNightEntryExtras(game: any, day: number): Record<string, any> {
  const config = game.config || {};
  const secrets = game.secrets || {};
  const updates: Record<string, any> = {};
  // Tonight's kill-or-recruit choice (host option): open once the Hidden have lost someone
  if (newGameOptionOn(config, 'nightChoice')) {
    Object.assign(updates, recruitStateForNight(game, day));
  } else {
    updates['public/recruitOpen'] = null;
    updates['public/recruitSpotlightUid'] = null;
  }
  // Settle today's secret tasks: rewards are private, the public only gets the counts
  const settled = settleMoleTasks(secrets, day);
  Object.assign(updates, settled.updates);
  if (settled.report.done + settled.report.foiled > 0) {
    updates[`public/history/days/${day}/moleTaskReport`] = settled.report;
  }
  for (const uid of settled.rewarded) {
    updates[`secrets/${uid}/powerResults`] = [
      ...ledgerList(secrets[uid]?.powerResults),
      {
        day,
        summary: `Secret task paid off: +${TASK_REWARD_GOLD} private Gold for the silent bid.`,
      },
    ];
  }
  return updates;
}

/**
 * Which submission each phase expects. A check-in only counts for the phase and day it was
 * made in, so an old ballot can't mark someone as done for tonight.
 */
export const SUBMISSION_TYPE_FOR_PHASE: Record<string, string[]> = {
  DAY_0: ['intake'],
  MIDDAY: ['mission'],
  EVENING: ['vote'],
  FINALE: ['vote'],
  NIGHT: ['night'],
};

/**
 * Night check-ins stay private: a public tick per player would show who acts when, and
 * Hidden players who agree a target tend to lock in together. Only "everyone's in" is public.
 * Ticks set before this existed (a game mid-night when deployed) still count.
 */
export function everyoneCheckedInTonight(
  players: Record<string, any> | null | undefined,
  checkins: Record<string, any> | null | undefined
): boolean {
  const alive = Object.entries(players || {}).filter(
    ([, p]) => p?.status === 'ACTIVE' || p?.status === 'COMPROMISED'
  );
  return alive.length > 0 && alive.every(([uid, p]) => Boolean(checkins?.[uid]) || p?.hasSubmittedPhase === true);
}

/** RTDB may hand back a stored list as an object with numeric keys, or drop it when empty. */
export function ledgerList(raw: unknown): Array<{ day: number; summary: string }> {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? Object.values(raw) : [];
  return list.filter((e: any) => e && typeof e.summary === 'string') as Array<{
    day: number;
    summary: string;
  }>;
}

async function resolveNightServer(gameRef: admin.database.Reference, game: any): Promise<void> {
  const pub = game.public || {};
  const config = game.config || {};
  const theme = resolveTheme(config.theme);
  const features = getServerActiveFeatures(config, pub.day || 1);
  const secrets = game.secrets || {};
  const scaling = config.scaling || {};
  const nightSubs = game.submissions?.[`day_${pub.day}`]?.night || {};
  const auctionSubs = game.submissions?.[`day_${pub.day}`]?.auction || {};
  const spoofedUid = game.serverMeta?.spoofedUid || null;
  const updates: Record<string, any> = {
    'serverMeta/spoofedUid': null,
  };
  // Private ledger entries are collected here and written once at the end, so two results for
  // the same player on the same night (e.g. a bid perk and a specialist power) can't overwrite
  // each other.
  const ledgerAdds: Record<string, Array<{ day: number; summary: string }>> = {};
  const addLedger = (uid: string, summary: string) => {
    (ledgerAdds[uid] ||= []).push({ day: pub.day, summary });
  };

  const aliveHidden = Object.values(pub.players || {}).filter(
    (p: any) =>
      (p.status === 'ACTIVE' || p.status === 'COMPROMISED') && secrets[p.uid]?.faction === 'HIDDEN'
  ) as Array<any>;

  if (aliveHidden.length > 0) {
    const nextNightDanger = Math.min(
      100,
      (pub.dangerMeter || 0) + (scaling.passiveNightDanger ?? 5)
    );
    updates['public/dangerMeter'] = nextNightDanger;
    if (nextNightDanger >= 100) {
      updates['public/redAlert'] = true;
    }
  }

  // Blind auction (The Armoury / The Envelope / Smuggler's Cove) with fair random tie-breaking on equal bids
  if (features.signatureMechanic) {
    // Track balances across perks so one player can't spend the same Gold on two wins.
    const cashLeft: Record<string, number> = {};
    const bonusLeft: Record<string, number> = {};
    const spendable = (uid: string) =>
      (cashLeft[uid] ?? (pub.players?.[uid]?.dirtyCash || 0)) +
      (bonusLeft[uid] ?? Number(secrets[uid]?.bonusGold || 0));
    for (const [uid, b] of Object.entries<any>(auctionSubs)) {
      if (b?.amount > 0 && compromisedPenalty(config, pub.players?.[uid]?.status)) {
        addLedger(uid, "Your bid didn't count: you're injured. No Gold was spent.");
        addPlayerNotice(updates, uid, 'bid_ignored', Number(pub.day || 1));
      }
    }
    for (const perk of ['alibi', 'extra_ballot', 'leaked_tally'] as const) {
      const bids = shuffle(
        Object.entries(auctionSubs).filter(
          ([uid, b]: [string, any]) =>
            b.perk === perk &&
            b.amount > 0 &&
            spendable(uid) >= b.amount &&
            !compromisedPenalty(config, pub.players?.[uid]?.status)
        )
      ).sort((a: any, b: any) => b[1].amount - a[1].amount);
      if (bids.length === 0) continue;
      const [winUid, winBid] = bids[0] as [string, any];
      // Public Gold is spent first, so a winner with enough public Gold looks the same whichever
      // side they're on; private task Gold only covers any shortfall.
      const pubCash = cashLeft[winUid] ?? (pub.players[winUid].dirtyCash || 0);
      const fromPublic = Math.min(pubCash, winBid.amount);
      const fromBonus = winBid.amount - fromPublic;
      cashLeft[winUid] = pubCash - fromPublic;
      updates[`public/players/${winUid}/dirtyCash`] = cashLeft[winUid];
      if (fromBonus > 0) {
        bonusLeft[winUid] = (bonusLeft[winUid] ?? Number(secrets[winUid]?.bonusGold || 0)) - fromBonus;
        updates[`secrets/${winUid}/bonusGold`] = bonusLeft[winUid];
      }
      if (perk === 'alibi') {
        updates[`secrets/${winUid}/activePerks/alibi`] = true;
        updates[`secrets/${winUid}/activePerks/alibiExpiresDay`] = null;
      }
      if (perk === 'extra_ballot') updates[`secrets/${winUid}/activePerks/extraBallot`] = true;
      if (perk === 'leaked_tally' && pub.currentSquads?.length > 0) {
        const sq = pub.currentSquads[Math.floor(Math.random() * pub.currentSquads.length)];
        const cnt = (sq.memberUids || []).filter((m: string) => secrets[m]?.faction === 'HIDDEN')
          .length;
        addLedger(winUid, `Blind Bid Leak: ${sq.name} contained ${cnt} Hidden operative(s).`);
      }
    }
  }

  // Specialist powers (only when specialists are active today)
  const effectiveFaction = (u: string) =>
    spoofedUid === u ? 'HIDDEN' : secrets[u]?.faction || 'LOYAL';
  const dayHist = pub.history?.days?.[String(pub.day)];
  const isInPlay = (u: unknown): u is string => {
    if (typeof u !== 'string' || !u) return false;
    const st = pub.players?.[u]?.status;
    return st === 'ACTIVE' || st === 'COMPROMISED';
  };
  const privateBallots: any[] =
    game.serverMeta?.ballots?.[`day_${pub.day}`] || dayHist?.voteRevealOrder || [];
  if (features.specialists) {
    Object.entries(nightSubs).forEach(([uid, sub]: [string, any]) => {
      const sec = secrets[uid];
      if (!sec || sec.powerUsed || !isInPlay(uid) || !isInPlay(sub?.targetUid)) return;
      if (compromisedPenalty(config, pub.players?.[uid]?.status)) {
        addLedger(uid, "Your power didn't work: you're injured. It's still yours once a clean mission heals you.");
        addPlayerNotice(updates, uid, 'power_blocked', Number(pub.day || 1));
        return;
      }
      if (
        ['accountant', 'quartermaster', 'seer'].includes(sec.roleId) &&
        isInPlay(sub.secondTargetUid) &&
        sub.secondTargetUid !== sub.targetUid
      ) {
        const same = effectiveFaction(sub.targetUid) === effectiveFaction(sub.secondTargetUid);
        updates[`secrets/${uid}/powerUsed`] = true;
        addLedger(uid, `${pub.players[sub.targetUid]?.displayName} & ${pub.players[sub.secondTargetUid]?.displayName}: ${same ? 'on the SAME side' : 'on DIFFERENT sides'}`);
      } else if (['wiretap', 'lookout', 'eavesdropper'].includes(sec.roleId)) {
        updates[`secrets/${uid}/powerUsed`] = true;
        if (sub.inspectorMode === 'ballot') {
          const ballot = privateBallots.find((v: any) => v.voterUid === sub.targetUid);
          addLedger(uid, `Ballot Inspect: ${pub.players[sub.targetUid]?.displayName} voted for ${ballot?.targetName || 'No vote'}.`);
        } else {
          // Scan the squad the chosen player served in today
          const sq =
            (pub.currentSquads || []).find((s: any) => (s.memberUids || []).includes(sub.targetUid)) ||
            pub.currentSquads?.[0];
          const cnt = sq
            ? (sq.memberUids || []).filter((m: string) => effectiveFaction(m) === 'HIDDEN').length
            : 0;
          addLedger(uid, `Squad Scan: ${sq?.name || 'Squad 1'} contained ${cnt} Hidden operative(s).`);
        }
      } else if (['enforcer', 'bosun', 'guardian'].includes(sec.roleId) && sub.targetUid !== uid) {
        updates[`secrets/${uid}/powerUsed`] = true;
        const alreadyPermanent =
          (Boolean(secrets[sub.targetUid]?.activePerks?.alibi) &&
            !secrets[sub.targetUid]?.activePerks?.alibiExpiresDay) ||
          (updates[`secrets/${sub.targetUid}/activePerks/alibi`] === true &&
            updates[`secrets/${sub.targetUid}/activePerks/alibiExpiresDay`] === null);
        updates[`secrets/${sub.targetUid}/activePerks/alibi`] = true;
        if (!alreadyPermanent) {
          updates[`secrets/${sub.targetUid}/activePerks/alibiExpiresDay`] = Number(pub.day || 1);
        }
        addLedger(uid, `Shielded ${pub.players[sub.targetUid]?.displayName} for the night.`);
      } else if (['consigliere', 'navigator', 'silencer'].includes(sec.roleId)) {
        updates[`secrets/${uid}/powerUsed`] = true;
        updates['serverMeta/suppressedUid'] = sub.targetUid;
        addLedger(uid, `Quietly nullified ${pub.players[sub.targetUid]?.displayName}'s next evening ballot.`);
      }
    });
  }

  // Night hits / Recruit-Flip
  const isTruce =
    pub.activeEventId === 'truce_night' ||
    pub.activeEventId === 'calm_seas' ||
    pub.activeEventId === 'truce_at_the_turret';
  const summaries: string[] = [];

  if (!isTruce && aliveHidden.length > 0) {
    // The Flip is a team decision: it happens only if a majority of the Hidden who acted
    // tonight chose it, on their most-picked Loyal target. Otherwise the night is a normal hit,
    // so one Hidden player can't override the others or waste the night on a bad target.
    const actingHidden = aliveHidden.filter((h) => nightSubs[h.uid]?.targetUid);
    const flipVotes: Record<string, number> = {};
    actingHidden.forEach((h) => {
      const sub = nightSubs[h.uid];
      if (sub?.useFlip && isInPlay(sub.targetUid) && secrets[sub.targetUid]?.faction === 'LOYAL') {
        flipVotes[sub.targetUid] = (flipVotes[sub.targetUid] || 0) + 1;
      }
    });
    const flipBallots = Object.values(flipVotes).reduce((a, b) => a + b, 0);
    const flipTarget =
      flipBallots * 2 > actingHidden.length
        ? shuffle(Object.entries(flipVotes)).sort((a, b) => b[1] - a[1])[0]?.[0]
        : undefined;

    // Two ways to recruit: the original one-off safety net, or (host option) the nightly
    // kill-or-recruit choice, which never works on the day's most-voted player.
    const legacyFlip = Boolean(pub.flipUnlocked && !game.serverMeta?.flipUsed);
    const nightRecruit = newGameOptionOn(config, 'nightChoice') && Boolean(pub.recruitOpen);
    const spotlit = flipTarget && nightRecruit && !legacyFlip && flipTarget === pub.recruitSpotlightUid;
    const calmNight = Boolean(pub.history?.days?.[String(pub.day)]?.comeback?.calmNight);
    if (calmNight) {
      // The Allies' tide: nobody is struck or recruited tonight
      actingHidden.forEach((h) => addLedger(h.uid, 'A calm night: the tide stopped any strike or recruit tonight.'));
      summaries.push('A calm night: the tide kept everyone safe.');
    } else if (spotlit) {
      // The recruit falls through: no recruit and no hit tonight. Only the Hidden are told why.
      actingHidden.forEach((h) =>
        addLedger(
          h.uid,
          `Recruit failed: ${pub.players?.[flipTarget!]?.displayName} was under the spotlight after today's vote.`
        )
      );
      summaries.push('A tense, quiet night. Nobody was taken.');
    } else if ((legacyFlip || nightRecruit) && flipTarget) {
      updates[`secrets/${flipTarget}/faction`] = 'HIDDEN';
      updates[`secrets/${flipTarget}/isRecruited`] = true;
      updates['serverMeta/flipUsed'] = true;
      updates['serverMeta/recruitsUsed'] = Number(game.serverMeta?.recruitsUsed || 0) + 1;
      updates['public/recruitOpen'] = null;
      // Kept for the end-of-game highlights
      updates['serverMeta/flipDay'] = pub.day;
      updates['serverMeta/flipUid'] = flipTarget;
      updates['public/flipUnlocked'] = false;
      addLedger(flipTarget, 'You were quietly recruited overnight. You now work with the Hidden — check the covert channel.');
      addPlayerNotice(updates, flipTarget, 'recruited', Number(pub.day || 1));
      summaries.push('Whispers spread in the dark — no casualty reported.');
    } else {
      const limit = getNightKillLimit(scaling.nightMode, Number(pub.day || 1), aliveHidden.length);
      const isMarkStrike = limit.kills === 0 && limit.marks > 0;
      const maxHits = isMarkStrike ? limit.marks : limit.kills;

      const targetVotes: Record<string, number> = {};
      const addValidVote = (candidateUid: unknown) => {
        const uid = typeof candidateUid === 'string' ? candidateUid : '';
        if (!uid) return;
        const p = pub.players?.[uid];
        if (!p || (p.status !== 'ACTIVE' && p.status !== 'COMPROMISED')) return;
        if (secrets[uid]?.faction === 'HIDDEN') return;
        targetVotes[uid] = (targetVotes[uid] || 0) + 1;
      };
      aliveHidden.forEach((h) => {
        const sub = nightSubs[h.uid];
        addValidVote(sub?.targetUid);
        if (maxHits >= 2) addValidVote(sub?.secondTargetUid);
      });

      const targets = shuffle(Object.entries(targetVotes))
        .sort((a, b) => b[1] - a[1])
        .map(([uid]) => uid);

      const noProtectionToday = new Set<string>(
        Array.isArray(game.serverMeta?.noProtection?.[`day_${pub.day}`])
          ? game.serverMeta.noProtection[`day_${pub.day}`]
          : []
      );
      for (const targetUid of targets.slice(0, maxHits)) {
        const target = pub.players[targetUid];
        if (!target) continue;
        const shielded =
          !noProtectionToday.has(targetUid) &&
          Boolean(
            secrets[targetUid]?.activePerks?.alibi || updates[`secrets/${targetUid}/activePerks/alibi`]
          );
        const alreadyMarked = Boolean(secrets[targetUid]?.marked || target.status === 'COMPROMISED');

        if (isMarkStrike) {
          if (alreadyMarked) {
            if (shielded) {
              // Night Shield blocks the lethal second strike and leaves the player Marked
              updates[`secrets/${targetUid}/activePerks/alibi`] = false;
              updates[`secrets/${targetUid}/activePerks/alibiExpiresDay`] = null;
              updates[`secrets/${targetUid}/marked`] = true;
              summaries.push('A Night Shield blocked an ambush in the dark.');
              addPlayerNotice(updates, targetUid, 'protected', Number(pub.day || 1));
            } else {
              updates[`public/players/${targetUid}/status`] = 'ELIMINATED';
              updates[`public/players/${targetUid}/eliminatedDay`] = pub.day;
              updates[`public/players/${targetUid}/eliminatedBy`] = 'night';
              updates[`secrets/${targetUid}/marked`] = false;
              if (!config.blindEliminations) {
                updates[`public/players/${targetUid}/revealedFaction`] =
                  secrets[targetUid]?.faction || 'LOYAL';
              }
              summaries.push(`${target.displayName} was eliminated in the night.`);
              addPlayerNotice(updates, targetUid, 'killed', Number(pub.day || 1), { second: true });
            }
          } else if (shielded) {
            updates[`secrets/${targetUid}/activePerks/alibi`] = false;
            updates[`secrets/${targetUid}/activePerks/alibiExpiresDay`] = null;
            summaries.push('A Night Shield blocked an ambush in the dark.');
            addPlayerNotice(updates, targetUid, 'protected', Number(pub.day || 1));
          } else {
            // Private Mark: stored strictly in secrets/{uid}/marked — NEVER expose victim in public/
            updates[`secrets/${targetUid}/marked`] = true;
            summaries.push('Someone was Marked in the night.');
            addLedger(
              targetUid,
              'You were Marked in the night. One more night strike will eliminate you (a Night Shield can block it).'
            );
            addPlayerNotice(updates, targetUid, 'injured', Number(pub.day || 1), {
              privateMark: true,
            });
          }
        } else if (shielded) {
          updates[`secrets/${targetUid}/activePerks/alibi`] = false;
          updates[`secrets/${targetUid}/activePerks/alibiExpiresDay`] = null;
          summaries.push('A Night Shield blocked an ambush in the dark.');
          addPlayerNotice(updates, targetUid, 'protected', Number(pub.day || 1));
        } else {
          updates[`public/players/${targetUid}/status`] = 'ELIMINATED';
          updates[`public/players/${targetUid}/eliminatedDay`] = pub.day;
          updates[`public/players/${targetUid}/eliminatedBy`] = 'night';
          updates[`secrets/${targetUid}/marked`] = false;
          if (!config.blindEliminations) {
            updates[`public/players/${targetUid}/revealedFaction`] =
              secrets[targetUid]?.faction || 'LOYAL';
          }
          summaries.push(`${target.displayName} was eliminated in the night.`);
          addPlayerNotice(updates, targetUid, 'killed', Number(pub.day || 1));
        }
      }
    }
  }

  // Expire unused one-night shields (from clean missions or Guardian) at dawn so they don't stack forever.
  // Paid Armoury alibi shields have no alibiExpiresDay and persist until used.
  const currentDayNum = Number(pub.day || 1);
  for (const uid of Object.keys(secrets || {})) {
    const expKey = `secrets/${uid}/activePerks/alibiExpiresDay`;
    const expDay = expKey in updates ? updates[expKey] : secrets[uid]?.activePerks?.alibiExpiresDay;
    if (typeof expDay === 'number' && expDay > 0 && expDay <= currentDayNum) {
      updates[`secrets/${uid}/activePerks/alibi`] = false;
      updates[expKey] = null;
    }
  }

  updates[`public/history/days/${pub.day}/nightSummary`] =
    summaries.length > 0 ? summaries.join(' ') : 'A quiet night — no casualties reported.';

  // The suspicion board: an anonymous count of tonight's private suspect picks, shown at dawn
  if (discussionAidOn(config, 'suspicionBoard')) {
    const stillIn = (uid: string) => {
      const next = updates[`public/players/${uid}/status`] ?? pub.players?.[uid]?.status;
      return next === 'ACTIVE' || next === 'COMPROMISED';
    };
    const board = tallySuspicion(nightSubs, pub.players || {}, stillIn);
    updates[`public/history/days/${pub.day}/suspicionBoard`] = board.length > 0 ? board : null;
  }

  // Everyone's private Suspect Ledger: record tonight's pick so players can look back on it.
  Object.entries(nightSubs).forEach(([uid, sub]: [string, any]) => {
    if (!pub.players?.[uid] || !sub?.suspectPick) return;
    const name = pub.players?.[sub.suspectPick]?.displayName;
    if (name) addLedger(uid, `Suspect Ledger: you marked ${name} as your top suspect.`);
  });
  // The Hidden pick a target instead of a suspect. Give them a Ledger line too, so everyone who
  // checks in gets a new entry overnight and the Ledger's new-entry dot looks the same for both sides.
  Object.entries(nightSubs).forEach(([uid, sub]: [string, any]) => {
    if (!pub.players?.[uid] || !sub?.targetUid) return;
    if (secrets[uid]?.faction !== 'HIDDEN') return;
    const name = pub.players?.[sub.targetUid]?.displayName;
    if (name) addLedger(uid, `Night plan: you chose ${name}.`);
  });
  for (const [uid, entries] of Object.entries(ledgerAdds)) {
    updates[`secrets/${uid}/powerResults`] = [...ledgerList(secrets[uid]?.powerResults), ...entries];
  }

  await gameRef.update(updates);
}

/** Whether the Hidden may recruit tonight, and who is under the spotlight (public to all). */
function recruitStateForNight(game: any, day: number): Record<string, any> {
  const pub = game.public || {};
  const secrets = game.secrets || {};
  const all = Object.values<any>(pub.players || {});
  const inPlay = (u: string) => {
    const st = pub.players?.[u]?.status;
    return st === 'ACTIVE' || st === 'COMPROMISED';
  };
  const hiddenAll = all.filter((p) => secrets[p.uid]?.faction === 'HIDDEN');
  const open = recruitOpen({
    danger: Number(pub.dangerMeter || 0),
    day,
    totalPlayers: all.length,
    hiddenTotal: hiddenAll.length,
    // Today's vote result counts: a Hidden player voted out today is already gone tonight
    hiddenAlive: hiddenAll.filter((p) => inPlay(p.uid) && p.uid !== pub.history?.days?.[String(day)]?.eliminatedUid)
      .length,
    recruitsUsed: Number(game.serverMeta?.recruitsUsed || 0),
  });
  const ballots = game.serverMeta?.ballots?.[`day_${day}`] || pub.history?.days?.[String(day)]?.voteRevealOrder;
  return {
    'public/recruitOpen': open || null,
    'public/recruitSpotlightUid': open
      ? spotlightUid(Array.isArray(ballots) ? ballots : Object.values(ballots || {}), (u) =>
          inPlay(u) && u !== pub.history?.days?.[String(day)]?.eliminatedUid
        )
      : null,
    'public/recruitsLeft': open
      ? recruitCap(all.length) - Number(game.serverMeta?.recruitsUsed || 0)
      : null,
  };
}

async function enterDebriefServer(
  gameRef: admin.database.Reference,
  game: any,
  winner: string,
  winReason: string
): Promise<void> {
  // A game that ends at the evening vote still shows that day's mission results
  game = await applyDawnResults(gameRef, game);
  const pub = game.public || {};
  const config = game.config || {};
  const theme = resolveTheme(config.theme);
  const secrets = game.secrets || {};
  const players = Object.values(pub.players || {}) as Array<any>;
  const trueRoles: Record<string, any> = {};
  const updates: Record<string, any> = {
    'public/phase': 'DEBRIEF',
    'public/winner': winner,
    'public/winReason': winReason,
  };
  if (optionOn(config, 'prizePot')) {
    updates['public/prizePotResult'] = splitPrizePot(
      Number(pub.prizePot || 0),
      winner,
      pub.players || {},
      secrets
    );
  }

  players.forEach((p: any) => {
    const sec = secrets[p.uid];
    updates[`public/players/${p.uid}/revealedFaction`] = sec?.faction || 'LOYAL';
    trueRoles[p.uid] = {
      faction: sec?.faction || 'LOYAL',
      roleId: sec?.roleId || 'soldier',
      displayName: p.displayName,
      recruited: Boolean(sec?.isRecruited),
    };
  });

  // Highlights, the Hidden reveal and awards are built in debrief.ts
  updates['debrief'] = {
    trueRoles,
    timeline: buildHighlights(game, winner, winReason),
    awards: buildAwards(game, winner),
    hiddenReveal: buildHiddenReveal(game),
  };
  // "Play again?" opens as soon as the game ends
  const rematch = openRematch(pub.hostUid || null);
  updates['public/rematch'] = rematch;

  await gameRef.update(updates);
  if (gameRef.key) {
    // The scheduler no longer needs to look at a finished game
    await getDb().ref(`activeGames/${gameRef.key}`).remove();
    await getDb().ref(`${REMATCH_PENDING_PATH}/${gameRef.key}`).set(rematch.closesAt);
  }

  // Persist server-side player win stats for live Win-Rate Handicaps
  const db = getDb();
  await Promise.all(
    players.map(async (p) => {
      const key = String(p.displayName || '')
        .trim()
        .toLowerCase()
        .replace(/[.#$\[\]\/]/g, '_');
      if (!key) return;
      const faction = secrets[p.uid]?.faction || 'LOYAL';
      const won = Boolean(winner && faction === winner);
      const statRef = db.ref(`groupStats/players/${key}`);
      const snap = await statRef.get();
      const cur = snap.val() || { displayName: p.displayName, gamesPlayed: 0, wins: 0 };
      await statRef.set({
        displayName: p.displayName,
        gamesPlayed: (cur.gamesPlayed || 0) + 1,
        wins: (cur.wins || 0) + (won ? 1 : 0),
        updatedAt: Date.now(),
      });
    })
  );
}

/** Teams whose Two Truths statements belong to one of their own members (older games lack subjectUid). */
export function teamsWithOwnTwoTruths(squads: any[], players: Record<string, any>): number[] {
  const out: number[] = [];
  (squads || []).forEach((sq, i) => {
    const clue = sq?.twoTruthsClue;
    if (!clue || !isTwoTruthsMission(sq.missionId)) return;
    const members: string[] = Array.isArray(sq.memberUids) ? sq.memberUids : [];
    const own = clue.subjectUid
      ? members.includes(clue.subjectUid)
      : members.some((u) => players?.[u]?.displayName === clue.playerName);
    if (own) out.push(i);
  });
  return out;
}

/**
 * Organiser fix for today's Two Truths: a team that got one of its own members' statements is
 * given someone else's instead, and that team's mission answers are cleared so they answer again.
 */
export async function repickOwnTwoTruthsServer(gameRef: admin.database.Reference): Promise<{ teams: string[] }> {
  const game = (await gameRef.get()).val() || {};
  const pub = game.public || {};
  if (pub.phase !== 'MORNING' && pub.phase !== 'MIDDAY') {
    throw new Error('Only possible before missions close');
  }
  const squads: any[] = Array.isArray(pub.currentSquads) ? pub.currentSquads : [];
  const idxs = teamsWithOwnTwoTruths(squads, pub.players || {});
  if (idxs.length === 0) return { teams: [] };
  const intake = game.submissions?.day_0?.intake || {};
  // Keep other teams' subjects off-limits where possible
  const used = new Set<string>();
  squads.forEach((sq, i) => {
    if (idxs.includes(i) || !sq?.twoTruthsClue) return;
    const uid =
      sq.twoTruthsClue.subjectUid ||
      Object.keys(pub.players || {}).find((u) => pub.players[u]?.displayName === sq.twoTruthsClue.playerName);
    if (uid) used.add(uid);
  });
  const updates: Record<string, any> = {};
  const teams: string[] = [];
  for (const i of idxs) {
    const sq = squads[i];
    const members: string[] = sq.memberUids || [];
    const clue = buildTwoTruthsClueFor(intake, pub.players || {}, members, used);
    if (!clue || members.includes(String(clue.subjectUid))) continue; // nobody else has facts
    const { [ANSWER_KEY]: answer, ...publicClue } = clue as any;
    updates[`public/currentSquads/${i}/twoTruthsClue`] = publicClue;
    updates[`serverMeta/missionAnswers/${sq.squadId}`] = String(answer);
    for (const u of members) {
      updates[`submissions/day_${pub.day}/mission/${u}`] = null;
      updates[`public/players/${u}/hasSubmittedPhase`] = false;
    }
    teams.push(sq.name);
  }
  if (teams.length > 0) {
    updates['serverMeta/earlyAdvanceAt'] = null;
    updates['serverMeta/jitterScheduledForPhase'] = null;
    await gameRef.update(updates);
  }
  return { teams };
}

export async function swapTodaysMissionServer(
  gameRef: admin.database.Reference,
  targetBucket: 'SOCIAL' | 'PUZZLE' | 'STRATEGY' = 'SOCIAL',
  allowedMissionBuckets?: Array<'SOCIAL' | 'PUZZLE' | 'STRATEGY'>
): Promise<{ missionIds: string[] }> {
  const snap = await gameRef.get();
  if (!snap.exists()) throw new Error('Game not found');
  const game = snap.val() || {};
  const pub = game.public || {};
  if (pub.phase !== 'MORNING' && pub.phase !== 'MIDDAY') {
    throw new Error('Mission can only be swapped during Morning or Midday');
  }
  const theme = resolveTheme(game.config?.theme);
  const missionPool = MISSION_IDS[theme];
  const recent: string[] = Array.isArray(pub.recentMissionIds) ? [...pub.recentMissionIds] : [];
  const squads: any[] = Array.isArray(pub.currentSquads) ? pub.currentSquads : [];
  const bucketPool = missionPool.filter((m) => getServerMissionBucket(m) === targetBucket);
  const pool = bucketPool.length > 0 ? bucketPool : missionPool;

  const intakeSubs = game.submissions?.day_0?.intake || {};
  const configuredPrompts: string[] = [
    ...(Array.isArray(game.config?.day0Prompts) ? game.config.day0Prompts : []),
    ...(Array.isArray(game.config?.customPrompts) ? game.config.customPrompts : []),
  ];

  const buildTriviaClue = () => {
    const entries: Array<{ uid: string; prompt: string; answer: string }> = [];
    Object.entries(intakeSubs).forEach(([uid, prof]: [string, any]) => {
      Object.entries(prof?.answers || {}).forEach(([idx, ans]: [string, any]) => {
        if (String(ans || '').trim()) {
          entries.push({
            uid,
            prompt: configuredPrompts[Number(idx)] || `Day-0 Dossier Question #${Number(idx) + 1}`,
            answer: String(ans).trim(),
          });
        }
      });
    });
    if (entries.length === 0) return null;
    const pick = entries[Math.floor(Math.random() * entries.length)];
    const ownerName = pub.players?.[pick.uid]?.displayName || 'Unknown';
    const decoys = shuffle(
      Object.values(pub.players || {})
        .filter((p: any) => p.uid !== pick.uid)
        .map((p: any) => p.displayName)
    ).slice(0, 2);
    return {
      prompt: pick.prompt,
      answer: pick.answer,
      candidateNames: shuffle([ownerName, ...decoys]),
      [ANSWER_KEY]: ownerName,
    };
  };

  const twoTruthsUsed = new Set<string>();

  const nextSquads = squads.map((sq) => {
    const fresh = pool.filter((m) => !recent.includes(m));
    const candidates = fresh.length > 0 ? fresh : pool;
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    recent.push(picked);
    return {
      ...sq,
      missionId: picked,
      handoff: null,
      triviaClue: isTriviaMission(picked) ? buildTriviaClue() : null,
      twoTruthsClue: isTwoTruthsMission(picked)
        ? buildTwoTruthsClueFor(intakeSubs, pub.players || {}, sq.memberUids || [], twoTruthsUsed)
        : null,
    };
  });

  const split = splitMissionAnswers(nextSquads);
  const dayNum = Number(pub.day || 1);
  const updates: Record<string, any> = {
    'public/currentSquads': split.squads,
    [`public/history/days/${dayNum}/squads`]: split.squads,
    'serverMeta/missionAnswers': split.keys,
    'serverMeta/handoff': null,
    'serverMeta/earlyAdvanceAt': null,
    'serverMeta/jitterScheduledForPhase': null,
    [`submissions/day_${dayNum}/mission`]: null,
    'public/recentMissionIds': recent.slice(-24),
    'public/lastMissionBucket': targetBucket,
  };
  for (const [uid, sec] of Object.entries<any>(game.secrets || {})) {
    if (sec?.handoff) {
      updates[`secrets/${uid}/handoff`] = null;
    }
  }
  if (pub.phase === 'MIDDAY') {
    Object.keys(pub.players || {}).forEach((u) => {
      updates[`public/players/${u}/hasSubmittedPhase`] = false;
    });
  }
  if (Array.isArray(allowedMissionBuckets) && allowedMissionBuckets.length > 0) {
    updates['config/allowedMissionBuckets'] = allowedMissionBuckets;
  }
  await gameRef.update(updates);
  return { missionIds: nextSquads.map((s) => s.missionId) };
}
