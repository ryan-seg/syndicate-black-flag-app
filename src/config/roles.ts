import type { FactionId, RoleArchetype, RoleId, ThemeId } from '../types/game';

export interface RoleDefinition {
  id: RoleId;
  theme: ThemeId;
  archetype: RoleArchetype;
  faction: FactionId;
  name: string;
  shortDesc: string;
  abilityText: string;
  singleUse: boolean;
}

export const ROLES: Record<RoleId, RoleDefinition> = {
  accountant: {
    id: 'accountant',
    theme: 'mafia',
    archetype: 'comparator',
    faction: 'LOYAL',
    name: 'The Accountant',
    shortDesc: 'Forensic bookkeeper',
    abilityText: '1x/game: Pick 2 players → learns only SAME_SIDE or DIFFERENT_SIDES.',
    singleUse: true,
  },
  wiretap: {
    id: 'wiretap',
    theme: 'mafia',
    archetype: 'inspector',
    faction: 'LOYAL',
    name: 'The Wiretap',
    shortDesc: 'Surveillance specialist',
    abilityText: '1x/game: View 1 player’s private ballot OR count Hidden agents in 1 squad.',
    singleUse: true,
  },
  enforcer: {
    id: 'enforcer',
    theme: 'mafia',
    archetype: 'protector',
    faction: 'LOYAL',
    name: 'The Enforcer',
    shortDesc: 'Loyal bodyguard',
    abilityText: '1x/game: Secretly shield 1 other player (never self) from a nightly hit.',
    singleUse: true,
  },
  consigliere: {
    id: 'consigliere',
    theme: 'mafia',
    archetype: 'suppressor',
    faction: 'LOYAL',
    name: 'The Consigliere',
    shortDesc: 'Backroom fixer',
    abilityText: '1x/game: Quietly nullify 1 player’s evening Sit-Down ballot.',
    singleUse: true,
  },
  planted_evidence: {
    id: 'planted_evidence',
    theme: 'mafia',
    archetype: 'counter_intel',
    faction: 'HIDDEN',
    name: 'Planted Evidence',
    shortDesc: 'Fed counter-intel',
    abilityText: 'Shared 1x/game: Spoof 1 Loyal player as Hidden for 1 night OR delay sabotage Heat by 1 day.',
    singleUse: true,
  },
  freelancer: {
    id: 'freelancer',
    theme: 'mafia',
    archetype: 'neutral',
    faction: 'NEUTRAL',
    name: 'The Freelancer',
    shortDesc: 'Wildcard operator',
    abilityText: 'Win solo/steal by getting voted out Days 2–4 OR naming all Feds in the Final Dossier.',
    singleUse: false,
  },
  soldier: {
    id: 'soldier',
    theme: 'mafia',
    archetype: 'standard',
    faction: 'LOYAL',
    name: 'Made Member',
    shortDesc: 'Loyal Family rank',
    abilityText: 'No night power — rely on Job forensics, Suspect Ledger, and Sit-Down votes.',
    singleUse: false,
  },
  undercover: {
    id: 'undercover',
    theme: 'mafia',
    archetype: 'standard',
    faction: 'HIDDEN',
    name: 'Undercover Agent',
    shortDesc: 'Federal infiltrator',
    abilityText: 'Sabotage Jobs, coordinate in The Safe House, and push FBI Heat to 100%.',
    singleUse: false,
  },

  // Pirates
  quartermaster: {
    id: 'quartermaster',
    theme: 'pirates',
    archetype: 'comparator',
    faction: 'LOYAL',
    name: 'The Quartermaster',
    shortDesc: 'Ledger keeper',
    abilityText: '1x/game: Pick 2 crewmates → learns only SAME_SIDE or DIFFERENT_SIDES.',
    singleUse: true,
  },
  lookout: {
    id: 'lookout',
    theme: 'pirates',
    archetype: 'inspector',
    faction: 'LOYAL',
    name: 'The Lookout',
    shortDesc: 'Crow’s nest scout',
    abilityText: '1x/game: View 1 crewmate’s Parley ballot OR count Crown Spies in 1 Voyage squad.',
    singleUse: true,
  },
  bosun: {
    id: 'bosun',
    theme: 'pirates',
    archetype: 'protector',
    faction: 'LOYAL',
    name: 'The Bosun',
    shortDesc: 'Deck protector',
    abilityText: '1x/game: Secretly shield 1 other crewmate (never self) from a Night Watch strike.',
    singleUse: true,
  },
  navigator: {
    id: 'navigator',
    theme: 'pirates',
    archetype: 'suppressor',
    faction: 'LOYAL',
    name: 'The Navigator',
    shortDesc: 'Chart saboteur',
    abilityText: '1x/game: Quietly nullify 1 crewmate’s Parley ballot.',
    singleUse: true,
  },
  false_flag: {
    id: 'false_flag',
    theme: 'pirates',
    archetype: 'counter_intel',
    faction: 'HIDDEN',
    name: 'False Flag',
    shortDesc: 'Navy counter-intel',
    abilityText: 'Shared 1x/game: Spoof 1 Corsair as a Spy for 1 night OR delay Pursuit spike by 1 day.',
    singleUse: true,
  },
  stowaway: {
    id: 'stowaway',
    theme: 'pirates',
    archetype: 'neutral',
    faction: 'NEUTRAL',
    name: 'The Stowaway',
    shortDesc: 'Wildcard passenger',
    abilityText: 'Win solo/steal by walking the plank Days 2–4 OR naming all Spies in the Final Log.',
    singleUse: false,
  },
  corsair: {
    id: 'corsair',
    theme: 'pirates',
    archetype: 'standard',
    faction: 'LOYAL',
    name: 'Corsair',
    shortDesc: 'Loyal Crew',
    abilityText: 'No night power — rely on Voyage logs, Suspect Ledger, and Parley votes.',
    singleUse: false,
  },
  mole: {
    id: 'mole',
    theme: 'pirates',
    archetype: 'standard',
    faction: 'HIDDEN',
    name: 'Royal Navy Mole',
    shortDesc: 'Crown infiltrator',
    abilityText: 'Sabotage Voyages, scheme in The Signal Deck, and bring the Navy Fleet to 100%.',
    singleUse: false,
  },
};

export function getThemeSpecialists(theme: ThemeId): RoleDefinition[] {
  return Object.values(ROLES).filter(
    (r) => r.theme === theme && r.faction === 'LOYAL' && r.archetype !== 'standard'
  );
}
