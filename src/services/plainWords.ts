import { normalizePreset } from '../../server/src/setupRules.ts';
import type { GameConfig } from '../types/game';
import { hasDangerMeter } from '../config/unlocks.ts';
import { THEMES, type ThemeCopy } from '../config/themes.ts';
import { themeizeText } from './wording.ts';

/**
 * The game's own words, always written as what they do first and their name in brackets, so nobody
 * has to learn a word before they can follow a sentence.
 */
export const WORDS = {
  shield: 'a shield that blocks one normal attack (Night Shield)',
  ballot: 'a double vote (Extra Ballot)',
  audit: 'a check on whether two players are on the same side (The Audit)',
  ledger: 'a look at one player’s vote, or how many Hidden were on a team (The Ledger)',
  spyglass: 'a peek at some of the cards (Spyglass)',
  tool: 'a secret one-use reward (Tool)',
  tools: 'secret one-use rewards (Tools)',
  clue: 'a private clue (Blurry Intel)',
  shortlist: 'the list of players who can be attacked (Shortlist)',
} as const;

const RECEIPTS: Array<[RegExp, string]> = [
  [/^Blurry Intel:/, 'Private clue (Blurry Intel):'],
  [/^Spyglass:/, 'A peek in the chest (Spyglass):'],
  [/^Watchtower:/, 'Your prediction (Watchtower):'],
  [/^The Audit:/, 'Same side or not (The Audit):'],
  [/^The Ledger \(Ballot\):/, 'How they voted (The Ledger):'],
  [/^The Ledger \(Squad\):/, 'Hidden on that team (The Ledger):'],
];

/** Private results are stored with the short name in front; this says what it is. */
export function plainReceipt(text: string, copy?: ThemeCopy): string {
  const themed = copy ? themeizeText(text, copy) : text;
  const hit = RECEIPTS.find(([re]) => re.test(themed));
  if (!hit) return themed;
  const prefix =
    copy && hit[0].source.startsWith('^The Ledger \\(Squad\\)')
      ? `${copy.hiddenFaction} on that team (The Ledger):`
      : hit[1];
  return themed.replace(hit[0], prefix);
}

export interface WordMeaning {
  meaning: string;
  name: string;
}

/** Every special word this game uses, for the rules page. */
export function wordList(config: GameConfig, players: number): WordMeaning[] {
  const investigating = normalizePreset(config.preset) !== 'classic';
  const silencing = Boolean(config.scaling?.silencing);
  const copy = THEMES[config.theme].copy[config.tone];
  return [
    { meaning: 'The players who can be attacked tonight. Everyone sees it', name: 'Shortlist' },
    {
      meaning: `An attack ${copy.hiddenFaction} can use at night.${silencing ? ' A first hit costs a vote; a second takes the player out' : ' It takes the player out'}`,
      name: 'Bullet',
    },
    ...(hasDangerMeter(config)
      ? [
          { meaning: `Rises when missions fail and overnight. When full, ${copy.hiddenFaction} earn a stronger attack`, name: copy.dangerMeterName },
          { meaning: 'That stronger attack: a shield can’t stop it', name: 'Shield-Piercing Bullet' },
        ]
      : []),
    { meaning: 'A secret one-use reward, won in missions', name: 'Tool' },
    { meaning: 'Blocks one normal attack on you', name: 'Night Shield' },
    { meaning: 'Makes your next evening vote count twice', name: 'Extra Ballot' },
    ...(investigating
      ? [
          { meaning: 'Tells you whether two players are on the same side', name: 'The Audit' },
          { meaning: `Shows you one player’s vote, or how many of ${copy.hiddenFaction} were on a team`, name: 'The Ledger' },
        ]
      : []),
    { meaning: 'A true but vague clue that only your team sees after passing a mission', name: 'Blurry Intel' },
    ...(config.scaling?.chest
      ? [{ meaning: 'A private peek at some of the cards in The Chest', name: 'Spyglass' }]
      : []),
    ...(config.missionSquad && players <= 7 && players !== 6
      ? [
          { meaning: 'Someone not on today’s mission, so they can’t have sabotaged it', name: 'Observer' },
          { meaning: 'An Observer’s guess at whether the mission will be sabotaged', name: 'Watchtower' },
        ]
      : []),
    { meaning: 'Hides anything secret on your screen in case someone looks over your shoulder', name: 'Cover ID' },
  ];
}
