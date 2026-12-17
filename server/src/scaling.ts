// Game size table. The app has a copy in src/config/scaling.ts for the lobby preview; a test
// (tests/scaling-parity.test.ts) keeps the two in step.
//
// Balance notes (from simulated games through the real engine):
// - Sabotage danger is sized so the Danger Meter fills at about the planned game length, not
//   by day 3 whatever the Loyal do. That keeps votes and missions deciding the game.
// - Every size has at least 2 squads, so a sabotaged mission says something about who did it.
// - One night kill at every size: two kills a night let the Hidden reach parity before the
//   Loyal could act in big games. Hidden counts were lowered where one extra Hidden tipped
//   the game (17–19 and 24–27 players); a bigger sabotage swing makes up the difference.
// - Re-tuned 4–12 so a typical table (Allies right about 45% of the time) wins about half
//   the time at every size: 5, 8, 10, 11 got new sabotage swings, 12 got a third Hidden
//   with compromise nights. Games keep the table they were dealt with.
// - Sabotage danger varies with the Hidden share of each size (bigger share, smaller swing).
//   A lone Hidden (4–6 players) gets a big swing: without it, surviving the votes wasn't
//   enough to win and the Hidden won only 5–20% of games.
// - Dec 2026 re-tune (recommended new-game settings, bots that solve 85% of missions):
//   6–9 players reached parity by day 3, so night hits there injure first (a second hit, or a
//   clean mission heals); 10–11 and 15–30 got new sabotage swings; and an honest missed goal
//   adds 5 (not 15) from 6 players, so the meter reflects the Hidden more than puzzle skill.
export interface ScalingProfile {
  bracketLabel: string;
  hiddenCount: number;
  loyalSpecialists: number;
  targetDays: number;
  dailySquads: number;
  nightMode: 'COMPROMISE' | 'STANDARD' | 'TWIN_HITS';
  sabotageDelta: number;
  sabotageCapPerDay: number;
  eliminatedCollectiveVoteWeight: number;
  passiveNightDanger: number;
  day1Mercy: boolean;
  /** Danger added when a team honestly misses its mission goal (Mission stakes). */
  missedGoalDanger: number;
}

/**
 * 4–6 players: sabotage swing and nightly danger. "slow" (current) lets votes and night attacks
 * decide more games than the Danger Meter, at about the same balance; "classic" is the earlier
 * table, kept so a host can switch a running game either way.
 */
export const SMALL_DANGER: Record<number, { slow: [number, number]; classic: [number, number] }> = {
  4: { slow: [25, 5], classic: [35, 5] },
  5: { slow: [35, 5], classic: [40, 10] },
  6: { slow: [25, 5], classic: [30, 5] },
};

export function computeServerScaling(playerCount: number): ScalingProfile {
  const n = Math.max(4, Math.min(30, playerCount));
  if (n <= 5) {
    return {
      bracketLabel: '4–5 Players',
      hiddenCount: 1,
      loyalSpecialists: 1,
      targetDays: 3,
      dailySquads: 2,
      // Night 1 only marks (day1Mercy); from night 2 a hit takes the player out, so the lone
      // Hidden has a real threat. (Before: every night only marked, which rarely mattered.)
      nightMode: 'STANDARD',
      // 5 players: four voters catch a lone Hidden more often, so a bigger swing evens it out
      sabotageDelta: SMALL_DANGER[n].slow[0],
      sabotageCapPerDay: 2,
      // Eliminated players still get a say at the smallest tables
      eliminatedCollectiveVoteWeight: 1,
      passiveNightDanger: SMALL_DANGER[n].slow[1],
      day1Mercy: true,
      missedGoalDanger: 15,
    };
  }
  if (n <= 7) {
    return {
      bracketLabel: '6–7 Players',
      hiddenCount: n === 6 ? 1 : 2,
      loyalSpecialists: 2,
      targetDays: 4,
      dailySquads: 2,
      // Hits injure first: with a kill every night the Hidden reached parity by day 3
      nightMode: 'COMPROMISE',
      sabotageDelta: n === 6 ? SMALL_DANGER[6].slow[0] : 12,
      sabotageCapPerDay: 2,
      eliminatedCollectiveVoteWeight: 1,
      passiveNightDanger: 5,
      day1Mercy: true,
      missedGoalDanger: 5,
    };
  }
  if (n <= 11) {
    return {
      bracketLabel: '8–11 Players',
      hiddenCount: 2,
      loyalSpecialists: 3,
      targetDays: 5,
      dailySquads: 2,
      nightMode: n <= 9 ? 'COMPROMISE' : 'STANDARD',
      sabotageDelta: n === 11 ? 15 : n === 10 ? 14 : n === 8 ? 8 : 12,
      sabotageCapPerDay: 2,
      eliminatedCollectiveVoteWeight: 1,
      passiveNightDanger: 5,
      day1Mercy: true,
      missedGoalDanger: 5,
    };
  }
  if (n <= 16) {
    return {
      bracketLabel: '12–16 Players',
      hiddenCount: 3,
      loyalSpecialists: 4,
      targetDays: n >= 15 || n === 12 ? 7 : 6,
      dailySquads: 3,
      // 12 players: two Hidden get caught by day 2, three reach parity too fast with a kill every
      // night. Three Hidden whose first hit only compromises, over 7 days, keeps it even and long.
      nightMode: n === 12 ? 'COMPROMISE' : 'STANDARD',
      sabotageDelta: n >= 15 ? 12 : n === 14 ? 10 : 6,
      sabotageCapPerDay: 2,
      eliminatedCollectiveVoteWeight: 1,
      passiveNightDanger: n === 12 ? 0 : 5,
      day1Mercy: true,
      missedGoalDanger: 5,
    };
  }
  if (n <= 23) {
    return {
      bracketLabel: '17–23 Players',
      hiddenCount: n >= 20 ? 4 : 3,
      loyalSpecialists: 5,
      targetDays: n >= 20 ? 8 : 7,
      dailySquads: 4,
      nightMode: 'STANDARD',
      sabotageDelta: n >= 20 ? 12 : 20,
      sabotageCapPerDay: 2,
      eliminatedCollectiveVoteWeight: 2,
      passiveNightDanger: 5,
      day1Mercy: true,
      missedGoalDanger: 5,
    };
  }
  return {
    bracketLabel: '24–30 Players',
    hiddenCount: n >= 28 ? 5 : 4,
    loyalSpecialists: 6,
    targetDays: n >= 28 ? 10 : 9,
    dailySquads: n >= 28 ? 6 : 5,
    nightMode: 'STANDARD',
    sabotageDelta: 16,
    sabotageCapPerDay: 2,
    eliminatedCollectiveVoteWeight: 2,
    passiveNightDanger: 5,
    day1Mercy: true,
    missedGoalDanger: 5,
  };
}
