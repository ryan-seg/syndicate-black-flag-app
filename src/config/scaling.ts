import type { ScalingProfile } from '../types/game';
import {
  computeActiveSquads,
  computeServerScaling,
  getNightKillLimit,
} from '../../server/src/scaling.ts';

export { computeActiveSquads, getNightKillLimit };

// Mirrors server/src/scaling.ts (the server's table decides real games; this copy drives the
// lobby preview and the local bot sandbox). tests/scaling-parity.test.ts keeps them identical.
export const SCALING_BRACKETS: ScalingProfile[] = [
  {
    ...computeServerScaling(5),
    minPlayers: 4,
    maxPlayers: 5,
    safetyNetNote: 'Squad of 3 with Watchtower. Paced nights: Night 1 marks, Night 2 kills.',
  },
  {
    ...computeServerScaling(6),
    minPlayers: 6,
    maxPlayers: 7,
    safetyNetNote: '6p defaults to 1 Squad + Watchtower (7p defaults to 2 squads of 3; host toggle overrides). Paced nights: odd nights mark, even nights kill.',
  },
  {
    ...computeServerScaling(8),
    minPlayers: 8,
    maxPlayers: 11,
    safetyNetNote: '2 squads of 4–5. Paced nights at 8–9p, Standard kills at 10–11p.',
  },
  {
    ...computeServerScaling(12),
    minPlayers: 12,
    maxPlayers: 16,
    safetyNetNote: '3 squads of 4–5. Night 1 Warning Mark, then 1 lethal kill per night.',
  },
  {
    ...computeServerScaling(17),
    minPlayers: 17,
    maxPlayers: 23,
    safetyNetNote: '4 squads of 4–5. Escalating nights at 20–23p (2 kills on Night 5+ with 3+ Hidden).',
  },
  {
    ...computeServerScaling(24),
    minPlayers: 24,
    maxPlayers: 30,
    safetyNetNote: '5–6 squads. Escalating nights (2 kills on Night 5+ while 3+ Hidden remain).',
  },
];

export function computeScalingProfile(
  activePlayerCount: number,
  opts?: { singleSquadWatchtower?: boolean }
): ScalingProfile {
  const n = Math.max(4, Math.min(30, activePlayerCount));
  const base =
    SCALING_BRACKETS.find((b) => n >= b.minPlayers && n <= b.maxPlayers) ?? SCALING_BRACKETS[2];
  const srv = computeServerScaling(n, opts);
  return {
    ...base,
    ...srv,
  };
}

export const getScalingProfile = computeScalingProfile;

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
}

export function getRecommendedSettings(playerCount: number): RecommendedLobbySettings {
  const n = Math.max(4, Math.min(30, playerCount));
  if (n <= 6) {
    return {
      preset: 'casual',
      summary: 'Classic preset recommended for small groups (4–6 players).',
      progressiveUnlocks: false,
      specialistsEnabled: false,
      wildcardsEnabled: false,
      signatureMechanicEnabled: false,
      gossipEnabled: false,
      dyingDeclarationsEnabled: true,
      blindEliminations: false,
    };
  }
  if (n <= 11) {
    return {
      preset: 'standard',
      summary: 'Classic or Tactical preset recommended for 7–11 players.',
      progressiveUnlocks: false,
      specialistsEnabled: true,
      wildcardsEnabled: false,
      signatureMechanicEnabled: false,
      gossipEnabled: false,
      dyingDeclarationsEnabled: true,
      blindEliminations: false,
    };
  }
  return {
    preset: 'standard',
    summary: 'Tactical or Cutthroat preset recommended for large groups (12+ players).',
    progressiveUnlocks: false,
    specialistsEnabled: true,
    wildcardsEnabled: true,
    signatureMechanicEnabled: true,
    gossipEnabled: false,
    dyingDeclarationsEnabled: true,
    blindEliminations: true,
  };
}
