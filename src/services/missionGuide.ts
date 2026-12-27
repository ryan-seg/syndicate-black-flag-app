import { DILEMMA_MISSIONS, shortStrawQuota, type DilemmaMissionId } from '../../server/src/dilemmaMissions.ts';
import {
  V8_MISSION_META,
  dragnetNetSize,
  safeHarbourConfig,
  stashConfig,
  type V8MissionId,
} from '../../server/src/game/socialMissions.ts';
import { chestTarget } from '../../server/src/game/chest.ts';
import { hotSpotNeeded } from '../../server/src/game/hotSpot.ts';
import { splitCluesNeeded } from '../../server/src/game/splitClues.ts';
import {
  blindSketchLimit,
  blindStopTarget,
  deadMansTarget,
  wavelengthTarget,
} from '../../server/src/game/varietyMissions.ts';
import { normalizePreset } from '../../server/src/setupRules.ts';
import { THEMES } from '../config/themes.ts';
import { hasDangerMeter } from '../config/unlocks.ts';
import type { GameBundle } from '../types/game';
import { WORDS } from './plainWords.ts';

export type GuidedMissionId = DilemmaMissionId | V8MissionId;

export function missionTitle(id: string): string | null {
  return (DILEMMA_MISSIONS.find((m) => m.id === id) ?? V8_MISSION_META.find((m) => m.id === id))?.title ?? null;
}

type Pub = Pick<GameBundle, 'public' | 'config'>;
const livingCount = (pub: GameBundle['public']) =>
  Object.values(pub.players).filter((p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED').length;

/** What the team needs, with today's real numbers. */
export function passGoal(id: GuidedMissionId, size: number, { public: pub, config }: Pub): string {
  const living = livingCount(pub);
  const retuned = Boolean(config.scaling?.retunedMissions);
  const copy = THEMES[config.theme].copy[config.tone];
  switch (id) {
    case 'alibi_lineup':
      return `At least ${Math.ceil(size / 2)} matching Team Votes on one player`;
    case 'short_straw': {
      const q = shortStrawQuota(size, retuned);
      return retuned
        ? `Hit ${q}+ pts together (everyone adding 1 pt passes; each 2-pt Carry covers one 0-pt pick)`
        : `Hit ${q}+ pts together`;
    }
    case 'watch_duty':
      return 'At least one Keep Watch, at least one Run Supplies, and no more than one Barricade';
    case 'safehouse_drop':
      return 'Nobody in the Trap, and no more than one player in the Secret Stash';
    case 'the_courier':
      return `At least ${Math.max(1, size - 2)} of the others must Back the Squad`;
    case 'silent_veto':
      return `At least ${size <= 3 ? 'one player' : '2 players'} must really surrender tonight’s vote`;
    case 'blackmail_file':
      return `At least ${Math.max(1, size - 1)} Expose Both picks`;
    case 'scapegoat_pact':
      return 'No more than one player may Skim Protection';
    case 'pecking_order':
      return `At least ${Math.ceil(size / 2)} matching Group Picks`;
    case 'the_hand_off':
      return `At least ${Math.ceil(size / 2)} votes for one teammate, who wins the crate`;
    case 'the_stash': {
      const cfg = stashConfig(living);
      return `No more than ${cfg.baseLimit} Greed in total, plus 1 for each Guard. Then ${cfg.toolCount === 1 ? 'one player who Reached wins' : `${cfg.toolCount} players who Reached win`}`;
    }
    case 'the_hot_seat':
      return `At least ${Math.max(2, Math.ceil(0.4 * living))} Crowd votes for the same player`;
    case 'the_dragnet': {
      const netSize = dragnetNetSize(living);
      return `At least one ${copy.hiddenRank} must be ${netSize === 1 ? 'the most-tagged player' : `among the ${netSize} most-tagged players`}`;
    }
    case 'the_safe_harbour': {
      const cfg = safeHarbourConfig(living);
      return `At least ${Math.round(cfg.threshold * 100)}% of ${copy.loyalFaction} must avoid the ${cfg.raids === 1 ? 'raided house' : `${cfg.raids} raided houses`}`;
    }
    case 'split_clues':
      return `At least ${splitCluesNeeded(size)} right answers if all ${size} of you answer`;
    case 'hot_spot':
      return `At least ${hotSpotNeeded(size - 1)} right calls if all ${size - 1} of the others make one`;
    case 'the_chest':
      return `The cards must add up to at least ${chestTarget(size)} if all ${size} of you add one`;
    case 'evidence_locker':
      return `At least ${Math.max(2, Math.ceil(0.4 * living))} Crowd votes for the same suspect`;
    case 'the_wiretap':
      return `At least ${Math.max(2, Math.ceil(0.4 * living))} Crowd votes for the same suspect`;
    case 'fake_artist': {
      const netSize = dragnetNetSize(living);
      return `At least one ${copy.hiddenRank} must be ${netSize === 1 ? 'the most-tagged player' : `among the ${netSize} most-tagged players`}`;
    }
    case 'macro_crop':
      return `At least ${Math.max(2, Math.ceil(0.4 * living))} Crowd votes for the same suspect`;
    case 'reversed_tape':
      return `At least ${Math.max(2, Math.ceil(0.4 * living))} Crowd votes for the same suspect`;
    case 'blind_sketch':
      return `No more than ${blindSketchLimit(living)} Best-in-Show entries in total`;
    case 'wavelength':
      return `At least ${wavelengthTarget(living)} Sync players sharing a word with at least one other Sync player`;
    case 'blind_stop':
      return `At least ${blindStopTarget(living)} players stopping inside their target time window`;
    case 'dead_mans_switch':
      return `Combined banked points of at least ${deadMansTarget(size)}`;
  }
}

export interface MissionGuide {
  title: string;
  play: string;
  pass: string;
  win: string;
  watchOut: string;
  fail: string;
}

/**
 * The short explanation shown once today's mission is known. The same for everyone, whichever side
 * they're on, so it can be read aloud or left on screen.
 */
export function missionGuide(id: string, size: number, bundle: Pub): MissionGuide | null {
  const title = missionTitle(id);
  if (!title) return null;
  const { config } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const them = copy.hiddenRank;
  const classic = normalizePreset(config.preset) === 'classic';
  const teamClue = `The team can also earn ${WORDS.clue}.`;
  const text: Record<GuidedMissionId, [play: string, win: string, watchOut: string]> = {
    alibi_lineup: [
      'Vote for the same player as your team, or gamble on a reward for yourself.',
      `If the team passes, anyone who gambled gets ${WORDS.ballot}. ${teamClue}`,
      `a ${them} on the team can secretly cancel out a vote.`,
    ],
    short_straw: [
      'Everyone secretly picks 2, 1, or 0 points toward the team total.',
      `Pick 0 (Ticket) and, if the team still hits the total, you could win ${WORDS.shield}. ${teamClue}`,
      `a ${them} can secretly ${config.scaling?.retunedMissions ? 'add 0' : 'subtract 1'} while looking like 1. If you pick 2 (Carry), a shield can’t save you tonight.`,
    ],
    watch_duty: [
      'Pick a job: keep watch, run supplies, or barricade yourself in.',
      `If the team passes, whoever barricaded gets ${WORDS.shield}. ${teamClue}`,
      `a ${them} can look like they did a job when they really hid.`,
    ],
    safehouse_drop: [
      'Pick one of four places. One is a trap and one hides a stash. Compare your private hints first.',
      `Be the only one at the stash and you get ${WORDS.ballot}. ${teamClue}`,
      'hints are private, so someone can lie about theirs.',
    ],
    the_courier: [
      'Vote for a teammate to make the delivery. Then back the team, or take a cut for yourself.',
      `Take a cut and you may get ${WORDS.clue}, or ${WORDS.shield} if you’re the one chosen.`,
      `a ${them} can sink the delivery while looking helpful.`,
    ],
    silent_veto: [
      'Decide whether to give up your vote tonight for the team.',
      `If enough of you do, each one who gave it up gets ${WORDS.shield}. ${teamClue}`,
      `a ${them} can pretend to give theirs up.`,
    ],
    blackmail_file: [
      'Two players are in the spotlight. Expose both, or quietly protect one.',
      `Protect someone who survives the night and you get ${WORDS.ballot}. ${teamClue}`,
      'protecting someone makes the mission harder to pass.',
    ],
    scapegoat_pact: [
      'Play clean, or skim protection for yourself. Then name who you think is skimming.',
      `Be the only one to skim, without being named, and you get ${WORDS.shield}. ${teamClue}`,
      'if two of you skim, the mission fails.',
    ],
    pecking_order: [
      'Answer a playful question with the same name as your team, or make a side bet for yourself.',
      `Bet on a different name and, if the team passes, you could win ${classic ? WORDS.ballot : WORDS.audit}. Team players can earn ${WORDS.clue}.`,
      `a ${them} on the team can secretly cancel out a vote.`,
    ],
    the_hand_off: [
      'Vote for a teammate to win a crate, or skim it for yourself.',
      `The crate holds ${WORDS.tool}. Skim and, if the team still passes, you get ${WORDS.ballot}.`,
      `a ${them} can secretly take a vote off the leader.`,
    ],
    the_stash: [
      'Hold back, reach for the stash, or guard it. Too many reaching and everyone loses.',
      `If the room holds, someone who reached wins ${WORDS.tool}. One guard gets ${WORDS.clue}.`,
      `a ${them} can secretly add to the greed.`,
    ],
    the_hot_seat: [
      'Someone wrote this answer before the game. Vote with the crowd for who it was, or bet on the real author.',
      `A right bet, or a crowd vote, can win ${WORDS.ballot}${classic ? '' : ' or another secret reward'}.`,
      `a ${them} can secretly cancel out crowd votes.`,
    ],
    the_dragnet: [
      'Everyone tags the player they suspect most.',
      `Catch a ${them} and everyone sees the most-tagged names. Someone who tagged them secretly wins ${WORDS.tool}.`,
      'if you miss, all the tags stay secret.',
    ],
    the_safe_harbour: [
      'Pick a safe house. Some of them will be raided, so spread out.',
      `Pass and the next list of players who can be attacked (Shortlist) gets shorter.`,
      `${copy.hiddenFaction} choose where to raid.`,
    ],
    split_clues: [
      'Everyone holds one private piece of the answer. Compare pieces in WhatsApp, then lock in what you think it is.',
      config.scaling?.nameWheel
        ? 'Solve it and the wheel picks one player for a secret prize (Mystery Prize).'
        : `Solve it and one player who got it right wins ${WORDS.tool}.`,
      `a ${them} can lie about their piece.`,
    ],
    the_chest: [
      'Secretly add one of your three cards to the chest. Then tell the group what it was. You can bluff.',
      `Fill it and one player secretly gets ${WORDS.spyglass}.`,
      'a bad card proves nothing. Some players are only dealt bad ones.',
    ],
    hot_spot: [
      'One player answers a question in WhatsApp. A secret card tells them to be honest or make it up. Everyone else calls it.',
      `Pass and someone who called it right wins ${WORDS.tool}. If you fail, the player on the spot does.`,
      'the card is dealt by chance, so bluffing doesn’t make someone guilty.',
    ],
    evidence_locker: [
      'Someone snapped this object photo before the game. Vote with the crowd, or snipe the photographer.',
      `A right snipe, or a crowd vote, can win ${WORDS.ballot}${classic ? '' : ' or another secret reward'}.`,
      `a ${them} can secretly cancel out crowd votes.`,
    ],
    the_wiretap: [
      'Listen to the pitch-shifted 2-second clip. Vote with the crowd, or snipe who recorded it.',
      `A right snipe, or a crowd vote, can win ${WORDS.ballot}${classic ? '' : ' or another secret reward'}.`,
      `a ${them} can secretly cancel out crowd votes.`,
    ],
    fake_artist: [
      'Draw a 15-second doodle of the secret word and lock it in. Then see everyone else’s and tag who you think is faking it.',
      `Catch one and one player who tagged them secretly wins ${classic ? WORDS.shield : `${WORDS.shield} or ${WORDS.audit}`}.`,
      `${copy.hiddenFaction} only see 4 possible words — watch whose sketch plays it too safe.`,
    ],
    macro_crop: [
      'Guess who took this zoomed-in Day 0 photo. Vote with the crowd, or snipe the owner.',
      `A right snipe, or a crowd vote, can win ${WORDS.ballot}${classic ? '' : ' or another secret reward'}. The full photo unlocks tonight.`,
      `${copy.hiddenFaction} can secretly cancel out crowd votes.`,
    ],
    reversed_tape: [
      'Listen to a Day 0 clip played backwards. Vote with the crowd, or snipe the speaker.',
      `A right snipe, or a crowd vote, can win ${WORDS.ballot}${classic ? '' : ' or another secret reward'}. The original unlocks tonight.`,
      `${copy.hiddenFaction} can secretly cancel out crowd votes.`,
    ],
    blind_sketch: [
      'Sketch the prompt with ink that fades 0.6s after each stroke, then submit straight or enter Best-in-Show.',
      `Keep entries under the limit and winners earn ${classic ? WORDS.shield : `${WORDS.shield} or ${WORDS.audit}`}, while one straight artist gets ${WORDS.clue}.`,
      `${copy.hiddenFaction} can secretly add hidden ego while looking straight.`,
    ],
    wavelength: [
      'Type one word you think others will type for the trigger word. Play Sync to help pass, or chase a Wildcard pair of exactly 2.',
      `Pass and one top-cluster voter wins ${WORDS.ballot} or ${WORDS.shield}. Exact Wildcard pairs win ${classic ? WORDS.ballot : WORDS.ledger}.`,
      `${copy.hiddenFaction} can play a Ghost Word that shows normally without counting toward passing. Don’t share your word in WhatsApp.`,
    ],
    blind_stop: [
      'Start the timer (it disappears at 2.00s) and tap STOP as close to the target time as you can. One try only.',
      `Pass and the closest Bullseye (±0.30s) wins ${classic ? WORDS.shield : `${WORDS.shield} or ${WORDS.audit}`}; otherwise the closest run wins ${WORDS.ballot}.`,
      'every tap time is shown honestly — anyone could miss the beat by half a second.',
    ],
    dead_mans_switch: [
      'Hold to charge the vault meter and release to bank points before your hidden overload point. 4 points is always safe; it can overload any time from 5.',
      `Crack the vault and the top banker (6+) wins ${classic ? WORDS.shield : `${WORDS.shield} or ${WORDS.ledger}`}. ${teamClue}`,
      `${copy.hiddenFaction} can force a clean-looking overload (0 pts).`,
    ],
  };
  const [play, win, watchOut] = text[id as GuidedMissionId];
  return {
    title,
    play,
    pass: `${passGoal(id as GuidedMissionId, size, bundle)}.`,
    win,
    watchOut,
    fail: hasDangerMeter(config)
      ? `the meter that earns them a stronger attack (${copy.dangerMeterName}) goes up.`
      : 'one extra name goes on the next list of players who can be attacked (Shortlist).',
  };
}
