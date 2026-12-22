import type { ThemeId } from '../types/game';

export interface WildcardEvent {
  id: string;
  theme: ThemeId;
  title: string;
  description: string;
  effectKey: 'anonymous_votes' | 'top2_runoff' | 'truce_double_stakes' | 'leaked_submission' | 'double_locker_vote' | 'random_squads';
}

export const WILDCARD_EVENTS: WildcardEvent[] = [
  {
    id: 'citywide_blackout',
    theme: 'mafia',
    title: 'Citywide Blackout',
    description: 'Con Edison blew a transformer. Tonight’s Sit-Down vote totals are revealed anonymously.',
    effectKey: 'anonymous_votes',
  },
  {
    id: 'grand_jury_subpoena',
    theme: 'mafia',
    title: 'Grand Jury Subpoena',
    description: 'Tensions boil over — if nobody has more than half the votes, the top 2 suspects face a runoff.',
    effectKey: 'top2_runoff',
  },
  {
    id: 'truce_night',
    theme: 'mafia',
    title: 'Truce Night',
    description: 'Commission ceasefire: no night hit tonight, but today’s Jobs carry double FBI Heat stakes.',
    effectKey: 'truce_double_stakes',
  },
  {
    id: 'rat_on_the_wire',
    theme: 'mafia',
    title: 'Rat on the Wire',
    description: 'One random Job submission from today is leaked in tomorrow’s Morning Paper.',
    effectKey: 'leaked_submission',
  },

  // Pirates
  {
    id: 'thick_fog',
    theme: 'pirates',
    title: 'Thick Fog',
    description: 'Pea-soup mist blankets the deck. Tonight’s Parley ballot totals are anonymous.',
    effectKey: 'anonymous_votes',
  },
  {
    id: 'calm_seas',
    theme: 'pirates',
    title: 'Calm Seas',
    description: 'Dead calm: no Night Watch strike tonight, but today’s Voyages carry double Pursuit stakes.',
    effectKey: 'truce_double_stakes',
  },
  {
    id: 'broadside_runoff',
    theme: 'pirates',
    title: 'Broadside',
    description: 'No quarter tonight — if nobody has more than half the votes, the top 2 suspects face a runoff.',
    effectKey: 'top2_runoff',
  },
  {
    id: 'storm_surge',
    theme: 'pirates',
    title: 'Storm Surge',
    description: 'Gale-force winds scramble the deck — Voyage squads are randomised, bypassing The Captain.',
    effectKey: 'random_squads',
  },

  // Traitors (The Castle)
  {
    id: 'candlelit_table',
    theme: 'traitors',
    title: 'Candlelit Round Table',
    description: 'A storm dims the hall. Tonight’s Round Table votes are revealed anonymously.',
    effectKey: 'anonymous_votes',
  },
  {
    id: 'high_stakes_table',
    theme: 'traitors',
    title: 'High Stakes Table',
    description: 'If nobody has more than half the votes at the Round Table, the top 2 suspects face a runoff.',
    effectKey: 'top2_runoff',
  },
  {
    id: 'truce_at_the_turret',
    theme: 'traitors',
    title: 'Truce at the Turret',
    description: 'No Night Murder tonight, but today’s Missions carry double Traitor Control stakes.',
    effectKey: 'truce_double_stakes',
  },
  {
    id: 'whisper_in_the_hall',
    theme: 'traitors',
    title: 'Whisper in the Hall',
    description: 'One random Mission submission from today is leaked at tomorrow’s Breakfast.',
    effectKey: 'leaked_submission',
  },
];

export function pickWildcardEvent(theme: ThemeId): WildcardEvent {
  const pool = WILDCARD_EVENTS.filter((e) => e.theme === theme);
  return pool[Math.floor(Math.random() * pool.length)];
}
