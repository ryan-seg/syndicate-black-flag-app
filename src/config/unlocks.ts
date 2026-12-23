import type { GameConfig, PublicGameState } from '../types/game';

export interface ActiveFeatureFlags {
  specialists: boolean;
  wildcards: boolean;
  signatureMechanic: boolean;
  gossip: boolean;
  dyingDeclarations: boolean;
  newlyUnlockedToday: string[];
}

/** A lobby has no rules version yet: it will be dealt under the newest. */
const NEWEST = 99;
/** Dealt under rules v8 or later: public Shortlist, limited Bullets, Danger that reloads. */
export const isV8 = (config: GameConfig): boolean => (config.rulesVersion ?? NEWEST) >= 8;
/** Dealt under rules v10 or later. */
export const isV10 = (config: GameConfig): boolean => (config.rulesVersion ?? NEWEST) >= 10;
/** Dealt under rules v11 or later. */
export const isV11 = (config: GameConfig): boolean => (config.rulesVersion ?? NEWEST) >= 11;
/** Games of 4-7 dealt under rules v11 have no Danger meter. */
export const hasDangerMeter = (config: GameConfig): boolean => config.scaling?.dangerMeter !== false;

/** Rules v11: voted out this evening, so nothing opens for them until the morning news. */
export const awaitingSideReveal = (config: GameConfig, pub: PublicGameState, uid: string): boolean => {
  const p = pub.players?.[uid];
  return (
    isV11(config) &&
    (pub.phase === 'NIGHT' || pub.phase === 'REVEAL') &&
    p?.status === 'ELIMINATED' &&
    p.eliminatedBy === 'vote' &&
    p.eliminatedDay === pub.day
  );
};

export function getActiveFeatures(config: GameConfig, day: number): ActiveFeatureFlags {
  const prog = config.progressiveUnlocks ?? true;
  const specEnabled = config.specialistsEnabled ?? (config.preset !== 'casual');
  const wildEnabled = config.wildcardsEnabled ?? (config.preset !== 'casual');
  const sigEnabled = config.signatureMechanicEnabled ?? (config.preset !== 'casual');
  const gossipEnabled = config.gossipEnabled ?? (config.preset !== 'casual');
  const dyingEnabled = config.dyingDeclarationsEnabled ?? true;

  // Must match getServerActiveFeatures in server/src/engine.ts. Games dealt before rules v2
  // keep the old schedule so a game in progress doesn't change under its players.
  const targetDays = config.scaling?.targetDays ?? 5;
  const v2 = (config.rulesVersion ?? 1) >= 2;
  const tier2Day = v2 && targetDays <= 4 ? 1 : 2;
  const tier3Day = targetDays <= (v2 ? 5 : 3) ? 2 : 3;

  const specialists = specEnabled && (!prog || day >= tier2Day);
  const wildcards = wildEnabled && (!prog || day >= 2);
  const signatureMechanic = sigEnabled && (!prog || day >= tier3Day);
  const gossip = gossipEnabled && (!prog || day >= tier3Day);
  const dyingDeclarations = dyingEnabled && (!prog || day >= tier2Day);

  const newlyUnlockedToday: string[] = [];
  if (prog && day === tier2Day && specEnabled) newlyUnlockedToday.push('Specialist Powers');
  if (prog && day === 2 && wildEnabled) newlyUnlockedToday.push('Daily Wildcards');
  if (prog && day === tier3Day) {
    if (sigEnabled) {
      newlyUnlockedToday.push(
        config.theme === 'mafia'
          ? 'The Envelope'
          : config.theme === 'pirates'
          ? 'The Helm'
          : 'The Armoury'
      );
    }
    if (gossipEnabled) {
      newlyUnlockedToday.push(
        config.theme === 'mafia'
          ? 'Street Whispers'
          : config.theme === 'pirates'
          ? 'Tavern Rumours'
          : 'Castle Whispers'
      );
    }
  }

  return {
    specialists,
    wildcards,
    signatureMechanic,
    gossip,
    dyingDeclarations,
    newlyUnlockedToday,
  };
}
