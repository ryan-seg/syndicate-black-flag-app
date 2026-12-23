// Shared engine plumbing: database access, phase locks, themes, rules versions, notices.
import type * as admin from 'firebase-admin';
import { shouldAutoPauseShortPhase } from '../readyCheck.ts';
import { ledgerList } from './night.ts';

export function applyShortPhaseAutoPause(
  updates: Record<string, any>,
  phase: string,
  config: any,
  phaseEndsAt: number,
  now: number,
  players: Record<string, any> | null | undefined
): void {
  updates['public/readyCheck'] = null;
  if (
    shouldAutoPauseShortPhase(
      phase,
      config?.schedule,
      phaseEndsAt,
      now,
      players,
      Boolean(config?.threePhaseDay)
    )
  ) {
    updates['public/paused'] = true;
    updates['serverMeta/pausedAt'] = now;
    updates['public/autoPausedForReady'] = true;
  } else {
    updates['public/autoPausedForReady'] = null;
  }
}

// The engine talks to RTDB through this provider so tests can run it against an in-memory
// fake. Production code never calls setEngineDatabase and gets the Admin SDK database.
export type EngineDatabase = Pick<admin.database.Database, 'ref'>;
// The server sets this to the Firebase Admin database at start-up (http/common.ts); tests and the
// offline demo pass their own in-memory database. The engine has no runtime Firebase dependency,
// so the same code runs in the browser.
const noDatabase = (): EngineDatabase => {
  throw new Error('Engine database not configured: call setEngineDatabase() first');
};
export let databaseProvider: () => EngineDatabase = noDatabase;

export function setEngineDatabase(provider: (() => EngineDatabase) | null): void {
  databaseProvider = provider ?? noDatabase;
}

export function getDb(): EngineDatabase {
  return databaseProvider();
}

/** The database the engine uses (the fake one in tests). */
export function getEngineDb(): EngineDatabase {
  return databaseProvider();
}

export interface AdvanceOptions {
  /** Ignore the paused flag (organiser override). */
  force?: boolean;
  /** Only advance if the game is still in this phase (guards double clicks and racing ticks). */
  expectedPhase?: string;
  /** Only advance if the game is still on this day. */
  expectedDay?: number;
}

export interface AdvanceResult {
  advanced: boolean;
  reason?: 'busy' | 'stale' | 'paused';
}

// Phase transitions are read-modify-write sequences spanning several awaits. Two of them
// running for the same game (scheduler tick + organiser click, overlapping ticks, a second
// server instance during a redeploy) would e.g. resolve the same night twice. Every mutation
// therefore holds both an in-process lock and an RTDB lease for the game.
export const PHASE_LOCK_TTL_MS = 2 * 60_000;
export const localPhaseLocks = new Set<string>();

export async function withPhaseLock<T>(gameId: string, fn: () => Promise<T>): Promise<T | null> {
  if (localPhaseLocks.has(gameId)) return null;
  localPhaseLocks.add(gameId);
  const token = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const lockRef = getDb().ref(`games/${gameId}/serverMeta/phaseLock`);
  let acquired = false;
  try {
    const now = Date.now();
    const tx = await lockRef.transaction((current: any) => {
      if (current && typeof current.at === 'number' && now - current.at < PHASE_LOCK_TTL_MS) {
        return undefined; // held by someone else: abort
      }
      return { token, at: now };
    });
    acquired = Boolean(tx.committed && tx.snapshot.val()?.token === token);
    if (!acquired) return null;
    return await fn();
  } finally {
    if (acquired) {
      // Only release our own lease. A transaction may first run against a stale local null:
      // answer null there too (not undefined, which would abort without asking the server);
      // the server then re-runs it with the real value if that differs.
      await lockRef
        .transaction((current: any) =>
          current == null || current.token === token ? null : undefined
        )
        .catch(() => undefined);
    }
    localPhaseLocks.delete(gameId);
  }
}

export type ServerThemeId = 'mafia' | 'pirates' | 'traitors';

/** The theme's money word, for receipts */
export function currencyWord(theme: ServerThemeId): string {
  return theme === 'mafia' ? 'Dirty Cash' : theme === 'pirates' ? 'Doubloons' : 'Gold';
}

export function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Rules version of a game. Balance changes that would alter a game already being played are
 * only used by games dealt after they shipped: a game keeps the rules it started with.
 *  1 (or missing): games dealt before the small-game update
 *  2: payouts only for submitted missions, earlier unlocks, small squads at 4–5 players,
 *     Day-1 warning vote at 4–6 players
 */
/*
 *  3: ghost hauntings, catch-up help (Second Wind / Last Stand) and the nightly kill-or-recruit
 *     choice are on by default (hosts can switch each one on or off in any game)
 *  4: being Compromised costs something: no mission Gold, no silent bids and no special power
 *     until a clean mission clears it
 *  5: 5-player games reveal mission results at dawn instead of when missions close
 *  6: catch-up help is the Tide (from public facts, up to twice per side), and the planned last
 *     day is High Tide (missions count double)
 *  7: 4–9 players get paced nights (odd nights mark, even nights take out anyone), and a marked
 *     player's Night Shield doesn't save them on a kill night
 *  8: Rules v8 — calibrated 4–30p scaling, Shortlist & Bullet economy, Danger=100% Reload (+1
 *     Shield-Piercing Bullet, reset to 40%), Day 1 strict >50% majority, 3-miss AFK forgiveness
 *  9: 6–7 players play two squads of 3 (one Observer at 7), or one squad plus Observers if the
 *     host picks Watchtower; 6 players get a third Bullet and no clues on Day 1; a right
 *     Watchtower call can win an Extra Ballot. Small-table clues no longer give away which squad
 *     the last Traitor is in. 11 players run two squads. 12–18 players run 7 days, and at 12+ the
 *     Final Dossier arrests 3 when 2 Traitors are left. Cutthroat has 1–2 one-day twists per game
 *     instead of one a day, and hides sides only on the final two days. Tactical and Cutthroat at
 *     8+ have a daily Mission Lead; the auction sells all four Tools, and mission Gold is worth
 *     bidding with
 * 10: The Fire Pit's first result stays secret and always leads to the second vote; wrongly
 *     banishing an Ally there loses the game. No Specialists (Tools are earned). 4 and 7 players
 *     start with a Bullet. If every mission passes, Danger doesn't rise that night. A mission
 *     missed by one choice adds half Danger. Cutthroat draws a balanced pair of twists (one
 *     neutral twist in 5-day games). Players who are out predict each day's results. At 4-11
 *     players a first normal hit silences (no vote next evening) and a second eliminates.
 *     Everyone names who they trust and suspect each day, revealed together before the vote
 */
export const CURRENT_RULES_VERSION = 11;

/**
 * Catch-up help is on: the host's "Catch-up help" switch, which from rules v6 (or once switched
 * in a running game) is the Tide. Older games that had it on keep the earlier Second Wind /
 * Last Stand until the host switches it.
 */
export function catchUpOn(_config: any): boolean {
  return false; // Retired by the design review (Red Alert and the Last-Stand Recruit replace it)
}
/** High Tide: on the planned last day missions count double (host switch; default from rules v6). */
export function highTideOn(_config: any): boolean {
  return false; // Retired by the design review
}
/** Rules version 4+: a Compromised player is held back until a clean mission clears them. */
/** Universal 3-phase daily loop: Day (Mission) -> Evening (Vote) -> Night. */
export function threePhaseDayOn(_config: any): boolean {
  return true;
}

/** Real mission stakes: answers decide pass/fail, unified 4–5p squad, and Shield draw when Gold is off. */
/**
 * 4–5 players split into two teams of 2–3, so a sabotaged team narrows the suspects. On by
 * default from rules v2 (unless Real Mission Stakes plays one table mission); older games can
 * switch it on mid-game from Organiser Controls.
 */
export function smallTeamsOn(_config: any): boolean {
  return false; // Retired: 4–5 players play one squad of 3 (Mission squad of 3)
}

/**
 * "Results at dawn": which team was sabotaged, who was paid and who was healed stay secret until
 * the next morning. The Danger Meter still moves when missions close, so everyone knows that
 * evening whether someone sabotaged, but not which team. Host switch; on by default for 5-player
 * games dealt under rules v5 (a lone Hidden on a team of 2 was exposed straight away), unless
 * missionStakes is enabled (which replaces 2-player squads with a unified 4–5p table mission).
 */
export function resultsAtDawn(_config: any, _playerCount: number): boolean {
  return false; // Retired by the design review: results show when missions close
}

/**
 * Publish mission results held back by "Results at dawn": team outcomes, pay, healing, receipts
 * and the matching pop-ups. Runs at the start of the night's resolution (so healing counts
 * before the night's attacks, as it would have at mission close) and before any debrief.
 * Returns the refreshed game.
 */
export async function applyDawnResults(gameRef: admin.database.Reference, game: any): Promise<any> {
  const p = game?.serverMeta?.dawnResults;
  if (!p) return game;
  const players = game.public?.players || {};
  const day = Number(p.day || game.public?.day || 1);
  const updates: Record<string, any> = {
    'serverMeta/dawnResults': null,
    [`public/history/days/${day}/squadResults`]: p.squadResults || {},
    [`public/history/days/${day}/resultsPending`]: null,
    [`public/history/days/${day}/resultsAtDawn`]: true,
  };
  for (const [uid, inc] of Object.entries<any>(p.cashInc || {})) {
    if (players[uid]) updates[`public/players/${uid}/dirtyCash`] = (players[uid].dirtyCash || 0) + Number(inc || 0);
  }
  for (const uid of Object.keys(p.heal || {})) {
    if (players[uid]?.status === 'COMPROMISED') updates[`public/players/${uid}/status`] = 'ACTIVE';
  }
  for (const [uid, entries] of Object.entries<any>(p.receipts || {})) {
    if (!game.secrets?.[uid]) continue;
    updates[`secrets/${uid}/powerResults`] = [...ledgerList(game.secrets[uid]?.powerResults), ...ledgerList(entries)];
  }
  for (const [uid, notices] of Object.entries<any>(p.notices || {})) {
    for (const [key, value] of Object.entries<any>(notices || {})) updates[`secrets/${uid}/notices/${key}`] = value;
  }
  await gameRef.update(updates);
  return (await gameRef.get()).val();
}

export function dirtySummary(team: string, leakNote = ''): string {
  return `${team} came back dirty: someone sabotaged it or grabbed extra Gold.${leakNote}`;
}

export function compromisedPenalty(_config: any, _status: unknown): boolean {
  return false; // Retired: night marks are private, so a public penalty would reveal them
}

/**
 * Something happened to a player that they should hear about (injured, healed, voted out...).
 * Stored privately; the app shows it as a pop-up the next time they open it, until dismissed.
 * The app writes the wording, so it can use the game's theme and never names anyone's side.
 */
export type PlayerNoticeType =
  | 'injured'
  | 'healed'
  | 'protected'
  | 'killed'
  | 'voted_out'
  | 'warned'
  | 'afk_warning'
  | 'afk_removed'
  | 'recruited'
  | 'no_pay_injured'
  | 'bid_ignored'
  | 'power_blocked'
  | 'mission_shield'
  | 'squad_changed'
  | 'silenced';
export function addPlayerNotice(
  updates: Record<string, any>,
  uid: string,
  type: PlayerNoticeType,
  day: number,
  params: Record<string, string | number | boolean> = {}
): void {
  updates[`secrets/${uid}/notices/d${day}_${type}`] = { type, day, params, at: Date.now() };
}
export function rulesVersionOf(config: any): number {
  const v = Number(config?.rulesVersion);
  return Number.isFinite(v) && v > 0 ? v : 1;
}

/** Fairness rules for small tables that are safe to apply to any game, including live ones. */
export const SMALL_TABLE_MAX = 7;

export function resolveTheme(raw: unknown): ServerThemeId {
  if (raw === 'pirates' || raw === 'traitors') return raw;
  return 'mafia';
}

export function getServerActiveFeatures(config: Record<string, any>, day: number) {
  const prog = config.progressiveUnlocks ?? true;
  const targetDays = config.scaling?.targetDays ?? 5;
  const v2 = rulesVersionOf(config) >= 2;
  // v2: most games planned for 5 days or fewer finish around day 3, so the auction and gossip
  // open on day 2; games planned for 4 days or fewer (4–7 players) get specialist powers from
  // the first night, since they often end before day 2 is over.
  const tier2Day = v2 && targetDays <= 4 ? 1 : 2;
  const tier3Day = targetDays <= (v2 ? 5 : 3) ? 2 : 3;

  const specEnabled = config.specialistsEnabled ?? (config.preset !== 'casual');
  const wildEnabled = config.wildcardsEnabled ?? (config.preset !== 'casual');
  const sigEnabled = config.signatureMechanicEnabled ?? (config.preset !== 'casual');

  return {
    specialists: specEnabled && (!prog || day >= tier2Day),
    // Daily events stay off on day 1 so the first day is just the core game
    wildcards: wildEnabled && (!prog || day >= 2),
    signatureMechanic: sigEnabled && (!prog || day >= tier3Day),
    gossip: false, // Anonymous whispers are retired
  };
}

export function pickWeightedHiddenUids(
  uids: string[],
  count: number,
  intakeSubs: Record<string, any>
): string[] {
  const pool = [...uids];
  const chosen: string[] = [];
  const weightFor = (uid: string) => {
    const p = intakeSubs?.[uid]?.rolePreference;
    return p === 'yes' ? 3 : p === 'no' ? 0.15 : 1;
  };
  while (chosen.length < count && pool.length > 0) {
    const total = pool.reduce((sum, u) => sum + weightFor(u), 0);
    let r = Math.random() * total;
    let pickedIdx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      r -= weightFor(pool[i]);
      if (r <= 0) {
        pickedIdx = i;
        break;
      }
    }
    chosen.push(pool.splice(pickedIdx, 1)[0]);
  }
  return chosen;
}

export function computeEarlyAdvanceJitterMs(): number {
  const minMs = 5 * 60 * 1000;
  const maxMs = 15 * 60 * 1000;
  return minMs + Math.floor(Math.random() * (maxMs - minMs + 1));
}
