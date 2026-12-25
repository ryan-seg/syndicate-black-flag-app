import type { SpinKind, WheelSpin } from '../../server/src/game/wheel.ts';
import type { GameBundle, PublicGameState } from '../types/game';

/** One turn of the wheel, and the pause on the name before the next turn */
export const SPIN_MS = 4_200;
export const HOLD_MS = 1_300;

export const spinLength = (spin: Pick<WheelSpin, 'winners'> | null | undefined): number =>
  spin ? spin.winners.length * (SPIN_MS + HOLD_MS) : 0;

/** The names on the wheel for each turn: a winner leaves it before the next one. */
export function spinTurns(spin: Pick<WheelSpin, 'uids' | 'winners'>): Array<{ uids: string[]; winner: string }> {
  return spin.winners.map((winner, i) => ({
    winner,
    uids: spin.uids.filter((u) => !spin.winners.slice(0, i).includes(u)),
  }));
}

/**
 * Degrees to turn the wheel clockwise so the pointer at the top ends on the winner. The same on every
 * phone: it stops off-centre by an amount that comes from the draw's own time.
 */
export function landingAngle(uids: string[], winner: string, seed: number): number {
  const slice = 360 / uids.length;
  const centre = (uids.indexOf(winner) + 0.5) * slice;
  const offCentre = (((seed % 61) + 61) % 61) / 60 - 0.5;
  return 360 * 6 - centre + offCentre * slice * 0.7;
}

/** Shorter than a name spin, since it comes round every day */
export const MISSION_SPIN_MS = 3_000;

/** Today's mission draw, or null when there was no choice, the host turned it off or the mission changed since. */
export function missionSpinOf(bundle: Pick<GameBundle, 'public' | 'config'>): WheelSpin | null {
  const { public: pub, config } = bundle;
  const spin = pub.history?.days?.[pub.day]?.spins?.mission;
  if (!spin || config.missionWheel === false) return null;
  return spin.winners[0] === pub.currentSquads?.[0]?.missionId ? spin : null;
}

/** Repeats a short list round the wheel so it still looks like one. Slices are `id#copy`. */
export function missionSlices(spin: WheelSpin): WheelSpin {
  const copies = Math.max(1, Math.ceil(6 / spin.uids.length));
  return {
    ...spin,
    uids: Array.from({ length: copies }, (_, i) => spin.uids.map((id) => `${id}#${i}`)).flat(),
    winners: [`${spin.winners[0]}#${spin.at % copies}`],
  };
}

const introKey = (gameId: string, day: number, missionId: string) => `alibi_mission_${gameId}_${day}_${missionId}`;
export function introSeen(gameId: string, day: number, missionId: string): boolean {
  try {
    return localStorage.getItem(introKey(gameId, day, missionId)) === '1';
  } catch {
    return false;
  }
}
export function markIntroSeen(gameId: string, day: number, missionId: string): void {
  try {
    localStorage.setItem(introKey(gameId, day, missionId), '1');
  } catch {
    // Private browsing: the explanation shows again after a reload
  }
}

export function spinOf(pub: PublicGameState, day: number, kind: SpinKind): WheelSpin | null {
  const spin = pub.history?.days?.[day]?.spins?.[kind];
  // A name the app doesn't know (a seat that moved mid-write) would leave a blank slice
  return spin && [...spin.uids, ...spin.winners].every((u) => pub.players?.[u]) ? spin : null;
}

/** The spins to show on the Today screen now, newest news first. */
export function todaysSpins(pub: PublicGameState): WheelSpin[] {
  const kinds: SpinKind[] =
    pub.phase === 'EVENING' || pub.phase === 'NIGHT' ? ['prize', 'leader'] : pub.phase === 'MIDDAY' ? ['hotspot', 'team'] : [];
  return kinds.map((k) => spinOf(pub, pub.day, k)).filter((s): s is WheelSpin => Boolean(s));
}

const seenKey = (gameId: string, spin: WheelSpin) => `alibi_wheel_${gameId}_${spin.kind}_${spin.at}`;
export function spinSeen(gameId: string, spin: WheelSpin): boolean {
  try {
    return localStorage.getItem(seenKey(gameId, spin)) === '1';
  } catch {
    return false;
  }
}
export function markSpinSeen(gameId: string, spin: WheelSpin): void {
  try {
    localStorage.setItem(seenKey(gameId, spin), '1');
  } catch {
    // Private browsing: the wheel just offers to spin again
  }
}
