import type { PublicGameState } from '../types/game';

export type CheckInStatus =
  | { kind: 'none' }
  /** Night: no names or counts, only whether everyone is in. */
  | { kind: 'night'; allIn: boolean }
  | {
      kind: 'day';
      done: number;
      expected: number;
      waitingOn: string[];
      excused: string[];
    };

const COUNTED_PHASES = new Set(['DAY_0', 'MIDDAY', 'EVENING', 'FINALE']);

/**
 * Who still has to act this phase, shown in a way that can't help either side.
 *
 * Day phases: names are fair game (everyone acts in the open and the roster already shows
 * ticks). Night: every living player checks in so Hidden moves look like everyone else's,
 * but live per-player ticks would still show WHO locked in WHEN, and Hidden players who
 * agree a target tend to lock in together. So at night only "everyone's in" is shown.
 */
export function checkInStatus(pub: PublicGameState): CheckInStatus {
  if (pub.phase === 'NIGHT') return { kind: 'night', allIn: pub.nightAllIn === true };
  if (!COUNTED_PHASES.has(pub.phase)) return { kind: 'none' };
  const alive = Object.values(pub.players || {}).filter((p) =>
    pub.phase === 'DAY_0' ? p.status !== 'AFK_REMOVED' : p.status === 'ACTIVE' || p.status === 'COMPROMISED'
  );
  const isDone = (p: (typeof alive)[number]) =>
    pub.phase === 'DAY_0' ? Boolean(p.day0Completed || p.hasSubmittedPhase) : Boolean(p.hasSubmittedPhase);
  const waiting = alive.filter((p) => !isDone(p));
  const excused = pub.phase === 'DAY_0' ? [] : waiting.filter((p) => p.busyToday);
  const byName = (a: string, b: string) => a.localeCompare(b);
  return {
    kind: 'day',
    done: alive.length - waiting.length,
    expected: alive.length,
    waitingOn: waiting.filter((p) => !excused.includes(p)).map((p) => p.displayName).sort(byName),
    excused: excused.map((p) => p.displayName).sort(byName),
  };
}
