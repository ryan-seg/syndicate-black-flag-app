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
}

export function computeServerScaling(playerCount: number): ScalingProfile {
  const n = Math.max(4, Math.min(30, playerCount));
  if (n <= 5) {
    return {
      bracketLabel: '4–5 Players',
      hiddenCount: 1,
      loyalSpecialists: 1,
      targetDays: 3,
      dailySquads: 1,
      nightMode: 'COMPROMISE',
      sabotageDelta: 30,
      sabotageCapPerDay: 2,
      eliminatedCollectiveVoteWeight: 0,
      passiveNightDanger: 5,
      day1Mercy: true,
    };
  }
  if (n <= 7) {
    return {
      bracketLabel: '6–7 Players',
      hiddenCount: n === 6 ? 1 : 2,
      loyalSpecialists: 2,
      targetDays: 4,
      dailySquads: n === 6 ? 1 : 2,
      nightMode: 'STANDARD',
      sabotageDelta: 25,
      sabotageCapPerDay: 2,
      eliminatedCollectiveVoteWeight: 1,
      passiveNightDanger: 5,
      day1Mercy: true,
    };
  }
  if (n <= 11) {
    return {
      bracketLabel: '8–11 Players',
      hiddenCount: 2,
      loyalSpecialists: 3,
      targetDays: 5,
      dailySquads: 2,
      nightMode: 'STANDARD',
      sabotageDelta: 20,
      sabotageCapPerDay: 2,
      eliminatedCollectiveVoteWeight: 1,
      passiveNightDanger: 5,
      day1Mercy: true,
    };
  }
  if (n <= 16) {
    return {
      bracketLabel: '12–16 Players',
      hiddenCount: 3,
      loyalSpecialists: 4,
      targetDays: n >= 15 ? 7 : 6,
      dailySquads: 3,
      nightMode: 'STANDARD',
      sabotageDelta: 15,
      sabotageCapPerDay: 2,
      eliminatedCollectiveVoteWeight: 1,
      passiveNightDanger: 5,
      day1Mercy: true,
    };
  }
  if (n <= 23) {
    return {
      bracketLabel: '17–23 Players',
      hiddenCount: 4,
      loyalSpecialists: 5,
      targetDays: n >= 20 ? 8 : 7,
      dailySquads: 4,
      nightMode: 'TWIN_HITS',
      sabotageDelta: 15,
      sabotageCapPerDay: 2,
      eliminatedCollectiveVoteWeight: 2,
      passiveNightDanger: 5,
      day1Mercy: true,
    };
  }
  return {
    bracketLabel: '24–30 Players',
    hiddenCount: n >= 28 ? 6 : 5,
    loyalSpecialists: 6,
    targetDays: n >= 28 ? 10 : 9,
    dailySquads: n >= 28 ? 6 : 5,
    nightMode: 'TWIN_HITS',
    sabotageDelta: 12,
    sabotageCapPerDay: 2,
    eliminatedCollectiveVoteWeight: 2,
    passiveNightDanger: 5,
    day1Mercy: true,
  };
}
