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
    name: 'The Accountant — Comparator',
    shortDesc: 'Comparator',
    abilityText: '1x/game: Pick 2 players → learns only SAME_SIDE or DIFFERENT_SIDES.',
    singleUse: true,
  },
  wiretap: {
    id: 'wiretap',
    theme: 'mafia',
    archetype: 'inspector',
    faction: 'LOYAL',
    name: 'The Wiretap — Inspector',
    shortDesc: 'Inspector',
    abilityText: '1x/game: View 1 player’s private ballot OR count Hidden agents in 1 squad.',
    singleUse: true,
  },
  enforcer: {
    id: 'enforcer',
    theme: 'mafia',
    archetype: 'protector',
    faction: 'LOYAL',
    name: 'The Enforcer (Legacy)',
    shortDesc: 'Legacy protector',
    abilityText: 'Retired role — Night Shields are now earned via missions or the Black Market.',
    singleUse: true,
  },
  consigliere: {
    id: 'consigliere',
    theme: 'mafia',
    archetype: 'suppressor',
    faction: 'LOYAL',
    name: 'The Consigliere — Suppressor',
    shortDesc: 'Suppressor',
    abilityText: '1x/game: Quietly nullify 1 player’s evening Sit-Down ballot.',
    singleUse: true,
  },
  planted_evidence: {
    id: 'planted_evidence',
    theme: 'mafia',
    archetype: 'counter_intel',
    faction: 'HIDDEN',
    name: 'Undercover Agent',
    shortDesc: 'Federal infiltrator',
    abilityText: 'Coordinate in The Safe House and sabotage missions.',
    singleUse: false,
  },
  freelancer: {
    id: 'freelancer',
    theme: 'mafia',
    archetype: 'neutral',
    faction: 'NEUTRAL',
    name: 'The Freelancer — Wildcard',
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
    abilityText: 'No night power — rely on Job forensics, Case File, and Sit-Down votes.',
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
    name: 'The Quartermaster — Comparator',
    shortDesc: 'Comparator',
    abilityText: '1x/game: Pick 2 crewmates → learns only SAME_SIDE or DIFFERENT_SIDES.',
    singleUse: true,
  },
  lookout: {
    id: 'lookout',
    theme: 'pirates',
    archetype: 'inspector',
    faction: 'LOYAL',
    name: 'The Lookout — Inspector',
    shortDesc: 'Inspector',
    abilityText: '1x/game: View 1 crewmate’s Parley ballot OR count Crown Spies in 1 Voyage squad.',
    singleUse: true,
  },
  bosun: {
    id: 'bosun',
    theme: 'pirates',
    archetype: 'protector',
    faction: 'LOYAL',
    name: 'The Bosun (Legacy)',
    shortDesc: 'Legacy protector',
    abilityText: 'Retired role — Night Shields are now earned via missions or the Black Market.',
    singleUse: true,
  },
  navigator: {
    id: 'navigator',
    theme: 'pirates',
    archetype: 'suppressor',
    faction: 'LOYAL',
    name: 'The Navigator — Suppressor',
    shortDesc: 'Suppressor',
    abilityText: '1x/game: Quietly nullify 1 crewmate’s Parley ballot.',
    singleUse: true,
  },
  false_flag: {
    id: 'false_flag',
    theme: 'pirates',
    archetype: 'counter_intel',
    faction: 'HIDDEN',
    name: 'Royal Navy Mole',
    shortDesc: 'Crown infiltrator',
    abilityText: 'Coordinate in The Signal Deck and sabotage Voyages.',
    singleUse: false,
  },
  stowaway: {
    id: 'stowaway',
    theme: 'pirates',
    archetype: 'neutral',
    faction: 'NEUTRAL',
    name: 'The Stowaway — Wildcard',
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
    abilityText: 'No night power — rely on Voyage logs, Case File, and Parley votes.',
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

  // Traitors (The Castle)
  seer: {
    id: 'seer',
    theme: 'traitors',
    archetype: 'comparator',
    faction: 'LOYAL',
    name: 'The Seer — Comparator',
    shortDesc: 'Comparator',
    abilityText: '1x/game: Pick 2 players → learns only SAME_SIDE or DIFFERENT_SIDES.',
    singleUse: true,
  },
  eavesdropper: {
    id: 'eavesdropper',
    theme: 'traitors',
    archetype: 'inspector',
    faction: 'LOYAL',
    name: 'The Eavesdropper — Inspector',
    shortDesc: 'Inspector',
    abilityText: '1x/game: View 1 player’s Round Table vote OR count Traitors in 1 Mission squad.',
    singleUse: true,
  },
  guardian: {
    id: 'guardian',
    theme: 'traitors',
    archetype: 'protector',
    faction: 'LOYAL',
    name: 'The Shield-Bearer (Legacy)',
    shortDesc: 'Legacy protector',
    abilityText: 'Retired role — Night Shields are now earned via missions or the Black Market.',
    singleUse: true,
  },
  silencer: {
    id: 'silencer',
    theme: 'traitors',
    archetype: 'suppressor',
    faction: 'LOYAL',
    name: 'The Silencer — Suppressor',
    shortDesc: 'Suppressor',
    abilityText: '1x/game: Quietly void 1 player’s Round Table vote.',
    singleUse: true,
  },
  blackmail: {
    id: 'blackmail',
    theme: 'traitors',
    archetype: 'counter_intel',
    faction: 'HIDDEN',
    name: 'Traitor',
    shortDesc: 'Turret conspirator',
    abilityText: 'Meet in The Conclave and sabotage Missions.',
    singleUse: false,
  },
  double_agent: {
    id: 'double_agent',
    theme: 'traitors',
    archetype: 'neutral',
    faction: 'NEUTRAL',
    name: 'The Double Agent — Wildcard',
    shortDesc: 'Wildcard guest',
    abilityText: 'Win solo/steal by getting Banished Days 2–4 OR naming all Traitors at the Finale.',
    singleUse: false,
  },
  faithful: {
    id: 'faithful',
    theme: 'traitors',
    archetype: 'standard',
    faction: 'LOYAL',
    name: 'Faithful',
    shortDesc: 'Loyal castle guest',
    abilityText: 'Complete Missions cleanly, study the Case File, and banish Traitors at the Round Table.',
    singleUse: false,
  },
  traitor: {
    id: 'traitor',
    theme: 'traitors',
    archetype: 'standard',
    faction: 'HIDDEN',
    name: 'Traitor',
    shortDesc: 'Turret conspirator',
    abilityText: 'Sabotage Missions, meet in The Conclave, and strike from The Turret.',
    singleUse: false,
  },
};

const ACTIVE_SPECIALIST_ARCHETYPES = new Set<RoleArchetype>([
  'comparator',
  'inspector',
  'suppressor',
]);

export function getThemeSpecialists(theme: ThemeId): RoleDefinition[] {
  return Object.values(ROLES).filter(
    (r) =>
      r.theme === theme &&
      r.faction === 'LOYAL' &&
      ACTIVE_SPECIALIST_ARCHETYPES.has(r.archetype)
  );
}
