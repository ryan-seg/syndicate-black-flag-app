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
  currencyName: string;
  loyalBadgeStamp: string;
  hiddenBadgeStamp: string;
  compromisedStamp: string;
  eliminatedStamp: string;
  clearedStamp: string;
  dispatchHeader: string;
  omertaReminder: string;
}

export interface Day0PromptMeta {
  id: string;
  label: string;
  question: string;
  category: 'confession_match' | 'quiz_fact';
  tone: ToneId;
}

export interface ThemeDefinition {
  id: ThemeId;
  cssVars: Record<string, string>;
  copy: Record<ToneId, ThemeCopy>;
  day0Prompts: string[];
  day0PromptDeck: Day0PromptMeta[];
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
        currencyName: 'Dirty Cash',
        loyalBadgeStamp: 'MADE',
        hiddenBadgeStamp: 'WIRE',
        compromisedStamp: 'INJURED',
        eliminatedStamp: 'WHACKED',
        clearedStamp: 'CLEARED',
        dispatchHeader: 'ALIBI: THE SYNDICATE — SPECIAL EDITION',
        omertaReminder:
          'Omertà Rule: Talk in the main WhatsApp group. Private chats only for meetings agreed in the app, and no app screenshots.',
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
        currencyName: 'Dirty Cash',
        loyalBadgeStamp: 'FAMILY',
        hiddenBadgeStamp: 'FED',
        compromisedStamp: 'INJURED',
        eliminatedStamp: 'WHACKED',
        clearedStamp: 'CLEARED',
        dispatchHeader: 'ALIBI: THE SYNDICATE — LATE EDITION',
        omertaReminder:
          'Omertà: Talk it out in the main group. Private chats only for meetings agreed in the app, and no screenshots.',
      },
    },
    day0PromptDeck: [
      { id: 'mafia_rap_sheet', label: 'The Rap Sheet', question: 'What is the pettiest rule or minor law you broke and got away with?', category: 'confession_match', tone: 'gritty' },
      { id: 'mafia_wiretap', label: 'The Wiretap', question: 'What catchphrase or habit would immediately give you away on a secret recording?', category: 'quiz_fact', tone: 'pg' },
      { id: 'mafia_laundromat', label: 'The Laundromat', question: '£10,000 in unmarked cash lands on your doormat—you have 24 hours to blow it on pure fun. What is purchase #1?', category: 'quiz_fact', tone: 'pg' },
      { id: 'mafia_heist_role', label: 'The Heist Role', question: 'In a classic heist crew, what is the one job nobody should ever trust you with?', category: 'quiz_fact', tone: 'pg' },
      { id: 'mafia_cover_story', label: 'The Cover Story', question: 'What is the most creative sick-day or lateness excuse you have ever used (or kept in reserve)?', category: 'confession_match', tone: 'gritty' },
      { id: 'mafia_getaway_driver', label: 'The Getaway Driver', question: 'What is your worst travel, navigation, or public-transport blunder?', category: 'confession_match', tone: 'pg' },
      { id: 'mafia_backroom_deal', label: 'The Backroom Deal', question: 'What is the best bargain, freebie, or cheeky hustle you have ever pulled off?', category: 'confession_match', tone: 'gritty' },
      { id: 'mafia_hidden_asset', label: 'The Hidden Asset', question: 'What odd party trick or hidden talent do most people here not know you have?', category: 'quiz_fact', tone: 'pg' },
      { id: 'mafia_interrogation', label: 'The Interrogation', question: 'What harmless topic could get you ranting for ten minutes straight without stopping?', category: 'quiz_fact', tone: 'pg' },
      { id: 'mafia_safe_house', label: 'The Safe House', question: 'You have to lay low for a month with only one snack and one TV box set—what are they?', category: 'quiz_fact', tone: 'pg' },
    ],
    day0Prompts: [
      'What is the pettiest rule or minor law you broke and got away with?',
      'What catchphrase or habit would immediately give you away on a secret recording?',
      '£10,000 in unmarked cash lands on your doormat—you have 24 hours to blow it on pure fun. What is purchase #1?',
      'In a classic heist crew, what is the one job nobody should ever trust you with?',
      'What is the most creative sick-day or lateness excuse you have ever used (or kept in reserve)?',
      'What is your worst travel, navigation, or public-transport blunder?',
      'What is the best bargain, freebie, or cheeky hustle you have ever pulled off?',
      'What odd party trick or hidden talent do most people here not know you have?',
      'What harmless topic could get you ranting for ten minutes straight without stopping?',
      'You have to lay low for a month with only one snack and one TV box set—what are they?',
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
        hiddenFaction: 'The Crown Spies',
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
        signatureMechanicName: "The Helm & Smuggler's Cove",
        signatureMechanicDesc:
          "Each morning a rotating Captain takes The Helm, assigns Voyage squads, and breaks ties at The Parley. Spend Doubloons at Smuggler's Cove during Night Watch on Extra Helm Votes, a Spyglass, or Safe Harbour.",
        currencyName: 'Doubloons',
        loyalBadgeStamp: 'CREW',
        hiddenBadgeStamp: 'CROWN',
        compromisedStamp: 'INJURED',
        eliminatedStamp: 'PLANKED',
        clearedStamp: 'ALL HANDS',
        dispatchHeader: "ALIBI: BLACK FLAG — CAPTAIN'S LOG",
        omertaReminder:
          'Pirate Code: Parley in the main WhatsApp group. Private chats only for meetings agreed in the app, and no screenshots.',
      },
      gritty: {
        brandTitle: 'Black Flag',
        brandSubtitle: 'No Quarter Given',
        loyalFaction: 'The Crew',
        loyalRank: 'Corsair',
        hiddenFaction: 'The Crown Spies',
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
        signatureMechanicName: "The Helm & Smuggler's Cove",
        signatureMechanicDesc:
          "A rotating Captain seizes The Helm each dawn to crew the Voyages and cast the decisive Parley blade. Spend Doubloons in Smuggler's Cove for Extra Helm Votes, a Spyglass, or Safe Harbour.",
        currencyName: 'Doubloons',
        loyalBadgeStamp: 'CORSAIR',
        hiddenBadgeStamp: 'NAVY',
        compromisedStamp: 'INJURED',
        eliminatedStamp: 'PLANKED',
        clearedStamp: 'ALL HANDS',
        dispatchHeader: 'ALIBI: BLACK FLAG — BROADSHEET',
        omertaReminder:
          'Dead men tell no tales: Private chats only for meetings agreed in the app, and no app screenshots.',
      },
    },
    day0PromptDeck: [
      { id: 'pirates_marooned', label: 'Marooned', question: 'You are stranded on a desert island with one non-essential luxury item (no phones or boats). What are you bringing?', category: 'quiz_fact', tone: 'pg' },
      { id: 'pirates_walk_plank', label: 'Walk the Plank', question: 'What everyday habit in other people makes you instantly want to throw them overboard?', category: 'quiz_fact', tone: 'pg' },
      { id: 'pirates_treasure_chest', label: 'The Treasure Chest', question: 'What cheap or ordinary thing do you own that you guard like solid gold?', category: 'quiz_fact', tone: 'pg' },
      { id: 'pirates_mutiny', label: 'The Mutiny', question: 'What wildly unpopular opinion do you hold about a beloved film, band, or celebrity?', category: 'quiz_fact', tone: 'pg' },
      { id: 'pirates_rough_waters', label: 'Rough Waters', question: 'What is your funniest holiday, camping, or weather disaster?', category: 'confession_match', tone: 'pg' },
      { id: 'pirates_tavern_tale', label: 'The Tavern Tale', question: 'What is the weirdest coincidence or unbelievable true story that actually happened to you?', category: 'confession_match', tone: 'pg' },
      { id: 'pirates_below_decks', label: 'Below Decks', question: 'What household chore or piece of life admin do you put off until it becomes an absolute crisis?', category: 'quiz_fact', tone: 'pg' },
      { id: 'pirates_rum_ration', label: 'The Rum Ration', question: 'What is your exact comfort order from a pub, café, or takeaway?', category: 'quiz_fact', tone: 'pg' },
      { id: 'pirates_parrot_secret', label: "The Parrot's Secret", question: "If a parrot followed you around all week repeating what you say when you're alone, what would it squawk?", category: 'confession_match', tone: 'gritty' },
      { id: 'pirates_alias', label: 'The Pirate Alias', question: 'Give yourself a two-word pirate nickname based on your actual everyday personality or flaws.', category: 'quiz_fact', tone: 'pg' },
    ],
    day0Prompts: [
      'You are stranded on a desert island with one non-essential luxury item (no phones or boats). What are you bringing?',
      'What everyday habit in other people makes you instantly want to throw them overboard?',
      'What cheap or ordinary thing do you own that you guard like solid gold?',
      'What wildly unpopular opinion do you hold about a beloved film, band, or celebrity?',
      'What is your funniest holiday, camping, or weather disaster?',
      'What is the weirdest coincidence or unbelievable true story that actually happened to you?',
      'What household chore or piece of life admin do you put off until it becomes an absolute crisis?',
      'What is your exact comfort order from a pub, café, or takeaway?',
      "If a parrot followed you around all week repeating what you say when you're alone, what would it squawk?",
      'Give yourself a two-word pirate nickname based on your actual everyday personality or flaws.',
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
        coverIdLabel: 'Alibi Emblem',
        gossipName: 'Castle Whispers',
        finalWordsName: 'Parting Letter',
        signatureMechanicName: 'The Armoury',
        signatureMechanicDesc:
          'Missions completed without sabotage earn Gold. Bid blindly in the Armoury at night for a Shield (blocks 1 hit), Dagger (+1 vote), or Whisper (counts Hidden players in 1 squad).',
        currencyName: 'Gold',
        loyalBadgeStamp: 'FAITHFUL',
        hiddenBadgeStamp: 'TRAITOR',
        compromisedStamp: 'INJURED',
        eliminatedStamp: 'BANISHED',
        clearedStamp: 'SHIELDED',
        dispatchHeader: 'ALIBI: THE CASTLE — BREAKFAST LETTER',
        omertaReminder:
          'House Rule: Talk in the main WhatsApp group. Private chats only for meetings agreed in the app, and no app screenshots.',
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
          'Missions completed without sabotage fill your purse with Gold. Bid blindly at night for a Shield (blocks Murder), Dagger (+1 vote), or Whisper (counts Traitors in 1 squad).',
        currencyName: 'Gold',
        loyalBadgeStamp: 'FAITHFUL',
        hiddenBadgeStamp: 'TRAITOR',
        compromisedStamp: 'INJURED',
        eliminatedStamp: 'BANISHED',
        clearedStamp: 'SHIELDED',
        dispatchHeader: 'ALIBI: THE CASTLE — OFFICIAL DISPATCH',
        omertaReminder:
          'Oath of the Table: Private chats only for meetings agreed in the app, and no app screenshots.',
      },
    },
    day0PromptDeck: [
      { id: 'castle_poisoned_chalice', label: 'The Poisoned Chalice', question: 'What is one food or drink you would refuse to touch, even if your life depended on it?', category: 'quiz_fact', tone: 'pg' },
      { id: 'castle_dungeon_grudge', label: 'The Dungeon Grudge', question: 'What is the pettiest grudge you are still quietly holding onto?', category: 'confession_match', tone: 'gritty' },
      { id: 'castle_banquet_sin', label: 'The Banquet Sin', question: 'What controversial food opinion would get you instantly banished from the dinner table?', category: 'quiz_fact', tone: 'pg' },
      { id: 'castle_crown_jewels', label: 'The Crown Jewels', question: 'What is the most ridiculous or overpriced thing you have ever impulse-bought?', category: 'confession_match', tone: 'pg' },
      { id: 'castle_secret_passage', label: 'The Secret Passage', question: 'When you want to leave a party early, what is your go-to excuse?', category: 'quiz_fact', tone: 'pg' },
      { id: 'castle_royal_decree', label: 'The Royal Decree', question: 'If you ruled for a day, what minor everyday annoyance would you immediately outlaw?', category: 'quiz_fact', tone: 'pg' },
      { id: 'castle_haunted_portrait', label: 'The Haunted Portrait', question: 'What completely irrational fear or superstition do you still secretly have?', category: 'confession_match', tone: 'pg' },
      { id: 'castle_court_jester', label: 'The Court Jester', question: 'What is an embarrassing song, show, or guilty pleasure you unironically love?', category: 'quiz_fact', tone: 'pg' },
      { id: 'castle_white_lie', label: 'The White Lie', question: 'What harmless lie do you tell people far too often?', category: 'confession_match', tone: 'gritty' },
      { id: 'castle_siege_skill', label: 'The Siege Skill', question: 'If the castle were under siege, what completely useless real-life skill would you try to pass off as helpful?', category: 'quiz_fact', tone: 'pg' },
    ],
    day0Prompts: [
      'What is one food or drink you would refuse to touch, even if your life depended on it?',
      'What is the pettiest grudge you are still quietly holding onto?',
      'What controversial food opinion would get you instantly banished from the dinner table?',
      'What is the most ridiculous or overpriced thing you have ever impulse-bought?',
      'When you want to leave a party early, what is your go-to excuse?',
      'If you ruled for a day, what minor everyday annoyance would you immediately outlaw?',
      'What completely irrational fear or superstition do you still secretly have?',
      'What is an embarrassing song, show, or guilty pleasure you unironically love?',
      'What harmless lie do you tell people far too often?',
      'If the castle were under siege, what completely useless real-life skill would you try to pass off as helpful?',
    ],
  },
};

export function pickFreshDay0Prompts(
  themeId: ThemeId,
  recentPrompts: string[] = [],
  count = 4
): string[] {
  const pool = THEMES[themeId].day0Prompts;
  const fresh = pool.filter((q) => !recentPrompts.includes(q));
  const source = fresh.length >= count ? fresh : pool;
  const copy = [...source];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

export function applyThemeCssVars(themeId: ThemeId): void {
  const theme = THEMES[themeId];
  const root = document.documentElement;
  root.setAttribute('data-theme', themeId);
  Object.entries(theme.cssVars).forEach(([key, val]) => {
    root.style.setProperty(key, val);
  });
}
