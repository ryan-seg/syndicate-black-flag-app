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
  const specEnabled = config.specialistsEnabled ?? (config.preset !== 'casual');
  const wildEnabled = config.wildcardsEnabled ?? (config.preset !== 'casual');
  const sigEnabled = config.signatureMechanicEnabled ?? (config.preset !== 'casual');
  const gossipEnabled = config.gossipEnabled ?? (config.preset !== 'casual');
  const dyingEnabled = config.dyingDeclarationsEnabled ?? true;

  // Most games planned for 5 days or fewer finish around day 3, so the auction and gossip open
  // on day 2 there; otherwise most players would never see them.
  const isShortGame = (config.scaling?.targetDays ?? 5) <= 5;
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
