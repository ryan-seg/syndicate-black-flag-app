// Turning raw database values into the shapes the screens expect. Shared by live games
// (gameService) and the offline demo, so both hand the UI exactly the same bundle.
import type { GameBundle, GameConfig, NightChoice, PublicGameState } from '../types/game';

export function emptyMySubmissions(): GameBundle['mySubmissions'] {
  return {
    missionSubmitted: false,
    voteTargetUid: null,
    voteChangesCount: 0,
    nightSubmitted: false,
    gossipSubmitted: false,
    auctionBidAmount: 0,
    auctionPerk: null,
  };
}

export function normalizeConfig(rawCfg: Partial<GameConfig>): GameConfig {
  return {
    ...(rawCfg as GameConfig),
    customPrompts: Array.isArray(rawCfg.customPrompts) ? rawCfg.customPrompts : [],
    day0Prompts: Array.isArray(rawCfg.day0Prompts) ? rawCfg.day0Prompts : [],
    allowedMissionBuckets: Array.isArray(rawCfg.allowedMissionBuckets)
      ? rawCfg.allowedMissionBuckets
      : ['SOCIAL', 'PUZZLE', 'STRATEGY'],
  };
}

export function normalizePublicState(raw: Partial<PublicGameState>): PublicGameState {
  const rawDays = raw.history?.days ?? {};
  const normalizedDays: PublicGameState['history']['days'] = {};
  for (const [k, d] of Object.entries(rawDays)) {
    if (!d) continue;
    normalizedDays[k] = {
      ...d,
      squadResults: d.squadResults ?? {},
      voteRevealOrder: Array.isArray(d.voteRevealOrder)
        ? d.voteRevealOrder
        : d.voteRevealOrder && typeof d.voteRevealOrder === 'object'
        ? Object.values(d.voteRevealOrder)
        : [],
    };
  }
  return {
    ...(raw as PublicGameState),
    players: raw.players ?? {},
    currentSquads: Array.isArray(raw.currentSquads) ? raw.currentSquads : [],
    recentMissionIds: Array.isArray(raw.recentMissionIds) ? raw.recentMissionIds : [],
    manifestRoleIds: Array.isArray(raw.manifestRoleIds) ? raw.manifestRoleIds : [],
    history: { days: normalizedDays },
  };
}

/** This player's own submissions for one day, as the screens read them. */
export function mySubmissionsFor(daySubs: any, uid: string): GameBundle['mySubmissions'] {
  const mission = daySubs?.mission?.[uid] ?? null;
  const vote = daySubs?.vote?.[uid] ?? null;
  const night = (daySubs?.night?.[uid] ?? null) as NightChoice | null;
  const gossip = daySubs?.gossip?.[uid];
  return {
    ...emptyMySubmissions(),
    missionSubmitted: Boolean(mission),
    missionChoice: mission?.choice ?? null,
    missionSabotage: Boolean(mission?.sabotage),
    missionGrab: Boolean(mission?.grab),
    voteTargetUid: vote?.targetUid ?? null,
    voteChangesCount: vote?.changesCount ?? 0,
    nightSubmitted: Boolean(night),
    night: night ? { ...night, targetUid: night.targetUid ?? null } : null,
    gossipSubmitted: gossip !== undefined && gossip !== null,
    gossipText: typeof gossip === 'string' ? gossip : null,
  };
}
