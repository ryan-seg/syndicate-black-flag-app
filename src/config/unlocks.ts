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

  const specialists = specEnabled && (!prog || day >= 2);
  const wildcards = wildEnabled && (!prog || day >= 2);
  const signatureMechanic = sigEnabled && (!prog || day >= 3);
  const gossip = gossipEnabled && (!prog || day >= 3);
  const dyingDeclarations = dyingEnabled && (!prog || day >= 2);

  const newlyUnlockedToday: string[] = [];
  if (prog && day === 2) {
    if (specEnabled) newlyUnlockedToday.push('Specialist Powers');
    if (wildEnabled) newlyUnlockedToday.push('Daily Wildcards');
  } else if (prog && day === 3) {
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
