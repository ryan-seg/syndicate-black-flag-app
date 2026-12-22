// Game size table — calibrated Rules v8.1 (4–30 players).
// Uses Starting Bullets + Danger Reload as the fractional balance dial between integer Traitor counts.
// The app has a mirror in src/config/scaling.ts for the lobby preview & local bot sandbox;
// tests/scaling-parity.test.ts keeps the two in exact step.

export type NightMode =
  | 'paced'
  | 'private_mark'
  | 'standard'
  | 'escalating'
  | 'COMPROMISE'
  | 'STANDARD'
  | 'TWIN_HITS';

export interface ScalingProfile {
  bracketLabel: string;
  hiddenCount: number;
  loyalSpecialists: number;
  targetDays: number;
  dailySquads: number;
  baseSquads: number;
  nightMode: NightMode;
  startingBullets: number;
  maxBulletsPerNight: number;
  doubleBulletFromNight: number;
  failDangerDelta: number;
  /** Legacy alias kept in sync with failDangerDelta */
  sabotageDelta: number;
  dailyMissionDangerCap: number;
  sabotageCapPerDay: number;
  /** Always 0: ghost votes are removed globally */
  eliminatedCollectiveVoteWeight: number;
  passiveNightDanger: number;
  tieVoteDangerDelta: number;
  redAlertResetTo: number;
  day1Mercy: boolean;
  /** Legacy alias kept in sync with failDangerDelta */
  missedGoalDanger: number;
}

/** Legacy export kept for backwards compatibility with older tests/switches */
export const SMALL_DANGER: Record<number, { slow: [number, number]; classic: [number, number] }> = {
  4: { slow: [40, 15], classic: [40, 15] },
  5: { slow: [35, 10], classic: [35, 10] },
  6: { slow: [35, 10], classic: [35, 10] },
};

export function computeServerScaling(
  playerCount: number,
  opts?: { singleSquadWatchtower?: boolean }
): ScalingProfile {
  const n = Math.max(4, Math.min(30, playerCount));
  // 6p defaults to 1-Squad Watchtower unless explicitly overridden to false; 7p defaults to 2 squads unless true.
  const singleSquad =
    n === 6
      ? opts?.singleSquadWatchtower !== false
      : Boolean(opts?.singleSquadWatchtower);

  const base = {
    eliminatedCollectiveVoteWeight: 0,
    tieVoteDangerDelta: 5,
    redAlertResetTo: 40,
    day1Mercy: true,
    maxBulletsPerNight: 1,
    doubleBulletFromNight: 4,
  };

  if (n <= 5) {
    const isFour = n === 4;
    const failDelta = isFour ? 40 : 35;
    return {
      ...base,
      bracketLabel: '4–5 Players',
      hiddenCount: 1,
      loyalSpecialists: 0,
      targetDays: isFour ? 3 : 4,
      dailySquads: 1,
      baseSquads: 1,
      nightMode: 'paced',
      startingBullets: isFour ? 0 : 1,
      failDangerDelta: failDelta,
      sabotageDelta: failDelta,
      dailyMissionDangerCap: failDelta,
      sabotageCapPerDay: 1,
      passiveNightDanger: isFour ? 15 : 10,
      missedGoalDanger: failDelta,
    };
  }

  if (n <= 7) {
    const isSix = n === 6;
    const squads = singleSquad ? 1 : 2;
    const failDelta = singleSquad ? 35 : 18;
    const cap = singleSquad ? 35 : isSix ? 35 : 32;
    return {
      ...base,
      bracketLabel: '6–7 Players',
      hiddenCount: isSix ? 1 : 2,
      loyalSpecialists: isSix ? 0 : 2,
      targetDays: isSix ? 4 : 5,
      dailySquads: squads,
      baseSquads: squads,
      nightMode: 'paced',
      startingBullets: isSix ? 2 : 0,
      failDangerDelta: failDelta,
      sabotageDelta: failDelta,
      dailyMissionDangerCap: cap,
      sabotageCapPerDay: 2,
      passiveNightDanger: 10,
      missedGoalDanger: failDelta,
    };
  }

  if (n <= 11) {
    const failDelta = n <= 9 ? 15 : n === 10 ? 14 : 12;
    const cap = n <= 9 ? 30 : n === 10 ? 28 : 24;
    const night = n <= 9 ? 8 : n === 10 ? 7 : 6;
    const squads = n === 11 ? 3 : 2;
    const startingBullets = n <= 9 ? 1 : n === 10 ? 2 : 3;
    return {
      ...base,
      bracketLabel: '8–11 Players',
      hiddenCount: 2,
      loyalSpecialists: 3,
      targetDays: 5,
      dailySquads: squads,
      baseSquads: squads,
      nightMode: n <= 9 ? 'paced' : 'standard',
      startingBullets,
      failDangerDelta: failDelta,
      sabotageDelta: failDelta,
      dailyMissionDangerCap: cap,
      sabotageCapPerDay: 2,
      passiveNightDanger: night,
      missedGoalDanger: failDelta,
    };
  }

  if (n <= 18) {
    const startingBullets = n === 12 ? 1 : n === 13 ? 2 : n <= 16 ? 3 : 4;
    const failDelta = n === 12 ? 12 : n === 13 ? 11 : n <= 16 ? 10 : 9;
    const cap = n === 12 ? 24 : n === 13 ? 22 : 20;
    const night = n <= 16 ? 6 : 5;
    const squads = n <= 16 ? 3 : 4;
    return {
      ...base,
      bracketLabel: '12–18 Players',
      hiddenCount: 3,
      loyalSpecialists: n >= 17 ? 4 : 3,
      targetDays: 6,
      dailySquads: squads,
      baseSquads: squads,
      nightMode: 'standard',
      startingBullets,
      failDangerDelta: failDelta,
      sabotageDelta: failDelta,
      dailyMissionDangerCap: cap,
      sabotageCapPerDay: 2,
      passiveNightDanger: night,
      missedGoalDanger: failDelta,
    };
  }

  if (n <= 23) {
    const startingBullets = n <= 21 ? 4 : 5;
    return {
      ...base,
      bracketLabel: '19–23 Players',
      hiddenCount: 4,
      loyalSpecialists: 4,
      targetDays: 8,
      dailySquads: 4,
      baseSquads: 4,
      nightMode: 'escalating',
      startingBullets,
      maxBulletsPerNight: 2,
      doubleBulletFromNight: 4,
      failDangerDelta: 7,
      sabotageDelta: 7,
      dailyMissionDangerCap: 18,
      sabotageCapPerDay: 3,
      passiveNightDanger: 5,
      missedGoalDanger: 7,
    };
  }

  const isFiveHidden = n >= 27;
  const startingBullets = n <= 26 ? 6 : n === 27 ? 5 : n <= 29 ? 6 : 7;
  return {
    ...base,
    bracketLabel: '24–30 Players',
    hiddenCount: isFiveHidden ? 5 : 4,
    loyalSpecialists: 5,
    targetDays: isFiveHidden ? 9 : 8,
    dailySquads: isFiveHidden ? 6 : 5,
    baseSquads: isFiveHidden ? 6 : 5,
    nightMode: 'escalating',
    startingBullets,
    maxBulletsPerNight: 2,
    doubleBulletFromNight: 4,
    failDangerDelta: isFiveHidden ? 5 : 6,
    sabotageDelta: isFiveHidden ? 5 : 6,
    dailyMissionDangerCap: 18,
    sabotageCapPerDay: 3,
    passiveNightDanger: 4,
    missedGoalDanger: isFiveHidden ? 5 : 6,
  };
}

/**
 * Dynamic squad floor: prevents 2-player squads as players are eliminated.
 * Keeps failDangerDelta constant when activeSquads shrinks late in the game.
 */
export function computeActiveSquads(
  baseSquads: number,
  livingPlayers: number,
  singleSquadWatchtower = false
): number {
  if (singleSquadWatchtower && livingPlayers <= 7) return 1;
  return Math.max(1, Math.min(baseSquads, Math.floor(livingPlayers / 3)));
}

/**
 * Legacy v7 night strike limit kept for pre-v8 games.
 * Rules v8+ uses shortlist.ts (maxShotsTonightFor + Bullet economy + Danger Reload).
 */
export function getNightKillLimit(
  nightMode: string | undefined,
  day: number,
  livingHidden: number
): { kills: number; marks: number } {
  if (day <= 1) return { kills: 0, marks: 1 };
  if (nightMode === 'paced') return day % 2 === 1 ? { kills: 0, marks: 1 } : { kills: 1, marks: 0 };
  if (nightMode === 'private_mark' || nightMode === 'COMPROMISE') {
    return { kills: 0, marks: 1 };
  }
  if (nightMode === 'escalating') {
    if (day >= 5 && livingHidden >= 3) return { kills: 2, marks: 0 };
    return { kills: 1, marks: 0 };
  }
  return { kills: 1, marks: 0 };
}
