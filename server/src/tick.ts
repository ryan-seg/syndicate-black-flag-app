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

/** Pure decision for one game on one tick. */
export function decideTick(v: TickView | null, now: number, jitterMs: number): TickAction {
  if (!v || v.phase === 'DEBRIEF') return { kind: 'drop' };
  if (v.paused) return { kind: 'none' };

  if (v.phase === 'LOBBY') {
    if (!v.joinClosesAt || now < v.joinClosesAt) return { kind: 'none' };
    if (!v.players) return { kind: 'needPlayers' };
    return Object.keys(v.players).length >= 4 ? { kind: 'advance' } : { kind: 'none' };
  }

  if (v.phase !== 'DAY_0' && v.earlyAutoAdvance && !v.jitterScheduledForPhase) {
    // Night check-ins are private; the server publishes only "everyone's in"
    const nightReady = v.phase === 'NIGHT' && v.nightAllIn === true;
    if (!nightReady && !v.players) return { kind: 'needPlayers' };
    const active = Object.values<any>(v.players || {}).filter(
      (p) => p?.status === 'ACTIVE' || p?.status === 'COMPROMISED'
    );
    // In the day, a player who said they're busy today doesn't hold everyone else up
    const waitingOn = active.filter(
      (p) => !p.hasSubmittedPhase && !(v.phase !== 'NIGHT' && p.busyToday)
    );
    const allIn =
      nightReady ||
      (active.length > 0 && waitingOn.length === 0 && active.some((p) => p.hasSubmittedPhase));
    if (allIn) {
      return {
        kind: 'scheduleEarly',
        at: Math.min(v.phaseEndsAt ?? Infinity, now + jitterMs),
        marker: `${v.day}_${v.phase}`,
      };
    }
  }

  const effectiveEnd =
    v.phase === 'DAY_0'
      ? v.phaseEndsAt ?? Infinity
      : Math.min(v.phaseEndsAt ?? Infinity, v.earlyAdvanceAt ?? Infinity);
  return Number.isFinite(effectiveEnd) && now >= effectiveEnd ? { kind: 'advance' } : { kind: 'none' };
}
