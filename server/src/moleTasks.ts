// The shared prize pot. Pure helpers: the engine applies what they return.

/** Host options that are on unless switched off. */
export const optionOn = (config: any, key: 'prizePot'): boolean => config?.[key] !== false;

const alive = (p: any) => p?.status === 'ACTIVE' || p?.status === 'COMPROMISED';
const isMole = (s: any) => s?.faction === 'HIDDEN';

export function potDeltaForSquad(outcome: 'CLEAN' | 'SABOTAGED', thresholdMissed = false): number {
  if (outcome === 'SABOTAGED') return -50;
  return thresholdMissed ? 50 : 100;
}

/** Who shares the pot at the end: the winning side's survivors (or the whole side if none). */
export function splitPrizePot(
  total: number,
  winner: string,
  players: Record<string, any>,
  secrets: Record<string, any>
): { total: number; winner: string; winnerUids: string[]; share: number } {
  const side = Object.keys(players).filter((u) =>
    winner === 'HIDDEN' ? isMole(secrets[u]) : winner === 'LOYAL' ? secrets[u]?.faction === 'LOYAL' : false
  );
  const survivors = side.filter((u) => alive(players[u]));
  const winnerUids = survivors.length ? survivors : side;
  const share = winnerUids.length ? Math.floor(Math.max(0, total) / winnerUids.length) : 0;
  return { total: Math.max(0, total), winner, winnerUids, share };
}
