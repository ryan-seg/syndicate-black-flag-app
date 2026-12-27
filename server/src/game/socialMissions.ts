// Rules v8: Missions 9–14 (Squad Social, All-Against-All, Everyone vs. Traitors)
// and the multi-day sequencing arc across 3–9 day matches. Pure module (no Firebase).
import { themeTerms } from './themeWords.ts';
import type { MissionRewardMode } from '../setupRules.ts';
import { pickDecoyNominee } from './decoyNominee.ts';
import { wheelSpin, type WheelSpin } from './wheel.ts';
import { CHEST_MIN, chestCard, chestCardLabel, chestTarget, readChestChoice, spyglassView, type ChestCard } from './chest.ts';
import { HOT_SPOT_MIN, hotSpotNeeded, readHotSpotCall } from './hotSpot.ts';
import { SPLIT_CLUES_MAX, SPLIT_CLUES_MIN, splitAnswerLabel, splitCluesNeeded } from './splitClues.ts';
import { FAKE_ARTIST_MIN, type SketchEntry } from './mediaMissions.ts';
import {
  BLIND_STOP_BULLSEYE_MS,
  BLIND_STOP_TARGET_MS,
  BLIND_STOP_WINDOW_MS,
  blindSketchLimit,
  blindStopTarget,
  deadMansTarget,
  parseBlindStopChoice,
  parseDeadMansChoice,
  parseWavelengthChoice,
  wavelengthTarget,
  type MediaRevealAudio,
  type MediaRevealPhoto,
} from './varietyMissions.ts';

export type V8MissionId =
  | 'pecking_order'
  | 'the_hand_off'
  | 'the_stash'
  | 'the_hot_seat'
  | 'the_dragnet'
  | 'the_safe_harbour'
  | 'split_clues'
  | 'the_chest'
  | 'hot_spot'
  | 'evidence_locker'
  | 'the_wiretap'
  | 'fake_artist'
  | 'macro_crop'
  | 'reversed_tape'
  | 'blind_sketch'
  | 'wavelength'
  | 'blind_stop'
  | 'dead_mans_switch';

export type MissionArrangement = 'squad' | 'all_against_all' | 'everyone_vs_traitors';

export const WHOLE_LOBBY_MISSIONS = new Set<string>([
  'the_stash',
  'the_hot_seat',
  'the_dragnet',
  'the_safe_harbour',
  'split_clues',
  'the_chest',
  'hot_spot',
  'evidence_locker',
  'the_wiretap',
  'fake_artist',
  'macro_crop',
  'reversed_tape',
  'blind_sketch',
  'wavelength',
  'blind_stop',
]);

export const V8_MISSION_META: Array<{
  id: V8MissionId;
  title: string;
  stage: 'day1' | 'early_mid' | 'mid' | 'mid_late' | 'late';
  arrangement: MissionArrangement;
  summary: string;
}> = [
  {
    id: 'pecking_order',
    title: 'The Pecking Order',
    stage: 'day1',
    arrangement: 'squad',
    summary: 'Answer a playful question together, or take a Side Bet for a Tool draw.',
  },
  {
    id: 'the_hand_off',
    title: 'The Hand-Off',
    stage: 'mid',
    arrangement: 'squad',
    summary: 'Vote which teammate wins a Crate Tool — or Skim the Crate for an Extra Ballot.',
  },
  {
    id: 'the_stash',
    title: 'The Stash',
    stage: 'mid',
    arrangement: 'all_against_all',
    summary: 'Whole-room greed chicken: hold under the Greed Limit so Reach players win the Stash.',
  },
  {
    id: 'the_hot_seat',
    title: 'Who Wrote It?',
    stage: 'mid',
    arrangement: 'all_against_all',
    summary: 'Match the room on 1 anonymous Day 0 Q+A — or Snipe the true author for a Tool.',
  },
  {
    id: 'the_dragnet',
    title: 'The Dragnet',
    stage: 'mid_late',
    arrangement: 'everyone_vs_traitors',
    summary: 'Everyone tags a suspect. Trap a Traitor among the most-tagged and someone secretly wins a Tool.',
  },
  {
    id: 'the_safe_harbour',
    title: 'The Safe Harbour',
    stage: 'mid_late',
    arrangement: 'everyone_vs_traitors',
    summary: 'Spread across Safe Houses to dodge the Traitor Raid and shrink tonight’s Shortlist.',
  },
  {
    id: 'split_clues',
    title: 'Split Clues',
    stage: 'mid',
    arrangement: 'everyone_vs_traitors',
    summary: 'Everyone holds one piece of the answer. Compare pieces in WhatsApp, decide who to believe, then lock in your answer.',
  },
  {
    id: 'the_chest',
    title: 'The Chest',
    stage: 'mid',
    arrangement: 'everyone_vs_traitors',
    summary: 'Secretly add one of your three cards to the chest, then tell the group what it was. You can bluff. Fill it and one player secretly wins the Spyglass, a peek at some of the cards.',
  },
  {
    id: 'hot_spot',
    title: 'Hot Spot',
    stage: 'mid',
    arrangement: 'everyone_vs_traitors',
    summary: 'The wheel puts one player on the spot. They answer a question in WhatsApp, truthfully or not as their secret card says, and everyone else calls it.',
  },
  {
    id: 'evidence_locker',
    title: 'The Evidence Locker',
    stage: 'mid',
    arrangement: 'all_against_all',
    summary: 'Match the room on 1 anonymous Day 0 object photo — or Snipe the photographer for a Tool.',
  },
  {
    id: 'the_wiretap',
    title: 'The Wiretap',
    stage: 'mid',
    arrangement: 'all_against_all',
    summary: 'Match the room on 1 pitch-shifted 2-second voice clip — or Snipe the speaker for a Tool.',
  },
  {
    id: 'fake_artist',
    title: 'The Fake Artist',
    stage: 'mid',
    arrangement: 'everyone_vs_traitors',
    summary: 'Draw a 15-second doodle of the secret word (Hidden only see 4 guesses), then see the others’ and tag the faker.',
  },
  {
    id: 'macro_crop',
    title: 'The Macro Crop',
    stage: 'mid',
    arrangement: 'all_against_all',
    summary: 'A tight zoom on a Day 0 object photo — match the crowd or snipe the owner for a Tool.',
  },
  {
    id: 'reversed_tape',
    title: 'The Reversed Tape',
    stage: 'mid',
    arrangement: 'all_against_all',
    summary: 'A Day 0 voice clip played backwards — match the crowd or snipe the speaker for a Tool.',
  },
  {
    id: 'blind_sketch',
    title: 'The Blind Sketch',
    stage: 'mid',
    arrangement: 'all_against_all',
    summary: 'Draw blind with fading ink. Keep Best-in-Show entries under the Ego Limit to win a Shield.',
  },
  {
    id: 'wavelength',
    title: 'Wavelength',
    stage: 'mid',
    arrangement: 'all_against_all',
    summary: 'Type 1 word to match a trigger word and form matching pairs — or risk a rare Wildcard pair.',
  },
  {
    id: 'blind_stop',
    title: 'The Blind Stop',
    stage: 'mid',
    arrangement: 'all_against_all',
    summary: 'Stopwatch fades at 2s — tap STOP close to your target time. Bet Bullseye (±0.30s) for a top Tool.',
  },
  {
    id: 'dead_mans_switch',
    title: 'The Dead Man’s Switch',
    stage: 'early_mid',
    arrangement: 'squad',
    summary: 'Hold to charge the vault before your hidden overload point — highest banked score wins a Tool.',
  },
];

/** The Pecking Order's question, answered with the name of someone not on the team. */
export const PECKING_ORDER_PROMPTS = [
  'Who here would survive longest on a desert island?',
  'Who here would accidentally join a cult out of pure politeness?',
  'Who here is most likely to arrive 20 minutes early to the wrong venue?',
  'Who here would talk their way out of a speeding ticket?',
  'Who here could actually pull off winning The Traitors?',
  'Who here packs three extra outfits for a two-day trip?',
  'Who here would win an unexpected pub quiz tie-breaker?',
  'Who here is most likely to forget why they walked into a room?',
  'Who here would get befriended by a stray dog within five minutes?',
  'Who here gives the most trustworthy-sounding completely wrong directions?',
  'Who here is most likely to run out of phone battery at the worst moment?',
  'Who here would calmly survive a zombie apocalypse by building a spreadsheet?',
  'Who here takes the longest to pick something on Netflix?',
  'Who here would accidentally reply-all to a company-wide email?',
  'Who here is most likely to strike up a 20-minute chat with a stranger on a train?',
  'Who here makes the boldest takeaway order without checking the menu?',
  'Who here would be first to suggest getting a pet everyone definitely doesn’t need?',
  'Who here could keep a straight face after telling a terrible joke?',
  'Who here is most likely to buy something ridiculous online past 11 PM?',
  'Who here would somehow come back from a quiet weekend away with a dramatic story?',
];

/** Same question for everyone in a game on a given day, and never the same one twice in a game. */
export function peckingOrderPrompt(gameId: string, day: number): string {
  let start = 0;
  for (const ch of String(gameId)) start = (start * 31 + ch.charCodeAt(0)) % 9973;
  return PECKING_ORDER_PROMPTS[(start + Math.max(0, day)) % PECKING_ORDER_PROMPTS.length];
}

export function dragnetNetSize(livingCount: number): number {
  // Never 1: a hit would name a Traitor outright
  if (livingCount <= 11) return 2;
  if (livingCount <= 19) return 3;
  return 4;
}

export function safeHarbourConfig(livingCount: number): {
  houses: number;
  raids: number;
  threshold: number;
} {
  if (livingCount <= 5) return { houses: 3, raids: 1, threshold: 0.6 };
  if (livingCount <= 7) return { houses: 4, raids: 1, threshold: 0.6 };
  if (livingCount <= 9) return { houses: 4, raids: 1, threshold: 0.7 };
  if (livingCount <= 11) return { houses: 4, raids: 2, threshold: 0.65 };
  return { houses: 5, raids: 2, threshold: 0.65 };
}

export function stashConfig(livingCount: number): { toolCount: number; baseLimit: number } {
  const toolCount = livingCount <= 6 ? 1 : livingCount >= 15 ? 3 : 2;
  const baseLimit =
    livingCount >= 7 && livingCount <= 9 ? 2 : Math.max(1, Math.floor(0.22 * livingCount));
  return { toolCount, baseLimit };
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Picks today's mission following the Rules v8 multi-day cadence (with 3–6 day compression):
 * - Day 1: Squad Social (alibi_lineup or pecking_order)
 * - Day 2: Tactical Squad (short_straw, watch_duty, or the_courier at 8+p)
 * - Day 3: All-Against-All (the_stash or the_hot_seat)
 * - Day 4: Everyone vs. Traitors (the_dragnet or the_safe_harbour)
 * - Day 5: Tactical Squad / Hand-Off (the_courier, safehouse_drop, or the_hand_off at 8+p)
 * - Day 6: Unused All-Against-All
 * - Day 7: Late Tactical Squad (silent_veto, blackmail_file, scapegoat_pact)
 * - Day 8+: Unused Everyone vs. Traitors
 * - Split Clues joins the draw on Days 2, 3 and 6 with 4–12 players left, at most once a game
 */
export function pickV8MissionForDay(
  day: number,
  targetDays: number,
  livingCount: number,
  recentIds: string[] = [],
  splitClues = false
): string {
  if (
    splitClues &&
    [2, 3, 6].includes(day) &&
    livingCount >= SPLIT_CLUES_MIN &&
    livingCount <= SPLIT_CLUES_MAX &&
    !recentIds.includes('split_clues') &&
    Math.random() < 1 / 3
  ) {
    return 'split_clues';
  }
  const pickFresh = (pool: string[]) => {
    const fresh = pool.filter((id) => !recentIds.includes(id));
    const src = fresh.length > 0 ? fresh : pool;
    return src[Math.floor(Math.random() * src.length)];
  };

  if (day <= 1) return pickFresh(['alibi_lineup', 'pecking_order']);
  if (day === 2) {
    return pickFresh(livingCount >= 8 ? ['short_straw', 'watch_duty', 'the_courier'] : ['short_straw', 'watch_duty']);
  }
  if (day === 3) return pickFresh(['the_stash', 'the_hot_seat']);
  if (day === 4) return pickFresh(['the_dragnet', 'the_safe_harbour']);
  if (day === 5) {
    if (targetDays <= 5) return pickFresh(['silent_veto', 'scapegoat_pact', 'blackmail_file']);
    return pickFresh(
      livingCount >= 8
        ? ['the_hand_off', 'the_courier', 'safehouse_drop']
        : ['the_courier', 'safehouse_drop']
    );
  }
  if (day === 6) return pickFresh(['the_stash', 'the_hot_seat']);
  if (day === 7) return pickFresh(['silent_veto', 'blackmail_file', 'scapegoat_pact']);
  return pickFresh(['the_dragnet', 'the_safe_harbour']);
}

/** The day a small game was dealt an early group mission, if it was. */
export function dealtGroupDay(
  scaling: { chestDay?: number | null; hotSpotDay?: number | null; varietyDay?: number | null } | null | undefined
): number | null {
  return scaling?.chestDay ?? scaling?.hotSpotDay ?? scaling?.varietyDay ?? null;
}

/** Rules v11: days when everyone plays one mission together, so there are no teams to pick. */
export function isWholeGroupDay(day: number, startingPlayers: number, groupDay?: number | null): boolean {
  // The Chest, Hot Spot, or variety group mission on Day 3 swaps places with Day 4's group mission, so as many leaders get a turn
  if (startingPlayers <= 7 && groupDay === 3 && (day === 3 || day === 4)) return day === 3;
  if (startingPlayers <= 7) return day === 1 || (day >= 4 && day % 2 === 0);
  // 8–11p enter Finale on Day 5, so Day 4 provides their open whole-group variety slot after Day 3 Split Clues
  if (startingPlayers <= 11) return day === 3 || day === 4;
  return day === 3 || day === 5 || day === 8 || day === 10;
}

/**
 * Rules v11 cadence. Split Clues is played once in every game: on Day 1 with 4-7 players, and with
 * more on the first whole-group day from Day 3 when 12 or fewer are left. 8-11 player games get an
 * open whole-group variety/media slot on Day 4 (since Finale starts on Day 5), while 12+ player games
 * use Days 3, 5, 8, and 10. 4-7 player games may be dealt The Chest, Hot Spot, or an open variety
 * group mission on Day 3 (`chestDay`, `hotSpotDay`, `varietyDay`); otherwise either can come up on
 * a later whole-group day. Returns every mission that fits the day, which is also what the mission
 * wheel shows.
 */
export function v11MissionOptions(
  day: number,
  startingPlayers: number,
  livingCount: number,
  recentIds: string[] = [],
  extras: V11MissionExtras = {}
): string[] {
  const pickFresh = (pool: string[]) => {
    const fresh = pool.filter((id) => !recentIds.includes(id));
    return fresh.length > 0 ? fresh : pool;
  };
  const small = startingPlayers <= 7;
  // With 3 left, one Curse would sink The Chest every time
  const chestFits = livingCount >= CHEST_MIN;
  const hotSpotFits = livingCount >= HOT_SPOT_MIN;
  // Which of these two it is was settled when roles were dealt (`dealtMission`)
  if (small && dealtMission(day, livingCount, extras)) {
    return pickFresh([
      ...(extras.chest || extras.chestDay === day ? ['the_chest'] : []),
      ...(extras.hotSpot || extras.hotSpotDay === day ? ['hot_spot'] : []),
    ]);
  }
  const groupDay = dealtGroupDay(extras);
  const forcedDealt = extras.chestDay === day || extras.hotSpotDay === day;
  if (isWholeGroupDay(day, startingPlayers, groupDay) && !forcedDealt) {
    if (!recentIds.includes('split_clues') && livingCount >= SPLIT_CLUES_MIN && livingCount <= SPLIT_CLUES_MAX) {
      return ['split_clues'];
    }
    // The Safe Harbour's prize is a shorter Shortlist, which is already as short as it gets
    // The Dragnet's two names would be half the room or more with fewer than 5 left
    return pickFresh([
      'the_stash',
      'the_hot_seat',
      ...(livingCount >= 5 ? ['the_dragnet'] : []),
      ...(small ? [] : ['the_safe_harbour']),
      ...(extras.chest && chestFits ? ['the_chest'] : []),
      ...(extras.hotSpot && hotSpotFits ? ['hot_spot'] : []),
      ...(extras.hasEvidencePhoto ? ['evidence_locker'] : []),
      ...(extras.hasVoiceClip ? ['the_wiretap'] : []),
      ...(extras.fakeArtist && livingCount >= FAKE_ARTIST_MIN ? ['fake_artist'] : []),
      ...(extras.varietyMissions && extras.hasEvidencePhoto ? ['macro_crop'] : []),
      ...(extras.varietyMissions && extras.hasVoiceClip ? ['reversed_tape'] : []),
      ...(extras.varietyMissions ? ['blind_sketch', 'wavelength', 'blind_stop'] : []),
    ]);
  }
  if (small) {
    if (day === 2) return pickFresh(['short_straw', 'watch_duty', ...(extras.varietyMissions ? ['dead_mans_switch'] : [])]);
    if (day === 3 || day === 4) {
      return pickFresh([
        'alibi_lineup',
        'pecking_order',
        'the_courier',
        'safehouse_drop',
        ...(extras.varietyMissions ? ['dead_mans_switch'] : []),
      ]);
    }
    return pickFresh(
      livingCount <= 5 ? ['silent_veto', 'scapegoat_pact'] : ['silent_veto', 'scapegoat_pact', 'blackmail_file']
    );
  }
  if (day <= 1) return pickFresh(['alibi_lineup', 'pecking_order']);
  if (day === 2) return pickFresh(['short_straw', 'watch_duty', 'the_courier', ...(extras.varietyMissions ? ['dead_mans_switch'] : [])]);
  if (day === 4) return pickFresh(['the_hand_off', 'the_courier', 'safehouse_drop', ...(extras.varietyMissions ? ['dead_mans_switch'] : [])]);
  if (day === 6) return pickFresh(['silent_veto', 'blackmail_file', 'scapegoat_pact']);
  return pickFresh(['short_straw', 'watch_duty', 'safehouse_drop', 'silent_veto', 'blackmail_file', 'scapegoat_pact']);
}

export interface V11MissionExtras {
  chest?: boolean;
  chestDay?: number | null;
  hotSpot?: boolean;
  hotSpotDay?: number | null;
  varietyDay?: number | null;
  hasEvidencePhoto?: boolean;
  hasVoiceClip?: boolean;
  fakeArtist?: boolean;
  varietyMissions?: boolean;
}

/** The Chest or Hot Spot, when a small game was dealt it for this day. */
function dealtMission(day: number, livingCount: number, extras: V11MissionExtras): string | null {
  if (extras.chestDay === day && livingCount >= CHEST_MIN) return 'the_chest';
  if (extras.hotSpotDay === day && livingCount >= HOT_SPOT_MIN) return 'hot_spot';
  return null;
}

/** Today's mission, drawn from `v11MissionOptions`. */
export function pickV11MissionForDay(
  day: number,
  startingPlayers: number,
  livingCount: number,
  recentIds: string[] = [],
  extras: V11MissionExtras = {}
): string {
  const dealt = startingPlayers <= 7 ? dealtMission(day, livingCount, extras) : null;
  if (dealt) return dealt;
  const options = v11MissionOptions(day, startingPlayers, livingCount, recentIds, extras);
  return options[Math.floor(Math.random() * options.length)];
}

export interface V8MissionInput {
  missionId: V8MissionId;
  squadUids: string[];
  submissions: Record<string, any>;
  factions: Record<string, 'LOYAL' | 'HIDDEN' | 'NEUTRAL'>;
  playerNames: Record<string, string>;
  rewardMode: MissionRewardMode;
  failDangerDelta: number;
  dailyMissionCap: number;
  livingUids: string[];
  hotSeatAuthorUid?: string | null;
  /** The Evidence Locker: author UID of the photo, from serverMeta. */
  evidenceAuthorUid?: string | null;
  /** The Wiretap: author UID of the voice clip, from serverMeta. */
  wiretapAuthorUid?: string | null;
  /** The Fake Artist: secret word for the round, from serverMeta. */
  fakeArtistWord?: string | null;
  /** The Fake Artist: drawings locked in before tagging, from serverMeta ('' = skipped). */
  fakeArtistSketches?: Record<string, string> | null;
  /** The Macro Crop: full uncropped photo reveal shown at Evening. */
  macroCropReveal?: MediaRevealPhoto | null;
  /** The Reversed Tape: forward original clip reveal shown at Evening. */
  reversedTapeReveal?: MediaRevealAudio | null;
  /** Blind Stop: optional per-player randomized target milliseconds from serverMeta. */
  blindStopTargets?: Record<string, number> | null;
  /** Split Clues: the whole answer, from serverMeta. */
  splitAnswer?: string | null;
  /** Split Clues: scenario pack id, from serverMeta. */
  splitPackId?: string | null;
  /** The Chest: the cards each player was dealt, from secrets. */
  chestHands?: Record<string, ChestCard[] | null | undefined>;
  /** Hot Spot: who is on the spot, and whether their card said to bluff. */
  hotSpot?: { uid: string; bluff: boolean } | null;
  /** Rules v10: a Dragnet hit pays a Tool, because every clean day already freezes Danger. */
  v10?: boolean;
  /** Today's public nominees (Pecking Order), so a spoofed reveal only names someone pickable. */
  nominees?: string[] | null;
  currentShortlistSize?: number;
  /** Split Clues with the name wheel: everyone who can win the Mystery Prize */
  mysteryPrizeUids?: string[] | null;
  now?: number;
  /** Optional random clue helper supplied by dilemmaMissions.ts */
  buildBlurryIntel: () => string;
  /** Optional theme id for consistent faction/rank/danger wording */
  theme?: string | null;
}

export interface V8Reward {
  uid: string;
  perk?: 'night_shield' | 'extra_ballot' | 'audit' | 'ledger';
  bonusGold?: number;
  note: string;
  /** Won on the wheel in front of everyone; only the winner knows what it is */
  mystery?: boolean;
}

export interface V8MissionOutput {
  passed: boolean;
  dangerDelta: number;
  failureReason: string | null;
  publicReveals: Array<{ uid: string; name: string; display: string }>;
  publicSummary: string;
  rewards: V8Reward[];
  privateIntelByUid: Record<string, string[]>;
  hiddenCausedFailure: boolean;
  /** The team was one choice short of passing (rules v10: half Danger). Same whoever caused it. */
  nearMiss?: boolean;
  freezeTonightDanger?: boolean;
  shrinkNextShortlist?: boolean;
  publicRoomClue?: string;
  caughtUids?: string[];
  prizeSpin?: WheelSpin | null;
  /** The Fake Artist / Blind Sketch: sketches collected in livingUids order for the Evening gallery. */
  sketches?: SketchEntry[];
  /** The Macro Crop: full uncropped photo reveal for Evening. */
  revealPhoto?: MediaRevealPhoto | null;
  /** The Reversed Tape: forward audio reveal for Evening. */
  revealAudio?: MediaRevealAudio | null;
}

/** One choice short of the target, with at least one choice that counted towards it. */
export function isNearMiss(got: number, needed: number): boolean {
  return got > 0 && needed - got === 1;
}

function makeReward(
  uid: string,
  perk: 'night_shield' | 'extra_ballot' | 'audit' | 'ledger',
  rewardMode: MissionRewardMode,
  label: string
): V8Reward {
  if (rewardMode === 'gold_for_auction') {
    const gold = perk === 'night_shield' || perk === 'extra_ballot' ? 2 : 1;
    return { uid, bonusGold: gold, note: `${label}: +${gold} Bonus Gold.` };
  }
  return { uid, perk, note: `${label}: earned ${perk.replace('_', ' ')}.` };
}

export function resolveV8Mission(ctx: V8MissionInput): V8MissionOutput {
  const {
    missionId,
    squadUids,
    submissions,
    factions,
    playerNames,
    rewardMode,
    failDangerDelta,
    dailyMissionCap,
    livingUids,
    theme,
  } = ctx;

  const terms = themeTerms(theme);
  const hiddenLabel = theme ? terms.hiddenRank : 'Hidden player';
  const hiddenDragnet = theme ? terms.hiddenRank : 'Traitor';
  const loyalGroup = theme ? terms.loyalFaction : 'Allies';
  const dangerLabel = theme ? terms.dangerMeter : 'Danger';
  const isHidden = (u: string) => factions[u] === 'HIDDEN';
  const nameOf = (u: string) => playerNames[u] || u;
  const rewards: V8Reward[] = [];
  const privateIntelByUid: Record<string, string[]> = {};
  const addIntel = (u: string, text: string) => {
    (privateIntelByUid[u] ||= []).push(text);
  };
  const deliverSquadIntel = (text: string) => {
    for (const u of squadUids) addIntel(u, text);
  };
  const publicReveals: Array<{ uid: string; name: string; display: string }> = [];

  if (missionId === 'pecking_order') {
    const counts: Record<string, number> = {};
    const sideBetters: Array<{ uid: string; pick: string }> = [];
    const spoilers: string[] = [];
    const mentions: Record<string, number> = {};

    for (const u of squadUids) {
      const sub = submissions[u];
      const ch = sub?.choice || 'lock_group';
      const pick = String(sub?.targetUid || '');
      if (pick) mentions[pick] = (mentions[pick] || 0) + 1;
      if (ch === 'spoil_ballot' && isHidden(u)) {
        spoilers.push(u);
      } else if (ch === 'side_bet') {
        sideBetters.push({ uid: u, pick });
      } else if (pick) {
        counts[pick] = (counts[pick] || 0) + 1;
      }
    }

    const preRanked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    const consensus = preRanked[0]?.[0] || Object.keys(mentions)[0] || '';
    if (consensus && spoilers.length > 0) {
      counts[consensus] = Math.max(0, (counts[consensus] || 0) - spoilers.length);
    }
    const topCount = consensus ? counts[consensus] || 0 : 0;
    const needed = Math.ceil(squadUids.length / 2);
    const passed = topCount >= needed;

    for (const u of squadUids) {
      const sub = submissions[u];
      const ch = sub?.choice || 'lock_group';
      // As in The Alibi Lineup: a failure shows the names but not who took a Side Bet
      const tag = (label: string) => (passed ? ` (${label})` : '');
      if (ch === 'spoil_ballot' && isHidden(u)) {
        // Plausible runner-up display for spoilers in 3p squads (avoids unanimity paradox)
        const shown = pickDecoyNominee({
          uid: u,
          consensusUid: consensus,
          nominees: ctx.nominees,
          mentionedUids: Object.keys(mentions),
          squadUids,
          livingUids,
          preferRunnerUp: squadUids.length <= 3,
        });
        publicReveals.push({ uid: u, name: nameOf(u), display: `${nameOf(shown)}${tag('Group Pick')}` });
      } else if (ch === 'side_bet') {
        publicReveals.push({
          uid: u,
          name: nameOf(u),
          display: `${sub?.targetUid ? nameOf(sub.targetUid) : '—'}${tag('Side Bet')}`,
        });
      } else {
        publicReveals.push({
          uid: u,
          name: nameOf(u),
          display: `${sub?.targetUid ? nameOf(sub.targetUid) : '—'}${tag('Group Pick')}`,
        });
      }
    }

    if (passed) {
      deliverSquadIntel(ctx.buildBlurryIntel());
      const validBetters = sideBetters.filter((s) => s.pick && s.pick !== consensus);
      if (validBetters.length > 0) {
        const winner = shuffle(validBetters)[0];
        rewards.push(makeReward(winner.uid, 'audit', rewardMode, 'Pecking Order Side Bet'));
      }
      return {
        passed: true,
        dangerDelta: 0,
        failureReason: null,
        publicReveals,
        publicSummary: `Passed: enough Group Picks matched on ${nameOf(consensus)}.`,
        rewards,
        privateIntelByUid,
        hiddenCausedFailure: false,
      };
    }
    return {
      passed: false,
      dangerDelta: failDangerDelta,
      failureReason: `Failed: needed ${needed} matching Group Picks.`,
      publicReveals,
      publicSummary: `Failed: needed ${needed} matching Group Picks.`,
      rewards,
      privateIntelByUid,
      hiddenCausedFailure: spoilers.length > 0,
      nearMiss: isNearMiss(topCount, needed),
    };
  }

  if (missionId === 'the_hand_off') {
    const votes: Record<string, number> = {};
    const skimmers: string[] = [];
    const riggers: string[] = [];
    for (const u of squadUids) {
      const sub = submissions[u];
      const ch = sub?.choice || 'back_teammate';
      const target = String(sub?.targetUid || '');
      if (ch === 'rig_crate' && isHidden(u)) {
        riggers.push(u);
      } else if (ch === 'skim_crate') {
        skimmers.push(u);
      } else if (target && target !== u && squadUids.includes(target)) {
        votes[target] = (votes[target] || 0) + 1;
      }
    }
    const ranked = Object.entries(votes).sort((a, b) => b[1] - a[1]);
    const leader = ranked[0]?.[0] || squadUids[0];
    if (leader && riggers.length > 0) {
      votes[leader] = Math.max(0, (votes[leader] || 0) - riggers.length);
    }
    const topCount = leader ? votes[leader] || 0 : 0;
    const needed = Math.ceil(squadUids.length / 2);
    const passed = topCount >= needed && Boolean(leader);

    for (const u of squadUids) {
      const sub = submissions[u];
      const ch = sub?.choice || 'back_teammate';
      if (!passed) {
        // The votes shown could add up to a pass, which would prove that someone rigged it
        publicReveals.push({ uid: u, name: nameOf(u), display: 'Sealed' });
      } else if (ch === 'rig_crate' && isHidden(u)) {
        // You can't back yourself, so a rigger who leads the vote is shown backing a teammate
        const ownPick = String(sub?.targetUid || '');
        const teammates = squadUids.filter((m) => m !== u);
        const shown =
          leader !== u ? leader : teammates.includes(ownPick) ? ownPick : teammates[0] ?? leader;
        publicReveals.push({ uid: u, name: nameOf(u), display: `Backed ${nameOf(shown)}` });
      } else if (ch === 'skim_crate') {
        publicReveals.push({ uid: u, name: nameOf(u), display: 'Skim the Crate' });
      } else {
        publicReveals.push({
          uid: u,
          name: nameOf(u),
          display: `Backed ${sub?.targetUid ? nameOf(sub.targetUid) : '—'}`,
        });
      }
    }

    if (passed) {
      rewards.push(
        makeReward(
          leader,
          Math.random() < 0.5 ? 'night_shield' : 'ledger',
          rewardMode,
          'Hand-Off Crate'
        )
      );
      for (const s of skimmers) {
        rewards.push(makeReward(s, 'extra_ballot', rewardMode, 'Skim the Crate'));
      }
      deliverSquadIntel(ctx.buildBlurryIntel());
      return {
        passed: true,
        dangerDelta: 0,
        failureReason: null,
        publicReveals,
        publicSummary: `Passed: ${nameOf(leader)} received the Crate Tool.`,
        rewards,
        privateIntelByUid,
        hiddenCausedFailure: false,
      };
    }
    return {
      passed: false,
      dangerDelta: failDangerDelta,
      failureReason: `Failed: needed ${needed} votes for one teammate.`,
      publicReveals,
      publicSummary: `Failed: Crate lost (needed ${needed} votes for one teammate).`,
      rewards,
      privateIntelByUid,
      hiddenCausedFailure: riggers.length > 0,
      nearMiss: isNearMiss(topCount, needed),
    };
  }

  if (missionId === 'the_stash') {
    const cfg = stashConfig(livingUids.length);
    let limit = cfg.baseLimit;
    let greed = 0;
    const reachers: string[] = [];
    const guards: string[] = [];
    const dipReveals: Array<{ display: string }> = [];

    for (const u of livingUids) {
      const ch = submissions[u]?.choice || 'hold_back';
      if (ch === 'double_dip' && isHidden(u)) {
        greed += 1; // Guardrail: +1 per Traitor (not +2) so Traitors can't solo-bust with 0 Reach
        const reveal = { uid: u, name: nameOf(u), display: 'Hold Back' };
        dipReveals.push(reveal);
        publicReveals.push(reveal);
      } else if (ch === 'reach') {
        greed += 1;
        reachers.push(u);
        publicReveals.push({ uid: u, name: nameOf(u), display: 'Reach for Stash' });
      } else if (ch === 'guard') {
        limit += 1;
        guards.push(u);
        publicReveals.push({ uid: u, name: nameOf(u), display: 'Guard the Door' });
      } else {
        publicReveals.push({ uid: u, name: nameOf(u), display: 'Hold Back' });
      }
    }

    const passed = greed <= limit;
    if (passed) {
      const winners = shuffle(reachers).slice(0, cfg.toolCount);
      winners.forEach((w, idx) => {
        const perk = idx === 0 ? 'night_shield' : idx === 1 ? 'audit' : 'ledger';
        rewards.push(makeReward(w, perk, rewardMode, 'The Stash'));
      });
      if (guards.length > 0) {
        const luckyGuard = shuffle(guards)[0];
        addIntel(luckyGuard, ctx.buildBlurryIntel());
      }
      return {
        passed: true,
        dangerDelta: 0,
        failureReason: null,
        publicReveals,
        publicSummary: `Room Held! (${reachers.length} Reached, Limit ${limit}).`,
        rewards,
        privateIntelByUid,
        hiddenCausedFailure: false,
      };
    }
    // The choices shown must add up to a bust, or they would prove a "Hold Back" player lied
    let shownReach = reachers.length;
    for (const reveal of dipReveals) {
      if (shownReach > limit) break;
      reveal.display = 'Reach for Stash';
      shownReach++;
    }
    return {
      passed: false,
      dangerDelta: dailyMissionCap,
      failureReason: `Stash Busted! Greed exceeded limit (${limit}).`,
      publicReveals,
      publicSummary: `Stash Busted! ${shownReach} Reached, Limit ${limit}.`,
      rewards,
      privateIntelByUid,
      hiddenCausedFailure: dipReveals.length > 0,
      nearMiss: shownReach - limit === 1,
    };
  }

  if (
    missionId === 'the_hot_seat' ||
    missionId === 'evidence_locker' ||
    missionId === 'the_wiretap' ||
    missionId === 'macro_crop' ||
    missionId === 'reversed_tape'
  ) {
    const sourceUid =
      missionId === 'evidence_locker' || missionId === 'macro_crop'
        ? ctx.evidenceAuthorUid
        : missionId === 'the_wiretap' || missionId === 'reversed_tape'
          ? ctx.wiretapAuthorUid
          : ctx.hotSeatAuthorUid;
    const sourceLabel =
      missionId === 'evidence_locker'
        ? 'Photographer'
        : missionId === 'macro_crop'
          ? 'Owner'
          : missionId === 'the_wiretap' || missionId === 'reversed_tape'
            ? 'Voice'
            : 'Author';
    const rewardPrefix =
      missionId === 'evidence_locker'
        ? 'Evidence Locker'
        : missionId === 'macro_crop'
          ? 'The Macro Crop'
          : missionId === 'the_wiretap'
            ? 'The Wiretap'
            : missionId === 'reversed_tape'
              ? 'The Reversed Tape'
              : 'Who Wrote It?';
    const snipeAltTool = missionId === 'reversed_tape' ? 'audit' : 'ledger';
    const mediaReveals = {
      ...(missionId === 'macro_crop' && ctx.macroCropReveal ? { revealPhoto: ctx.macroCropReveal } : {}),
      ...(missionId === 'reversed_tape' && ctx.reversedTapeReveal ? { revealAudio: ctx.reversedTapeReveal } : {}),
    };
    const crowdCounts: Record<string, number> = {};
    const correctSnipers: string[] = [];
    let muddyUsed = false;

    for (const u of livingUids) {
      const sub = submissions[u];
      const ch = sub?.choice || 'crowd';
      const pick = String(sub?.targetUid || '');
      if (ch === 'muddy' && isHidden(u)) {
        muddyUsed = true;
        publicReveals.push({
          uid: u,
          name: nameOf(u),
          display: `${pick ? nameOf(pick) : '—'} (Crowd)`,
        });
      } else if (ch === 'snipe') {
        // The source knows the answer, so betting on themselves wins nothing
        if (sourceUid && pick === sourceUid && u !== pick) correctSnipers.push(u);
        publicReveals.push({
          uid: u,
          name: nameOf(u),
          display: `${pick ? nameOf(pick) : '—'} (Snipe)`,
        });
      } else {
        if (pick) crowdCounts[pick] = (crowdCounts[pick] || 0) + 1;
        publicReveals.push({
          uid: u,
          name: nameOf(u),
          display: `${pick ? nameOf(pick) : '—'} (Crowd)`,
        });
      }
    }

    const ranked = Object.entries(crowdCounts).sort((a, b) => b[1] - a[1]);
    const muddyPenalty = muddyUsed ? (livingUids.length >= 14 ? 2 : 1) : 0; // Capped room-wide!
    const topCount = Math.max(0, (ranked[0]?.[1] || 0) - muddyPenalty);
    const needed = Math.max(2, Math.ceil(0.4 * livingUids.length));
    const passed = topCount >= needed;

    // As in The Alibi Lineup: a failure shows the names but not who was sniping
    if (!passed) for (const r of publicReveals) r.display = r.display.replace(/ \((Crowd|Snipe)\)$/, '');

    if (passed) {
      if (correctSnipers.length > 0) {
        for (const s of shuffle(correctSnipers).slice(0, 2)) {
          rewards.push(
            makeReward(
              s,
              Math.random() < 0.5 ? 'extra_ballot' : snipeAltTool,
              rewardMode,
              `${rewardPrefix} Snipe`
            )
          );
        }
      } else {
        const crowdVoters = livingUids.filter((u) => (submissions[u]?.choice || 'crowd') === 'crowd');
        if (crowdVoters.length > 0) {
          const lucky = shuffle(crowdVoters)[0];
          rewards.push(makeReward(lucky, 'extra_ballot', rewardMode, `${rewardPrefix} Crowd Bonus`));
        }
      }
      return {
        passed: true,
        dangerDelta: 0,
        failureReason: null,
        publicReveals,
        publicSummary: `Room Passed: enough of you agreed. ${sourceLabel}: ${
          sourceUid ? nameOf(sourceUid) : 'Unknown'
        }.`,
        rewards,
        privateIntelByUid,
        hiddenCausedFailure: false,
        ...mediaReveals,
      };
    }

    // Guardrail: on Room Fail, at most 1 random correct Sniper gets a consolation Extra Ballot (or Bonus Gold)
    if (correctSnipers.length > 0) {
      const consolation = shuffle(correctSnipers)[0];
      rewards.push(makeReward(consolation, 'extra_ballot', rewardMode, `${rewardPrefix} Consolation`));
    }
    return {
      passed: false,
      dangerDelta: dailyMissionCap,
      failureReason: `Room Failed: needed ${needed} matching Crowd votes.`,
      publicReveals,
      publicSummary: `Room Failed: needed ${needed} matching Crowd votes. ${sourceLabel}: ${
        sourceUid ? nameOf(sourceUid) : 'Unknown'
      }.`,
      rewards,
      privateIntelByUid,
      hiddenCausedFailure: muddyUsed,
      nearMiss: isNearMiss(topCount, needed),
      ...mediaReveals,
    };
  }

  if (missionId === 'blind_sketch') {
    const sketches: SketchEntry[] = [];
    const straightUids: string[] = [];
    const entrants: string[] = [];
    let smudgeCount = 0;
    const limit = blindSketchLimit(livingUids.length);

    for (const u of livingUids) {
      const sub = submissions[u];
      const dataUrl = typeof sub?.sketchDataUrl === 'string' ? sub.sketchDataUrl : '';
      if (dataUrl.startsWith('data:image/') && dataUrl.length < 60_000) {
        sketches.push({ uid: u, name: nameOf(u), dataUrl });
      }
      const ch = sub?.choice || 'straight';
      if (ch === 'smudge' && isHidden(u)) {
        smudgeCount += 1;
        straightUids.push(u);
        publicReveals.push({ uid: u, name: nameOf(u), display: 'Submitted Straight' });
      } else if (ch === 'best_in_show') {
        entrants.push(u);
        publicReveals.push({ uid: u, name: nameOf(u), display: 'Best-in-Show' });
      } else {
        straightUids.push(u);
        publicReveals.push({ uid: u, name: nameOf(u), display: 'Submitted Straight' });
      }
    }

    const totalEgo = entrants.length + smudgeCount;
    const passed = totalEgo <= limit;

    if (passed) {
      const prizeCount = livingUids.length >= 12 ? 2 : 1;
      for (const w of shuffle(entrants).slice(0, prizeCount)) {
        rewards.push(
          makeReward(
            w,
            Math.random() < 0.5 ? 'night_shield' : 'audit',
            rewardMode,
            'Blind Sketch Best-in-Show'
          )
        );
      }
      if (straightUids.length > 0) {
        const clueWinner = shuffle(straightUids)[0];
        privateIntelByUid[clueWinner] = [ctx.buildBlurryIntel()];
      }
      return {
        passed: true,
        dangerDelta: 0,
        failureReason: null,
        publicReveals,
        publicSummary: `Gallery Opened! ${entrants.length} entered Best-in-Show (Limit ${limit}).`,
        rewards,
        privateIntelByUid,
        hiddenCausedFailure: false,
        sketches,
      };
    }

    // A failure shows neither who entered nor how many: "1 entered, limit 1" would prove sabotage
    for (const r of publicReveals) r.display = 'Sketched';
    return {
      passed: false,
      dangerDelta: dailyMissionCap,
      failureReason: `Too many egos! Limit was ${limit}.`,
      publicReveals,
      publicSummary: `Gallery Overbooked! Best-in-Show went over the limit of ${limit}. Who entered stays sealed.`,
      rewards,
      privateIntelByUid,
      hiddenCausedFailure: smudgeCount > 0,
      nearMiss: totalEgo - limit === 1,
      sketches,
    };
  }

  if (missionId === 'wavelength') {
    const allWords: Record<string, string[]> = {};
    const syncWords: Record<string, string[]> = {};
    const wildcards: Array<{ uid: string; word: string }> = [];
    let ghostUsed = false;

    for (const u of livingUids) {
      const parsed = parseWavelengthChoice(submissions[u]?.choice);
      if (!parsed) {
        publicReveals.push({ uid: u, name: nameOf(u), display: '—' });
        continue;
      }
      const mode = parsed.mode === 'ghost' && !isHidden(u) ? 'sync' : parsed.mode;
      (allWords[parsed.word] ||= []).push(u);
      const shownWord = parsed.word.charAt(0).toUpperCase() + parsed.word.slice(1);
      if (mode === 'ghost') {
        ghostUsed = true;
        publicReveals.push({ uid: u, name: nameOf(u), display: `${shownWord} (Sync)` });
      } else if (mode === 'wildcard') {
        wildcards.push({ uid: u, word: parsed.word });
        publicReveals.push({ uid: u, name: nameOf(u), display: `${shownWord} (Wildcard)` });
      } else {
        (syncWords[parsed.word] ||= []).push(u);
        publicReveals.push({ uid: u, name: nameOf(u), display: `${shownWord} (Sync)` });
      }
    }

    const clusters = Object.entries(syncWords)
      .filter(([, uids]) => uids.length >= 2)
      .sort((a, b) => b[1].length - a[1].length);
    const matchedSyncUids = clusters.flatMap(([, uids]) => uids);
    const needed = wavelengthTarget(livingUids.length);
    const passed = matchedSyncUids.length >= needed;
    const summaryWords = Object.entries(allWords)
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 4)
      .map(([w, uids]) => `${w.charAt(0).toUpperCase() + w.slice(1)} ×${uids.length}`)
      .join(' · ');

    if (!passed) {
      // Hide (Sync)/(Wildcard) on fail so Ghost Word stays completely invisible
      for (const r of publicReveals) r.display = r.display.replace(/ \((Sync|Wildcard)\)$/, '');
    }

    // Exact-pair Wildcards win even if the room splits — capped to 1 random winner to prevent pair-farming
    const winningWildcards = wildcards.filter((wc) => (allWords[wc.word]?.length || 0) === 2);
    if (winningWildcards.length > 0) {
      const lucky = shuffle(winningWildcards)[0];
      rewards.push(makeReward(lucky.uid, 'ledger', rewardMode, 'Wavelength Rare Pair'));
    }

    if (passed) {
      const topCluster = clusters[0]?.[1] || [];
      if (topCluster.length > 0) {
        const lucky = shuffle(topCluster)[0];
        rewards.push(
          makeReward(
            lucky,
            Math.random() < 0.5 ? 'extra_ballot' : 'night_shield',
            rewardMode,
            'Wavelength Sync'
          )
        );
      }
      return {
        passed: true,
        dangerDelta: 0,
        failureReason: null,
        publicReveals,
        // No matched count: fewer than the words on show would prove a Ghost Word
        publicSummary: `In Sync! Enough of you matched (${summaryWords || 'none'}).`,
        rewards,
        privateIntelByUid,
        hiddenCausedFailure: false,
      };
    }

    return {
      passed: false,
      dangerDelta: dailyMissionCap,
      failureReason: 'Wavelength missed: not enough matching words.',
      publicReveals,
      publicSummary: `Out of Sync! Needed ${needed} matched words${summaryWords ? ` (${summaryWords})` : ''}.`,
      rewards,
      privateIntelByUid,
      hiddenCausedFailure: ghostUsed,
      nearMiss: isNearMiss(matchedSyncUids.length, needed),
    };
  }

  if (missionId === 'blind_stop') {
    const bullseyeHits: Array<{ uid: string; diff: number }> = [];
    const allHits: Array<{ uid: string; diff: number }> = [];

    for (const u of livingUids) {
      const parsed = parseBlindStopChoice(submissions[u]?.choice);
      if (!parsed) {
        publicReveals.push({ uid: u, name: nameOf(u), display: 'No tap ✗' });
        continue;
      }
      const targetMs = Number(ctx.blindStopTargets?.[u]) || BLIND_STOP_TARGET_MS;
      const diff = Math.abs(parsed.ms - targetMs);
      const limit = parsed.mode === 'bullseye' ? BLIND_STOP_BULLSEYE_MS : BLIND_STOP_WINDOW_MS;
      const ok = diff <= limit;
      const sec = (parsed.ms / 1000).toFixed(2);
      const targetLabel = targetMs !== BLIND_STOP_TARGET_MS ? ` / ${(targetMs / 1000).toFixed(2)}s` : '';
      const badge = parsed.mode === 'bullseye' ? ' (Bullseye)' : '';
      publicReveals.push({
        uid: u,
        name: nameOf(u),
        display: `${sec}s${targetLabel} ${ok ? '✓' : '✗'}${badge}`,
      });
      if (ok) {
        allHits.push({ uid: u, diff });
        if (parsed.mode === 'bullseye') bullseyeHits.push({ uid: u, diff });
      }
    }

    const needed = blindStopTarget(livingUids.length);
    const passed = allHits.length >= needed;

    if (passed) {
      if (bullseyeHits.length > 0) {
        const best = bullseyeHits.sort((a, b) => a.diff - b.diff)[0];
        rewards.push(
          makeReward(
            best.uid,
            Math.random() < 0.5 ? 'night_shield' : 'audit',
            rewardMode,
            'Blind Stop Bullseye'
          )
        );
      } else if (allHits.length > 0) {
        const best = allHits.sort((a, b) => a.diff - b.diff)[0];
        rewards.push(makeReward(best.uid, 'extra_ballot', rewardMode, 'Blind Stop Closest'));
      }
      return {
        passed: true,
        dangerDelta: 0,
        failureReason: null,
        publicReveals,
        publicSummary: `Right on Time! ${allHits.length}/${needed} hit their target.`,
        rewards,
        privateIntelByUid,
        hiddenCausedFailure: false,
      };
    }

    return {
      passed: false,
      dangerDelta: dailyMissionCap,
      failureReason: `Missed the beat: ${allHits.length}/${needed} on time.`,
      publicReveals,
      publicSummary: `Off the Beat! Only ${allHits.length}/${needed} landed inside the window.`,
      rewards,
      privateIntelByUid,
      hiddenCausedFailure: false,
      nearMiss: isNearMiss(allHits.length, needed),
    };
  }

  if (missionId === 'dead_mans_switch') {
    const target = deadMansTarget(squadUids.length);
    let total = 0;
    let shortCircuitUsed = false;
    const bankers: Array<{ uid: string; pts: number }> = [];

    for (const u of squadUids) {
      const parsed = parseDeadMansChoice(submissions[u]?.choice);
      if (!parsed) {
        publicReveals.push({ uid: u, name: nameOf(u), display: 'Missed (0)' });
        continue;
      }
      if (parsed.kind === 'short_circuit' && isHidden(u)) {
        shortCircuitUsed = true;
        publicReveals.push({ uid: u, name: nameOf(u), display: 'Overloaded (0)' });
      } else if (parsed.kind === 'bust' || parsed.kind === 'short_circuit') {
        publicReveals.push({ uid: u, name: nameOf(u), display: 'Overloaded (0)' });
      } else {
        total += parsed.pts;
        bankers.push({ uid: u, pts: parsed.pts });
        publicReveals.push({ uid: u, name: nameOf(u), display: `Banked ${parsed.pts}` });
      }
    }

    const passed = total >= target;
    if (passed) {
      const high = bankers.filter((b) => b.pts >= 6).sort((a, b) => b.pts - a.pts);
      if (high.length > 0) {
        const topScore = high[0].pts;
        const winner = shuffle(high.filter((b) => b.pts === topScore))[0];
        rewards.push(
          makeReward(
            winner.uid,
            Math.random() < 0.5 ? 'night_shield' : 'ledger',
            rewardMode,
            'Dead Man’s Switch Top Bank'
          )
        );
      }
      const clue = ctx.buildBlurryIntel();
      for (const u of squadUids) {
        privateIntelByUid[u] = [clue];
      }
      return {
        passed: true,
        dangerDelta: 0,
        failureReason: null,
        publicReveals,
        publicSummary: `Vault Cracked! Banked ${total}/${target} pts.`,
        rewards,
        privateIntelByUid,
        hiddenCausedFailure: false,
      };
    }

    return {
      passed: false,
      dangerDelta: failDangerDelta,
      failureReason: `Vault stayed shut (${total}/${target} pts).`,
      publicReveals,
      publicSummary: `Vault Locked! Banked ${total}/${target} pts.`,
      rewards,
      privateIntelByUid,
      hiddenCausedFailure: shortCircuitUsed,
      nearMiss: total > 0 && target - total <= 2,
    };
  }

  if (missionId === 'fake_artist') {
    const sketches: SketchEntry[] = [];
    const tags: Record<string, number> = {};
    const accusedByTarget: Record<string, string[]> = {};
    // Always preserve livingUids order so sketches are never grouped by side
    for (const u of livingUids) {
      const sub = submissions[u];
      const dataUrl = String(ctx.fakeArtistSketches?.[u] ?? sub?.sketchDataUrl ?? '');
      if (dataUrl.startsWith('data:image/') && dataUrl.length < 60_000) {
        sketches.push({ uid: u, name: nameOf(u), dataUrl });
      }
      const target = String(sub?.targetUid || '');
      if (target && target !== u && livingUids.includes(target)) {
        tags[target] = (tags[target] || 0) + 1;
        (accusedByTarget[target] ||= []).push(u);
      }
    }
    const netSize = dragnetNetSize(livingUids.length);
    const topUids = shuffle(Object.entries(tags))
      .sort((a, b) => b[1] - a[1])
      .slice(0, netSize)
      .map(([uid]) => uid);
    const caughtHidden = topUids.filter((u) => isHidden(u));
    const passed = caughtHidden.length > 0;
    const wordSuffix = ctx.fakeArtistWord ? ` Secret word: ${ctx.fakeArtistWord}.` : '';

    if (passed) {
      const names = topUids.map(nameOf).join(', ');
      const voters = [...new Set(caughtHidden.flatMap((h) => accusedByTarget[h] || []))];
      if (voters.length > 0) {
        const winner = shuffle(voters)[0];
        rewards.push(
          makeReward(
            winner,
            Math.random() < 0.5 ? 'night_shield' : 'audit',
            rewardMode,
            'Fake Artist Catch'
          )
        );
      }
      return {
        passed: true,
        dangerDelta: 0,
        failureReason: null,
        publicReveals: [{ uid: 'room', name: 'Fake Artist Result', display: `Caught: [${names}]` }],
        publicSummary: `Fake Artist Caught! At least 1 ${hiddenLabel} is among ${names}.${wordSuffix}`,
        rewards,
        privateIntelByUid,
        hiddenCausedFailure: false,
        sketches,
      };
    }

    return {
      passed: false,
      dangerDelta: dailyMissionCap,
      failureReason: 'The Fake Artist blended in.',
      publicReveals: [],
      publicSummary: `The Fake Artist blended in!${wordSuffix} (Suspect tags stay sealed.)`,
      rewards,
      privateIntelByUid,
      hiddenCausedFailure: false,
      sketches,
    };
  }

  if (missionId === 'the_dragnet') {
    const k = dragnetNetSize(livingUids.length);
    const tags: Record<string, number> = {};
    for (const u of livingUids) {
      const target = String(submissions[u]?.targetUid || '');
      if (target && target !== u && livingUids.includes(target)) {
        tags[target] = (tags[target] || 0) + 1;
      }
    }
    // Random tiebreak for the Kth slot
    const topK = shuffle(Object.entries(tags))
      .sort((a, b) => b[1] - a[1])
      .slice(0, k)
      .map(([u]) => u);
    const hit = topK.some(isHidden);
    const hiddenLivingCount = livingUids.filter(isHidden).length;

    if (hit) {
      // If the tags all landed on fewer players, random names fill the net
      const others = shuffle(livingUids.filter((u) => !topK.includes(u)));
      const names = [...topK, ...others].slice(0, k).map(nameOf).sort().join(', ');
      const omitFreeze = livingUids.length <= 5 && hiddenLivingCount === 1;
      if (ctx.v10) {
        // Private to the winner, who may be on either side
        const taggers = livingUids.filter((u) => topK.includes(String(submissions[u]?.targetUid || '')));
        const lucky = shuffle(taggers)[0];
        if (lucky) {
          rewards.push(makeReward(lucky, Math.random() < 0.5 ? 'audit' : 'ledger', rewardMode, 'The Dragnet'));
        }
      }
      const clue = `DRAGNET HIT: At least one ${hiddenDragnet} is among [${names}]!`;
      return {
        passed: true,
        dangerDelta: 0,
        failureReason: null,
        publicReveals: [{ uid: 'room', name: 'Dragnet Result', display: `Hit: [${names}]` }],
        publicSummary: ctx.v10
          ? `${clue} One player whose tag landed in the net secretly won a Tool.`
          : omitFreeze ? clue : `${clue} Tonight’s passive ${dangerLabel} is frozen (+0%).`,
        rewards,
        privateIntelByUid,
        hiddenCausedFailure: false,
        freezeTonightDanger: !omitFreeze,
        publicRoomClue: clue,
      };
    }

    return {
      passed: false,
      dangerDelta: dailyMissionCap,
      failureReason: 'DRAGNET MISSED — Trail went cold.',
      publicReveals: [], // Sealed on miss so Allies can't farm free scans
      publicSummary: 'DRAGNET MISSED — Trail went cold. Tags remain sealed.',
      rewards,
      privateIntelByUid,
      hiddenCausedFailure: true,
    };
  }

  if (missionId === 'split_clues') {
    // Labels depend on how many were dealt in, not on who is still here
    const dealt = squadUids.length;
    const label = (u: string) => splitAnswerLabel(submissions[u]?.choice, dealt, ctx.splitPackId);
    const answered = squadUids.filter((u) => label(u));
    const right = answered.filter((u) => submissions[u].choice === ctx.splitAnswer);
    const needed = splitCluesNeeded(answered.length);
    const passed = Boolean(ctx.splitAnswer) && right.length >= needed;
    for (const u of squadUids) {
      publicReveals.push({ uid: u, name: nameOf(u), display: label(u) ?? 'No answer' });
    }
    if (passed) {
      const answer = splitAnswerLabel(ctx.splitAnswer, dealt, ctx.splitPackId);
      // The Mystery Prize: everyone still in is on the wheel, whatever they answered
      const onWheel = ctx.mysteryPrizeUids || [];
      const lucky = shuffle(onWheel.length > 0 ? onWheel : right)[0];
      const prize = onWheel.length > 0 && Math.random() < 0.5 ? 'extra_ballot' : 'night_shield';
      rewards.push({
        ...makeReward(lucky, prize, rewardMode, onWheel.length > 0 ? 'Mystery Prize' : 'Split Clues'),
        ...(onWheel.length > 0 ? { mystery: true } : {}),
      });
      return {
        passed: true,
        dangerDelta: 0,
        failureReason: null,
        publicReveals,
        publicSummary: `Solved! The answer was ${answer}. Who told you something different? ${
          onWheel.length > 0
            ? 'The wheel has spun for a Mystery Prize.'
            : 'One player who got it right secretly won a reward.'
        }`,
        rewards,
        prizeSpin: onWheel.length > 0 ? wheelSpin('prize', onWheel, [lucky], Number(ctx.now || 0)) : null,
        privateIntelByUid,
        hiddenCausedFailure: false,
      };
    }
    // The answer stays sealed, so a lie that worked isn't exposed
    return {
      passed: false,
      dangerDelta: failDangerDelta,
      failureReason: 'Too few right answers.',
      publicReveals,
      publicSummary: 'Not solved: too few right answers. The real answer stays sealed.',
      rewards,
      privateIntelByUid,
      hiddenCausedFailure: answered.some((u) => isHidden(u) && !right.includes(u)),
      nearMiss: isNearMiss(right.length, needed),
    };
  }

  if (missionId === 'hot_spot') {
    const spot = ctx.hotSpot;
    const calls = squadUids.flatMap((u) => {
      const call = u === spot?.uid ? null : readHotSpotCall(submissions[u]?.choice);
      return call ? [{ uid: u, call }] : [];
    });
    const right = calls.filter((c) => (c.call === 'doubt') === Boolean(spot?.bluff));
    const needed = hotSpotNeeded(calls.length);
    const passed = Boolean(spot) && right.length >= needed;
    const callOf = new Map(calls.map((c) => [c.uid, c.call]));
    for (const u of squadUids) {
      const call = callOf.get(u);
      publicReveals.push({
        uid: u,
        name: nameOf(u),
        display:
          u === spot?.uid
            ? `On the spot (${spot.bluff ? 'Bluff' : 'Truth'} card)`
            : call === 'believe' ? 'Called it true' : call === 'doubt' ? 'Called a bluff' : 'Made no call',
      });
    }
    const who = spot ? nameOf(spot.uid) : 'Nobody';
    const card = `${who} had the ${spot?.bluff ? 'Bluff' : 'Truth'} card`;
    const prize = () => (Math.random() < 0.5 ? 'extra_ballot' : 'night_shield');
    if (passed) {
      rewards.push(makeReward(shuffle(right)[0].uid, prize(), rewardMode, 'Hot Spot right call'));
      return {
        passed: true,
        dangerDelta: 0,
        failureReason: null,
        publicReveals,
        publicSummary: `You read them right! ${card}, and ${right.length} of ${calls.length} called it. One of them secretly won a reward.`,
        rewards,
        privateIntelByUid,
        hiddenCausedFailure: false,
      };
    }
    // Fooling the room only pays if they really took the spot
    const fooled = Boolean(spot) && calls.length > 0 && submissions[spot!.uid]?.choice === 'answered';
    if (fooled) rewards.push(makeReward(spot!.uid, prize(), rewardMode, 'Hot Spot: you fooled the room'));
    return {
      passed: false,
      dangerDelta: failDangerDelta,
      failureReason: 'Too few right calls.',
      publicReveals,
      publicSummary:
        calls.length === 0
          ? `Nobody made a call. ${card}`
          : `${card}, and only ${right.length} of ${calls.length} called it (needed ${needed})${fooled ? `. ${who} secretly won a reward for it` : ''}`,
      rewards,
      privateIntelByUid,
      hiddenCausedFailure: calls.some((c) => isHidden(c.uid) && !right.includes(c)),
      nearMiss: isNearMiss(right.length, needed),
    };
  }

  if (missionId === 'the_chest') {
    const played: Array<{ uid: string; card: ChestCard }> = [];
    for (const u of squadUids) {
      const put = readChestChoice(submissions[u]?.choice);
      // Only a card they were really dealt counts; no answer adds nothing
      const valid = put && ctx.chestHands?.[u]?.includes(put.card);
      if (valid) played.push({ uid: u, card: put.card });
      publicReveals.push({
        uid: u,
        name: nameOf(u),
        display: valid ? `Says ${chestCardLabel(put.claim)}` : 'Added no card',
      });
    }
    const total = played.reduce((sum, p) => sum + chestCard(p.card)!.points, 0);
    const needed = chestTarget(played.length);
    const passed = played.length > 0 && total >= needed;
    if (passed) {
      // Drawn from everyone who added a card, whatever it was, so winning says nothing about a side
      const winner = shuffle(played)[0].uid;
      const seen = spyglassView(winner, played).map((c) => chestCardLabel(c));
      if (seen.length > 0) {
        addIntel(
          winner,
          `Spyglass: you peeked at ${seen.length === 1 ? 'one of the other cards' : `${seen.length} of the other cards`} in the chest, in no order: ${seen.join(', ')}. Only you know you have it.`
        );
      }
      return {
        passed: true,
        dangerDelta: 0,
        failureReason: null,
        publicReveals,
        publicSummary: `The chest was full enough! It needed ${needed}.${seen.length > 0 ? ' One player secretly won the Spyglass and peeked at some of the cards.' : ''}`,
        rewards,
        privateIntelByUid,
        hiddenCausedFailure: false,
      };
    }
    // The total stays sealed, and so does how close it was: a near miss would give the total away
    return {
      passed: false,
      dangerDelta: failDangerDelta,
      failureReason: 'The chest was not full enough.',
      publicReveals,
      publicSummary: `The chest wasn’t full enough. It needed ${needed}. The cards stay sealed`,
      rewards,
      privateIntelByUid,
      hiddenCausedFailure: played.some((p) => isHidden(p.uid) && p.card === 'curse'),
    };
  }

  // the_safe_harbour
  const cfg = safeHarbourConfig(livingUids.length);
  const houseIds = Array.from({ length: cfg.houses }, (_, i) => `house_${i + 1}`);
  const allies = livingUids.filter((u) => !isHidden(u));
  const hiddens = livingUids.filter(isHidden);

  const raidVotes: Record<string, number> = {};
  for (const h of hiddens) {
    const r = String(submissions[h]?.targetUid || houseIds[0]);
    if (houseIds.includes(r)) raidVotes[r] = (raidVotes[r] || 0) + 1;
  }
  const raided = new Set(
    shuffle(Object.entries(raidVotes))
      .sort((a, b) => b[1] - a[1])
      .slice(0, cfg.raids)
      .map(([id]) => id)
  );
  for (const id of shuffle(houseIds)) {
    if (raided.size >= cfg.raids) break;
    raided.add(id);
  }

  const safeAllies: string[] = [];
  const shelterByUid: Record<string, string> = {};
  const caughtAllies: string[] = [];
  for (const a of allies) {
    const rawPicked = String(submissions[a]?.choice || '');
    const picked = houseIds.includes(rawPicked)
      ? rawPicked
      : houseIds[Math.floor(Math.random() * houseIds.length)];
    if (raided.has(picked)) caughtAllies.push(a);
    else safeAllies.push(a);
    shelterByUid[a] = picked;
  }
  for (const h of hiddens) {
    const rawPicked = String(submissions[h]?.choice || '');
    shelterByUid[h] = houseIds.includes(rawPicked)
      ? rawPicked
      : houseIds[Math.floor(Math.random() * houseIds.length)];
  }
  // Listed in the lobby's player order: grouping by side would name every Traitor
  for (const u of livingUids) {
    publicReveals.push({
      uid: u,
      name: nameOf(u),
      display: shelterByUid[u].replace('_', ' ').toUpperCase(),
    });
  }

  const minSafe = Math.ceil(cfg.threshold * allies.length);
  const passed = safeAllies.length >= minSafe;
  if (passed) {
    const canShrink = (ctx.currentShortlistSize ?? 3) > 2;
    if (safeAllies.length > 0) {
      const lucky = shuffle(safeAllies)[0];
      rewards.push(
        makeReward(
          lucky,
          Math.random() < 0.5 ? 'night_shield' : 'audit',
          rewardMode,
          'Safe Harbour'
        )
      );
    }
    return {
      passed: true,
      dangerDelta: 0,
      failureReason: null,
      publicReveals,
      publicSummary: canShrink
        ? `Passed! Enough of ${loyalGroup} dodged the raid. Tonight’s Shortlist shrinks by 1!`
        : `Passed! Enough of ${loyalGroup} dodged the raid. Tonight’s passive ${dangerLabel} is frozen (+0%)!`,
      rewards,
      privateIntelByUid,
      hiddenCausedFailure: false,
      shrinkNextShortlist: canShrink,
      freezeTonightDanger: !canShrink,
    };
  }

  return {
    passed: false,
    dangerDelta: dailyMissionCap,
    // Never give counts here: Allies left = players left minus Traitors left
    failureReason: `Raid landed! Too many of ${loyalGroup} were caught.`,
    publicReveals,
    publicSummary: `Safe Harbour breached! Too many of ${loyalGroup} were caught in the raid.`,
    rewards,
    privateIntelByUid,
    hiddenCausedFailure: true,
    caughtUids: caughtAllies,
  };
}
