import { themeTerms, withRankArticle } from './themeWords.ts';

// Rules v8.1 Hybrid Endgame (pure module, no Firebase dependency):
// - <=5 survivors (or 1 living Traitor) -> 2-Step Fire Pit
// - 6+ survivors AND 2+ living Traitors -> The Final Dossier (Top N, or Top N+1 when N >= 3)

export type EndgameMode = 'fire_pit' | 'final_dossier';

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function selectEndgameMode(survivorsCount: number, hiddenCount: number): EndgameMode {
  if (survivorsCount <= 5 || hiddenCount <= 1) return 'fire_pit';
  return 'final_dossier';
}

/**
 * Top N arrested when N === 2; Top N + 1 when N >= 3 so large Final Dossiers stay winnable. Games
 * that started with 12+ players also get the spare arrest at N === 2 (rules v9): naming exactly
 * the last two out of 6+ survivors almost never worked.
 */
export function dossierArrestCount(hiddenCount: number, startingPlayers = 0): number {
  const n = Math.max(1, hiddenCount);
  return n >= 3 || (n === 2 && startingPlayers >= 12) ? n + 1 : n;
}

/** Rules v10: living Traitors plus the size table's spare arrests, but never over half the room. */
export function dossierArrestCountV10(hiddenCount: number, survivors: number, spare: number): number {
  const n = Math.max(1, hiddenCount);
  return Math.max(n, Math.min(n + spare, Math.floor(survivors / 2)));
}

export interface FinalDossierResult {
  arrestedUids: string[];
  arrestCount: number;
  requiredHiddenCount: number;
  winner: 'LOYAL' | 'HIDDEN';
  caughtHiddenUids: string[];
  missedHiddenUids: string[];
  tallies: Record<string, number>;
  reason: string;
}

export function resolveFinalDossier(opts: {
  livingUids: string[];
  hiddenUids: string[];
  voteSubs: Record<string, any>;
  playerNames: Record<string, string>;
  finalDayTraitorEdge?: boolean;
  /** Set when the finale opened; worked out from the living Hidden if missing. */
  arrestCount?: number | null;
  theme?: string | null;
}): FinalDossierResult {
  const { livingUids, hiddenUids, voteSubs, playerNames, finalDayTraitorEdge, theme } = opts;
  const terms = themeTerms(theme);
  const hiddenOne = theme ? terms.hiddenRank : 'Hidden operative';
  const hiddenMany = theme ? terms.hiddenFaction : 'Hidden operatives';
  const livingSet = new Set(livingUids);
  const hiddenSet = new Set(hiddenUids.filter((u) => livingSet.has(u)));
  const n = Math.max(1, hiddenSet.size);
  const arrestCount = Math.min(livingUids.length, opts.arrestCount || dossierArrestCount(n));

  const tallies: Record<string, number> = {};
  for (const voter of livingUids) {
    const sub = voteSubs?.[voter];
    if (!sub) continue;
    const rawList: string[] = Array.isArray(sub.targetUids)
      ? sub.targetUids
      : typeof sub.targetUid === 'string' && sub.targetUid
        ? [sub.targetUid]
        : [];
    const uniqueValid = [...new Set(rawList.filter((t) => typeof t === 'string' && t !== voter && livingSet.has(t)))].slice(
      0,
      n
    );
    for (const target of uniqueValid) {
      tallies[target] = (tallies[target] || 0) + 1;
    }
  }

  // Ensure every living player can fill remaining arrest slots only if votes exist
  const entries = shuffle(livingUids.map((u) => [u, tallies[u] || 0] as [string, number])).sort(
    (a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      if (finalDayTraitorEdge) {
        // Tiebreak edge favours sparing Hidden players at the arrest cutoff
        const ah = hiddenSet.has(a[0]) ? 1 : 0;
        const bh = hiddenSet.has(b[0]) ? 1 : 0;
        return ah - bh;
      }
      return 0;
    }
  );

  const arrestedUids = entries
    .filter(([, cnt]) => cnt > 0)
    .slice(0, arrestCount)
    .map(([uid]) => uid);

  const arrestedSet = new Set(arrestedUids);
  const caughtHiddenUids = [...hiddenSet].filter((u) => arrestedSet.has(u));
  const missedHiddenUids = [...hiddenSet].filter((u) => !arrestedSet.has(u));
  const winner: 'LOYAL' | 'HIDDEN' = missedHiddenUids.length === 0 ? 'LOYAL' : 'HIDDEN';
  const arrestedNames = arrestedUids.map((u) => playerNames[u] || u).join(', ') || 'nobody';

  return {
    arrestedUids,
    arrestCount,
    requiredHiddenCount: n,
    winner,
    caughtHiddenUids,
    missedHiddenUids,
    tallies,
    reason:
      winner === 'LOYAL'
        ? `The Final Dossier arrested [${arrestedNames}] — every ${hiddenOne} was caught!`
        : `The Final Dossier arrested [${arrestedNames}] — ${
            missedHiddenUids.length === 1
              ? `1 ${hiddenOne}`
              : `${missedHiddenUids.length} of ${hiddenMany}`
          } slipped through!`,
  };
}

export interface FirePitStep2Result {
  trustedRoom: boolean;
  eliminatedUid: string | null;
  winner: 'LOYAL' | 'HIDDEN';
  trustCount: number;
  neededTrust: number;
  reason: string;
}

export function resolveFirePitStep2(opts: {
  livingUids: string[];
  hiddenUids: string[];
  voteSubs: Record<string, any>;
  playerNames: Record<string, string>;
  finalDayTraitorEdge?: boolean;
  /**
   * Rules v10: Step 1's result was kept secret. Trusting needs more than half of the votes cast
   * (a missed vote no longer counts either way), and banishing an Ally when every Traitor is
   * already gone loses the game.
   */
  secretStep1?: boolean;
  theme?: string | null;
}): FirePitStep2Result {
  const { livingUids, hiddenUids, voteSubs, playerNames, finalDayTraitorEdge, secretStep1, theme } = opts;
  const terms = themeTerms(theme);
  const hiddenOne = theme ? terms.hiddenRank : 'Hidden operative';
  const hiddenWord = withRankArticle(hiddenOne);
  const livingSet = new Set(livingUids);
  const hiddenSet = new Set(hiddenUids.filter((u) => livingSet.has(u)));
  let neededTrust = Math.floor(livingUids.length / 2) + 1;

  let trustCount = 0;
  const tallies: Record<string, number> = {};
  for (const voter of livingUids) {
    const sub = voteSubs?.[voter];
    if (!sub) continue;
    if (sub.trustTheRoom === true || (!secretStep1 && !sub.targetUid)) {
      trustCount++;
    } else if (typeof sub.targetUid === 'string' && sub.targetUid !== voter && livingSet.has(sub.targetUid)) {
      tallies[sub.targetUid] = (tallies[sub.targetUid] || 0) + 1;
    }
  }

  if (secretStep1) {
    const cast = trustCount + Object.values(tallies).reduce((sum, c) => sum + c, 0);
    neededTrust = Math.floor(cast / 2) + 1;
  }

  if (trustCount >= neededTrust) {
    const hiddenLeft = hiddenSet.size;
    return {
      trustedRoom: true,
      eliminatedUid: null,
      winner: hiddenLeft === 0 ? 'LOYAL' : 'HIDDEN',
      trustCount,
      neededTrust,
      reason:
        hiddenLeft === 0
          ? `Fire Pit Step 2: Trusted the Room (${trustCount}/${livingUids.length}) — every ${hiddenOne} was gone!`
          : `Fire Pit Step 2: Trusted the Room (${trustCount}/${livingUids.length}) — ${hiddenWord} survived!`,
    };
  }

  const ranked = shuffle(Object.entries(tallies)).sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    if (finalDayTraitorEdge) {
      return (hiddenSet.has(a[0]) ? 1 : 0) - (hiddenSet.has(b[0]) ? 1 : 0);
    }
    return 0;
  });

  const eliminatedUid = ranked[0]?.[0] ?? null;
  const remainingHidden = [...hiddenSet].filter((u) => u !== eliminatedUid).length;
  const elimName = eliminatedUid ? playerNames[eliminatedUid] || eliminatedUid : 'nobody';

  if (secretStep1 && eliminatedUid && hiddenSet.size === 0) {
    return {
      trustedRoom: false,
      eliminatedUid,
      winner: 'HIDDEN',
      trustCount,
      neededTrust,
      reason: `Fire Pit Step 2: Every ${hiddenOne} was already gone, but the room turned on ${elimName}, an innocent player!`,
    };
  }

  return {
    trustedRoom: false,
    eliminatedUid,
    winner: remainingHidden === 0 ? 'LOYAL' : 'HIDDEN',
    trustCount,
    neededTrust,
    reason:
      remainingHidden === 0 && !eliminatedUid
        ? `Fire Pit Step 2: Nobody was banished — every ${hiddenOne} was already gone!`
        : remainingHidden === 0
        ? `Fire Pit Step 2: Banished ${elimName} — the last ${hiddenOne} was caught!`
        : `Fire Pit Step 2: Banished ${elimName} — ${hiddenWord} survived!`,
  };
}

/** Canonical per-game, per-day, per-phase seen-flag key for one-time pop-ups (Rules v8). */
export function phaseEntrySeenKey(gameId: string, day: number, phase: string): string {
  return `${gameId}:d${day}:${phase}`;
}
