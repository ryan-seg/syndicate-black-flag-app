import type { ThemeId, ToneId } from '../types/game';

export interface ThemeCopy {
  brandTitle: string;
  brandSubtitle: string;
  loyalFaction: string;
  loyalRank: string;
  hiddenFaction: string;
  hiddenRank: string;
  neutralFaction: string;
  dangerMeterName: string;
  dangerLossState: string;
  morningPhase: string;
  middayPhase: string;
  eveningPhase: string;
  eliminatedVerb: string;
  nightPhase: string;
  covertTab: string;
  eliminatedZone: string;
  coverIdLabel: string;
  gossipName: string;
  finalWordsName: string;
  signatureMechanicName: string;
  signatureMechanicDesc: string;
  loyalBadgeStamp: string;
  hiddenBadgeStamp: string;
  compromisedStamp: string;
  eliminatedStamp: string;
  clearedStamp: string;
  dispatchHeader: string;
  omertaReminder: string;
}

export interface ThemeDefinition {
  id: ThemeId;
  cssVars: Record<string, string>;
  copy: Record<ToneId, ThemeCopy>;
  day0Prompts: string[];
}

export const THEMES: Record<ThemeId, ThemeDefinition> = {
  mafia: {
    id: 'mafia',
    cssVars: {
      '--color-bg': '#141311',
      '--color-surface': '#221f1a',
      '--color-surface-alt': '#2e2921',
      '--color-ink': '#f2e8cf',
      '--color-ink-muted': '#b5a88f',
      '--color-accent': '#b8322f',
      '--color-accent-2': '#d4a348',
      '--color-danger': '#d63834',
      '--color-success': '#5b8a62',
      '--color-border': '#463f33',
      '--font-display': "'Outfit', system-ui, sans-serif",
      '--font-body': "'Plus Jakarta Sans', system-ui, sans-serif",
      '--font-mono': "'JetBrains Mono', ui-monospace, monospace",
    },
    copy: {
      pg: {
        brandTitle: 'The Syndicate',
        brandSubtitle: '1975 New York Dossier',
        loyalFaction: 'The Family',
        loyalRank: 'Made Member',
        hiddenFaction: 'The Feds',
        hiddenRank: 'Undercover Agent',
        neutralFaction: 'The Freelancer',
        dangerMeterName: 'FBI Heat',
        dangerLossState: 'Federal Raid',
        morningPhase: 'The Morning Paper',
        middayPhase: 'The Job',
        eveningPhase: 'The Sit-Down',
        eliminatedVerb: 'Pinched',
        nightPhase: 'After Hours',
        covertTab: 'The Safe House',
        eliminatedZone: 'The Pen',
        coverIdLabel: 'Alibi Emblem',
        gossipName: 'Street Whispers',
        finalWordsName: 'Last Words',
        signatureMechanicName: 'The Envelope',
        signatureMechanicDesc:
          'Unsabotaged (clean) Jobs pay Dirty Cash. Bid blindly After Hours for an Alibi, Extra Ballot, or Leaked Squad Tally.',
        loyalBadgeStamp: 'MADE',
        hiddenBadgeStamp: 'WIRE',
        compromisedStamp: 'PINCHED',
        eliminatedStamp: 'WHACKED',
        clearedStamp: 'CLEARED',
        dispatchHeader: 'NEW YORK CHRONICLE — SPECIAL EDITION',
        omertaReminder:
          'Omertà Rule: Keep all discussion in the main WhatsApp group. No 1-on-1 DMs about game state and no app screenshots.',
      },
      gritty: {
        brandTitle: 'The Syndicate',
        brandSubtitle: 'Five Boroughs Under Siege',
        loyalFaction: 'The Family',
        loyalRank: 'Syndicate Soldier',
        hiddenFaction: 'The Feds',
        hiddenRank: 'Undercover Agent',
        neutralFaction: 'The Freelancer',
        dangerMeterName: 'FBI Heat',
        dangerLossState: 'Federal Raid',
        morningPhase: 'The Morning Paper',
        middayPhase: 'The Job',
        eveningPhase: 'The Sit-Down',
        eliminatedVerb: 'Whacked',
        nightPhase: 'After Hours',
        covertTab: 'The Safe House',
        eliminatedZone: 'The Pen',
        coverIdLabel: 'Alibi Emblem',
        gossipName: 'Street Whispers',
        finalWordsName: 'Last Words',
        signatureMechanicName: 'The Envelope',
        signatureMechanicDesc:
          'Unsabotaged (clean) Jobs pay Dirty Cash. Slide an Envelope After Hours to bid on an Alibi, Extra Ballot, or Leaked Squad Tally.',
        loyalBadgeStamp: 'FAMILY',
        hiddenBadgeStamp: 'FED',
        compromisedStamp: 'PINCHED',
        eliminatedStamp: 'WHACKED',
        clearedStamp: 'CLEARED',
        dispatchHeader: 'THE BOROUGH LEDGER — LATE EDITION',
        omertaReminder:
          'Omertà: No side-channel WhatsApp DMs and no screenshots. Talk it out in the main group.',
      },
    },
    day0Prompts: [
      'What is your go-to 1970s NYC diner order at 2 AM?',
      'Which alibi would your friends never believe?',
      'What harmless habit makes you look suspicious?',
      'Pick a street alias for your dossier:',
    ],
  },
  pirates: {
    id: 'pirates',
    cssVars: {
      '--color-bg': '#0b1924',
      '--color-surface': '#132838',
      '--color-surface-alt': '#1c374c',
      '--color-ink': '#f4ebd9',
      '--color-ink-muted': '#9cb4c5',
      '--color-accent': '#c89b3c',
      '--color-accent-2': '#4ea8a6',
      '--color-danger': '#d9534f',
      '--color-success': '#5da678',
      '--color-border': '#2c4c64',
      '--font-display': "'Outfit', system-ui, sans-serif",
      '--font-body': "'Plus Jakarta Sans', system-ui, sans-serif",
      '--font-mono': "'JetBrains Mono', ui-monospace, monospace",
    },
    copy: {
      pg: {
        brandTitle: 'Black Flag',
        brandSubtitle: 'Golden Age Privateer Log',
        loyalFaction: 'The Crew',
        loyalRank: 'Buccaneer',
        hiddenFaction: 'Crown Spies',
        hiddenRank: 'Royal Navy Mole',
        neutralFaction: 'The Stowaway',
        dangerMeterName: 'Navy Pursuit',
        dangerLossState: 'Fleet Ambush',
        morningPhase: "The Captain's Log",
        middayPhase: 'The Voyage',
        eveningPhase: 'The Parley',
        eliminatedVerb: 'Walked the Plank',
        nightPhase: 'Night Watch',
        covertTab: 'The Signal Deck',
        eliminatedZone: "Davy Jones's Locker",
        coverIdLabel: 'Alibi Emblem',
        gossipName: 'Tavern Rumours',
        finalWordsName: 'Message in a Bottle',
        signatureMechanicName: 'The Helm',
        signatureMechanicDesc:
          'Each morning a rotating Captain takes The Helm, assigns Voyage squads, and breaks ties at The Parley.',
        loyalBadgeStamp: 'CREW',
        hiddenBadgeStamp: 'CROWN',
        compromisedStamp: 'MAROONED',
        eliminatedStamp: 'PLANKED',
        clearedStamp: 'MUTINY',
        dispatchHeader: "THE CAPTAIN'S LOG — HIGH SEAS DISPATCH",
        omertaReminder:
          'Pirate Code: Keep all parley in the main WhatsApp group. No private DMs about roles and no screenshots.',
      },
      gritty: {
        brandTitle: 'Black Flag',
        brandSubtitle: 'No Quarter Given',
        loyalFaction: 'The Crew',
        loyalRank: 'Corsair',
        hiddenFaction: 'Crown Spies',
        hiddenRank: 'Royal Navy Mole',
        neutralFaction: 'The Stowaway',
        dangerMeterName: 'Navy Pursuit',
        dangerLossState: 'Fleet Ambush',
        morningPhase: "The Captain's Log",
        middayPhase: 'The Voyage',
        eveningPhase: 'The Parley',
        eliminatedVerb: 'Walked the Plank',
        nightPhase: 'Night Watch',
        covertTab: 'The Signal Deck',
        eliminatedZone: "Davy Jones's Locker",
        coverIdLabel: 'Alibi Emblem',
        gossipName: 'Tavern Rumours',
        finalWordsName: 'Message in a Bottle',
        signatureMechanicName: 'The Helm',
        signatureMechanicDesc:
          'A rotating Captain seizes The Helm each dawn to crew the Voyages and cast the decisive Parley blade.',
        loyalBadgeStamp: 'CORSAIR',
        hiddenBadgeStamp: 'NAVY',
        compromisedStamp: 'MAROONED',
        eliminatedStamp: 'PLANKED',
        clearedStamp: 'MUTINY',
        dispatchHeader: 'BLACK FLAG GAZETTE — BROADSHEET',
        omertaReminder:
          'Dead men tell no tales: No 1-on-1 WhatsApp DMs and no app screenshots.',
      },
    },
    day0Prompts: [
      'What would you smuggle past the Royal Navy?',
      'Which sea shanty or karaoke song do you belt out?',
      'What is your worst excuse for missing a watch?',
      'Choose your shipboard nickname:',
    ],
  },
  traitors: {
    id: 'traitors',
    cssVars: {
      '--color-bg': '#0e1513',
      '--color-surface': '#17221f',
      '--color-surface-alt': '#21312c',
      '--color-ink': '#f3ece0',
      '--color-ink-muted': '#a4b5ae',
      '--color-accent': '#942937',
      '--color-accent-2': '#cfa852',
      '--color-danger': '#d44242',
      '--color-success': '#57966e',
      '--color-border': '#2f443d',
      '--font-display': "'Outfit', system-ui, sans-serif",
      '--font-body': "'Plus Jakarta Sans', system-ui, sans-serif",
      '--font-mono': "'JetBrains Mono', ui-monospace, monospace",
    },
    copy: {
      pg: {
        brandTitle: 'The Castle',
        brandSubtitle: 'Faithful vs. Traitors',
        loyalFaction: 'The Faithful',
        loyalRank: 'Faithful',
        hiddenFaction: 'The Traitors',
        hiddenRank: 'Traitor',
        neutralFaction: 'The Double Agent',
        dangerMeterName: 'Traitor Control',
        dangerLossState: 'The Takeover',
        morningPhase: 'Breakfast',
        middayPhase: 'The Mission',
        eveningPhase: 'The Round Table',
        eliminatedVerb: 'Banished',
        nightPhase: 'The Turret',
        covertTab: 'The Conclave',
        eliminatedZone: 'Banished Hall',
        coverIdLabel: 'Mask Emblem',
        gossipName: 'Castle Whispers',
        finalWordsName: 'Parting Letter',
        signatureMechanicName: 'The Armoury',
        signatureMechanicDesc:
          'Missions completed without sabotage earn Gold. Bid blindly in the Armoury at night for a Shield (blocks Murder), Dagger (+1 Round Table vote), or Seer’s Peek.',
        loyalBadgeStamp: 'FAITHFUL',
        hiddenBadgeStamp: 'TRAITOR',
        compromisedStamp: 'MARKED',
        eliminatedStamp: 'BANISHED',
        clearedStamp: 'SHIELDED',
        dispatchHeader: 'HIGHLAND CASTLE — BREAKFAST LETTER',
        omertaReminder:
          'House Rule: Keep all discussion in the main WhatsApp group. No 1-on-1 DMs about game state and no app screenshots.',
      },
      gritty: {
        brandTitle: 'The Castle',
        brandSubtitle: 'Trust No One at the Table',
        loyalFaction: 'The Faithful',
        loyalRank: 'Faithful',
        hiddenFaction: 'The Traitors',
        hiddenRank: 'Traitor',
        neutralFaction: 'The Double Agent',
        dangerMeterName: 'Traitor Control',
        dangerLossState: 'The Takeover',
        morningPhase: 'Breakfast',
        middayPhase: 'The Mission',
        eveningPhase: 'The Round Table',
        eliminatedVerb: 'Banished',
        nightPhase: 'The Turret',
        covertTab: 'The Conclave',
        eliminatedZone: 'Banished Hall',
        coverIdLabel: 'Alibi Emblem',
        gossipName: 'Castle Whispers',
        finalWordsName: 'Parting Letter',
        signatureMechanicName: 'The Armoury',
        signatureMechanicDesc:
          'Missions completed without sabotage fill your purse with Gold. Bid blindly at night for a Shield (blocks Murder), Dagger (+1 vote), or Seer’s Peek.',
        loyalBadgeStamp: 'FAITHFUL',
        hiddenBadgeStamp: 'TRAITOR',
        compromisedStamp: 'MARKED',
        eliminatedStamp: 'BANISHED',
        clearedStamp: 'SHIELDED',
        dispatchHeader: 'THE TURRET SEAL — OFFICIAL DISPATCH',
        omertaReminder:
          'Oath of the Table: No side-channel WhatsApp DMs and no app screenshots.',
      },
    },
    day0Prompts: [
      'What is one surprising fact or hidden talent most people here don’t know about you?',
      'What tells give you away when you are bluffing?',
      'Who in this group would you never trust at Breakfast?',
      'Pick your castle title or nickname:',
    ],
  },
};

export function applyThemeCssVars(themeId: ThemeId): void {
  const theme = THEMES[themeId];
  const root = document.documentElement;
  root.setAttribute('data-theme', themeId);
  Object.entries(theme.cssVars).forEach(([key, val]) => {
    root.style.setProperty(key, val);
  });
}
