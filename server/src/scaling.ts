// Game size table (Milestone 1 overhaul).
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
  4: { slow: [40, 10], classic: [40, 10] },
  5: { slow: [45, 10], classic: [45, 10] },
  6: { slow: [30, 5], classic: [30, 5] },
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

  if (n <= 5) {
    const failDelta = n === 4 ? 40 : 45;
    return {
      bracketLabel: '4–5 Players',
      hiddenCount: 1,
      loyalSpecialists: 0,
      targetDays: 3,
      dailySquads: 1,
      baseSquads: 1,
      nightMode: 'paced',
      failDangerDelta: failDelta,
      sabotageDelta: failDelta,
      dailyMissionDangerCap: failDelta,
      sabotageCapPerDay: 1,
      eliminatedCollectiveVoteWeight: 0,
      passiveNightDanger: 10,
      tieVoteDangerDelta: 5,
      redAlertResetTo: 65,
      day1Mercy: true,
      missedGoalDanger: failDelta,
    };
  }

  if (n <= 7) {
    const failDelta = singleSquad ? 30 : 16;
    const squads = singleSquad ? 1 : 2;
    return {
      bracketLabel: '6–7 Players',
      hiddenCount: n === 6 ? 1 : 2,
      loyalSpecialists: n === 7 ? 2 : 0,
      targetDays: 4,
      dailySquads: squads,
      baseSquads: squads,
      nightMode: 'paced',
      failDangerDelta: failDelta,
      sabotageDelta: failDelta,
      dailyMissionDangerCap: 30,
      sabotageCapPerDay: 2,
      eliminatedCollectiveVoteWeight: 0,
      passiveNightDanger: 5,
      tieVoteDangerDelta: 5,
      redAlertResetTo: 65,
      day1Mercy: true,
      missedGoalDanger: failDelta,
    };
  }

  if (n <= 11) {
    return {
      bracketLabel: '8–11 Players',
      hiddenCount: 2,
      loyalSpecialists: 3,
      targetDays: 5,
      dailySquads: 2,
      baseSquads: 2,
      nightMode: n <= 9 ? 'paced' : 'standard',
      failDangerDelta: 12,
      sabotageDelta: 12,
      dailyMissionDangerCap: 24,
      sabotageCapPerDay: 2,
      eliminatedCollectiveVoteWeight: 0,
      passiveNightDanger: 5,
      tieVoteDangerDelta: 5,
      redAlertResetTo: 65,
      day1Mercy: true,
      missedGoalDanger: 12,
    };
  }

  if (n <= 16) {
    return {
      bracketLabel: '12–16 Players',
      hiddenCount: 3,
      loyalSpecialists: 3,
      targetDays: n <= 13 ? 6 : 7,
      dailySquads: 3,
      baseSquads: 3,
      nightMode: 'standard',
      failDangerDelta: 9,
      sabotageDelta: 9,
      dailyMissionDangerCap: 18,
      sabotageCapPerDay: 2,
      eliminatedCollectiveVoteWeight: 0,
      passiveNightDanger: 4,
      tieVoteDangerDelta: 5,
      redAlertResetTo: 65,
      day1Mercy: true,
      missedGoalDanger: 9,
    };
  }

  if (n <= 23) {
    return {
      bracketLabel: '17–23 Players',
      hiddenCount: n >= 20 ? 4 : 3,
      loyalSpecialists: 4,
      targetDays: n >= 20 ? 8 : 7,
      dailySquads: 4,
      baseSquads: 4,
      nightMode: n >= 20 ? 'escalating' : 'standard',
      failDangerDelta: 6,
      sabotageDelta: 6,
      dailyMissionDangerCap: 15,
      sabotageCapPerDay: 3,
      eliminatedCollectiveVoteWeight: 0,
      passiveNightDanger: 3,
      tieVoteDangerDelta: 5,
      redAlertResetTo: 70,
      day1Mercy: true,
      missedGoalDanger: 6,
    };
  }

  const highBand = n >= 27;
  return {
    bracketLabel: '24–30 Players',
    hiddenCount: n >= 28 ? 5 : 4,
    loyalSpecialists: 5,
    targetDays: highBand ? 10 : 9,
    dailySquads: highBand ? 6 : 5,
    baseSquads: highBand ? 6 : 5,
    nightMode: 'escalating',
    failDangerDelta: 4,
    sabotageDelta: 4,
    dailyMissionDangerCap: 12,
    sabotageCapPerDay: 3,
    eliminatedCollectiveVoteWeight: 0,
    passiveNightDanger: 2,
    tieVoteDangerDelta: 5,
    redAlertResetTo: 70,
    day1Mercy: true,
    missedGoalDanger: 4,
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
 * Night strike limit by nightMode, day, and livingHidden count:
 * - Day 1: 0 lethal kills, 1 Private Mark across all brackets.
 * - paced (4–9p): odd nights 1 Mark (never lethal), even nights 1 kill on any living player.
 * - private_mark (4–9p games dealt before rules v7): 1 mark/strike every night (2nd strike eliminates).
 * - standard (10–19p): 1 lethal kill/night from Day 2+.
 * - escalating (20–30p): 1 kill Days 2–4; 2 distinct kills Days 5+ only while livingHidden >= 3.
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
