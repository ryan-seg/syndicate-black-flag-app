// Milestone 4: 8 Async Dilemma Missions, Economy Swap, and Private Blurry Intel.
// Pure module (no Firebase dependency) used by the server engine (which the offline demo also runs).

import { pickDecoyNominee } from './game/decoyNominee.ts';
import { buildDiscreetClue } from './game/tools.ts';
import { themeTerms, withRankArticle } from './game/themeWords.ts';
import type { MissionRewardMode } from './setupRules.ts';

export type DilemmaMissionId =
  | 'alibi_lineup'
  | 'short_straw'
  | 'watch_duty'
  | 'safehouse_drop'
  | 'the_courier'
  | 'silent_veto'
  | 'blackmail_file'
  | 'scapegoat_pact';

export type DirectPerkKind = 'night_shield' | 'extra_ballot' | 'audit' | 'ledger' | 'spyglass' | 'private_clue';

export interface DilemmaMissionMeta {
  id: DilemmaMissionId;
  title: string;
  stage: 'day1' | 'early_mid' | 'mid' | 'mid_late' | 'late';
  summary: string;
}

export const DILEMMA_MISSIONS: DilemmaMissionMeta[] = [
  {
    id: 'alibi_lineup',
    title: 'The Alibi Lineup',
    stage: 'day1',
    summary: 'Pick a nominee together or place a Dark Horse Bet for an Extra Ballot.',
  },
  {
    id: 'short_straw',
    title: 'The Short Straw',
    stage: 'early_mid',
    summary: 'Carry (+2, no protection tonight), Steady (+1), or Pocket a Ticket (0, Shield draw).',
  },
  {
    id: 'watch_duty',
    title: 'Watch Duty',
    stage: 'early_mid',
    summary: 'Cover Keep Watch & Run Supplies with at most 1 Barricade Self.',
  },
  {
    id: 'safehouse_drop',
    title: 'The Safehouse Drop',
    stage: 'mid',
    summary: 'Avoid the Trap and claim the Secret Stash alone, using private hints.',
  },
  {
    id: 'the_courier',
    title: 'The Courier',
    stage: 'mid',
    summary: 'Elect a squadmate as Courier while deciding whether to Back the Squad or Take a Cut.',
  },
  {
    id: 'silent_veto',
    title: 'The Silent Veto',
    stage: 'mid_late',
    summary: 'Enough squadmates must Surrender Tonight’s Vote (earning a Shield) to pass.',
  },
  {
    id: 'blackmail_file',
    title: 'The Blackmail File',
    stage: 'mid_late',
    summary: 'Expose both spotlighted outsiders or secretly Shield one for an Extra Ballot.',
  },
  {
    id: 'scapegoat_pact',
    title: 'The Scapegoat Pact',
    stage: 'late',
    summary: 'Play Clean or Skim Protection while calling out who you think is skimming.',
  },
];

/** Real surrenders The Silent Veto needs. */
export const silentVetoQuota = (teamSize: number) => (teamSize <= 3 ? 1 : 2);

export function pickDilemmaMissionId(
  day: number,
  recentIds: string[] = [],
  playerCount?: number
): DilemmaMissionId {
  if (day <= 1) return 'alibi_lineup';
  const excludeBlackmail = typeof playerCount === 'number' && playerCount <= 5;
  const stagePool: DilemmaMissionId[] = (
    day === 2
      ? (['short_straw', 'watch_duty'] as DilemmaMissionId[])
      : day <= 4
        ? (['short_straw', 'watch_duty', 'safehouse_drop', 'the_courier'] as DilemmaMissionId[])
        : day <= 6
          ? (['safehouse_drop', 'the_courier', 'silent_veto', 'blackmail_file'] as DilemmaMissionId[])
          : (['silent_veto', 'blackmail_file', 'scapegoat_pact'] as DilemmaMissionId[])
  ).filter((id) => !(excludeBlackmail && id === 'blackmail_file'));

  const fresh = stagePool.filter((id) => !recentIds.includes(id));
  const pool =
    fresh.length > 0
      ? fresh
      : DILEMMA_MISSIONS.map((m) => m.id).filter(
          (id) => id !== 'alibi_lineup' && !(excludeBlackmail && id === 'blackmail_file') && !recentIds.includes(id)
        );
  const finalPool = pool.length > 0 ? pool : stagePool;
  return finalPool[Math.floor(Math.random() * finalPool.length)];
}

export type SafehouseLocation = 'docks' | 'clocktower' | 'cellar' | 'greenhouse';

export interface SafehouseLayout {
  trap: SafehouseLocation;
  stash: SafehouseLocation;
  safe: [SafehouseLocation, SafehouseLocation];
}

export function generateSafehouseLayout(): SafehouseLayout {
  const locs: SafehouseLocation[] = ['docks', 'clocktower', 'cellar', 'greenhouse'];
  for (let i = locs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [locs[i], locs[j]] = [locs[j], locs[i]];
  }
  return { trap: locs[0], stash: locs[1], safe: [locs[2], locs[3]] };
}

/**
 * Plausible single-hint Cover ID fallback for Hidden players on The Safehouse Drop
 * so Cover ID shows a believable Loyal-style Trap hint instead of a blank card.
 */
export function generateSafehouseCoverHint(layout: SafehouseLayout): string {
  return `Private Intel: ${layout.trap.toUpperCase()} is the TRAP — avoid it.`;
}

/**
 * Private Day-open hints for The Safehouse Drop:
 * - 1 random Loyal learns Trap
 * - 1 other Loyal learns Stash
 * - Remaining Loyals learn 1 Safe location
 * - Hidden learns BOTH Trap and Stash
 */
export function generateSafehouseHints(
  squadUids: string[],
  factions: Record<string, 'LOYAL' | 'HIDDEN' | 'NEUTRAL'>,
  layout: SafehouseLayout
): Record<string, string> {
  const hints: Record<string, string> = {};
  const loyals = shuffleList(squadUids.filter((u) => factions[u] !== 'HIDDEN'));
  const hiddens = squadUids.filter((u) => factions[u] === 'HIDDEN');

  loyals.forEach((uid, idx) => {
    if (idx === 0) {
      hints[uid] = `Private Intel: ${layout.trap.toUpperCase()} is the TRAP — avoid it.`;
    } else if (idx === 1) {
      hints[uid] = `Private Intel: ${layout.stash.toUpperCase()} holds the SECRET STASH.`;
    } else {
      const safeLoc = layout.safe[idx % 2];
      hints[uid] = `Private Intel: ${safeLoc.toUpperCase()} is SAFE.`;
    }
  });

  for (const uid of hiddens) {
    hints[uid] = `Private Intel: ${layout.stash.toUpperCase()} holds the SECRET STASH.`;
  }
  return hints;
}

export interface MissionPlayerSubmission {
  /** Primary choice string */
  choice: string;
  /** Optional secondary target (e.g. nomineeUid, courierVoteUid, callOutUid) */
  targetUid?: string | null;
  /** Hidden-only option (e.g. spoilIfElected for The Courier) */
  spoilIfElected?: boolean;
  /** Optional display spoof choice (e.g. Ghost Shift displaying as keep_watch or run_supplies) */
  spoofDisplay?: string;
}

export interface RewardGrant {
  uid: string;
  perk?: DirectPerkKind;
  bonusGold?: number;
  note: string;
  /** Defer granting until after Night resolves so survival conditions apply (e.g. Blackmail File). */
  deferredUntilDawn?: boolean;
  /** Player who must survive tonight for a deferred reward to pay out. */
  requireAliveUid?: string;
}

/** Points Short Straw needs. Retuned games need one per player, so one Carry covers one slip. */
export function shortStrawQuota(squadSize: number, retuned: boolean): number {
  if (retuned) return Math.max(3, squadSize);
  return squadSize <= 3 ? 4 : squadSize === 4 ? 5 : 7;
}

/** The app sends 'take_cut' / 'back_squad' for The Courier; 'cut' / 'back' are the short forms. */
function tookCut(choice: string | undefined): boolean {
  return choice === 'take_cut' || choice === 'cut';
}

/** The app sends 'skim_protection' for The Scapegoat Pact; 'skim' is the short form. */
function skimmedProtection(choice: string | undefined): boolean {
  return choice === 'skim_protection' || choice === 'skim';
}

export interface DilemmaResolutionContext {
  missionId: DilemmaMissionId;
  squadUids: string[];
  submissions: Record<string, MissionPlayerSubmission | undefined>;
  factions: Record<string, 'LOYAL' | 'HIDDEN' | 'NEUTRAL'>;
  playerNames: Record<string, string>;
  rewardMode: MissionRewardMode;
  failDangerDelta: number;
  /** All living player UIDs across the entire game (for Blurry Intel fallback) */
  livingUids: string[];
  /** Optional mission-specific context */
  safehouseLayout?: SafehouseLayout;
  spotlightPair?: [string, string];
  /** Today's public nominees (Alibi Lineup), so a spoofed reveal only names someone pickable. */
  nominees?: string[] | null;
  yesterdayTopVoteUid?: string | null;
  yesterdayVotersForTop?: string[];
  /** True when yesterday's Evening used an anonymous ballot event (skip vote-based Blurry Intel). */
  yesterdayWasAnonymousBallot?: boolean;
  neverFailedUids?: string[];
  otherSquadsHiddenFailed?: boolean;
  keptVoteUidsAllSquads?: string[];
  /** Rules v9: clues that don't give away the last Hidden player's squad (see buildDiscreetClue). */
  discreetClues?: boolean;
  /** From config.scaling: the newer Short Straw and Courier rules */
  retunedMissions?: boolean;
  /** Optional game theme for consistent faction/rank wording in Blurry Intel */
  theme?: string | null;
}

export interface DilemmaResolutionResult {
  passed: boolean;
  dangerDelta: number;
  failureReason: string | null;
  /** Public evening reveal lines (strictly uses spoofed displays for Hidden decoys) */
  publicReveals: Array<{ uid: string; name: string; display: string }>;
  /** Extra public numeric/summary line (e.g. Short Straw total or Watch Duty reason) */
  publicSummary: string;
  /** Perks or Bonus Gold awarded (strictly respects rewardMode) */
  rewards: RewardGrant[];
  /** Players ineligible for Night protection tonight (e.g. Short Straw Carry) */
  noProtectionUids: string[];
  /** Players who surrendered tonight's vote (Silent Veto) */
  surrenderedVoteUids: string[];
  /** Private Blurry Intel clues keyed strictly by recipient UID (NEVER broadcast to public/) */
  privateIntelByUid: Record<string, string[]>;
  /** True if failure was caused by a Hidden decoy/sabotage */
  hiddenCausedFailure: boolean;
  /** The team was one choice short of passing (rules v10: half Danger). Same whoever caused it. */
  nearMiss?: boolean;
}

function grantReward(
  uid: string,
  perk: DirectPerkKind,
  rewardMode: MissionRewardMode,
  label: string
): RewardGrant {
  if (rewardMode === 'gold_for_auction') {
    const gold = perk === 'night_shield' || perk === 'extra_ballot' ? 2 : 1;
    return {
      uid,
      bonusGold: gold,
      note: `${label}: +${gold} Bonus Gold for the Black Market.`,
    };
  }
  return {
    uid,
    perk,
    note: `${label}: earned ${perk.replace('_', ' ')}.`,
  };
}

function shuffleList<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Fallback Blurry Intel generator:
 * "At least one of [3 outsiders] is Hidden" (4 outsiders in 15+ player games).
 * Shuffles both Hidden and Loyal pools so repeated fallbacks don't deterministically leak
 * hiddenPool[0], clamps cleanly for 4–6p lobbies, and never narrows below 2 suspects.
 */
export function buildFallbackBlurryIntel(
  squadUids: string[],
  livingUids: string[],
  factions: Record<string, 'LOYAL' | 'HIDDEN' | 'NEUTRAL'>,
  playerNames: Record<string, string>,
  theme?: string | null
): string {
  const terms = themeTerms(theme);
  const hiddenWord = withRankArticle(terms.hiddenRank);
  const squadSet = new Set(squadUids);
  const outsiders = livingUids.filter((u) => !squadSet.has(u));
  const pool = outsiders.length >= 3 ? outsiders : livingUids;
  const hiddenPool = shuffleList(pool.filter((u) => factions[u] === 'HIDDEN'));
  const loyalPool = shuffleList(pool.filter((u) => factions[u] !== 'HIDDEN'));
  const groupSize = Math.min(pool.length, livingUids.length >= 15 ? 4 : 3);

  if (hiddenPool.length === 0 || pool.length < 2) {
    return 'Blurry Intel: No clear pattern emerged outside your squad today.';
  }
  const picked: string[] = [hiddenPool[0]];
  for (const u of loyalPool) {
    if (picked.length >= groupSize) break;
    picked.push(u);
  }
  for (const u of hiddenPool.slice(1)) {
    if (picked.length >= groupSize) break;
    picked.push(u);
  }
  const names = picked.map((u) => playerNames[u] || u).sort();
  return `Blurry Intel: At least one of [${names.join(', ')}] is ${hiddenWord}.`;
}

export function resolveDilemmaMission(ctx: DilemmaResolutionContext): DilemmaResolutionResult {
  const {
    missionId,
    squadUids,
    submissions,
    factions,
    playerNames,
    rewardMode,
    failDangerDelta,
    livingUids,
    theme,
  } = ctx;

  const terms = themeTerms(theme);
  const hiddenWord = withRankArticle(terms.hiddenRank);
  const loyalWord = withRankArticle(terms.loyalRank);
  const squadSize = squadUids.length;
  const nameOf = (uid: string) => playerNames[uid] || uid;
  const isHidden = (uid: string) => factions[uid] === 'HIDDEN';
  const fallbackClue = (): string =>
    (ctx.discreetClues && buildDiscreetClue(squadUids, livingUids, factions, playerNames, theme)?.text) ||
    buildFallbackBlurryIntel(squadUids, livingUids, factions, playerNames, theme);

  const rewards: RewardGrant[] = [];
  const noProtectionUids: string[] = [];
  const surrenderedVoteUids: string[] = [];
  const privateIntelByUid: Record<string, string[]> = {};
  const addPrivateIntel = (uid: string, clue: string) => {
    (privateIntelByUid[uid] ||= []).push(clue);
  };
  const deliverSquadIntel = (clue: string) => {
    for (const uid of squadUids) addPrivateIntel(uid, clue);
  };

  let passed = false;
  let failureReason: string | null = null;
  let publicSummary = '';
  let hiddenCausedFailure = false;
  let nearMiss = false;
  const publicReveals: Array<{ uid: string; name: string; display: string }> = [];

  if (missionId === 'alibi_lineup') {
    const genuineCounts: Record<string, number> = {};
    const darkHorses: string[] = [];
    const splitters: string[] = [];
    const nomineeMentions: Record<string, number> = {};

    for (const uid of squadUids) {
      const sub = submissions[uid];
      const nominee = sub?.targetUid || '';
      const choice = sub?.choice || 'team_vote';
      if (nominee) nomineeMentions[nominee] = (nomineeMentions[nominee] || 0) + 1;
      if (choice === 'split_ballot' && isHidden(uid)) {
        splitters.push(uid);
      } else if (choice === 'dark_horse') {
        darkHorses.push(uid);
      } else if (nominee) {
        genuineCounts[nominee] = (genuineCounts[nominee] || 0) + 1;
      }
    }

    const preRanked = Object.entries(genuineCounts).sort((a, b) => b[1] - a[1]);
    const consensusNominee = preRanked[0]?.[0] || Object.keys(nomineeMentions)[0] || '';
    // Hidden Split Ballot spoils the displayed consensus nominee's tally (-1 each) so it can swing 3–4p squads
    if (consensusNominee && splitters.length > 0) {
      genuineCounts[consensusNominee] = Math.max(
        0,
        (genuineCounts[consensusNominee] || 0) - splitters.length
      );
    }
    const ranked = Object.entries(genuineCounts).sort((a, b) => b[1] - a[1]);
    const needed = Math.ceil(squadSize / 2);
    const topCount = ranked[0]?.[1] || 0;
    passed = topCount >= needed;
    if (!passed) {
      hiddenCausedFailure = splitters.length > 0;
      nearMiss = topCount > 0 && needed - topCount === 1;
      // Never the count: against the names shown it would prove someone split the vote
      failureReason = `Failed: needed ${needed} matching Team Votes.`;
    }

    for (const uid of squadUids) {
      const sub = submissions[uid];
      const choice = sub?.choice || 'team_vote';
      // After a failure the names are shown but not who bet: two matching Team Votes in a team of
      // three would otherwise be enough to pass, so the failure would prove sabotage.
      const tag = (label: string) => (passed ? ` (${label})` : '');
      if (choice === 'split_ballot' && isHidden(uid)) {
        // Hidden spoof: in 3p squads, display a runner-up nominee to avoid the unanimity paradox
        const shownUid = pickDecoyNominee({
          uid,
          consensusUid: consensusNominee,
          nominees: ctx.nominees,
          mentionedUids: Object.keys(nomineeMentions),
          squadUids,
          livingUids,
          preferRunnerUp: squadSize <= 3,
        });
        publicReveals.push({
          uid,
          name: nameOf(uid),
          display: `${shownUid ? nameOf(shownUid) : 'None'}${tag('Team Vote')}`,
        });
      } else if (choice === 'dark_horse') {
        publicReveals.push({
          uid,
          name: nameOf(uid),
          display: `${sub?.targetUid ? nameOf(sub.targetUid) : 'None'}${tag('Dark Horse Bet')}`,
        });
      } else {
        publicReveals.push({
          uid,
          name: nameOf(uid),
          display: `${sub?.targetUid ? nameOf(sub.targetUid) : 'None'}${tag('Team Vote')}`,
        });
      }
    }

    if (passed) {
      for (const uid of darkHorses) {
        rewards.push(grantReward(uid, 'extra_ballot', rewardMode, 'Dark Horse Bet'));
      }
      const top2 = Object.entries(nomineeMentions)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([u]) => u);
      const clue =
        top2.length === 2 && top2.some((u) => !isHidden(u))
          ? `Blurry Intel: Between ${nameOf(top2[0])} and ${nameOf(top2[1])}, at least one is ${loyalWord}.`
          : fallbackClue();
      deliverSquadIntel(clue);
      publicSummary = `Passed: enough Team Votes matched on ${nameOf(consensusNominee)}.`;
    } else {
      publicSummary = failureReason!;
    }
  } else if (missionId === 'short_straw') {
    const retuned = Boolean(ctx.retunedMissions);
    const quota = shortStrawQuota(squadSize, retuned);
    let total = 0;
    const ticketPickers: string[] = [];
    let skimmers = 0;
    const skimReveals: Array<{ display: string }> = [];

    for (const uid of squadUids) {
      const choice = submissions[uid]?.choice || 'steady';
      if (choice === 'carry') {
        total += 2;
        noProtectionUids.push(uid);
        publicReveals.push({ uid, name: nameOf(uid), display: 'Carry (+2)' });
      } else if (choice === 'ticket' || choice === 'pocket_ticket') {
        ticketPickers.push(uid);
        publicReveals.push({ uid, name: nameOf(uid), display: 'Pocket a Ticket (0)' });
      } else if (choice === 'skim' && isHidden(uid)) {
        if (!retuned) total -= 1;
        skimmers++;
        // Spoofed display: appears as Steady (+1)
        const reveal = { uid, name: nameOf(uid), display: 'Steady (+1)' };
        skimReveals.push(reveal);
        publicReveals.push(reveal);
      } else {
        total += 1;
        publicReveals.push({ uid, name: nameOf(uid), display: 'Steady (+1)' });
      }
    }

    passed = total >= quota;
    let shownTotal = total;
    if (retuned && !passed) {
      // The choices shown must add up to a failure, or they would prove that a "Steady" player lied
      for (const reveal of skimReveals) {
        if (shownTotal + 1 < quota) shownTotal++;
        else reveal.display = 'Pocket a Ticket (0)';
      }
    }
    if (!passed) {
      hiddenCausedFailure = skimmers > 0;
      nearMiss = quota - shownTotal === 1;
      // Never publish the total: against the shown choices it would prove someone skimmed
      failureReason = `Failed: the team didn't carry enough (needed ${quota}).`;
      publicSummary = failureReason;
    } else {
      // No total here either: a Traitor shown as Steady may not have added theirs
      publicSummary = `Passed: the team carried enough (needed ${quota}).`;
      if (ticketPickers.length > 0) {
        const winner = shuffleList(ticketPickers)[0];
        rewards.push(grantReward(winner, 'night_shield', rewardMode, 'Short Straw Ticket'));
      }
      const nonVoters =
        !ctx.yesterdayWasAnonymousBallot && ctx.yesterdayTopVoteUid
          ? livingUids.filter(
              (u) =>
                u !== ctx.yesterdayTopVoteUid &&
                !(ctx.yesterdayVotersForTop || []).includes(u)
            )
          : [];
      const clue =
        !ctx.yesterdayWasAnonymousBallot &&
        ctx.yesterdayTopVoteUid &&
        nonVoters.length >= 2 &&
        nonVoters.some((u) => isHidden(u))
          ? `Blurry Intel: Among players who did NOT vote for ${nameOf(ctx.yesterdayTopVoteUid)}, at least one is ${hiddenWord}.`
          : fallbackClue();
      deliverSquadIntel(clue);
    }
  } else if (missionId === 'watch_duty') {
    let keepWatch = 0;
    let runSupplies = 0;
    let barricades = 0;
    const genuineBarricaders: string[] = [];
    let ghostShifts = 0;
    const ghosts: string[] = [];
    const missingUids: string[] = [];
    const revealsByUid: Record<string, string> = {};

    // Count explicit submissions first so AFK/Busy players fill the needed Watch/Supplies shift
    for (const uid of squadUids) {
      const sub = submissions[uid];
      if (!sub || !sub.choice) {
        missingUids.push(uid);
        continue;
      }
      const choice = sub.choice;
      if (choice === 'ghost_shift' && isHidden(uid)) {
        barricades++;
        ghostShifts++;
        ghosts.push(uid);
        revealsByUid[uid] = sub.spoofDisplay === 'run_supplies' ? 'Run Supplies' : 'Keep Watch';
      } else if (choice === 'barricade') {
        barricades++;
        genuineBarricaders.push(uid);
        revealsByUid[uid] = 'Barricade Self';
      } else if (choice === 'run_supplies') {
        runSupplies++;
        revealsByUid[uid] = 'Run Supplies';
      } else {
        keepWatch++;
        revealsByUid[uid] = 'Keep Watch';
      }
    }

    for (const uid of missingUids) {
      if (runSupplies < keepWatch) {
        runSupplies++;
        revealsByUid[uid] = 'Run Supplies';
      } else {
        keepWatch++;
        revealsByUid[uid] = 'Keep Watch';
      }
    }

    // A ghost shift must not claim the one job nobody did, or the result would name the saboteur
    for (const uid of ghosts) {
      if (keepWatch < 1 && runSupplies > 0) revealsByUid[uid] = 'Run Supplies';
      else if (runSupplies < 1 && keepWatch > 0) revealsByUid[uid] = 'Keep Watch';
    }

    passed = keepWatch >= 1 && runSupplies >= 1 && barricades <= 1;
    // If the shifts shown would have passed, the failure would prove a fake one: show it as it counted
    const shownCount = (label: string) => squadUids.filter((u) => revealsByUid[u] === label).length;
    for (const uid of passed ? [] : ghosts) {
      if (shownCount('Keep Watch') < 1 || shownCount('Run Supplies') < 1 || shownCount('Barricade Self') > 1) break;
      revealsByUid[uid] = 'Barricade Self';
    }

    for (const uid of squadUids) {
      publicReveals.push({ uid, name: nameOf(uid), display: revealsByUid[uid] || 'Keep Watch' });
    }

    if (!passed) {
      hiddenCausedFailure = ghostShifts > 0;
      // One different shift would have covered everything. Judged on the shifts shown, like the rest.
      nearMiss =
        shownCount('Barricade Self') <= 2 &&
        (shownCount('Keep Watch') < 1 ? 1 : 0) + (shownCount('Run Supplies') < 1 ? 1 : 0) <= 1;
      // Never the reason: it could contradict the shift a Traitor is shown working
      failureReason = "Failed: Watch Duty wasn't covered.";
      publicSummary = failureReason;
    } else {
      publicSummary = 'Passed: Watch Duty covered.';
      for (const uid of genuineBarricaders) {
        rewards.push(grantReward(uid, 'night_shield', rewardMode, 'Watch Duty Barricade'));
      }
      deliverSquadIntel(fallbackClue());
    }
  } else if (missionId === 'safehouse_drop') {
    const layout = ctx.safehouseLayout || generateSafehouseLayout();
    let trapHits = 0;
    const stashPickers: string[] = [];
    let hiddenTrapOrStash = false;

    const VALID_SAFEHOUSE_LOCS = new Set<SafehouseLocation>([
      'docks',
      'clocktower',
      'cellar',
      'greenhouse',
    ]);
    for (const uid of squadUids) {
      const defaultSafe = layout.safe[Math.floor(Math.random() * layout.safe.length)];
      const rawLoc = String(submissions[uid]?.choice || '') as SafehouseLocation;
      const loc: SafehouseLocation = VALID_SAFEHOUSE_LOCS.has(rawLoc) ? rawLoc : defaultSafe;
      publicReveals.push({
        uid,
        name: nameOf(uid),
        display: loc.charAt(0).toUpperCase() + loc.slice(1),
      });
      if (loc === layout.trap) {
        trapHits++;
        if (isHidden(uid)) hiddenTrapOrStash = true;
      } else if (loc === layout.stash) {
        stashPickers.push(uid);
        if (isHidden(uid)) hiddenTrapOrStash = true;
      }
    }

    passed = trapHits === 0 && stashPickers.length <= 1;
    if (!passed) {
      hiddenCausedFailure = hiddenTrapOrStash;
      nearMiss = trapHits + Math.max(0, stashPickers.length - 1) === 1;
      failureReason = 'Failed: Safehouse compromised.';
      publicSummary = failureReason;
    } else {
      publicSummary = 'Passed: Safehouse drop succeeded.';
      if (stashPickers.length === 1) {
        rewards.push(grantReward(stashPickers[0], 'extra_ballot', rewardMode, 'Safehouse Stash'));
      }
      deliverSquadIntel(fallbackClue());
    }
  } else if (missionId === 'the_courier') {
    const votes: Record<string, number> = {};
    for (const uid of squadUids) {
      const pick = submissions[uid]?.targetUid;
      if (pick && pick !== uid && squadUids.includes(pick)) {
        votes[pick] = (votes[pick] || 0) + 1;
      }
    }
    const ranked = Object.entries(votes).sort((a, b) => b[1] - a[1]);
    const courierUid = ranked[0]?.[0] || squadUids[0];
    const courierSub = submissions[courierUid];
    // Retuned games: a Traitor can sink the delivery whether or not they are the Courier. Otherwise a
    // failure that wasn't about backing would prove the Courier did it.
    const sinks = (uid: string) =>
      Boolean(ctx.retunedMissions) && isHidden(uid) && submissions[uid]?.choice === 'sink_delivery';
    const courierSpoiled = Boolean(isHidden(courierUid) && courierSub?.spoilIfElected) || sinks(courierUid);
    const courierCut = tookCut(courierSub?.choice);

    const nonCouriers = squadUids.filter((u) => u !== courierUid);
    const sinkers = nonCouriers.filter(sinks);
    const backCount = nonCouriers.filter(
      (u) => !tookCut(submissions[u]?.choice) && !sinks(u)
    ).length;
    const neededBack = Boolean(ctx.retunedMissions) && squadSize === 3 ? 2 : Math.max(1, squadSize - 2);

    passed = !courierSpoiled && backCount >= neededBack;
    if (!passed) {
      hiddenCausedFailure =
        courierSpoiled ||
        sinkers.length > 0 ||
        nonCouriers.some((u) => isHidden(u) && tookCut(submissions[u]?.choice));
      // Never distinguish elected Courier sabotage from a backer sinking it via nearMiss.
      const shortBy = Math.max(1, neededBack - Math.max(0, backCount));
      nearMiss = Boolean(ctx.retunedMissions) && squadSize === 3 ? false : shortBy === 1;
      // Never say why: "spoiled" would name the Courier, and the count would expose a fake backer
      failureReason = `Failed: the delivery didn't arrive (it needed ${neededBack} backing the Courier).`;
      publicSummary = failureReason;
    } else {
      publicSummary = `Passed: ${nameOf(courierUid)} delivered cleanly.`;
      if (courierCut) {
        rewards.push(grantReward(courierUid, 'night_shield', rewardMode, 'Courier Cut'));
      }
      for (const uid of nonCouriers) {
        if (tookCut(submissions[uid]?.choice)) {
          rewards.push(grantReward(uid, 'private_clue', rewardMode, 'Courier Side Cut'));
          if (rewardMode === 'direct_perks') {
            addPrivateIntel(
              uid,
              fallbackClue()
            );
          }
        }
      }
      const otherInfo =
        typeof ctx.otherSquadsHiddenFailed === 'boolean'
          ? ctx.otherSquadsHiddenFailed
            ? 'Blurry Intel: Another squad today suffered a Hidden-caused failure.'
            : 'Blurry Intel: No other squad suffered a Hidden-caused failure today.'
          : fallbackClue();
      deliverSquadIntel(otherInfo);
    }

    for (const uid of squadUids) {
      const pick = submissions[uid]?.targetUid;
      if (!passed) {
        // Shown backers could add up to a pass, which would prove sabotage: keep every stance sealed
        publicReveals.push({
          uid,
          name: nameOf(uid),
          display: `${uid === courierUid ? 'Courier' : 'Sealed'} · voted ${pick ? nameOf(pick) : '—'}`,
        });
      } else if (uid === courierUid) {
        publicReveals.push({
          uid,
          name: nameOf(uid),
          display: `Courier (Sealed) · voted ${pick ? nameOf(pick) : '—'}`,
        });
      } else {
        const stance = tookCut(submissions[uid]?.choice) ? 'Take a Cut' : 'Back the Squad';
        publicReveals.push({
          uid,
          name: nameOf(uid),
          display: `${stance} · voted ${pick ? nameOf(pick) : '—'}`,
        });
      }
    }
  } else if (missionId === 'silent_veto') {
    const quota = silentVetoQuota(squadSize);
    const genuineSurrenders: string[] = [];
    const phantoms: string[] = [];

    for (const uid of squadUids) {
      const choice = submissions[uid]?.choice || 'keep';
      if (choice === 'phantom_martyr' && isHidden(uid)) {
        phantoms.push(uid);
        // Displays as Surrendered Vote, contributes 0 to quota
        publicReveals.push({ uid, name: nameOf(uid), display: 'Surrendered Vote' });
      } else if (choice === 'surrender' || choice === 'surrender_vote') {
        genuineSurrenders.push(uid);
        surrenderedVoteUids.push(uid);
        publicReveals.push({ uid, name: nameOf(uid), display: 'Surrendered Vote' });
      } else {
        publicReveals.push({ uid, name: nameOf(uid), display: 'Kept Vote' });
      }
    }

    passed = genuineSurrenders.length >= quota;
    if (!passed) {
      // A fake surrender on a failed mission would name the saboteur, so it shows as a kept vote
      for (const r of publicReveals) {
        if (submissions[r.uid]?.choice === 'phantom_martyr' && isHidden(r.uid)) r.display = 'Kept Vote';
      }
      hiddenCausedFailure = phantoms.length > 0;
      nearMiss = genuineSurrenders.length > 0 && quota - genuineSurrenders.length === 1;
      failureReason = `Failed: needed ${quota} genuine vote surrenders (got ${genuineSurrenders.length}).`;
      publicSummary = failureReason;
    } else {
      // Listed as surrendered, so their vote really goes: voting tonight would expose the fake
      surrenderedVoteUids.push(...phantoms);
      // No count: a fake surrender is listed too, so the number would give it away
      publicSummary = `Passed: enough of the team surrendered tonight's vote.`;
      for (const uid of genuineSurrenders) {
        rewards.push(grantReward(uid, 'night_shield', rewardMode, 'Silent Veto'));
      }
      const keptAll = ctx.keptVoteUidsAllSquads || [];
      if (ctx.otherSquadsHiddenFailed !== undefined && keptAll.length >= 4) {
        const hiddenKept = keptAll.filter((u) => isHidden(u)).length;
        deliverSquadIntel(
          `Blurry Intel: Among players who kept their vote across all squads today, ${hiddenKept} ${
            hiddenKept === 1 ? 'is' : 'are'
          } Hidden.`
        );
      } else {
        deliverSquadIntel(fallbackClue());
      }
    }
  } else if (missionId === 'blackmail_file') {
    const outsiders = livingUids.filter((u) => !squadUids.includes(u));
    const pair: [string, string] | null =
      ctx.spotlightPair ||
      (outsiders.length >= 2 ? [outsiders[0], outsiders[1]] : null);
    let exposeCount = 0;
    const shielders: Array<{ uid: string; shieldedUid: string }> = [];

    for (const uid of squadUids) {
      const choice = submissions[uid]?.choice || 'expose_both';
      if (choice === 'shield_a' && pair) {
        shielders.push({ uid, shieldedUid: pair[0] });
        publicReveals.push({ uid, name: nameOf(uid), display: `Shield ${nameOf(pair[0])}` });
      } else if (choice === 'shield_b' && pair) {
        shielders.push({ uid, shieldedUid: pair[1] });
        publicReveals.push({ uid, name: nameOf(uid), display: `Shield ${nameOf(pair[1])}` });
      } else {
        exposeCount++;
        publicReveals.push({ uid, name: nameOf(uid), display: 'Expose Both' });
      }
    }

    const needed = Math.max(1, squadSize - 1);
    passed = exposeCount >= needed;
    if (!passed) {
      hiddenCausedFailure = shielders.some((s) => isHidden(s.uid));
      nearMiss = exposeCount > 0 && needed - exposeCount === 1;
      failureReason = `Failed: needed ${needed} Expose Both (got ${exposeCount}).`;
      publicSummary = failureReason;
    } else {
      publicSummary = `Passed: ${exposeCount}/${squadSize} exposed both dossiers.`;
      for (const sh of shielders) {
        rewards.push({
          ...grantReward(
            sh.uid,
            'extra_ballot',
            rewardMode,
            `Shielded ${nameOf(sh.shieldedUid)} (if they survive tonight)`
          ),
          deferredUntilDawn: true,
          requireAliveUid: sh.shieldedUid,
        });
      }
      if (pair) {
        const same = isHidden(pair[0]) === isHidden(pair[1]);
        deliverSquadIntel(
          `Blurry Intel: ${nameOf(pair[0])} and ${nameOf(pair[1])} are on ${
            same ? 'the SAME team' : 'DIFFERENT teams'
          }.`
        );
      } else {
        deliverSquadIntel(fallbackClue());
      }
    }
  } else {
    // scapegoat_pact
    const skimmers: string[] = [];
    const cleanCallers: Array<{ uid: string; callOutUid: string }> = [];

    for (const uid of squadUids) {
      const sub = submissions[uid];
      const stance = skimmedProtection(sub?.choice) ? 'skim' : 'clean';
      const callOut = sub?.targetUid || '';
      if (stance === 'skim') {
        skimmers.push(uid);
      } else if (callOut) {
        cleanCallers.push({ uid, callOutUid: callOut });
      }
      publicReveals.push({
        uid,
        name: nameOf(uid),
        display: `${stance === 'skim' ? 'Skim Protection' : 'Play Clean'}${
          callOut ? ` · Called out ${nameOf(callOut)}` : ''
        }`,
      });
    }

    if (skimmers.length >= 2) {
      passed = false;
      hiddenCausedFailure = skimmers.some((u) => isHidden(u));
      nearMiss = skimmers.length === 2;
      failureReason = `Failed: ${skimmers.length} players skimmed protection.`;
      publicSummary = failureReason;
    } else if (skimmers.length === 1) {
      passed = true;
      const soleSkimmer = skimmers[0];
      const caughtBy = cleanCallers.filter((c) => c.callOutUid === soleSkimmer);
      if (caughtBy.length > 0) {
        publicSummary = `Passed: ${nameOf(soleSkimmer)} skimmed, but was called out — Shield cancelled!`;
        for (const c of caughtBy) {
          rewards.push(grantReward(c.uid, 'private_clue', rewardMode, 'Scapegoat Call-Out'));
          if (rewardMode === 'direct_perks') {
            addPrivateIntel(
              c.uid,
              fallbackClue()
            );
          }
        }
      } else {
        publicSummary = `Passed: 1 player skimmed protection (no squad Intel).`;
        rewards.push(grantReward(soleSkimmer, 'night_shield', rewardMode, 'Scapegoat Skim'));
      }
    } else {
      passed = true;
      publicSummary = 'Passed: All players played Clean.';
      const neverFailed = (ctx.neverFailedUids || []).filter((u) => livingUids.includes(u));
      const clue =
        neverFailed.length >= 2 && neverFailed.some((u) => isHidden(u))
          ? `Blurry Intel: Among living players who have NEVER been on a failed mission, at least one is ${hiddenWord}.`
          : fallbackClue();
      deliverSquadIntel(clue);
    }
  }

  return {
    passed,
    dangerDelta: passed ? 0 : failDangerDelta,
    failureReason,
    publicReveals,
    publicSummary,
    rewards,
    noProtectionUids,
    surrenderedVoteUids,
    privateIntelByUid,
    hiddenCausedFailure,
    nearMiss,
  };
}
