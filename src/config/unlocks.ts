import type { GameConfig } from '../types/game';

export interface ActiveFeatureFlags {
  specialists: boolean;
  wildcards: boolean;
  signatureMechanic: boolean;
  gossip: boolean;
  dyingDeclarations: boolean;
  newlyUnlockedToday: string[];
}

export function getActiveFeatures(config: GameConfig, day: number): ActiveFeatureFlags {
  const prog = config.progressiveUnlocks ?? true;
  const specEnabled = config.specialistsEnabled ?? true;
  const wildEnabled = config.wildcardsEnabled ?? (config.preset !== 'casual');
  const sigEnabled = config.signatureMechanicEnabled ?? (config.preset !== 'casual');
  const gossipEnabled = config.gossipEnabled ?? false;
  const dyingEnabled = config.dyingDeclarationsEnabled ?? true;

  // In short 3-day games (4-5 players), accelerate Day-3 unlocks to Day 2 so players can actually use them
  const isShortGame = (config.scaling?.targetDays ?? 5) <= 3;
  const tier2Day = 2;
  const tier3Day = isShortGame ? 2 : 3;

  const specialists = specEnabled && (!prog || day >= tier2Day);
  const wildcards = wildEnabled && (!prog || day >= tier2Day);
  const signatureMechanic = sigEnabled && (!prog || day >= tier3Day);
  const gossip = gossipEnabled && (!prog || day >= tier3Day);
  const dyingDeclarations = dyingEnabled && (!prog || day >= tier2Day);

  const newlyUnlockedToday: string[] = [];
  if (prog && day === tier2Day) {
    if (specEnabled) newlyUnlockedToday.push('Specialist Powers');
    if (wildEnabled) newlyUnlockedToday.push('Daily Wildcards');
  }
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
