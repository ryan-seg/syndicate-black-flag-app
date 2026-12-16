// Phase scheduler helpers. The tick used to download the entire `games` tree every minute
// (finished games and selfie avatars included). Now it reads the `activeGames` index and, per
// game, only the handful of fields it needs, fetching the player list only when it must.

export const ACTIVE_GAMES_PATH = 'activeGames';

interface RefLike {
  get(): Promise<{ exists(): boolean; val(): any }>;
}
interface DbLike {
  ref(path: string): RefLike;
}

export interface TickView {
  phase: string | null;
  paused: boolean;
  day: number;
  phaseEndsAt: number | null;
  joinClosesAt: number | null;
  earlyAutoAdvance: boolean;
  earlyAdvanceAt: number | null;
  jitterScheduledForPhase: string | null;
  /** NIGHT only: set by the server once every living player has checked in. */
  nightAllIn?: boolean;
  /** Loaded lazily, only when the decision depends on it. */
  players?: Record<string, any>;
}

export type TickAction =
  | { kind: 'none' }
  | { kind: 'drop' } // finished or deleted: remove from the active index
  | { kind: 'needPlayers' }
  | { kind: 'advance' }
  | { kind: 'scheduleEarly'; at: number; marker: string };

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export async function readTickView(db: DbLike, gameId: string): Promise<TickView | null> {
  const field = async (p: string) => (await db.ref(`games/${gameId}/${p}`).get()).val();
  const [phase, paused, day, phaseEndsAt, joinClosesAt, early, earlyAt, jitter, nightAllIn] = await Promise.all([
    field('public/phase'),
    field('public/paused'),
    field('public/day'),
    field('public/phaseEndsAt'),
    field('public/joinClosesAt'),
    field('config/earlyAutoAdvance'),
    field('serverMeta/earlyAdvanceAt'),
    field('serverMeta/jitterScheduledForPhase'),
    field('public/nightAllIn'),
  ]);
  if (phase === null) return null;
  return {
    phase: String(phase),
    paused: Boolean(paused),
    day: Number(day || 0),
    phaseEndsAt: num(phaseEndsAt),
    joinClosesAt: num(joinClosesAt),
    earlyAutoAdvance: Boolean(early),
    earlyAdvanceAt: num(earlyAt),
    jitterScheduledForPhase: typeof jitter === 'string' ? jitter : null,
    nightAllIn: nightAllIn === true,
  };
}

export async function loadPlayers(db: DbLike, gameId: string): Promise<Record<string, any>> {
  return (await db.ref(`games/${gameId}/public/players`).get()).val() || {};
}

const isAlive = (p: any) => p?.status === 'ACTIVE' || p?.status === 'COMPROMISED';

/**
 * Players who are expected to act this phase. Compromised players lose their evening vote in
 * games of 8+ (unless 3 or fewer are left), so they mustn't count as "still to go" then.
 * Mirrors the vote tally in engine.ts.
 */
export function expectedActors(phase: string | null, players: Record<string, any> | null | undefined): Array<[string, any]> {
  const all = Object.entries(players || {});
  const alive = all.filter(([, p]) => isAlive(p));
  if (phase !== 'EVENING') return alive;
  const compromisedVote = all.length <= 7 || alive.length <= 3;
  return alive.filter(([, p]) => p.status === 'ACTIVE' || compromisedVote);
}

/** Pure decision for one game on one tick. */
export function decideTick(v: TickView | null, now: number, jitterMs: number): TickAction {
  if (!v || v.phase === 'DEBRIEF') return { kind: 'drop' };
  if (v.paused) return { kind: 'none' };

  if (v.phase === 'LOBBY') {
    if (!v.joinClosesAt || now < v.joinClosesAt) return { kind: 'none' };
    if (!v.players) return { kind: 'needPlayers' };
    return Object.keys(v.players).length >= 4 ? { kind: 'advance' } : { kind: 'none' };
  }

  // Night always waits for its scheduled morning deadline so finishing check-ins before bed
  // never launches the next day's mission or the Fire-Pit Finale while everyone is asleep.
  if (v.phase !== 'DAY_0' && v.phase !== 'NIGHT' && v.earlyAutoAdvance && !v.jitterScheduledForPhase) {
    if (!v.players) return { kind: 'needPlayers' };
    const active = expectedActors(v.phase, v.players).map(([, p]) => p);
    // In the day, a player who said they're busy today doesn't hold everyone else up
    const waitingOn = active.filter((p) => !p.hasSubmittedPhase && !p.busyToday);
    const allIn = active.length > 0 && waitingOn.length === 0 && active.some((p) => p.hasSubmittedPhase);
    if (allIn) {
      return {
        kind: 'scheduleEarly',
        at: Math.min(v.phaseEndsAt ?? Infinity, now + jitterMs),
        marker: `${v.day}_${v.phase}`,
      };
    }
  }

  const effectiveEnd =
    v.phase === 'DAY_0' || v.phase === 'NIGHT'
      ? v.phaseEndsAt ?? Infinity
      : Math.min(v.phaseEndsAt ?? Infinity, v.earlyAutoAdvance ? v.earlyAdvanceAt ?? Infinity : Infinity);
  return Number.isFinite(effectiveEnd) && now >= effectiveEnd ? { kind: 'advance' } : { kind: 'none' };
}

export const GRACE_PHASES = new Set(['MIDDAY', 'EVENING', 'FINALE', 'NIGHT']);
export const GRACE_MS = 30 * 60_000;
/** Share of the expected players who must be in for the phase to close on time. */
export const GRACE_THRESHOLD = 0.6;

/**
 * One-off extension when a deadline arrives and too few players have acted: a vote or a night
 * decided by a handful of players can swing the whole game. Each phase gets at most one
 * extension, and the next phases snap back onto the timetable afterwards.
 *
 * Players marked away today don't count in the day. At night the count uses the private
 * check-ins, and the public only learns "extended", which "still waiting" already showed.
 */
export function graceExtension(
  phase: string | null,
  day: number,
  players: Record<string, any> | null | undefined,
  nightCheckins: Record<string, any> | null | undefined,
  graceFor: string | null | undefined,
  now: number
): { extendTo: number; marker: string; waitingUids: string[] } | null {
  if (!phase || !GRACE_PHASES.has(phase)) return null;
  const marker = `${day}_${phase}`;
  if (graceFor === marker) return null;
  const night = phase === 'NIGHT';
  const expected = expectedActors(phase, players).filter(([, p]) => night || !p?.busyToday);
  if (expected.length === 0) return null;
  const done = ([uid, p]: [string, any]) =>
    Boolean(p?.hasSubmittedPhase) || (night && Boolean(nightCheckins?.[uid]));
  const inCount = expected.filter(done).length;
  if (inCount >= Math.ceil(expected.length * GRACE_THRESHOLD)) return null;
  return {
    extendTo: now + GRACE_MS,
    marker,
    waitingUids: expected.filter((e) => !done(e)).map(([uid]) => uid),
  };
}
