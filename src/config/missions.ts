import type { ThemeId } from '../types/game';

export interface MissionDefinition {
  id: string;
  theme: ThemeId;
  title: string;
  mechanicType: 'numeric_drop' | 'trivia_sync' | 'wire_spot' | 'dead_drop' | 'bearing_drift' | 'powder_keg' | 'lantern_relay';
  brief: string;
  promptLabel: string;
  options?: string[];
  cleanRewardCash: number;
}

export const MISSIONS: MissionDefinition[] = [
  // Mafia Deck
  {
    id: 'the_laundry',
    theme: 'mafia',
    title: 'The Laundry',
    mechanicType: 'numeric_drop',
    brief: 'Drop clean cash into the laundromat ledger. Every loyal member deposits $100; Feds can skim the sum.',
    promptLabel: 'Select your ledger drop:',
    options: ['Deposit $100 (Clean)', 'Deposit $50 (Hedge)'],
    cleanRewardCash: 100,
  },
  {
    id: 'alibi_sync',
    theme: 'mafia',
    title: 'Alibi Sync',
    mechanicType: 'trivia_sync',
    brief: 'Coordinate your story before the precinct calls. Pick the exact diner & time from your Day-0 briefing.',
    promptLabel: 'Lock in the squad alibi:',
    options: ['Vesuvio Diner — 11:45 PM', 'Mulberry Bar — 12:15 AM', 'Brooklyn Pier — 01:00 AM'],
    cleanRewardCash: 100,
  },
  {
    id: 'the_wire',
    theme: 'mafia',
    title: 'The Wire',
    mechanicType: 'wire_spot',
    brief: 'Identify which street tip is a planted federal wiretap before the shipment rolls out.',
    promptLabel: 'Flag the compromised tip:',
    options: ['Tip A: Dock 44 shift change', 'Tip B: Truck plate 7X-902', 'Tip C: Warehouse rear padlock'],
    cleanRewardCash: 120,
  },
  {
    id: 'dead_drop',
    theme: 'mafia',
    title: 'Dead Drop',
    mechanicType: 'dead_drop',
    brief: 'Silent split-or-steal briefcase exchange. Cooperate to cool FBI Heat; a Fed can poison the drop.',
    promptLabel: 'Choose your briefcase action:',
    options: ['Deliver Intact', 'Swap Envelope'],
    cleanRewardCash: 150,
  },

  // Pirates Deck
  {
    id: 'charting_the_reef',
    theme: 'pirates',
    title: 'Charting the Reef',
    mechanicType: 'bearing_drift',
    brief: 'Submit hidden compass bearings to thread the shoals. Crown Spies can drift the heading toward the Navy.',
    promptLabel: 'Set your compass bearing:',
    options: ['North-Northwest (Safe Channel)', 'West-Southwest (Deep Current)'],
    cleanRewardCash: 100,
  },
  {
    id: 'powder_keg_watch',
    theme: 'pirates',
    title: 'Powder Keg Watch',
    mechanicType: 'powder_keg',
    brief: 'Keep the hold dry without sparking the fuses. Stay under the risk threshold.',
    promptLabel: 'Assign your watch duty:',
    options: ['Vent the Lower Hold', 'Seal the Hatch'],
    cleanRewardCash: 100,
  },
  {
    id: 'smugglers_manifest',
    theme: 'pirates',
    title: "Smuggler's Manifest",
    mechanicType: 'trivia_sync',
    brief: 'Match the crew’s Day-0 contraband confessions so the harbor master waves the sloop through.',
    promptLabel: 'Verify the cargo manifest:',
    options: ['Rum & Cinnamon Casks', 'Silk & Brass Instruments', 'Salt Pork & Tar'],
    cleanRewardCash: 120,
  },
  {
    id: 'signal_lanterns',
    theme: 'pirates',
    title: 'Signal Lanterns',
    mechanicType: 'lantern_relay',
    brief: 'Relay the fleet’s night code across the rigging. Spies can inject a false flash.',
    promptLabel: 'Flash your signal sequence:',
    options: ['Two Amber, One Green', 'One Red, Two Amber'],
    cleanRewardCash: 120,
  },

  // Traitors (The Castle) Deck
  {
    id: 'the_armoury_run',
    theme: 'traitors',
    title: 'The Armoury Run',
    mechanicType: 'numeric_drop',
    brief: 'Haul gold bars from the crypt back to the castle before dusk. Traitors can secretly drop a decoy weight.',
    promptLabel: 'Choose your gold chest:',
    options: ['Heavy Gold Chest (+100 Gold)', 'Light Satchel (Safe)'],
    cleanRewardCash: 100,
  },
  {
    id: 'breakfast_alibis',
    theme: 'traitors',
    title: 'Breakfast Alibis',
    mechanicType: 'trivia_sync',
    brief: 'Match your group’s Day-0 clues to prove you know your fellow Faithful.',
    promptLabel: 'Lock in the Breakfast clue:',
    options: ['Library Portrait', 'East Battlement', 'Cellar Wine Rack'],
    cleanRewardCash: 100,
  },
  {
    id: 'the_bell_tower',
    theme: 'traitors',
    title: 'The Bell Tower',
    mechanicType: 'lantern_relay',
    brief: 'Ring the exact chime sequence across the highland mist. Traitors can ring off-beat to sabotage.',
    promptLabel: 'Select your chime sequence:',
    options: ['Two Slow, One Fast', 'Three Steady Tolls'],
    cleanRewardCash: 120,
  },
  {
    id: 'the_gold_carriage',
    theme: 'traitors',
    title: 'The Gold Carriage',
    mechanicType: 'dead_drop',
    brief: 'Escort the prize pot across the highland bridge. Deliver intact to lower Traitor Control.',
    promptLabel: 'Choose your carriage action:',
    options: ['Bank Full Prize Pot', 'Hide Reserve Pouch'],
    cleanRewardCash: 150,
  },
];

export function pickDailyMission(theme: ThemeId, recentIds: string[]): MissionDefinition {
  const pool = MISSIONS.filter((m) => m.theme === theme);
  const fresh = pool.filter((m) => !recentIds.includes(m.id));
  const candidates = fresh.length > 0 ? fresh : pool;
  return candidates[Math.floor(Math.random() * candidates.length)];
}
