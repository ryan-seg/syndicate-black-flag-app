import type { ScalingProfile } from '../types/game';

export const SCALING_BRACKETS: ScalingProfile[] = [
  {
    bracketLabel: '4–5 Players',
    minPlayers: 4,
    maxPlayers: 5,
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
    safetyNetNote: 'No instant Night kills; 2 hits required to eliminate.',
  },
  {
    bracketLabel: '6–7 Players',
    minPlayers: 6,
    maxPlayers: 7,
    hiddenCount: 1, // dynamically 2 at 7 players
    loyalSpecialists: 2,
    targetDays: 4,
    dailySquads: 2,
    nightMode: 'STANDARD',
    sabotageDelta: 25,
    sabotageCapPerDay: 2,
    eliminatedCollectiveVoteWeight: 1,
    passiveNightDanger: 5,
    day1Mercy: true,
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
    nightMode: 'STANDARD',
    sabotageDelta: 20,
    sabotageCapPerDay: 2,
    eliminatedCollectiveVoteWeight: 1,
    passiveNightDanger: 5,
    day1Mercy: true,
    safetyNetNote: 'If 1 Hidden exits Day 1, unlock 1x Flip.',
  },
  {
    bracketLabel: '12–16 Players',
    minPlayers: 12,
    maxPlayers: 16,
    hiddenCount: 3,
    loyalSpecialists: 4,
    targetDays: 6,
    dailySquads: 3,
    nightMode: 'STANDARD',
    sabotageDelta: 15,
    sabotageCapPerDay: 2,
    eliminatedCollectiveVoteWeight: 1,
    passiveNightDanger: 5,
    day1Mercy: true,
    safetyNetNote: 'Optional Neutral Wildcard enabled.',
  },
  {
    bracketLabel: '17–23 Players',
    minPlayers: 17,
    maxPlayers: 23,
    hiddenCount: 4,
    loyalSpecialists: 5,
    targetDays: 7,
    dailySquads: 4,
    nightMode: 'TWIN_HITS',
    sabotageDelta: 15,
    sabotageCapPerDay: 2,
    eliminatedCollectiveVoteWeight: 2,
    passiveNightDanger: 5,
    day1Mercy: true,
    safetyNetNote: 'Twin hits early / Double Vote Days 2 & 4; cap at 1 hit once Hidden <= 2.',
  },
  {
    bracketLabel: '24–30 Players',
    minPlayers: 24,
    maxPlayers: 30,
    hiddenCount: 5,
    loyalSpecialists: 6,
    targetDays: 9,
    dailySquads: 5,
    nightMode: 'TWIN_HITS',
    sabotageDelta: 12,
    sabotageCapPerDay: 2,
    eliminatedCollectiveVoteWeight: 2,
    passiveNightDanger: 5,
    day1Mercy: true,
    safetyNetNote: 'Twin hits while Hidden >= 4; Rotating Squad Leads.',
  },
];

export function computeScalingProfile(activePlayerCount: number): ScalingProfile {
  const clamped = Math.max(4, Math.min(30, activePlayerCount));
  const base =
    SCALING_BRACKETS.find((b) => clamped >= b.minPlayers && clamped <= b.maxPlayers) ??
    SCALING_BRACKETS[2];

  const profile: ScalingProfile = { ...base };
  if (clamped === 6) {
    profile.hiddenCount = 1;
    profile.dailySquads = 1;
  } else if (clamped === 7) {
    profile.hiddenCount = 2;
    profile.dailySquads = 2;
  } else if (clamped >= 28) {
    profile.hiddenCount = 6;
    profile.dailySquads = 6;
    profile.targetDays = 10;
  } else if (clamped >= 15 && clamped <= 16) {
    profile.targetDays = 7;
  } else if (clamped >= 20 && clamped <= 23) {
    profile.targetDays = 8;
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
      'Mega group (17–30): Full features active from Day 1, Blind Eliminations on to keep late-game suspense high, Twin-Hit nights enabled.',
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
