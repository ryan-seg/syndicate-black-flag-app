import type { ThemeId } from '../types/game';

export type MissionBucket = 'SOCIAL' | 'PUZZLE' | 'STRATEGY';

export type MissionGameKind =
  | 'player_quiz'
  | 'wordle_puzzle'
  | 'cipher_puzzle'
  | 'secret_dilemma'
  | 'consensus_vote'
  | 'tactical_choice'
  | 'connections_puzzle'
  | 'threshold_sum'
  | 'two_truths_lie'
  | 'emoji_cryptogram'
  | 'estimation_blitz'
  | 'handoff';

export interface MissionDefinition {
  id: string;
  theme: ThemeId;
  title: string;
  bucket?: MissionBucket;
  mechanicType:
    | 'numeric_drop'
    | 'trivia_sync'
    | 'wire_spot'
    | 'dead_drop'
    | 'bearing_drift'
    | 'powder_keg'
    | 'lantern_relay';
  gameKind: MissionGameKind;
  brief: string;
  promptLabel: string;
  options?: string[];
  wordleWords?: string[];
  cipherPuzzle?: {
    clue: string;
    answer: string;
    hint: string;
  };
  consensusPrompt?: string;
  connectionsPuzzle?: {
    categories: Array<{ title: string; words: string[] }>;
  };
  thresholdTarget?: {
    minPerPlayer: number;
    maxPerPlayer: number;
  };
  twoTruthsFallback?: {
    playerName: string;
    statements: [string, string, string];
  };
  emojiClue?: {
    emojis: string;
    prompt: string;
    options: string[];
    answer: string;
  };
  estimationQuestion?: {
    question: string;
    min: number;
    max: number;
    unit: string;
    hint: string;
    /** The true value, revealed with the results */
    answer: number;
    /** Guesses within this much of the answer count as right */
    tolerance: number;
  };
  cleanRewardCash: number;
}

export const MISSIONS: MissionDefinition[] = [
  // ================= THE CASTLE (TRAITORS) — 15 MISSIONS =================
  {
    id: 'the_armoury_run',
    theme: 'traitors',
    title: 'The Armoury Run',
    mechanicType: 'numeric_drop',
    gameKind: 'tactical_choice',
    brief: 'Haul gold chests from the crypt before dusk. Completing without sabotage earns Gold and lowers Traitor Control.',
    promptLabel: 'Choose your load:',
    options: ['Carry Heavy Gold Chest', 'Carry Light Satchel'],
    cleanRewardCash: 100,
  },
  {
    id: 'breakfast_alibis',
    theme: 'traitors',
    title: 'Breakfast Alibis',
    mechanicType: 'trivia_sync',
    gameKind: 'player_quiz',
    brief: 'Quiz about your fellow players: match an anonymous Day-0 interview answer to the guest who wrote it.',
    promptLabel: 'Who gave this interview answer?',
    options: ['Library Portrait', 'East Battlement', 'Cellar Wine Rack'],
    cleanRewardCash: 100,
  },
  {
    id: 'the_bell_tower',
    theme: 'traitors',
    title: 'The Bell Tower',
    mechanicType: 'lantern_relay',
    gameKind: 'cipher_puzzle',
    brief: 'Crack the bell tower chime sequence before dusk to unlock the prize chest.',
    promptLabel: 'Enter the 4-digit chime code:',
    cipherPuzzle: {
      clue: 'Chime Sequence: 2, 4, 8, __ (each toll doubles the last) — enter the next two digits as 4 digits after 8 (e.g. 0816 -> 1632):',
      answer: '1632',
      hint: 'Double 8 for the first two digits (16), then double 16 for the next two (32).',
    },
    cleanRewardCash: 120,
  },
  {
    id: 'the_gold_carriage',
    theme: 'traitors',
    title: 'The Gold Carriage',
    mechanicType: 'dead_drop',
    gameKind: 'secret_dilemma',
    brief: 'Mini-team risk-vs.-reward: split into carriage guards and choose whether to play it safe or risk a bold haul.',
    promptLabel: 'Make your secret carriage choice:',
    options: [
      'Play Safe (+$50 guaranteed Gold, 0% risk)',
      'Bold Haul (+$200 Gold if squad stays clean)',
    ],
    cleanRewardCash: 130,
  },
  {
    id: 'torchlight_march',
    theme: 'traitors',
    title: 'Torchlight March',
    mechanicType: 'lantern_relay',
    gameKind: 'consensus_vote',
    brief: 'Group Sync: everyone secretly picks the same squadmate for a castle superlative to light the braziers in unison.',
    promptLabel: 'Pick a squadmate:',
    consensusPrompt: 'Who in your squad would survive longest in a haunted castle?',
    cleanRewardCash: 100,
  },
  {
    id: 'the_crypt_riddle',
    theme: 'traitors',
    title: 'The Crypt Word Lock',
    mechanicType: 'wire_spot',
    gameKind: 'wordle_puzzle',
    brief: 'Word Puzzle (Wordle-style): crack the 5-letter crypt password in 5 tries to open the altar.',
    promptLabel: 'Guess the 5-letter word:',
    wordleWords: ['CRYPT', 'TORCH', 'STONE', 'GHOST', 'FLAME'],
    cleanRewardCash: 110,
  },
  {
    id: 'highland_raft',
    theme: 'traitors',
    title: 'Highland Loch Crossing',
    mechanicType: 'bearing_drift',
    gameKind: 'tactical_choice',
    brief: 'Steer the timber raft across the loch to retrieve sunken gold pouches.',
    promptLabel: 'Pick your rowing lane:',
    options: ['East Reed Bank', 'Deep Centre Channel'],
    cleanRewardCash: 120,
  },
  {
    id: 'the_portrait_gallery',
    theme: 'traitors',
    title: 'The Portrait Gallery',
    mechanicType: 'trivia_sync',
    gameKind: 'player_quiz',
    brief: 'Quiz about your fellow players: inspect the hall portraits and identify who wrote this Day-0 answer.',
    promptLabel: 'Identify the guest:',
    options: ['West Wing Frame', 'Grand Staircase Frame', 'Banquet Hall Frame'],
    cleanRewardCash: 100,
  },
  {
    id: 'clocktower_gears',
    theme: 'traitors',
    title: 'Clocktower Gears',
    mechanicType: 'powder_keg',
    gameKind: 'cipher_puzzle',
    brief: 'Solve the clockmaker’s gear ratio puzzle before midnight without jamming the mechanism.',
    promptLabel: 'Enter the 3-digit gear code:',
    cipherPuzzle: {
      clue: 'Gear Code: Midnight is 12. Subtract 3 hours, add 15 minutes, then reverse the digits of 9:15 -> (enter 3 digits: 519? Wait: 9:15 -> 915? No: 3 + 6 = 9, 9 × 25 = ?): 12 → 9 → 18 → __? Let’s keep it crisp: If A=1, B=2, C=3… what 3-digit number spells C-A-B?',
      answer: '312',
      hint: 'C is 3, A is 1, B is 2.',
    },
    cleanRewardCash: 110,
  },
  {
    id: 'the_wine_cellar',
    theme: 'traitors',
    title: 'The Wine Cellar',
    mechanicType: 'wire_spot',
    gameKind: 'secret_dilemma',
    brief: 'Mini-team secret choice: inspect the banquet goblets and decide whether to bank safe Gold or gamble for extra.',
    promptLabel: 'Choose your cellar move:',
    options: [
      'Bank Safe Gold (+$50 guaranteed)',
      'Double Stakes (+$180 if squad stays clean)',
    ],
    cleanRewardCash: 120,
  },
  {
    id: 'courtyard_archery',
    theme: 'traitors',
    title: 'Courtyard Targets',
    mechanicType: 'numeric_drop',
    gameKind: 'consensus_vote',
    brief: 'Group Sync: secretly agree on who in your squad has the sharpest poker face.',
    promptLabel: 'Pick a squadmate:',
    consensusPrompt: 'Who in your squad has the best poker face under pressure?',
    cleanRewardCash: 100,
  },
  {
    id: 'the_library_cipher',
    theme: 'traitors',
    title: 'The Library Cipher',
    mechanicType: 'wire_spot',
    gameKind: 'wordle_puzzle',
    brief: 'Word Puzzle (Wordle-style): deduce the 5-letter castle keyword in 5 guesses.',
    promptLabel: 'Guess the 5-letter keyword:',
    wordleWords: ['CLOAK', 'CROWN', 'VAULT', 'TOWER', 'TURNS'],
    cleanRewardCash: 110,
  },
  {
    id: 'drawbridge_winch',
    theme: 'traitors',
    title: 'Drawbridge Winch',
    mechanicType: 'powder_keg',
    gameKind: 'tactical_choice',
    brief: 'Crank the iron chains in unison before the storm locks the gatehouse.',
    promptLabel: 'Set your chain tension:',
    options: ['Steady Pull', 'Lock the Ratchet'],
    cleanRewardCash: 100,
  },
  {
    id: 'masquerade_notes',
    theme: 'traitors',
    title: 'Masquerade Notes',
    mechanicType: 'trivia_sync',
    gameKind: 'player_quiz',
    brief: 'Quiz about your fellow players: unmask who behind the velvet masks submitted this Day-0 confession.',
    promptLabel: 'Match the confession:',
    options: ['Crimson Mask', 'Emerald Mask', 'Gold Mask'],
    cleanRewardCash: 120,
  },
  {
    id: 'the_treasury_vault',
    theme: 'traitors',
    title: 'The Treasury Vault',
    mechanicType: 'dead_drop',
    gameKind: 'secret_dilemma',
    brief: 'Mini-team dilemma: transfer the castle’s reserve gold bars—protect the pot or risk a bigger cut.',
    promptLabel: 'Select your vault choice:',
    options: [
      'Seal the Chest Safely (+$60 Gold)',
      'Skim Bonus Pouch (+$200 if clean)',
    ],
    cleanRewardCash: 150,
  },
  {
    id: 'castle_connections',
    theme: 'traitors',
    title: 'Castle Connections',
    mechanicType: 'wire_spot',
    gameKind: 'connections_puzzle',
    brief: 'Group the 12 castle words into 3 hidden categories of 4 words each.',
    promptLabel: 'Find 3 groups of 4:',
    connectionsPuzzle: {
      categories: [
        { title: 'Castle Rooms', words: ['TURRET', 'CRYPT', 'ARMOURY', 'DRAWBRIDGE'] },
        { title: 'Armoury Perks', words: ['SHIELD', 'DAGGER', 'CLOAK', 'LANTERN'] },
        { title: 'Highland Grounds', words: ['LOCH', 'MOOR', 'HEATHER', 'GLEN'] },
      ],
    },
    cleanRewardCash: 130,
  },
  {
    id: 'hot_potato_cauldron',
    theme: 'traitors',
    title: 'Threshold Trial',
    mechanicType: 'numeric_drop',
    gameKind: 'threshold_sum',
    brief: 'Hot-Potato Threshold: everyone secretly submits a number from 1–10 so the squad total lands inside the target window.',
    promptLabel: 'Pick your secret number (1–10):',
    thresholdTarget: { minPerPlayer: 4, maxPerPlayer: 6 },
    cleanRewardCash: 110,
  },
  {
    id: 'two_truths_parlour',
    theme: 'traitors',
    title: 'Two Truths & a Lie',
    mechanicType: 'trivia_sync',
    gameKind: 'two_truths_lie',
    brief: 'Spot the lie! One guest shared two true facts and one tall tale—pick out the lie.',
    promptLabel: 'Which statement is the LIE?',
    twoTruthsFallback: {
      playerName: 'A Guest',
      statements: [
        'I once locked myself out of my house in my pyjamas.',
        'I have been on a helicopter ride.',
        'I am secretly terrified of butterflies.',
      ],
    },
    cleanRewardCash: 110,
  },
  {
    id: 'turret_emoji_scroll',
    theme: 'traitors',
    title: 'The Turret Scroll',
    mechanicType: 'lantern_relay',
    gameKind: 'emoji_cryptogram',
    brief: 'Decode the 3-emoji castle scroll found outside the Round Table chamber.',
    promptLabel: 'What does this scroll warn of?',
    emojiClue: {
      emojis: '🏰 + 🗡️ + 🕯️',
      prompt: 'Decode this Highland scroll:',
      options: [
        'Midnight murder in the castle turret',
        'Breakfast toast in the banquet hall',
        'Rowing across the highland loch',
      ],
      answer: 'Midnight murder in the castle turret',
    },
    cleanRewardCash: 110,
  },
  {
    id: 'castle_gold_estimate',
    theme: 'traitors',
    title: 'Crown Jewels Estimate',
    mechanicType: 'bearing_drift',
    gameKind: 'estimation_blitz',
    brief: 'Estimate the weight of a standard royal gold bar in kilograms to balance the castle scales.',
    promptLabel: 'Slide to your best estimate:',
    estimationQuestion: {
      question: 'Roughly how many kilograms does a standard Good Delivery gold bullion bar weigh?',
      min: 2,
      max: 30,
      unit: 'kg',
      hint: 'Heavier than a bowling ball, lighter than a sack of cement.',
      answer: 12.4,
      tolerance: 2,
    },
    cleanRewardCash: 120,
  },

  // ================= THE SYNDICATE (MAFIA) — 15 MISSIONS =================
  {
    id: 'the_laundry',
    theme: 'mafia',
    title: 'The Laundry',
    mechanicType: 'numeric_drop',
    gameKind: 'tactical_choice',
    brief: 'Drop cash into the laundromat ledger. Clean completion pays Dirty Cash and cools FBI Heat.',
    promptLabel: 'Select your ledger drop:',
    options: ['Deposit $100 (Full)', 'Deposit $50 (Hedge)'],
    cleanRewardCash: 100,
  },
  {
    id: 'alibi_sync',
    theme: 'mafia',
    title: 'Alibi Sync',
    mechanicType: 'trivia_sync',
    gameKind: 'player_quiz',
    brief: 'Quiz about your fellow players: match a crew member’s real Day-0 dossier answer before the precinct asks.',
    promptLabel: 'Who gave this dossier answer?',
    options: ['Vesuvio Diner — 11:45 PM', 'Mulberry Bar — 12:15 AM', 'Brooklyn Pier — 01:00 AM'],
    cleanRewardCash: 100,
  },
  {
    id: 'the_wire',
    theme: 'mafia',
    title: 'The Wire',
    mechanicType: 'wire_spot',
    gameKind: 'consensus_vote',
    brief: 'Group Sync: everyone secretly picks who in the squad would crack first under interrogation.',
    promptLabel: 'Pick a squadmate:',
    consensusPrompt: 'Who in your squad would crack first in a precinct interview?',
    cleanRewardCash: 120,
  },
  {
    id: 'dead_drop',
    theme: 'mafia',
    title: 'Dead Drop',
    mechanicType: 'dead_drop',
    gameKind: 'secret_dilemma',
    brief: 'Mini-team secret choice at the subway locker: play it safe or go for the high-stakes envelope.',
    promptLabel: 'Choose your briefcase action:',
    options: [
      'Deliver Intact (+$60 Cash, safe)',
      'Double Drop (+$200 Cash if clean)',
    ],
    cleanRewardCash: 150,
  },
  {
    id: 'pier_44_manifest',
    theme: 'mafia',
    title: 'Pier 44 Manifest',
    mechanicType: 'wire_spot',
    gameKind: 'consensus_vote',
    brief: 'Group Sync: secretly agree on who in the crew could talk their way past customs.',
    promptLabel: 'Pick a squadmate:',
    consensusPrompt: 'Who in your squad could bluff their way past a dock inspector?',
    cleanRewardCash: 110,
  },
  {
    id: 'midtown_numbers',
    theme: 'mafia',
    title: 'Midtown Numbers',
    mechanicType: 'numeric_drop',
    gameKind: 'cipher_puzzle',
    brief: 'Crack the 3-digit safe combination from the bookie’s ledger.',
    promptLabel: 'Enter the 3-digit safe combo:',
    cipherPuzzle: {
      clue: 'Bookie Note: First digit is 4. Second digit is double the first. Third digit is half the first.',
      answer: '482',
      hint: '4, then 4×2 = 8, then 4÷2 = 2.',
    },
    cleanRewardCash: 100,
  },
  {
    id: 'payphone_relay',
    theme: 'mafia',
    title: 'Payphone Word Code',
    mechanicType: 'lantern_relay',
    gameKind: 'wordle_puzzle',
    brief: 'Word Puzzle (Wordle-style): crack the 5-letter drop password over the Queens payphone.',
    promptLabel: 'Guess the 5-letter code:',
    wordleWords: ['PHONE', 'TRACK', 'BADGE', 'NIGHT', 'STAKE'],
    cleanRewardCash: 110,
  },
  {
    id: 'diner_witness',
    theme: 'mafia',
    title: 'Diner Witness',
    mechanicType: 'trivia_sync',
    gameKind: 'player_quiz',
    brief: 'Quiz about your fellow players: match the Day-0 interview clue left in the corner booth.',
    promptLabel: 'Who left the note?',
    options: ['Booth 2', 'Counter Stool', 'Back Patio'],
    cleanRewardCash: 100,
  },
  {
    id: 'armored_detour',
    theme: 'mafia',
    title: 'Bridge Detour',
    mechanicType: 'bearing_drift',
    gameKind: 'tactical_choice',
    brief: 'Reroute the delivery van around a sudden checkpoint on the Manhattan Bridge.',
    promptLabel: 'Pick the detour route:',
    options: ['Williamsburg Ramp', 'Midtown Tunnel'],
    cleanRewardCash: 120,
  },
  {
    id: 'press_room_shred',
    theme: 'mafia',
    title: 'Backroom Shred',
    mechanicType: 'powder_keg',
    gameKind: 'wordle_puzzle',
    brief: 'Word Puzzle (Wordle-style): unlock the shredder room by guessing the 5-letter Syndicate word.',
    promptLabel: 'Guess the 5-letter word:',
    wordleWords: ['ALIBI', 'HEIST', 'BRIBE', 'WIRED', 'CLEAN'],
    cleanRewardCash: 110,
  },
  {
    id: 'union_ballot_box',
    theme: 'mafia',
    title: 'Dockside Ballot Box',
    mechanicType: 'dead_drop',
    gameKind: 'secret_dilemma',
    brief: 'Mini-team secret choice: escort the sealed union box safely or risk a double payout.',
    promptLabel: 'Choose your escort choice:',
    options: [
      'Standard Escort (+$50 Cash)',
      'Risky Shortcut (+$180 if clean)',
    ],
    cleanRewardCash: 120,
  },
  {
    id: 'jazz_club_tab',
    theme: 'mafia',
    title: 'Velvet Lounge Tab',
    mechanicType: 'trivia_sync',
    gameKind: 'player_quiz',
    brief: 'Quiz about your fellow players: match the cryptic bar tab to the crew member’s Day-0 answer.',
    promptLabel: 'Match the regular:',
    options: ['Front Table', 'Piano Corner', 'VIP Booth'],
    cleanRewardCash: 100,
  },
  {
    id: 'garment_truck',
    theme: 'mafia',
    title: 'Garment District Run',
    mechanicType: 'bearing_drift',
    gameKind: 'tactical_choice',
    brief: 'Move two racks of unmarked coats across 7th Avenue without drawing patrol attention.',
    promptLabel: 'Pick your timing:',
    options: ['Early Rush', 'Lunch Shift'],
    cleanRewardCash: 100,
  },
  {
    id: 'precinct_scanner',
    theme: 'mafia',
    title: 'Radio Scanner Sweep',
    mechanicType: 'lantern_relay',
    gameKind: 'cipher_puzzle',
    brief: 'Tune the police scanner to the exact 3-digit federal frequency.',
    promptLabel: 'Enter the 3-digit frequency:',
    cipherPuzzle: {
      clue: 'Dispatcher Tip: Odd numbers only, counting down from 9 in steps of 2 (three digits).',
      answer: '975',
      hint: '9, then 7, then 5.',
    },
    cleanRewardCash: 120,
  },
  {
    id: 'penthouse_safe',
    theme: 'mafia',
    title: 'The Penthouse Safe',
    mechanicType: 'powder_keg',
    gameKind: 'secret_dilemma',
    brief: 'Mini-team risk-vs.-reward: move the Family’s reserve bonds before the warrant clears.',
    promptLabel: 'Pick your vault choice:',
    options: [
      'Take Safe Cut (+$60 Cash)',
      'Clean Sweep (+$220 if clean)',
    ],
    cleanRewardCash: 150,
  },
  {
    id: 'syndicate_connections',
    theme: 'mafia',
    title: 'Borough Connections',
    mechanicType: 'wire_spot',
    gameKind: 'connections_puzzle',
    brief: 'Group the 12 1970s New York terms into 3 hidden Syndicate categories of 4 words each.',
    promptLabel: 'Find 3 groups of 4:',
    connectionsPuzzle: {
      categories: [
        { title: 'NYC Landmarks', words: ['BROOKLYN', 'QUEENS', 'MULBERRY', 'MIDTOWN'] },
        { title: 'Syndicate Gear', words: ['ENVELOPE', 'PAYPHONE', 'BRIEFCASE', 'LEDGER'] },
        { title: 'Federal Threats', words: ['WIRETAP', 'SUBPOENA', 'WARRANT', 'RAID'] },
      ],
    },
    cleanRewardCash: 130,
  },
  {
    id: 'hot_potato_briefcase',
    theme: 'mafia',
    title: 'Drop Threshold',
    mechanicType: 'numeric_drop',
    gameKind: 'threshold_sum',
    brief: 'Hot-Potato Threshold: everyone secretly submits a number from 1–10 so the squad total lands inside the target range.',
    promptLabel: 'Pick your secret number (1–10):',
    thresholdTarget: { minPerPlayer: 4, maxPerPlayer: 6 },
    cleanRewardCash: 110,
  },
  {
    id: 'two_truths_speakeasy',
    theme: 'mafia',
    title: 'Two Truths & a Lie',
    mechanicType: 'trivia_sync',
    gameKind: 'two_truths_lie',
    brief: 'Spot the lie! One player shared two true facts and one bluff—pick out the lie.',
    promptLabel: 'Which statement is the LIE?',
    twoTruthsFallback: {
      playerName: 'A Player',
      statements: [
        'I have broken a bone doing something completely mundane.',
        'I once got lost in my own neighbourhood.',
        'I have appeared on live national television.',
      ],
    },
    cleanRewardCash: 110,
  },
  {
    id: 'wire_emoji_tip',
    theme: 'mafia',
    title: 'Street Emoji Dispatch',
    mechanicType: 'lantern_relay',
    gameKind: 'emoji_cryptogram',
    brief: 'Decode the 3-emoji street tip before the precinct sweeps the block.',
    promptLabel: 'What does this street tip mean?',
    emojiClue: {
      emojis: '🚕 + ☎️ + 💼',
      prompt: 'Decode this Syndicate message:',
      options: [
        'Take a cab to the payphone with the briefcase',
        'Shred the ledger at the laundromat',
        'Cancel tonight’s Sit-Down at the diner',
      ],
      answer: 'Take a cab to the payphone with the briefcase',
    },
    cleanRewardCash: 110,
  },
  {
    id: 'nyc_blackout_estimate',
    theme: 'mafia',
    title: '1970s Blackout Trivia',
    mechanicType: 'bearing_drift',
    gameKind: 'estimation_blitz',
    brief: 'Estimate the exact year of the famous 1970s New York City summer blackout to time the heist.',
    promptLabel: 'Slide to your best estimate:',
    estimationQuestion: {
      question: 'In what year did the famous 1970s New York City summer blackout take place?',
      min: 1970,
      max: 1979,
      unit: '',
      hint: 'It was in the second half of the decade, in the middle of a heatwave.',
      answer: 1977,
      tolerance: 0,
    },
    cleanRewardCash: 120,
  },

  // ================= BLACK FLAG (PIRATES) — 15 MISSIONS =================
  {
    id: 'charting_the_reef',
    theme: 'pirates',
    title: 'Charting the Reef',
    mechanicType: 'bearing_drift',
    gameKind: 'tactical_choice',
    brief: 'Submit hidden compass bearings to thread the shoals. Crown Spies can drift the ship toward the Navy.',
    promptLabel: 'Set your compass bearing:',
    options: ['North-Northwest (Safe Channel)', 'West-Southwest (Deep Current)'],
    cleanRewardCash: 100,
  },
  {
    id: 'powder_keg_watch',
    theme: 'pirates',
    title: 'Powder Keg Watch',
    mechanicType: 'powder_keg',
    gameKind: 'secret_dilemma',
    brief: 'Mini-team secret choice: keep the powder hold safe or risk hauling extra cannon shot.',
    promptLabel: 'Choose your watch action:',
    options: [
      'Vent Safely (+$50 Gold)',
      'Double Load (+$180 Gold if clean)',
    ],
    cleanRewardCash: 100,
  },
  {
    id: 'smugglers_manifest',
    theme: 'pirates',
    title: "Smuggler's Manifest",
    mechanicType: 'trivia_sync',
    gameKind: 'player_quiz',
    brief: 'Quiz about your fellow players: match a crewmate’s Day-0 interview answer to clear the harbour.',
    promptLabel: 'Who gave this answer?',
    options: ['Rum & Cinnamon Casks', 'Silk & Brass Instruments', 'Salt Pork & Tar'],
    cleanRewardCash: 120,
  },
  {
    id: 'signal_lanterns',
    theme: 'pirates',
    title: 'Signal Lanterns',
    mechanicType: 'lantern_relay',
    gameKind: 'cipher_puzzle',
    brief: 'Decode the fleet’s 3-digit lantern flash count across the night horizon.',
    promptLabel: 'Enter the 3-digit flash code:',
    cipherPuzzle: {
      clue: 'Lookout Signal: 1 flash for Port, 5 for Starboard, 3 for Stern. Order: Starboard, Stern, Port.',
      answer: '531',
      hint: 'Starboard (5), Stern (3), Port (1).',
    },
    cleanRewardCash: 120,
  },
  {
    id: 'crows_nest_spyglass',
    theme: 'pirates',
    title: "Crow's Nest Watch",
    mechanicType: 'wire_spot',
    gameKind: 'consensus_vote',
    brief: 'Group Sync: secretly agree on which crewmate would spot a Navy sail first.',
    promptLabel: 'Pick a crewmate:',
    consensusPrompt: 'Who in your crew would spot a hidden trap fastest?',
    cleanRewardCash: 110,
  },
  {
    id: 'sunken_galleon',
    theme: 'pirates',
    title: 'Sunken Galleon Dive',
    mechanicType: 'numeric_drop',
    gameKind: 'tactical_choice',
    brief: 'Haul silver doubloons from the wreck before the tide turns.',
    promptLabel: 'Choose your salvage haul:',
    options: ['Full Iron Coffer', 'Canvas Coin Sack'],
    cleanRewardCash: 130,
  },
  {
    id: 'harbour_blockade',
    theme: 'pirates',
    title: 'Running the Blockade',
    mechanicType: 'bearing_drift',
    gameKind: 'cipher_puzzle',
    brief: 'Calculate the tide window to slip past the Royal Navy patrol boats.',
    promptLabel: 'Enter the 3-digit tide depth:',
    cipherPuzzle: {
      clue: 'Captain’s Chart: Tide rises 2 feet per hour from 10 feet. What is the depth after 3 hours? (Enter 2 digits, e.g. 16 -> 016 or 16; wait: let us ask 3 digits: 240 ÷ 2 = ?)',
      answer: '120',
      hint: 'Half of 240 is 120.',
    },
    cleanRewardCash: 120,
  },
  {
    id: 'tavern_cipher',
    theme: 'pirates',
    title: 'Port Royal Cipher',
    mechanicType: 'trivia_sync',
    gameKind: 'player_quiz',
    brief: 'Quiz about your fellow players: a parchment clue was pinned to the mast—match the Day-0 answer.',
    promptLabel: 'Identify the crewmate:',
    options: ['Dockside Tavern', 'Shipyard Pier', 'Governor’s Quay'],
    cleanRewardCash: 100,
  },
  {
    id: 'bilge_pump_race',
    theme: 'pirates',
    title: 'Bilge Pump Squall',
    mechanicType: 'powder_keg',
    gameKind: 'consensus_vote',
    brief: 'Group Sync: secretly pick who in your crew would complain loudest during a storm.',
    promptLabel: 'Pick a crewmate:',
    consensusPrompt: 'Who in your crew would panic first in a midnight gale?',
    cleanRewardCash: 100,
  },
  {
    id: 'forged_letters',
    theme: 'pirates',
    title: 'Letters of Marque',
    mechanicType: 'wire_spot',
    gameKind: 'wordle_puzzle',
    brief: 'Word Puzzle (Wordle-style): crack the 5-letter harbour seal word in 5 guesses.',
    promptLabel: 'Guess the 5-letter seal word:',
    wordleWords: ['PLANK', 'CHEST', 'FLEET', 'STORM', 'SIREN'],
    cleanRewardCash: 110,
  },
  {
    id: 'cannon_ballast',
    theme: 'pirates',
    title: 'Trim the Ballast',
    mechanicType: 'numeric_drop',
    gameKind: 'tactical_choice',
    brief: 'Rebalance the cargo hold so the ship outruns the pursuing frigate.',
    promptLabel: 'Set ballast weight:',
    options: ['Shift Aft', 'Keep Midships'],
    cleanRewardCash: 100,
  },
  {
    id: 'midnight_longboat',
    theme: 'pirates',
    title: 'Midnight Longboat',
    mechanicType: 'dead_drop',
    gameKind: 'secret_dilemma',
    brief: 'Mini-team secret choice: row supply casks ashore safely or risk a second run for double treasure.',
    promptLabel: 'Choose your landing choice:',
    options: [
      'Single Quiet Run (+$60 Gold)',
      'Double Run (+$200 Gold if clean)',
    ],
    cleanRewardCash: 120,
  },
  {
    id: 'compass_calibration',
    theme: 'pirates',
    title: 'Sextant & Stars',
    mechanicType: 'lantern_relay',
    gameKind: 'wordle_puzzle',
    brief: 'Word Puzzle (Wordle-style): solve the 5-letter navigator’s star word in 5 guesses.',
    promptLabel: 'Guess the 5-letter nautical word:',
    wordleWords: ['NORTH', 'STARS', 'CHART', 'TIDAL', 'SWORD'],
    cleanRewardCash: 110,
  },
  {
    id: 'bottle_dispatch',
    theme: 'pirates',
    title: 'Drifting Bottles',
    mechanicType: 'trivia_sync',
    gameKind: 'player_quiz',
    brief: 'Quiz about your fellow players: a corked bottle washed aboard—match the Day-0 secret inside.',
    promptLabel: 'Whose bottle is this?',
    options: ['Green Glass Bottle', 'Amber Rum Bottle', 'Wax-Sealed Flask'],
    cleanRewardCash: 100,
  },
  {
    id: 'treasure_cove_cache',
    theme: 'pirates',
    title: 'Dead Man’s Cove Cache',
    mechanicType: 'dead_drop',
    gameKind: 'secret_dilemma',
    brief: 'Mini-team secret choice: stow the crew’s chest behind the waterfall or risk raiding the Navy’s stash.',
    promptLabel: 'Choose your cove move:',
    options: [
      'Bury Safely (+$70 Gold)',
      'Raid Navy Stash (+$220 if clean)',
    ],
    cleanRewardCash: 150,
  },
  {
    id: 'fleet_connections',
    theme: 'pirates',
    title: 'Sea-Chest Connections',
    mechanicType: 'wire_spot',
    gameKind: 'connections_puzzle',
    brief: 'Group the 12 nautical words into 3 hidden pirate categories of 4 words each.',
    promptLabel: 'Find 3 groups of 4:',
    connectionsPuzzle: {
      categories: [
        { title: 'Ship Parts', words: ['MAST', 'RUDDER', 'KEEL', 'CROW’S NEST'] },
        { title: 'Pirate Loot', words: ['DOUBLOON', 'RUBY', 'CHEST', 'GOBLET'] },
        { title: 'Sea Hazards', words: ['REEF', 'SQUALL', 'MAELSTROM', 'SHOAL'] },
      ],
    },
    cleanRewardCash: 130,
  },
  {
    id: 'hot_potato_cannon',
    theme: 'pirates',
    title: 'Powder Balance',
    mechanicType: 'numeric_drop',
    gameKind: 'threshold_sum',
    brief: 'Hot-Potato Threshold: everyone secretly submits a number from 1–10 so the squad total lands inside the safe range.',
    promptLabel: 'Pick your secret number (1–10):',
    thresholdTarget: { minPerPlayer: 4, maxPerPlayer: 6 },
    cleanRewardCash: 110,
  },
  {
    id: 'two_truths_galley',
    theme: 'pirates',
    title: 'Two Truths & a Lie',
    mechanicType: 'trivia_sync',
    gameKind: 'two_truths_lie',
    brief: 'Spot the lie! One crewmate shared two true stories and one tall tale—pick out the lie.',
    promptLabel: 'Which statement is the LIE?',
    twoTruthsFallback: {
      playerName: 'A Crewmate',
      statements: [
        'I once missed a flight because I fell asleep at the gate.',
        'I have met a famous film actor in a coffee shop.',
        'I can speak four languages fluently.',
      ],
    },
    cleanRewardCash: 110,
  },
  {
    id: 'bottle_emoji_map',
    theme: 'pirates',
    title: 'Captain’s Emoji Chart',
    mechanicType: 'lantern_relay',
    gameKind: 'emoji_cryptogram',
    brief: 'Decode the 3-emoji treasure chart before the Royal Navy intercepts our coordinates.',
    promptLabel: 'What does this sea chart mean?',
    emojiClue: {
      emojis: '⛵ + 🧭 + 🪙',
      prompt: 'Decode this Black Flag dispatch:',
      options: [
        'Sail by compass to the buried gold',
        'Abandon ship in the harbour fog',
        'Fire a warning shot across the bow',
      ],
      answer: 'Sail by compass to the buried gold',
    },
    cleanRewardCash: 110,
  },
  {
    id: 'galleon_length_estimate',
    theme: 'pirates',
    title: 'Flagship Sizing',
    mechanicType: 'bearing_drift',
    gameKind: 'estimation_blitz',
    brief: 'Estimate the length of Blackbeard’s flagship Queen Anne’s Revenge to calibrate the ambush.',
    promptLabel: 'Slide to your best estimate:',
    estimationQuestion: {
      question: 'Roughly how many feet long was Blackbeard’s flagship Queen Anne’s Revenge?',
      min: 40,
      max: 180,
      unit: 'ft',
      hint: 'Longer than a tennis court (78 ft), shorter than a football pitch.',
      answer: 103,
      tolerance: 10,
    },
    cleanRewardCash: 120,
  },
];

/** The handoff mission, one per theme (dealt by the server on handoff days) */
MISSIONS.push(
  {
    id: 'handoff_traitors',
    theme: 'traitors',
    title: 'The Sealed Letters',
    bucket: 'STRATEGY',
    mechanicType: 'dead_drop',
    gameKind: 'handoff',
    brief:
      'Three sealed letters: some honest, some forged. One of you burns one and passes two on; the other sends one. A forged letter spoils the mission.',
    promptLabel: 'Choose a letter:',
    cleanRewardCash: 100,
  },
  {
    id: 'handoff_mafia',
    theme: 'mafia',
    title: 'The Drop',
    bucket: 'STRATEGY',
    mechanicType: 'dead_drop',
    gameKind: 'handoff',
    brief:
      'Three envelopes: some clean, some marked. One of you ditches one and passes two on; the other makes the drop. A marked envelope spoils the job.',
    promptLabel: 'Choose an envelope:',
    cleanRewardCash: 100,
  },
  {
    id: 'handoff_pirates',
    theme: 'pirates',
    title: 'Passing the Powder',
    bucket: 'STRATEGY',
    mechanicType: 'dead_drop',
    gameKind: 'handoff',
    brief:
      'Three powder kegs: some dry, some soaked. One of you tips one overboard and passes two on; the other loads one. A soaked keg spoils the raid.',
    promptLabel: 'Choose a keg:',
    cleanRewardCash: 100,
  }
);

export function getMissionBucket(mission: MissionDefinition): MissionBucket {
  if (mission.bucket) return mission.bucket;
  if (
    mission.gameKind === 'wordle_puzzle' ||
    mission.gameKind === 'connections_puzzle' ||
    mission.gameKind === 'cipher_puzzle' ||
    mission.gameKind === 'emoji_cryptogram'
  ) {
    return 'PUZZLE';
  }
  if (
    mission.gameKind === 'player_quiz' ||
    mission.gameKind === 'two_truths_lie' ||
    mission.gameKind === 'consensus_vote'
  ) {
    return 'SOCIAL';
  }
  return 'STRATEGY';
}

export function pickDailyMission(
  theme: ThemeId,
  usedMissionIds: string[],
  opts?: {
    lastBucket?: MissionBucket | null;
    allowStrategy?: boolean;
    forceBucket?: MissionBucket;
    allowedBuckets?: MissionBucket[];
    day?: number;
  }
): MissionDefinition {
  // The handoff is only dealt on its own days, never picked at random
  const pool = MISSIONS.filter((m) => m.theme === theme && m.gameKind !== 'handoff');
  let filtered = pool;

  const allowed =
    opts?.allowedBuckets && opts.allowedBuckets.length > 0 ? opts.allowedBuckets : null;
  if (allowed) {
    const byAllowed = filtered.filter((m) => allowed.includes(getMissionBucket(m)));
    if (byAllowed.length > 0) filtered = byAllowed;
  }

  if (opts?.forceBucket) {
    const forced = filtered.filter((m) => getMissionBucket(m) === opts.forceBucket);
    if (forced.length > 0) filtered = forced;
  } else if (opts?.day === 1 && (!allowed || allowed.includes('SOCIAL'))) {
    // Always start Day 1 with a fun, accessible SOCIAL mission
    const socialOnly = filtered.filter((m) => getMissionBucket(m) === 'SOCIAL');
    if (socialOnly.length > 0) filtered = socialOnly;
  } else {
    if (opts?.lastBucket === 'PUZZLE') {
      const nonPuzzle = filtered.filter((m) => getMissionBucket(m) !== 'PUZZLE');
      if (nonPuzzle.length > 0) filtered = nonPuzzle;
    }
    if (opts?.allowStrategy === false) {
      const noStrategy = filtered.filter((m) => getMissionBucket(m) !== 'STRATEGY');
      if (noStrategy.length > 0) filtered = noStrategy;
    }
  }

  const fresh = filtered.filter((m) => !usedMissionIds.includes(m.id));
  const candidates = fresh.length > 0 ? fresh : filtered;
  return candidates[Math.floor(Math.random() * candidates.length)];
}
