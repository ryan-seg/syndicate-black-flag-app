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
    safetyNetNote: 'Squad of 3 with Watchtower, 3-day pace. Night 1 sets the Shortlist; from N2 a first hit silences and a second takes out.',
  },
  {
    ...computeServerScaling(6),
    minPlayers: 6,
    maxPlayers: 7,
    safetyNetNote: '4–5 day pace. 2 squads of 3 (1 Observer at 7p), or 1 squad + Watchtower if the host picks it. Shortlist N1, Bullets N2+.',
  },
  {
    ...computeServerScaling(8),
    minPlayers: 8,
    maxPlayers: 11,
    safetyNetNote: '2 squads, 5-day pace. Starting Bullets scale 2–3; Danger 100% reloads +1 Shield-Piercing Bullet and resets to 40%.',
  },
  {
    ...computeServerScaling(12),
    minPlayers: 12,
    maxPlayers: 18,
    safetyNetNote: '3–4 squads, 6-day pace. Starting Bullets scale 3–5 with Danger Reload at 100%.',
  },
  {
    ...computeServerScaling(19),
    minPlayers: 19,
    maxPlayers: 23,
    safetyNetNote: '4 squads, 7-day pace. Up to 2 Bullets/night from Night 3+.',
  },
  {
    ...computeServerScaling(24),
    minPlayers: 24,
    maxPlayers: 30,
    safetyNetNote: '5–6 squads, 8-day pace. Up to 2 Bullets/night from Night 3+.',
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
      specialistsEnabled: false,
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
    specialistsEnabled: false,
    wildcardsEnabled: true,
    signatureMechanicEnabled: true,
    gossipEnabled: false,
    dyingDeclarationsEnabled: true,
    blindEliminations: true,
  };
}
