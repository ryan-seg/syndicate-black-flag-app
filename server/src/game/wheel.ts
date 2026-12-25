// The name wheel (`config.scaling.nameWheel`): public draws every phone replays as a spinning wheel.
// The server has already picked; a spin only records who was on the wheel and who it landed on.
// Only draws that are public and ignore sides may use it. Secret rewards never do: who was on the
// wheel would show who earned one.
export type SpinKind = 'leader' | 'team' | 'prize' | 'finale' | 'hotspot' | 'mission';

export interface WheelSpin {
  kind: SpinKind;
  /** Everyone on the wheel. For 'mission', mission ids instead of players. */
  uids: string[];
  /** Who it landed on, in order. Each one leaves the wheel before the next spin. */
  winners: string[];
  at: number;
}

export function nameWheelOn(config: any): boolean {
  return Boolean(config?.scaling?.nameWheel);
}

/** A record of the draw, or null when there was nothing to draw (everyone on the wheel won). */
export function wheelSpin(kind: SpinKind, uids: string[], winners: string[], at: number): WheelSpin | null {
  if (winners.length === 0 || uids.length <= winners.length) return null;
  // Alphabetical by uid, so the order around the wheel says nothing
  return { kind, uids: [...uids].sort(), winners: [...winners], at };
}

export function spinPath(day: number, kind: SpinKind): string {
  return `public/history/days/${day}/spins/${kind}`;
}
