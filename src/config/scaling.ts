import type { ScalingProfile } from '../types/game';

// Mirrors server/src/scaling.ts (the server's table decides real games; this copy drives the
// lobby preview and the offline demo). tests/scaling-parity.test.ts keeps them identical.
export const SCALING_BRACKETS: ScalingProfile[] = [
  {
    bracketLabel: '4–5 Players',
    minPlayers: 4,
    maxPlayers: 5,
    hiddenCount: 1,
    loyalSpecialists: 1,
    targetDays: 3,
    dailySquads: 2,
    nightMode: 'STANDARD',
    sabotageDelta: 25,
    sabotageCapPerDay: 2,
    eliminatedCollectiveVoteWeight: 1,
    passiveNightDanger: 5,
    day1Mercy: true,
    missedGoalDanger: 5, // 15 at 4–5 players
    safetyNetNote: 'Night 1 attacks only injure; from Night 2 an attack takes the player out. Two small squads so a sabotage narrows things down.',
  },
  {
    bracketLabel: '6–7 Players',
    minPlayers: 6,
    maxPlayers: 7,
    hiddenCount: 1, // 2 at 7 players
    loyalSpecialists: 2,
    targetDays: 4,
    dailySquads: 2,
    nightMode: 'COMPROMISE',
    sabotageDelta: 25, // 12 at 7 players
    sabotageCapPerDay: 2,
    eliminatedCollectiveVoteWeight: 1,
    passiveNightDanger: 5,
    day1Mercy: true,
    missedGoalDanger: 5,
    safetyNetNote: 'At 6 players, Hidden unlocks Night-1 Recruit/Flip; at 7 players, 2 Hidden + Day-1 mercy.',
  },
  {
    bracketLabel: '8–11 Players',
    minPlayers: 8,
    maxPlayers: 11,
    hiddenCount: 2,
    loyalSpecialists: 3,
    targetDays: 5,
    dailySquads: 2,
    nightMode: 'COMPROMISE', // STANDARD at 10–11 players
    sabotageDelta: 12, // 8 at 8, 14 at 10, 15 at 11 players
    sabotageCapPerDay: 2,
    eliminatedCollectiveVoteWeight: 1,
    passiveNightDanger: 5,
    day1Mercy: true,
    missedGoalDanger: 5,
    safetyNetNote: 'If 1 Hidden exits Day 1, unlock 1x Flip.',
  },
  {
    bracketLabel: '12–16 Players',
    minPlayers: 12,
    maxPlayers: 16,
    hiddenCount: 3,
    loyalSpecialists: 4,
    targetDays: 6, // 7 at 12 and 15–16 players
    dailySquads: 3,
    nightMode: 'STANDARD', // COMPROMISE at 12 players
    sabotageDelta: 6, // 10 at 14, 12 at 15–16 players
    sabotageCapPerDay: 2,
    eliminatedCollectiveVoteWeight: 1,
    passiveNightDanger: 5,
    day1Mercy: true,
    missedGoalDanger: 5,
    safetyNetNote: 'Optional Neutral Wildcard enabled.',
  },
  {
    bracketLabel: '17–23 Players',
    minPlayers: 17,
    maxPlayers: 23,
    hiddenCount: 3, // 4 at 20–23 players
    loyalSpecialists: 5,
    targetDays: 7, // 8 at 20–23 players
    dailySquads: 4,
    nightMode: 'STANDARD',
    sabotageDelta: 20, // 12 at 20–23 players
    sabotageCapPerDay: 2,
    eliminatedCollectiveVoteWeight: 2,
    passiveNightDanger: 5,
    day1Mercy: true,
    missedGoalDanger: 5,
    safetyNetNote: 'One night hit; eliminated players vote together with double weight.',
  },
  {
    bracketLabel: '24–30 Players',
    minPlayers: 24,
    maxPlayers: 30,
    hiddenCount: 4, // 5 at 28–30 players
    loyalSpecialists: 6,
    targetDays: 9, // 10 at 28–30 players
    dailySquads: 5, // 6 at 28–30 players
    nightMode: 'STANDARD',
    sabotageDelta: 16,
    sabotageCapPerDay: 2,
    eliminatedCollectiveVoteWeight: 2,
    passiveNightDanger: 5,
    day1Mercy: true,
    missedGoalDanger: 5,
    safetyNetNote: 'One night hit; Rotating Squad Leads.',
  },
];

export function computeScalingProfile(activePlayerCount: number): ScalingProfile {
  const n = Math.max(4, Math.min(30, activePlayerCount));
  const base =
    SCALING_BRACKETS.find((b) => n >= b.minPlayers && n <= b.maxPlayers) ?? SCALING_BRACKETS[2];

  const profile: ScalingProfile = { ...base };
  if (n <= 5) profile.missedGoalDanger = 15;
  if (n === 5) {
    profile.sabotageDelta = 35;
    profile.passiveNightDanger = 5;
  } else if (n === 8) {
    profile.sabotageDelta = 8;
  } else if (n === 7) {
    profile.hiddenCount = 2;
    profile.sabotageDelta = 12;
  } else if (n === 10) {
    profile.nightMode = 'STANDARD';
    profile.sabotageDelta = 14;
  } else if (n === 11) {
    profile.nightMode = 'STANDARD';
    profile.sabotageDelta = 15;
  } else if (n === 12) {
    profile.nightMode = 'COMPROMISE';
    profile.targetDays = 7;
    profile.sabotageDelta = 6;
    profile.passiveNightDanger = 0;
  } else if (n >= 14 && n <= 16) {
    profile.sabotageDelta = n >= 15 ? 12 : 10;
    if (n >= 15) profile.targetDays = 7;
  } else if (n >= 20 && n <= 23) {
    profile.hiddenCount = 4;
    profile.sabotageDelta = 12;
    profile.targetDays = 8;
  } else if (n >= 28) {
    profile.hiddenCount = 5;
    profile.dailySquads = 6;
    profile.targetDays = 10;
  }
  return profile;
}

export interface RecommendedLobbySettings {
  preset: 'casual' | 'standard' | 'hardcore';
  summary: string;
  progressiveUnlocks: boolean;
  specialistsEnabled: boolean;
  wildcardsEnabled: boolean;
  signatureMechanicEnabled: boolean;
  gossipEnabled: boolean;
  dyingDeclarationsEnabled: boolean;
  blindEliminations: boolean;
  firePitFinale: boolean;
}

export function getRecommendedSettings(playerCount: number): RecommendedLobbySettings {
  const n = Math.max(4, Math.min(30, playerCount));
  if (n <= 5) {
    return {
      preset: 'standard',
      summary:
        'Small group (4–5): Progressive ramp-up on, Gossip off (too easy to spot authors), Blind Eliminations off, Fire-Pit Finale on.',
      progressiveUnlocks: true,
      specialistsEnabled: true,
      wildcardsEnabled: true,
      signatureMechanicEnabled: true,
      gossipEnabled: false,
      dyingDeclarationsEnabled: true,
      blindEliminations: false,
      firePitFinale: true,
    };
  }
  if (n <= 11) {
    return {
      preset: 'standard',
      summary:
        'Sweet-spot group (6–11): Progressive ramp-up (Days 2–3 unlocks), Specialists, Wildcards, Signature Mechanic & Gossip on, roles revealed on exit.',
      progressiveUnlocks: true,
      specialistsEnabled: true,
      wildcardsEnabled: true,
      signatureMechanicEnabled: true,
      gossipEnabled: true,
      dyingDeclarationsEnabled: true,
      blindEliminations: false,
      firePitFinale: true,
    };
  }
  if (n <= 16) {
    return {
      preset: 'standard',
      summary:
        'Large group (12–16): Progressive ramp-up on with all extras active and 3 daily squads for deeper forensics.',
      progressiveUnlocks: true,
      specialistsEnabled: true,
      wildcardsEnabled: true,
      signatureMechanicEnabled: true,
      gossipEnabled: true,
      dyingDeclarationsEnabled: true,
      blindEliminations: false,
      firePitFinale: true,
    };
  }
  return {
    preset: 'hardcore',
    summary:
      'Mega group (17–30): Full features active from Day 1, Blind Eliminations on to keep late-game suspense high.',
    progressiveUnlocks: false,
    specialistsEnabled: true,
    wildcardsEnabled: true,
    signatureMechanicEnabled: true,
    gossipEnabled: true,
    dyingDeclarationsEnabled: true,
    blindEliminations: true,
    firePitFinale: true,
  };
}

export const getScalingProfile = computeScalingProfile;
