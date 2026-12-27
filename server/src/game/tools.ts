// Rules v8: Earned 4-Tool Kit, duplicate investigative tool downgrade, overnight Audit/Ledger
// resolution, and 1-Traitor alternating Blurry Intel guardrail (pure module, no Firebase).
import type { GamePreset, MissionRewardMode } from '../setupRules.ts';
import { themeTerms, withRankArticle } from './themeWords.ts';

export type ToolKind = 'night_shield' | 'extra_ballot' | 'audit' | 'ledger';
export type InvestigativeTool = 'audit' | 'ledger';
export type BlurryIntelPolarity = 'hidden_in_pool' | 'loyal_in_pair';

export function isInvestigativeTool(tool: string | undefined): tool is InvestigativeTool {
  return tool === 'audit' || tool === 'ledger';
}

export interface ToolInventorySnapshot {
  alibi?: boolean;
  extraBallot?: boolean;
  audit?: boolean;
  ledger?: boolean;
}

/**
 * Enforces Rules v8 tool constraints:
 * - Classic preset awards only `night_shield` or `extra_ballot`.
 * - Players may hold at most 1 investigative tool (`audit` or `ledger`) at a time.
 *   Duplicate investigative tools auto-downgrade to `extra_ballot` (or `night_shield` if already held).
 */
export function normalizeToolGrant(
  requested: ToolKind,
  preset: GamePreset,
  held: ToolInventorySnapshot | undefined
): ToolKind {
  let tool: ToolKind = requested;
  if (preset === 'classic' && isInvestigativeTool(tool)) {
    tool = held?.extraBallot ? 'night_shield' : 'extra_ballot';
  }
  const alreadyHasInvestigative = Boolean(held?.audit || held?.ledger);
  if (isInvestigativeTool(tool) && alreadyHasInvestigative) {
    tool = held?.extraBallot ? 'night_shield' : 'extra_ballot';
  }
  return tool;
}

/** Writes a v8 tool reward (or Bonus Gold in Cutthroat) into an RTDB multi-path updates map. */
export function applyToolGrantToUpdates(
  updates: Record<string, any>,
  uid: string,
  requested: ToolKind | 'spyglass' | 'private_clue',
  preset: GamePreset,
  rewardMode: MissionRewardMode,
  currentSecret: any,
  day: number,
  bonusGoldOverride?: number
): ToolKind | 'bonus_gold' {
  if (rewardMode === 'gold_for_auction') {
    const gold =
      bonusGoldOverride ??
      (requested === 'night_shield' || requested === 'extra_ballot' ? 2 : 1);
    const cur = Number(updates[`secrets/${uid}/bonusGold`] ?? currentSecret?.bonusGold ?? 0);
    updates[`secrets/${uid}/bonusGold`] = cur + gold;
    return 'bonus_gold';
  }
  const mapped: ToolKind =
    requested === 'spyglass' || requested === 'private_clue' ? 'extra_ballot' : requested;
  const held: ToolInventorySnapshot = {
    alibi: Boolean(updates[`secrets/${uid}/activePerks/alibi`] ?? currentSecret?.activePerks?.alibi),
    extraBallot: Boolean(
      updates[`secrets/${uid}/activePerks/extraBallot`] ?? currentSecret?.activePerks?.extraBallot
    ),
    audit: Boolean(updates[`secrets/${uid}/activePerks/audit`] ?? currentSecret?.activePerks?.audit),
    ledger: Boolean(
      updates[`secrets/${uid}/activePerks/ledger`] ?? currentSecret?.activePerks?.ledger
    ),
  };
  const finalTool = normalizeToolGrant(mapped, preset, held);
  if (finalTool === 'night_shield') {
    updates[`secrets/${uid}/activePerks/alibi`] = true;
    updates[`secrets/${uid}/activePerks/alibiExpiresDay`] = Math.max(2, day);
  } else if (finalTool === 'extra_ballot') {
    updates[`secrets/${uid}/activePerks/extraBallot`] = true;
  } else if (finalTool === 'audit') {
    updates[`secrets/${uid}/activePerks/audit`] = true;
  } else if (finalTool === 'ledger') {
    updates[`secrets/${uid}/activePerks/ledger`] = true;
  }
  return finalTool;
}

/** Lists human-readable names of tools currently held by a player (used by Safe Harbour Fail recon). */
export function listHeldToolLabels(secret: any): string[] {
  const p = secret?.activePerks || {};
  const out: string[] = [];
  if (p.alibi) out.push('Night Shield');
  if (p.extraBallot) out.push('Extra Ballot');
  if (p.audit) out.push('The Audit');
  if (p.ledger) out.push('The Ledger');
  return out;
}

export interface ToolActionResolution {
  consumed: boolean;
  perkKey?: 'audit' | 'ledger';
  ledgerLine?: string;
}

/**
 * Resolves a player's overnight 1-use investigative tool (`audit` or `ledger`).
 * - The Audit: pick 2 living players -> learn SAME SIDE or DIFFERENT SIDES.
 * - The Ledger: inspect 1 player's last private ballot OR 1 squad's exact Traitor count (0, 1, 2+).
 */
export function resolveOvernightToolAction(opts: {
  uid: string;
  secret: any;
  toolAction: any;
  secrets: Record<string, any>;
  players: Record<string, any>;
  currentSquads: any[];
  privateBallots: any[];
  spoofedUid?: string | null;
  theme?: string | null;
}): ToolActionResolution {
  const { secret, toolAction, secrets, players, currentSquads, privateBallots, spoofedUid, theme } = opts;
  const terms = themeTerms(theme);
  const hiddenLabel = theme ? terms.hiddenFaction : 'the Hidden team';
  if (!secret || !toolAction || typeof toolAction !== 'object') return { consumed: false };
  const isInPlay = (u: unknown): u is string => {
    if (typeof u !== 'string' || !u) return false;
    const st = players?.[u]?.status;
    return st === 'ACTIVE' || st === 'COMPROMISED';
  };
  const effectiveFaction = (u: string) =>
    spoofedUid === u ? 'HIDDEN' : secrets[u]?.faction || 'LOYAL';

  if (toolAction.tool === 'audit' && secret.activePerks?.audit) {
    const a = toolAction.targetUid;
    const b = toolAction.secondTargetUid;
    if (!isInPlay(a) || !isInPlay(b) || a === b) return { consumed: false };
    const same = effectiveFaction(a) === effectiveFaction(b);
    return {
      consumed: true,
      perkKey: 'audit',
      ledgerLine: `The Audit: ${players[a]?.displayName || a} & ${players[b]?.displayName || b} are on ${same ? 'the SAME SIDE' : 'DIFFERENT SIDES'}.`,
    };
  }

  if (toolAction.tool === 'ledger' && secret.activePerks?.ledger) {
    const t = toolAction.targetUid;
    if (!isInPlay(t)) return { consumed: false };
    if (toolAction.ledgerMode === 'ballot') {
      const ballot = privateBallots.find((v: any) => v?.voterUid === t);
      return {
        consumed: true,
        perkKey: 'ledger',
        ledgerLine: `The Ledger (Ballot): ${players[t]?.displayName || t} voted for ${ballot?.targetName || 'No vote'}.`,
      };
    }
    const sq =
      (currentSquads || []).find((s: any) => (s?.memberUids || []).includes(t)) ||
      currentSquads?.[0];
    const cnt = sq
      ? (sq.memberUids || []).filter((m: string) => effectiveFaction(m) === 'HIDDEN').length
      : 0;
    const displayCount = cnt >= 2 ? '2+' : String(cnt);
    return {
      consumed: true,
      perkKey: 'ledger',
      ledgerLine: `The Ledger (Squad): ${sq?.name || 'Squad 1'} contained ${displayCount} of ${hiddenLabel}.`,
    };
  }

  return { consumed: false };
}

function shuffleLocal<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Generates private Blurry Intel with the Rules v8 1-Traitor Alternation Guardrail:
 * When only 1 living Traitor remains, emitting two consecutive 3-name "At least one is Hidden"
 * clues lets squads intersect `{T,A,B} ∩ {T,C,D} = {T}` immediately. Alternating polarity with
 * "Between [A] and [B], at least one is Loyal" prevents trivial solves while staying useful.
 */
export function buildAlternatingBlurryIntel(
  squadUids: string[],
  livingUids: string[],
  factions: Record<string, 'LOYAL' | 'HIDDEN' | 'NEUTRAL'>,
  playerNames: Record<string, string>,
  lastPolarity: BlurryIntelPolarity | null | undefined,
  /** Rules v9: see buildDiscreetClue */
  discreet = false,
  theme?: string | null
): { text: string; polarity: BlurryIntelPolarity } {
  const terms = themeTerms(theme);
  const hiddenWord = withRankArticle(terms.hiddenRank);
  const loyalWord = withRankArticle(terms.loyalRank);
  const squadSet = new Set(squadUids);
  const outsiders = livingUids.filter((u) => !squadSet.has(u));
  const pool = outsiders.length >= 3 ? outsiders : livingUids;
  const hiddenLiving = livingUids.filter((u) => factions[u] === 'HIDDEN');
  const hiddenPool = shuffleLocal(pool.filter((u) => factions[u] === 'HIDDEN'));
  const loyalPool = shuffleLocal(pool.filter((u) => factions[u] !== 'HIDDEN'));

  if (hiddenLiving.length === 1 && lastPolarity === 'hidden_in_pool' && loyalPool.length >= 1) {
    const second = loyalPool[1] ?? hiddenPool[0];
    if (second && second !== loyalPool[0]) {
      const names = [loyalPool[0], second].map((u) => playerNames[u] || u).sort();
      return {
        text: `Blurry Intel: Between ${names[0]} and ${names[1]}, at least one is ${loyalWord}.`,
        polarity: 'loyal_in_pair',
      };
    }
  }

  const discreetClue = discreet
    ? buildDiscreetClue(squadUids, livingUids, factions, playerNames, theme)
    : null;
  if (discreetClue) return discreetClue;

  const groupSize = Math.min(pool.length, livingUids.length >= 15 ? 4 : 3);
  if (hiddenPool.length === 0 || pool.length < 2) {
    return {
      text: 'Blurry Intel: No clear pattern emerged outside your squad today.',
      polarity: 'hidden_in_pool',
    };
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
  return {
    text: `Blurry Intel: At least one of [${names.join(', ')}] is ${hiddenWord}.`,
    polarity: 'hidden_in_pool',
  };
}

/**
 * Rules v9 clue wording for cases where naming outsiders says too much. Returns null when the
 * normal "At least one of [3 outsiders] is Hidden" clue is fine.
 * - One Hidden player left among 7 or fewer: with two squads of 3 the normal clue names the whole
 *   other squad, and having no clue means the Hidden player is in yours. Instead name everyone
 *   but one (5 names at most), drawn from all living players.
 * - No Hidden outside the squad: use the usual "at least one is Loyal" pair rather than say so.
 */
export function buildDiscreetClue(
  squadUids: string[],
  livingUids: string[],
  factions: Record<string, 'LOYAL' | 'HIDDEN' | 'NEUTRAL'>,
  playerNames: Record<string, string>,
  theme?: string | null
): { text: string; polarity: BlurryIntelPolarity } | null {
  const terms = themeTerms(theme);
  const hiddenWord = withRankArticle(terms.hiddenRank);
  const loyalWord = withRankArticle(terms.loyalRank);
  const nameOf = (u: string) => playerNames[u] || u;
  const hidden = livingUids.filter((u) => factions[u] === 'HIDDEN');
  const others = shuffleLocal(livingUids.filter((u) => factions[u] !== 'HIDDEN'));
  if (hidden.length === 1 && livingUids.length <= 7) {
    const size = Math.max(2, Math.min(5, livingUids.length - 1));
    const names = [...hidden, ...others.slice(0, size - 1)].map(nameOf).sort();
    return {
      text: `Blurry Intel: At least one of [${names.join(', ')}] is ${hiddenWord}.`,
      polarity: 'hidden_in_pool',
    };
  }
  const outsiders = others.filter((u) => !squadUids.includes(u));
  if (outsiders.length >= 3 && hidden.every((u) => squadUids.includes(u))) {
    const [a, b] = outsiders.slice(0, 2).map(nameOf).sort();
    return { text: `Blurry Intel: Between ${a} and ${b}, at least one is ${loyalWord}.`, polarity: 'loyal_in_pair' };
  }
  return null;
}
