// Game size table — calibrated for Rules v10 (4–30 players).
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
  /** Rules v10: how many more people than living Traitors the Final Dossier may arrest */
  dossierSpareArrests?: number;
  /** Rules v10, 4-11 players: a first normal hit silences (no vote next evening); a second takes out */
  silencing?: boolean;
  /** This game can be given the Split Clues mission (stamped at the deal) */
  splitClues?: boolean;
  /** Short Straw needs one point per player, and The Courier can be sunk by any Traitor (stamped at the deal) */
  retunedMissions?: boolean;
  /** The finale is one vote for all sizes (stamped at the deal; game/finalVote.ts) */
  oneVoteFinale?: boolean;
  /** Public draws are shown as a spinning wheel, and Split Clues pays a Mystery Prize (stamped at the deal; game/wheel.ts) */
  nameWheel?: boolean;
  /** This game can be given The Chest (stamped at the deal; game/chest.ts) */
  chest?: boolean;
  /** The day The Chest is certain to be played, drawn at the deal for a third of 4-7 player games */
  chestDay?: number;
  /** This game can be given Hot Spot (stamped at the deal; game/hotSpot.ts), and the day it is certain to be played */
  hotSpot?: boolean;
  hotSpotDay?: number;
  /** Optional Day 3 open whole-group variety/media/sketch slot in 4–7p games */
  varietyDay?: number;
  /** Day 1 is mission, vote and night only (stamped at the deal; `dayOneLean` in game/rulesV11.ts) */
  gentleStart?: boolean;
  /** Very limited free daily meetings plus Meeting Pass perks earned from passed missions */
  earnedMeetings?: boolean;
}

/**
 * Rules v11, one row per size: [starting Bullets, Danger per clear failure, daily cap, Danger per
 * night, planned days]. Tuned with scripts/simulate-balance.ts; near misses add half, and clean days
 * skip the night rise. Planned days rise steadily with the group, from 3 at 4–5 players to 8 at 24–30;
 * the finale is the morning after the last one. 4–7 players have no Danger meter: a failed mission lengthens the Shortlist.
 */
const V11_SIZES: Record<number, [number, number, number, number, number]> = {
  4: [1, 0, 0, 0, 3],
  5: [2, 0, 0, 0, 3],
  6: [3, 0, 0, 0, 4],
  7: [1, 0, 0, 0, 5],
  8: [2, 28, 48, 15, 5],
  9: [2, 28, 48, 15, 5],
  10: [3, 26, 46, 15, 5],
  11: [3, 26, 46, 15, 5],
  12: [3, 20, 38, 13, 6],
  13: [3, 22, 40, 14, 6],
  14: [4, 20, 38, 13, 6],
  15: [4, 20, 38, 13, 6],
  16: [3, 20, 38, 13, 6],
  17: [5, 18, 36, 13, 6],
  18: [5, 18, 36, 13, 6],
  19: [4, 12, 34, 9, 7],
  20: [4, 12, 34, 9, 7],
  21: [4, 12, 34, 9, 7],
  22: [4, 12, 34, 9, 7],
  23: [4, 12, 34, 9, 7],
  24: [6, 13, 34, 10, 8],
  25: [6, 13, 34, 10, 8],
  26: [6, 13, 34, 10, 8],
  27: [6, 13, 34, 10, 8],
  28: [6, 12, 34, 10, 8],
  29: [6, 12, 34, 10, 8],
  30: [6, 12, 34, 10, 8],
};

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
  // 6–7p play 2 squads of 3 (plus 1 Observer at 7) unless the host picks 1 squad + Watchtower.
  const singleSquad = Boolean(opts?.singleSquadWatchtower);

  const base = {
    eliminatedCollectiveVoteWeight: 0,
    redAlertResetTo: 40,
    day1Mercy: true,
    maxBulletsPerNight: 1,
    doubleBulletFromNight: n >= 19 ? 3 : 4,
    /** Rules v10: nobody starts with a Specialist power */
    loyalSpecialists: 0,
    /** Finale: how many go beyond the number of Traitors left (game/finalVote.ts) */
    dossierSpareArrests: n < 12 ? 0 : 2,
    silencing: n <= 11,
    splitClues: true,
    retunedMissions: true,
    oneVoteFinale: true,
    nameWheel: true,
    chest: true,
    hotSpot: true,
    gentleStart: true,
    earnedMeetings: true,
  };

  const [startingBullets, failDangerDelta, dailyMissionDangerCap, passiveNightDanger, targetDays] = V11_SIZES[n];
  const dangerMeter = n > 7;
  const danger = {
    startingBullets,
    failDangerDelta,
    dailyMissionDangerCap,
    passiveNightDanger,
    targetDays,
    tieVoteDangerDelta: dangerMeter ? 5 : 0,
    dangerMeter,
    failShortlistExtra: dangerMeter ? 0 : 1,
  };
  const aliases = { sabotageDelta: danger.failDangerDelta, missedGoalDanger: danger.failDangerDelta };

  if (n <= 5) {
    return {
      ...base,
      bracketLabel: '4–5 Players',
      hiddenCount: 1,
      dailySquads: 1,
      baseSquads: 1,
      nightMode: 'paced',
      sabotageCapPerDay: 1,
      ...danger,
      ...aliases,
    };
  }

  if (n <= 7) {
    const squads = singleSquad ? 1 : 2;
    return {
      ...base,
      bracketLabel: '6–7 Players',
      hiddenCount: n === 6 ? 1 : 2,
      dailySquads: squads,
      baseSquads: squads,
      nightMode: 'paced',
      sabotageCapPerDay: 2,
      ...danger,
      ...aliases,
    };
  }

  if (n <= 11) {
    return {
      ...base,
      bracketLabel: '8–11 Players',
      hiddenCount: 2,
      dailySquads: 2,
      baseSquads: 2,
      nightMode: n <= 9 ? 'paced' : 'standard',
      sabotageCapPerDay: 2,
      ...danger,
      ...aliases,
    };
  }

  if (n <= 18) {
    const squads = n <= 16 ? 3 : 4;
    return {
      ...base,
      maxBulletsPerNight: n >= 17 ? 2 : 1,
      bracketLabel: '12–18 Players',
      hiddenCount: 3,
      dailySquads: squads,
      baseSquads: squads,
      nightMode: 'standard',
      sabotageCapPerDay: 2,
      ...danger,
      ...aliases,
    };
  }

  const large = { nightMode: 'escalating' as const, maxBulletsPerNight: 2, sabotageCapPerDay: 3 };
  if (n <= 23) {
    return {
      ...base,
      ...large,
      bracketLabel: '19–23 Players',
      hiddenCount: 4,
      dailySquads: 4,
      baseSquads: 4,
      ...danger,
      ...aliases,
    };
  }

  const sixSquads = n >= 27;
  return {
    ...base,
    ...large,
    bracketLabel: '24–30 Players',
    hiddenCount: 4,
    dailySquads: sixSquads ? 6 : 5,
    baseSquads: sixSquads ? 6 : 5,
    ...danger,
    ...aliases,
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
