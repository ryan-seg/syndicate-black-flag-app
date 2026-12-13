import * as admin from 'firebase-admin';
import { computeServerScaling } from './scaling.ts';

// The engine talks to RTDB through this provider so tests can run it against an in-memory
// fake. Production code never calls setEngineDatabase and gets the Admin SDK database.
type EngineDatabase = Pick<admin.database.Database, 'ref'>;
let databaseProvider: () => EngineDatabase = () => admin.database();

export function setEngineDatabase(provider: (() => EngineDatabase) | null): void {
  databaseProvider = provider ?? (() => admin.database());
}

function getDb(): EngineDatabase {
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
const PHASE_LOCK_TTL_MS = 2 * 60_000;
const localPhaseLocks = new Set<string>();

async function withPhaseLock<T>(gameId: string, fn: () => Promise<T>): Promise<T | null> {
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

type ServerThemeId = 'mafia' | 'pirates' | 'traitors';

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export interface ServerScheduleConfig {
  morning?: string;
  midday?: string;
  evening?: string;
  night?: string;
  day0Hours?: number;
  timezone?: string;
  utcOffsetMinutes?: number;
}

const DEFAULT_SCHEDULE_TIMES: Record<'morning' | 'midday' | 'evening' | 'night', string> = {
  morning: '07:30',
  midday: '08:00',
  evening: '13:30',
  night: '19:30',
};

function parseHm(raw: string | undefined, fallback: string): [number, number] {
  const str = typeof raw === 'string' && /^\d{1,2}:\d{2}$/.test(raw.trim()) ? raw.trim() : fallback;
  const [h, m] = str.split(':').map(Number);
  return [
    Number.isFinite(h) && h >= 0 && h <= 23 ? h : 7,
    Number.isFinite(m) && m >= 0 && m <= 59 ? m : 30,
  ];
}

function getZonedParts(ms: number, timeZone: string): { year: number; month: number; day: number; hour: number; minute: number } {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = dtf.formatToParts(new Date(ms));
  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = Number(p.value);
  }
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    minute: map.minute,
  };
}

function zonedWallClockToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string | undefined,
  fallbackOffsetMin: number
): number {
  const baseUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  if (timeZone) {
    try {
      let guess = baseUtc;
      for (let i = 0; i < 2; i++) {
        const zp = getZonedParts(guess, timeZone);
        const zpAsUtc = Date.UTC(zp.year, zp.month - 1, zp.day, zp.hour, zp.minute, 0, 0);
        const diff = baseUtc - zpAsUtc;
        if (diff === 0) break;
        guess += diff;
      }
      return guess;
    } catch {
      // Invalid IANA timezone; fall back to fixed offset
    }
  }
  return baseUtc - fallbackOffsetMin * 60_000;
}

export function computeNextScheduledTimeMs(
  schedule: ServerScheduleConfig | undefined,
  targetKey: 'morning' | 'midday' | 'evening' | 'night',
  nowMs: number = Date.now(),
  minDelayMs: number = 15 * 60_000
): number {
  const [hh, mm] = parseHm(schedule?.[targetKey], DEFAULT_SCHEDULE_TIMES[targetKey]);
  const timeZone = typeof schedule?.timezone === 'string' && schedule.timezone ? schedule.timezone : undefined;
  const offsetMin = Number.isFinite(schedule?.utcOffsetMinutes) ? Number(schedule!.utcOffsetMinutes) : 0;

  let baseDate: { year: number; month: number; day: number };
  if (timeZone) {
    try {
      const p = getZonedParts(nowMs, timeZone);
      baseDate = { year: p.year, month: p.month, day: p.day };
    } catch {
      const d = new Date(nowMs + offsetMin * 60_000);
      baseDate = { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
    }
  } else {
    const d = new Date(nowMs + offsetMin * 60_000);
    baseDate = { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
  }

  for (let dayOffset = 0; dayOffset <= 3; dayOffset++) {
    const norm = new Date(Date.UTC(baseDate.year, baseDate.month - 1, baseDate.day + dayOffset));
    const candidate = zonedWallClockToUtcMs(
      norm.getUTCFullYear(),
      norm.getUTCMonth() + 1,
      norm.getUTCDate(),
      hh,
      mm,
      timeZone,
      offsetMin
    );
    if (candidate >= nowMs + minDelayMs) {
      return candidate;
    }
  }
  return nowMs + Math.max(minDelayMs, 3600_000);
}

const WILDCARD_IDS: Record<ServerThemeId, string[]> = {
  mafia: ['citywide_blackout', 'grand_jury_subpoena', 'truce_night', 'rat_on_the_wire'],
  pirates: ['thick_fog', 'calm_seas', 'mutinous_whispers', 'storm_surge'],
  traitors: ['candlelit_table', 'high_stakes_table', 'truce_at_the_turret', 'whisper_in_the_hall'],
};

const MISSION_IDS: Record<ServerThemeId, string[]> = {
  mafia: [
    'the_laundry',
    'alibi_sync',
    'the_wire',
    'dead_drop',
    'pier_44_manifest',
    'midtown_numbers',
    'payphone_relay',
    'diner_witness',
    'armored_detour',
    'press_room_shred',
    'union_ballot_box',
    'jazz_club_tab',
    'garment_truck',
    'precinct_scanner',
    'penthouse_safe',
    'syndicate_connections',
    'hot_potato_briefcase',
    'two_truths_speakeasy',
    'wire_emoji_tip',
    'nyc_blackout_estimate',
  ],
  pirates: [
    'charting_the_reef',
    'powder_keg_watch',
    'smugglers_manifest',
    'signal_lanterns',
    'crows_nest_spyglass',
    'sunken_galleon',
    'harbour_blockade',
    'tavern_cipher',
    'bilge_pump_race',
    'forged_letters',
    'cannon_ballast',
    'midnight_longboat',
    'compass_calibration',
    'bottle_dispatch',
    'treasure_cove_cache',
    'fleet_connections',
    'hot_potato_cannon',
    'two_truths_galley',
    'bottle_emoji_map',
    'galleon_length_estimate',
  ],
  traitors: [
    'the_armoury_run',
    'breakfast_alibis',
    'the_bell_tower',
    'the_gold_carriage',
    'torchlight_march',
    'the_crypt_riddle',
    'highland_raft',
    'the_portrait_gallery',
    'clocktower_gears',
    'the_wine_cellar',
    'courtyard_archery',
    'the_library_cipher',
    'drawbridge_winch',
    'masquerade_notes',
    'the_treasury_vault',
    'castle_connections',
    'hot_potato_cauldron',
    'two_truths_parlour',
    'turret_emoji_scroll',
    'castle_gold_estimate',
  ],
};

const TRIVIA_MISSION_IDS = new Set([
  'alibi_sync',
  'diner_witness',
  'jazz_club_tab',
  'smugglers_manifest',
  'tavern_cipher',
  'bottle_dispatch',
  'breakfast_alibis',
  'the_portrait_gallery',
  'masquerade_notes',
]);

const TWO_TRUTHS_MISSION_IDS = new Set([
  'two_truths_parlour',
  'two_truths_speakeasy',
  'two_truths_galley',
]);

const SECRET_DILEMMA_IDS = new Set([
  'the_gold_carriage',
  'the_wine_cellar',
  'the_treasury_vault',
  'dead_drop',
  'union_ballot_box',
  'penthouse_safe',
  'powder_keg_watch',
  'midnight_longboat',
  'treasure_cove_cache',
]);

const THRESHOLD_MISSION_IDS = new Set([
  'hot_potato_cauldron',
  'hot_potato_briefcase',
  'hot_potato_cannon',
]);

const PUZZLE_MISSION_IDS = new Set([
  'the_wire',
  'the_vault_code',
  'subway_cipher',
  'precinct_scanner',
  'syndicate_connections',
  'wire_emoji_tip',
  'signal_lanterns',
  'tavern_cipher',
  'fleet_connections',
  'bottle_emoji_map',
  'the_bell_tower',
  'the_crypt_riddle',
  'clocktower_gears',
  'the_library_cipher',
  'castle_connections',
  'turret_emoji_scroll',
]);

const STRATEGY_MISSION_IDS = new Set([
  'the_laundry',
  'dead_drop',
  'harbor_manifest',
  'union_ballot_box',
  'garment_truck',
  'penthouse_safe',
  'hot_potato_briefcase',
  'nyc_blackout_estimate',
  'charting_the_reef',
  'powder_keg_watch',
  'sunken_galleon',
  'harbour_blockade',
  'bilge_pump_race',
  'cannon_ballast',
  'midnight_longboat',
  'compass_calibration',
  'treasure_cove_cache',
  'hot_potato_cannon',
  'galleon_length_estimate',
  'the_armoury_run',
  'the_gold_carriage',
  'torchlight_march',
  'highland_raft',
  'the_wine_cellar',
  'courtyard_archery',
  'drawbridge_winch',
  'the_treasury_vault',
  'hot_potato_cauldron',
  'castle_gold_estimate',
]);

function getServerMissionBucket(missionId: string): 'SOCIAL' | 'PUZZLE' | 'STRATEGY' {
  if (PUZZLE_MISSION_IDS.has(missionId)) return 'PUZZLE';
  if (STRATEGY_MISSION_IDS.has(missionId)) return 'STRATEGY';
  return 'SOCIAL';
}

function isSafeDilemmaChoice(choice: unknown): boolean {
  const s = String(choice || '').toLowerCase();
  return (
    s.includes('safe') ||
    s.includes('standard') ||
    s.includes('single') ||
    s.includes('seal') ||
    s.includes('intact') ||
    s.includes('bury')
  );
}

function isSkillSolvedChoice(choice: unknown): boolean {
  const s = String(choice || '');
  return (
    s.startsWith('SOLVED:') ||
    s === 'SOLVED_3_OF_3' ||
    ['1632', '312', '482', '975', '531', '120'].includes(s.trim())
  );
}

function resolveTheme(raw: unknown): ServerThemeId {
  if (raw === 'pirates' || raw === 'traitors') return raw;
  return 'mafia';
}

function getServerActiveFeatures(config: Record<string, any>, day: number) {
  const prog = config.progressiveUnlocks ?? true;
  const isShortGame = (config.scaling?.targetDays ?? 5) <= 3;
  const tier2Day = 2;
  const tier3Day = isShortGame ? 2 : 3;

  const specEnabled = config.specialistsEnabled ?? (config.preset !== 'casual');
  const wildEnabled = config.wildcardsEnabled ?? (config.preset !== 'casual');
  const sigEnabled = config.signatureMechanicEnabled ?? (config.preset !== 'casual');
  const gossipEnabled = config.gossipEnabled ?? (config.preset !== 'casual');

  return {
    specialists: specEnabled && (!prog || day >= tier2Day),
    wildcards: wildEnabled && (!prog || day >= tier2Day),
    signatureMechanic: sigEnabled && (!prog || day >= tier3Day),
    gossip: gossipEnabled && (!prog || day >= tier3Day),
  };
}

function pickWeightedHiddenUids(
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

function evaluateWinConditions(
  pub: Record<string, any>,
  secrets: Record<string, any>,
  isFinale = false
): { winner: string; reason: string } | null {
  if (pub.winner === 'NEUTRAL') {
    return { winner: 'NEUTRAL', reason: pub.winReason || 'Neutral Wildcard met win condition.' };
  }
  const players = Object.values(pub.players || {}) as Array<{ uid: string; status: string }>;
  const alive = players.filter((p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED');
  const hiddenAlive = alive.filter((p) => secrets[p.uid]?.faction === 'HIDDEN').length;
  const loyalAlive = alive.filter((p) => secrets[p.uid]?.faction === 'LOYAL').length;

  if ((pub.dangerMeter || 0) >= 100) {
    return { winner: 'HIDDEN', reason: 'Danger Meter reached 100%!' };
  }
  if (hiddenAlive === 0) {
    return { winner: 'LOYAL', reason: 'All Hidden operatives were eliminated!' };
  }
  if (hiddenAlive >= loyalAlive) {
    return { winner: 'HIDDEN', reason: 'Hidden operatives achieved numerical parity.' };
  }
  if (isFinale && hiddenAlive > 0) {
    return { winner: 'HIDDEN', reason: 'At least one Hidden operative survived the Final Tribunal.' };
  }
  return null;
}

async function dealRolesServer(gameRef: admin.database.Reference, game: any): Promise<void> {
  const pub = game.public || {};
  const config = game.config || {};
  const theme = resolveTheme(config.theme);
  const intakeSubs = game.submissions?.day_0?.intake || {};

  const allUids = shuffle(Object.keys(pub.players || {}));
  const scaling = computeServerScaling(allUids.length);
  const hiddenUids = pickWeightedHiddenUids(allUids, scaling.hiddenCount, intakeSubs);
  const hiddenSet = new Set(hiddenUids);
  const orderedUids = [...hiddenUids, ...shuffle(allUids.filter((u) => !hiddenSet.has(u)))];

  const specialistPool =
    theme === 'mafia'
      ? ['accountant', 'wiretap', 'enforcer', 'consigliere']
      : theme === 'pirates'
      ? ['quartermaster', 'lookout', 'bosun', 'navigator']
      : ['seer', 'eavesdropper', 'guardian', 'silencer'];

  const specEnabled = config.specialistsEnabled ?? (config.preset !== 'casual');
  const activeSpecs: string[] = [];
  if (specEnabled) {
    while (activeSpecs.length < scaling.loyalSpecialists) {
      activeSpecs.push(...shuffle(specialistPool));
    }
    activeSpecs.length = scaling.loyalSpecialists;
  }

  const hiddenBase = theme === 'mafia' ? 'undercover' : theme === 'pirates' ? 'mole' : 'traitor';
  const hiddenCounter =
    theme === 'mafia' ? 'planted_evidence' : theme === 'pirates' ? 'false_flag' : 'blackmail';
  const loyalBase = theme === 'mafia' ? 'soldier' : theme === 'pirates' ? 'corsair' : 'faithful';
  const neutralRole =
    theme === 'mafia' ? 'freelancer' : theme === 'pirates' ? 'stowaway' : 'double_agent';

  const dealtSecrets: Record<string, any> = {};
  const includeNeutral = Boolean(config.neutralEnabled && orderedUids.length >= 10);

  orderedUids.forEach((uid, idx) => {
    if (idx < scaling.hiddenCount) {
      dealtSecrets[uid] = {
        faction: 'HIDDEN',
        roleId: idx === 0 ? hiddenCounter : hiddenBase,
        powerUsed: false,
        powerResults: [],
        isRecruited: false,
      };
    } else if (includeNeutral && idx === scaling.hiddenCount) {
      dealtSecrets[uid] = {
        faction: 'NEUTRAL',
        roleId: neutralRole,
        powerUsed: false,
        powerResults: [],
        isRecruited: false,
      };
    } else {
      const specIdx = idx - scaling.hiddenCount - (includeNeutral ? 1 : 0);
      dealtSecrets[uid] = {
        faction: 'LOYAL',
        roleId: activeSpecs[specIdx] ?? loyalBase,
        powerUsed: false,
        powerResults: [],
        isRecruited: false,
      };
    }
  });

  await gameRef.update({
    'config/scaling': scaling,
    secrets: dealtSecrets,
    'public/manifestRoleIds': specEnabled ? specialistPool : [],
    'public/flipUnlocked': orderedUids.length === 6,
  });
}

export async function rewindGamePhaseServer(gameId: string): Promise<{ phase: string; day: number }> {
  const result = await withPhaseLock(gameId, () => rewindGamePhaseUnlocked(gameId));
  if (!result) throw new Error('Another phase change is in progress — try again in a moment');
  return result;
}

async function rewindGamePhaseUnlocked(gameId: string): Promise<{ phase: string; day: number }> {
  const db = getDb();
  const gameRef = db.ref(`games/${gameId}`) as admin.database.Reference;
  const snap = await gameRef.get();
  if (!snap.exists()) throw new Error('Game not found');

  const game = snap.val();
  const pub = game.public || {};
  const config = game.config || {};
  const day = Number(pub.day || 1);
  const now = Date.now();

  const updates: Record<string, any> = {
    'serverMeta/earlyAdvanceAt': null,
    'serverMeta/jitterScheduledForPhase': null,
  };
  Object.keys(pub.players || {}).forEach((u) => {
    updates[`public/players/${u}/hasSubmittedPhase`] = false;
  });

  if (pub.phase === 'EVENING') {
    updates['public/phase'] = 'MIDDAY';
    updates['public/phaseEndsAt'] = computeNextScheduledTimeMs(config?.schedule, 'evening', now, 30 * 60_000);
    updates[`submissions/day_${day}/vote`] = null;
  } else if (pub.phase === 'MIDDAY') {
    updates['public/phase'] = 'MORNING';
    updates['public/phaseEndsAt'] = computeNextScheduledTimeMs(config?.schedule, 'midday', now, 15 * 60_000);
    updates[`submissions/day_${day}/mission`] = null;
  } else if (pub.phase === 'MORNING') {
    if (day <= 1) {
      updates['public/phase'] = 'DAY_0';
      updates['public/day'] = 0;
      updates['public/phaseEndsAt'] = computeNextScheduledTimeMs(config?.schedule, 'morning', now, 8 * 3600_000);
    } else {
      updates['public/phase'] = 'NIGHT';
      updates['public/day'] = day - 1;
      updates['public/phaseEndsAt'] = computeNextScheduledTimeMs(config?.schedule, 'morning', now, 60 * 60_000);
    }
  } else if (pub.phase === 'REVEAL' || pub.phase === 'NIGHT') {
    const dayHist = pub.history?.days?.[String(day)];
    if (dayHist?.eliminatedUid && pub.players?.[dayHist.eliminatedUid]) {
      updates[`public/players/${dayHist.eliminatedUid}/status`] = 'ACTIVE';
      updates[`public/players/${dayHist.eliminatedUid}/eliminatedDay`] = null;
      updates[`public/players/${dayHist.eliminatedUid}/revealedFaction`] = null;
      updates[`public/history/days/${day}/eliminatedUid`] = null;
      updates[`public/history/days/${day}/eliminatedReason`] = null;
    }
    updates['public/phase'] = 'EVENING';
    updates['public/phaseEndsAt'] = computeNextScheduledTimeMs(config?.schedule, 'night', now, 30 * 60_000);
    updates[`submissions/day_${day}/vote`] = null;
  } else {
    throw new Error(`Cannot move back from ${pub.phase}`);
  }

  await gameRef.update(updates);
  return {
    phase: updates['public/phase'],
    day: updates['public/day'] ?? day,
  };
}

export async function advanceGamePhaseServer(
  gameId: string,
  options?: AdvanceOptions
): Promise<AdvanceResult> {
  const result = await withPhaseLock(gameId, () => advanceGamePhaseUnlocked(gameId, options));
  return result ?? { advanced: false, reason: 'busy' };
}

async function advanceGamePhaseUnlocked(
  gameId: string,
  options?: AdvanceOptions
): Promise<AdvanceResult> {
  const db = getDb();
  const gameRef = db.ref(`games/${gameId}`) as admin.database.Reference;
  const snap = await gameRef.get();
  if (!snap.exists()) throw new Error('Game not found');

  const game = snap.val();
  const pub = game.public || {};
  if (options?.expectedPhase !== undefined && pub.phase !== options.expectedPhase) {
    return { advanced: false, reason: 'stale' };
  }
  if (options?.expectedDay !== undefined && Number(pub.day || 0) !== options.expectedDay) {
    return { advanced: false, reason: 'stale' };
  }
  if (pub.paused && !options?.force) {
    return { advanced: false, reason: 'paused' };
  }
  await runPhaseTransition(gameRef, game);
  return { advanced: true };
}

async function runPhaseTransition(gameRef: admin.database.Reference, game: any): Promise<void> {
  const pub = game.public || {};
  const config = game.config || {};
  const secrets = game.secrets || {};
  const serverMeta = game.serverMeta || {};
  const theme = resolveTheme(config.theme);
  const now = Date.now();

  if (pub.phase === 'LOBBY') {
    await dealRolesServer(gameRef, game);
    const day0Hours = Math.max(1, Math.min(48, Number(config?.schedule?.day0Hours ?? 24)));
    const phaseEndsAt =
      day0Hours >= 12
        ? computeNextScheduledTimeMs(
            config?.schedule,
            'morning',
            now,
            Math.max(4, day0Hours - 12) * 3600_000
          )
        : now + day0Hours * 3600_000;
    await gameRef.update({
      'public/phase': 'DAY_0',
      'public/phaseEndsAt': phaseEndsAt,
      'serverMeta/earlyAdvanceAt': null,
      'serverMeta/jitterScheduledForPhase': null,
    });
    return;
  }

  if (pub.phase === 'DAY_0' || pub.phase === 'NIGHT') {
    if (pub.phase === 'DAY_0') {
      // Re-deal using Day-0 role preferences submitted during intake
      await dealRolesServer(gameRef, game);
    } else {
      await resolveNightServer(gameRef, game);
      const refreshed = (await gameRef.get()).val();
      const win = evaluateWinConditions(refreshed.public, refreshed.secrets);
      if (win) {
        await enterDebriefServer(gameRef, refreshed, win.winner, win.reason);
        return;
      }
      if ((refreshed.public.day || 1) >= (refreshed.config?.scaling?.targetDays || 5)) {
        const finaleDay = refreshed.public.day || 1;
        const finaleDaySubs = refreshed.submissions?.[`day_${finaleDay}`] || {};
        const finaleUpdates: Record<string, any> = {
          'public/phase': 'FINALE',
          'public/phaseEndsAt': computeNextScheduledTimeMs(config?.schedule, 'night', now, 30 * 60_000),
          'serverMeta/earlyAdvanceAt': null,
          'serverMeta/jitterScheduledForPhase': null,
          // The finale keeps the same day number, so its ballots share submissions/day_N/vote
          // with that day's evening vote. Archive the evening ballots and start the finale with
          // an empty ballot box; otherwise stale evening votes would be counted at the finale.
          [`submissions/day_${finaleDay}/vote`]: null,
        };
        if (finaleDaySubs.vote && !finaleDaySubs.eveningVote) {
          finaleUpdates[`submissions/day_${finaleDay}/eveningVote`] = finaleDaySubs.vote;
        }
        Object.keys(refreshed.public.players || {}).forEach((u) => {
          finaleUpdates[`public/players/${u}/hasSubmittedPhase`] = false;
        });
        await gameRef.update(finaleUpdates);
        return;
      }
    }

    const latest = (await gameRef.get()).val();
    const nextDay = latest.public.phase === 'DAY_0' ? 1 : (latest.public.day || 1) + 1;
    const features = getServerActiveFeatures(latest.config || {}, nextDay);
    let danger = latest.public.dangerMeter || 0;
    const delayedPending = latest.serverMeta?.delayedDangerPending || 0;
    if (delayedPending > 0) {
      danger = Math.min(100, danger + delayedPending);
    }

    const activeUids = shuffle(
      Object.values(latest.public.players || {})
        .filter((p: any) => p.status === 'ACTIVE' || p.status === 'COMPROMISED')
        .map((p: any) => p.uid)
    );

    const squadCount = Math.min(
      latest.config?.scaling?.dailySquads || 1,
      Math.max(1, Math.floor(activeUids.length / 3))
    );
    const recentMissions: string[] = latest.public.recentMissionIds || [];
    const missionPool = MISSION_IDS[theme];

    // Build real Day-0 trivia clues and Two Truths & a Lie clues if available
    const intakeSubs = latest.submissions?.day_0?.intake || {};
    const configuredPrompts: string[] = [
      ...(Array.isArray(latest.config?.day0Prompts) ? latest.config.day0Prompts : []),
      ...(Array.isArray(latest.config?.customPrompts) ? latest.config.customPrompts : []),
    ];
    const buildTriviaClue = () => {
      const entries: Array<{ uid: string; prompt: string; answer: string }> = [];
      Object.entries(intakeSubs).forEach(([uid, prof]: [string, any]) => {
        Object.entries(prof?.answers || {}).forEach(([idx, ans]: [string, any]) => {
          if (String(ans || '').trim()) {
            entries.push({
              uid,
              prompt: configuredPrompts[Number(idx)] || `Day-0 Dossier Question #${Number(idx) + 1}`,
              answer: String(ans).trim(),
            });
          }
        });
      });
      if (entries.length === 0) return null;
      const pick = entries[Math.floor(Math.random() * entries.length)];
      const ownerName = latest.public.players?.[pick.uid]?.displayName || 'Unknown';
      const decoys = shuffle(
        Object.values(latest.public.players || {})
          .filter((p: any) => p.uid !== pick.uid)
          .map((p: any) => p.displayName)
      ).slice(0, 2);
      return {
        prompt: pick.prompt,
        answer: pick.answer,
        candidateNames: shuffle([ownerName, ...decoys]),
      };
    };

    const buildTwoTruthsClue = () => {
      const entries = Object.entries(intakeSubs).filter(
        ([, prof]: [string, any]) =>
          prof?.twoTruths?.truths?.[0] &&
          prof?.twoTruths?.truths?.[1] &&
          prof?.twoTruths?.lie
      );
      if (entries.length === 0) return null;
      const [uid, prof] = entries[Math.floor(Math.random() * entries.length)] as [string, any];
      const ownerName = latest.public.players?.[uid]?.displayName || 'A Player';
      const tt = prof.twoTruths;
      return {
        playerName: ownerName,
        statements: shuffle([tt.truths[0], tt.truths[1], tt.lie]),
      };
    };

    const validBuckets = new Set(['SOCIAL', 'PUZZLE', 'STRATEGY']);
    const allowedBuckets: Array<'SOCIAL' | 'PUZZLE' | 'STRATEGY'> = Array.isArray(
      latest.config?.allowedMissionBuckets
    )
      ? latest.config.allowedMissionBuckets.filter((b: any) => validBuckets.has(b))
      : ['SOCIAL', 'PUZZLE', 'STRATEGY'];
    const effectiveAllowed =
      allowedBuckets.length > 0 ? allowedBuckets : (['SOCIAL', 'PUZZLE', 'STRATEGY'] as const);
    const filteredBasePool = missionPool.filter((m) =>
      effectiveAllowed.includes(getServerMissionBucket(m))
    );
    const activePool = filteredBasePool.length > 0 ? filteredBasePool : missionPool;

    let pickedBucket: 'SOCIAL' | 'PUZZLE' | 'STRATEGY' | null = null;
    const lastBucket = latest.public.lastMissionBucket || null;
    const squads = Array.from({ length: squadCount }, (_, i) => {
      let poolForPick = activePool;
      if (i > 0 && pickedBucket) {
        const sameBucket = poolForPick.filter((m) => getServerMissionBucket(m) === pickedBucket);
        if (sameBucket.length > 0) poolForPick = sameBucket;
      } else if (nextDay === 1 && effectiveAllowed.includes('SOCIAL')) {
        const socialOnly = poolForPick.filter((m) => getServerMissionBucket(m) === 'SOCIAL');
        if (socialOnly.length > 0) poolForPick = socialOnly;
      } else {
        if (lastBucket === 'PUZZLE') {
          const nonPuzzle = poolForPick.filter((m) => getServerMissionBucket(m) !== 'PUZZLE');
          if (nonPuzzle.length > 0) poolForPick = nonPuzzle;
        }
        if (!features.signatureMechanic) {
          const noStrategy = poolForPick.filter((m) => getServerMissionBucket(m) !== 'STRATEGY');
          if (noStrategy.length > 0) poolForPick = noStrategy;
        }
      }
      const fresh = poolForPick.filter((m) => !recentMissions.includes(m));
      const candidates = fresh.length > 0 ? fresh : poolForPick;
      const picked = candidates[Math.floor(Math.random() * candidates.length)];
      if (i === 0) pickedBucket = getServerMissionBucket(picked);
      recentMissions.push(picked);
      return {
        squadId: `sq_${nextDay}_${i + 1}`,
        name:
          theme === 'mafia'
            ? `Crew ${String.fromCharCode(65 + i)}`
            : theme === 'pirates'
            ? `Longboat ${i + 1}`
            : `Team ${i + 1}`,
        memberUids: [] as string[],
        leadUid: null as string | null,
        missionId: picked,
        triviaClue: TRIVIA_MISSION_IDS.has(picked) ? buildTriviaClue() : null,
        twoTruthsClue: TWO_TRUTHS_MISSION_IDS.has(picked) ? buildTwoTruthsClue() : null,
      };
    });

    activeUids.forEach((uid, idx) => {
      const sq = squads[idx % squads.length];
      sq.memberUids.push(uid);
      if (!sq.leadUid) sq.leadUid = uid;
    });

    const activeEventId = features.wildcards
      ? WILDCARD_IDS[theme][Math.floor(Math.random() * WILDCARD_IDS[theme].length)]
      : null;

    let captainUid = latest.public.captainUid || null;
    let lastCaptainUid = latest.public.lastCaptainUid || null;
    if (theme === 'pirates' && features.signatureMechanic) {
      const eligible = activeUids.filter((u) => u !== captainUid);
      if (eligible.length > 0) {
        lastCaptainUid = captainUid;
        captainUid = eligible[Math.floor(Math.random() * eligible.length)];
      }
    } else {
      captainUid = null;
    }

    const gossipMap = features.gossip ? latest.submissions?.[`day_${nextDay - 1}`]?.gossip || {} : {};
    const gossipPrinted = shuffle(Object.values(gossipMap).filter(Boolean)).slice(0, 3);

    const updates: Record<string, any> = {
      'public/phase': 'MORNING',
      'public/day': nextDay,
      'public/phaseEndsAt': computeNextScheduledTimeMs(latest.config?.schedule, 'midday', now, 15 * 60_000),
      'public/dangerMeter': danger,
      'public/activeEventId': activeEventId,
      'public/captainUid': captainUid,
      'public/lastCaptainUid': lastCaptainUid,
      'public/currentSquads': squads,
      'public/recentMissionIds': recentMissions,
      'public/lastMissionBucket': pickedBucket,
      'serverMeta/delayedDangerPending': 0,
      'serverMeta/jitterScheduledForPhase': null,
      'serverMeta/earlyAdvanceAt': null,
      [`public/history/days/${nextDay}`]: {
        day: nextDay,
        eventId: activeEventId,
        captainUid,
        squads,
        squadResults: {},
        voteRevealOrder: [],
        eliminatedUid: null,
        eliminatedReason: null,
        nightSummary: null,
        gossipPrinted,
        dispatchHeadline: `Day ${nextDay} Dawn Briefing`,
      },
    };

    // Reset daily flags & Day-0 drop-off protection
    Object.keys(latest.public.players || {}).forEach((u) => {
      updates[`public/players/${u}/hasSubmittedPhase`] = false;
      updates[`public/players/${u}/busyToday`] = false;
      if (nextDay === 1 && !latest.public.players[u]?.day0Completed) {
        updates[`public/players/${u}/day0Completed`] = true;
      }
    });

    await gameRef.update(updates);
    return;
  }

  if (pub.phase === 'MORNING') {
    const updates: Record<string, any> = {
      'public/phase': 'MIDDAY',
      'public/phaseEndsAt': computeNextScheduledTimeMs(config?.schedule, 'evening', now, 30 * 60_000),
      'serverMeta/earlyAdvanceAt': null,
      'serverMeta/jitterScheduledForPhase': null,
    };
    Object.keys(pub.players || {}).forEach((u) => {
      updates[`public/players/${u}/hasSubmittedPhase`] = false;
    });
    await gameRef.update(updates);
    return;
  }

  if (pub.phase === 'MIDDAY') {
    const missionSubs = game.submissions?.[`day_${pub.day}`]?.mission || {};
    let danger = pub.dangerMeter || 0;
    let sabCount = 0;
    let dailySabotageDangerAdded = 0;
    const MAX_DAILY_SABOTAGE_DANGER = 45;
    let delayedPending = serverMeta.delayedDangerPending || 0;
    let delayActive = Boolean(serverMeta.delaySabotageActive);
    const doubleStakes =
      pub.activeEventId === 'truce_night' ||
      pub.activeEventId === 'calm_seas' ||
      pub.activeEventId === 'truce_at_the_turret';
    const leakActive =
      pub.activeEventId === 'rat_on_the_wire' ||
      pub.activeEventId === 'whisper_in_the_hall';
    let leakUsed = false;
    const squadResults: Record<string, any> = {};
    const updates: Record<string, any> = {};

    for (const sq of pub.currentSquads || []) {
      const members: string[] = sq.memberUids || [];
      const hasSab = members.some(
        (uid: string) => missionSubs[uid]?.sabotage && secrets[uid]?.faction === 'HIDDEN'
      );
      const isDilemma = SECRET_DILEMMA_IDS.has(sq.missionId);
      const isThreshold = THRESHOLD_MISSION_IDS.has(sq.missionId);

      // Optional Wildcard leak of 1 random player's mission choice
      let leakNote = '';
      if (leakActive && !leakUsed) {
        const submittedMembers = members.filter((u) => missionSubs[u]?.choice);
        if (submittedMembers.length > 0) {
          const leakedUid = submittedMembers[Math.floor(Math.random() * submittedMembers.length)];
          const leakedName = pub.players?.[leakedUid]?.displayName || 'Someone';
          leakNote = ` [Leaked tip: ${leakedName} chose "${String(missionSubs[leakedUid].choice).slice(0, 32)}"]`;
          leakUsed = true;
        }
      }

      if (hasSab && sabCount < (config.scaling?.sabotageCapPerDay || 2)) {
        sabCount++;
        const rawDelta = (config.scaling?.sabotageDelta || 20) * (doubleStakes ? 2 : 1);
        const remainingCap = Math.max(0, MAX_DAILY_SABOTAGE_DANGER - dailySabotageDangerAdded);
        const delta = Math.min(rawDelta, remainingCap);
        dailySabotageDangerAdded += delta;

        // Safe dilemma players still keep their guaranteed $50 even on sabotaged squads
        if (isDilemma) {
          for (const uid of members) {
            const pl = pub.players?.[uid];
            if (pl && isSafeDilemmaChoice(missionSubs[uid]?.choice)) {
              updates[`public/players/${uid}/dirtyCash`] = (pl.dirtyCash || 0) + 50;
            }
          }
        }

        if (delayActive) {
          delayedPending += delta;
          delayActive = false;
          squadResults[sq.squadId] = {
            squadId: sq.squadId,
            name: sq.name,
            missionId: sq.missionId,
            outcome: 'CLEAN',
            dangerDelta: 0,
            summary: `${sq.name} reported clean.${leakNote}`,
          };
        } else {
          danger = Math.min(100, danger + delta);
          squadResults[sq.squadId] = {
            squadId: sq.squadId,
            name: sq.name,
            missionId: sq.missionId,
            outcome: 'SABOTAGED',
            dangerDelta: delta,
            summary: `${sq.name} returned compromised (+${delta}% Danger).${leakNote}`,
          };
        }
      } else {
        let cool = -5 * (doubleStakes ? 2 : 1);
        let extraSummary = '';

        if (isThreshold) {
          const nums = members.map((uid) => {
            const m = String(missionSubs[uid]?.choice || '').match(/^NUM:(\d+)/);
            return m ? Math.max(1, Math.min(10, Number(m[1]))) : 5;
          });
          const sum = nums.reduce((a, b) => a + b, 0);
          const low = 4 * Math.max(1, members.length);
          const high = 6 * Math.max(1, members.length);
          if (sum >= low && sum <= high) {
            cool -= 5;
            extraSummary = ` Hit threshold (${sum} in ${low}–${high}, +$40 bonus!).`;
          } else {
            cool = 0;
            extraSummary = ` Missed threshold (${sum} outside ${low}–${high}).`;
          }
        }

        danger = Math.max(0, danger + cool);
        for (const uid of members) {
          const pl = pub.players?.[uid];
          if (pl) {
            let reward = 100;
            if (isDilemma) {
              reward = isSafeDilemmaChoice(missionSubs[uid]?.choice) ? 50 : 180;
            } else if (isThreshold) {
              reward = extraSummary.includes('Hit threshold') ? 140 : 60;
            } else if (isSkillSolvedChoice(missionSubs[uid]?.choice)) {
              reward = 130;
            }
            updates[`public/players/${uid}/dirtyCash`] = (pl.dirtyCash || 0) + reward;
            if (pl.status === 'COMPROMISED') {
              updates[`public/players/${uid}/status`] = 'ACTIVE';
            }
          }
        }
        squadResults[sq.squadId] = {
          squadId: sq.squadId,
          name: sq.name,
          missionId: sq.missionId,
          outcome: 'CLEAN',
          dangerDelta: cool,
          summary: `${sq.name} completed without sabotage (${cool}% Danger).${extraSummary}${leakNote}`,
        };
      }
    }

    updates['public/dangerMeter'] = danger;
    updates[`public/history/days/${pub.day}/squadResults`] = squadResults;
    updates['serverMeta/delaySabotageActive'] = delayActive;
    updates['serverMeta/delayedDangerPending'] = delayedPending;
    updates['serverMeta/earlyAdvanceAt'] = null;
    updates['serverMeta/jitterScheduledForPhase'] = null;
    Object.keys(pub.players || {}).forEach((u) => {
      updates[`public/players/${u}/hasSubmittedPhase`] = false;
    });

    if (danger >= 100) {
      await gameRef.update(updates);
      const refreshed = (await gameRef.get()).val();
      await enterDebriefServer(gameRef, refreshed, 'HIDDEN', 'Danger Meter reached 100%!');
      return;
    }

    updates['public/phase'] = 'EVENING';
    updates['public/phaseEndsAt'] = computeNextScheduledTimeMs(config?.schedule, 'night', now, 30 * 60_000);
    await gameRef.update(updates);
    return;
  }

  if (pub.phase === 'FINALE' && config.firePitFinale) {
    const voteSubs = game.submissions?.[`day_${pub.day}`]?.vote || {};
    const active = Object.values(pub.players || {}).filter(
      (p: any) => p.status === 'ACTIVE' || p.status === 'COMPROMISED'
    ) as Array<any>;

    const tallies: Record<string, number> = {};
    let banishCount = 0;
    for (const p of active) {
      const target = voteSubs[p.uid]?.targetUid ?? null;
      if (target) {
        banishCount++;
        tallies[target] = (tallies[target] || 0) + 1;
      }
    }

    if (banishCount === 0) {
      const hiddenAlive = active.filter((p) => secrets[p.uid]?.faction === 'HIDDEN').length;
      await enterDebriefServer(
        gameRef,
        game,
        hiddenAlive > 0 ? 'HIDDEN' : 'LOYAL',
        hiddenAlive > 0
          ? 'Unanimous vote to End Game at the Fire Pit — a Hidden player remained!'
          : 'Unanimous vote to End Game at the Fire Pit — all Hidden players were eliminated!'
      );
      return;
    }

    const maxFireVotes = Math.max(...Object.values(tallies));
    const tiedTop = Object.entries(tallies)
      .filter(([, cnt]) => cnt === maxFireVotes)
      .map(([uid]) => uid);
    let topUid = tiedTop[Math.floor(Math.random() * tiedTop.length)];
    if (tiedTop.length > 1 && theme === 'pirates' && pub.captainUid && !tiedTop.includes(pub.captainUid)) {
      const capPick = voteSubs[pub.captainUid]?.targetUid;
      if (capPick && tiedTop.includes(capPick)) topUid = capPick;
    }
    if (topUid && pub.players?.[topUid]) {
      await gameRef.update({
        [`public/players/${topUid}/status`]: 'ELIMINATED',
        [`public/players/${topUid}/eliminatedDay`]: pub.day,
        [`public/players/${topUid}/revealedFaction`]: secrets[topUid]?.faction || 'LOYAL',
      });
    }

    const refreshed = (await gameRef.get()).val();
    const remaining = Object.values(refreshed.public.players || {}).filter(
      (p: any) => p.status === 'ACTIVE' || p.status === 'COMPROMISED'
    ) as Array<any>;
    const hiddenLeft = remaining.filter((p) => refreshed.secrets?.[p.uid]?.faction === 'HIDDEN').length;

    if (hiddenLeft === 0 || remaining.length <= 2) {
      await enterDebriefServer(
        gameRef,
        refreshed,
        hiddenLeft > 0 ? 'HIDDEN' : 'LOYAL',
        hiddenLeft > 0
          ? 'Down to the final two — a Hidden player survived the Fire Pit!'
          : 'Final Fire Pit banishment eliminated the last Hidden player!'
      );
    } else {
      const resetUpdates: Record<string, any> = {
        [`submissions/day_${pub.day}/vote`]: null,
        'public/phaseEndsAt': now + 1800_000,
        'serverMeta/jitterScheduledForPhase': null,
      };
      Object.keys(refreshed.public.players || {}).forEach((u) => {
        resetUpdates[`public/players/${u}/hasSubmittedPhase`] = false;
      });
      await gameRef.update(resetUpdates);
    }
    return;
  }

  if (pub.phase === 'EVENING' || pub.phase === 'FINALE') {
    const isFinale = pub.phase === 'FINALE';
    const voteSubs = game.submissions?.[`day_${pub.day}`]?.vote || {};
    const suppressedUid = serverMeta.suppressedUid || null;
    const aliveAll = Object.values(pub.players || {}).filter(
      (p: any) => p.status === 'ACTIVE' || p.status === 'COMPROMISED'
    ) as Array<any>;
    const allowCompromisedVote = isFinale || aliveAll.length <= 3;
    const activePlayers = aliveAll.filter(
      (p: any) => p.status === 'ACTIVE' || allowCompromisedVote
    );

    const tallies: Record<string, number> = {};
    const revealOrder: any[] = [];
    const updates: Record<string, any> = {
      'serverMeta/suppressedUid': null,
      'serverMeta/jitterScheduledForPhase': null,
    };

    for (const p of activePlayers) {
      const sub = voteSubs[p.uid];
      let targetUid: string | null = null;
      if (p.busyToday) {
        updates[`public/players/${p.uid}/afkMisses`] = 0;
      } else if (sub) {
        targetUid = sub.targetUid ?? null;
        updates[`public/players/${p.uid}/afkMisses`] = 0;
      } else {
        const misses = (p.afkMisses || 0) + 1;
        updates[`public/players/${p.uid}/afkMisses`] = misses;
        if (misses >= 2) {
          updates[`public/players/${p.uid}/status`] = 'AFK_REMOVED';
        }
      }

      const nullified = suppressedUid === p.uid;
      const extra = Boolean(secrets[p.uid]?.activePerks?.extraBallot);
      if (extra) updates[`secrets/${p.uid}/activePerks/extraBallot`] = false;
      const weight = nullified ? 0 : extra ? 2 : 1;

      if (targetUid && weight > 0) {
        tallies[targetUid] = (tallies[targetUid] || 0) + weight;
      }

      revealOrder.push({
        voterUid: p.uid,
        voterName: p.displayName,
        targetUid,
        targetName: targetUid ? pub.players[targetUid]?.displayName || 'Unknown' : 'Abstain',
        weight,
        nullified,
      });
    }

    // Ghost ballots only count for today: the voter must actually be eliminated and the target
    // must still be in play. They are cleared after every tally so yesterday's pick never
    // carries over into later days.
    const colBallots = Object.entries(game.eliminatedChat?.collectiveBallots || {})
      .filter(([voterUid, target]) => {
        if (typeof target !== 'string' || !target) return false;
        if (pub.players?.[voterUid]?.status !== 'ELIMINATED') return false;
        const st = pub.players?.[target]?.status;
        return st === 'ACTIVE' || st === 'COMPROMISED';
      })
      .map(([, target]) => target as string);
    updates['eliminatedChat/collectiveBallots'] = null;
    const colWeight =
      pub.activeEventId === 'mutinous_whispers'
        ? (config.scaling?.eliminatedCollectiveVoteWeight || 0) * 2
        : config.scaling?.eliminatedCollectiveVoteWeight || 0;
    if (colBallots.length > 0 && colWeight > 0) {
      const counts: Record<string, number> = {};
      colBallots.forEach((t) => {
        if (t) counts[t] = (counts[t] || 0) + 1;
      });
      const topCol = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
      if (topCol) tallies[topCol] = (tallies[topCol] || 0) + colWeight;
    }

    let maxVotes = 0;
    let leaders: string[] = [];
    Object.entries(tallies).forEach(([uid, cnt]) => {
      if (cnt > maxVotes) {
        maxVotes = cnt;
        leaders = [uid];
      } else if (cnt === maxVotes) {
        leaders.push(uid);
      }
    });

    let eliminatedUid: string | null = null;
    let reason = 'No majority reached (+10% Danger).';

    if (leaders.length === 1 && maxVotes > 0) {
      eliminatedUid = leaders[0];
      reason = `${pub.players[eliminatedUid]?.displayName} received the most votes (${maxVotes}).`;
    } else if (leaders.length > 1) {
      if (theme === 'pirates' && pub.captainUid && !leaders.includes(pub.captainUid)) {
        const capVote = voteSubs[pub.captainUid]?.targetUid;
        eliminatedUid = capVote && leaders.includes(capVote) ? capVote : leaders[0];
        reason = `Tie broken by Captain ${pub.players[pub.captainUid]?.displayName}.`;
      } else {
        updates['public/dangerMeter'] = Math.min(100, (pub.dangerMeter || 0) + 10);
      }
    }

    if (eliminatedUid && pub.players[eliminatedUid]) {
      updates[`public/players/${eliminatedUid}/status`] = 'ELIMINATED';
      updates[`public/players/${eliminatedUid}/eliminatedDay`] = pub.day;
      if (!config.blindEliminations) {
        updates[`public/players/${eliminatedUid}/revealedFaction`] =
          secrets[eliminatedUid]?.faction || 'LOYAL';
      }

      const totalPlayers = Object.keys(pub.players || {}).length;
      if (
        pub.day === 1 &&
        totalPlayers >= 8 &&
        totalPlayers <= 11 &&
        secrets[eliminatedUid]?.faction === 'HIDDEN' &&
        !serverMeta.flipUsed
      ) {
        updates['public/flipUnlocked'] = true;
      }

      if (secrets[eliminatedUid]?.faction === 'NEUTRAL' && pub.day >= 2 && pub.day <= 4) {
        updates['public/neutralWinnerUid'] = eliminatedUid;
        updates['public/neutralWinnerReason'] = `${pub.players[eliminatedUid].displayName} completed their Neutral Wildcard objective on Day ${pub.day} and earned the Bonus Trophy!`;
      }
    }

    updates[`public/history/days/${pub.day}/voteRevealOrder`] = shuffle(revealOrder);
    updates[`public/history/days/${pub.day}/eliminatedUid`] = eliminatedUid;
    updates[`public/history/days/${pub.day}/eliminatedReason`] = reason;
    updates['public/phase'] = 'REVEAL';
    updates['public/phaseEndsAt'] = now + 1800_000;
    updates['serverMeta/earlyAdvanceAt'] = null;
    updates['serverMeta/jitterScheduledForPhase'] = null;

    await gameRef.update(updates);

    if (isFinale) {
      const refreshed = (await gameRef.get()).val();
      const win = evaluateWinConditions(refreshed.public, refreshed.secrets, true);
      if (win) await enterDebriefServer(gameRef, refreshed, win.winner, win.reason);
    }
    return;
  }

  if (pub.phase === 'REVEAL') {
    const win = evaluateWinConditions(pub, secrets);
    if (win) {
      await enterDebriefServer(gameRef, game, win.winner, win.reason);
      return;
    }
    const updates: Record<string, any> = {
      'public/phase': 'NIGHT',
      'public/phaseEndsAt': computeNextScheduledTimeMs(config?.schedule, 'morning', now, 60 * 60_000),
      'serverMeta/earlyAdvanceAt': null,
      'serverMeta/jitterScheduledForPhase': null,
    };
    Object.keys(pub.players || {}).forEach((u) => {
      updates[`public/players/${u}/hasSubmittedPhase`] = false;
    });
    await gameRef.update(updates);
  }
}

async function resolveNightServer(gameRef: admin.database.Reference, game: any): Promise<void> {
  const pub = game.public || {};
  const config = game.config || {};
  const theme = resolveTheme(config.theme);
  const features = getServerActiveFeatures(config, pub.day || 1);
  const secrets = game.secrets || {};
  const scaling = config.scaling || {};
  const nightSubs = game.submissions?.[`day_${pub.day}`]?.night || {};
  const auctionSubs = game.submissions?.[`day_${pub.day}`]?.auction || {};
  const spoofedUid = game.serverMeta?.spoofedUid || null;
  const updates: Record<string, any> = {
    'serverMeta/spoofedUid': null,
  };

  const aliveHidden = Object.values(pub.players || {}).filter(
    (p: any) =>
      (p.status === 'ACTIVE' || p.status === 'COMPROMISED') && secrets[p.uid]?.faction === 'HIDDEN'
  ) as Array<any>;

  if (aliveHidden.length > 0) {
    updates['public/dangerMeter'] = Math.min(
      100,
      (pub.dangerMeter || 0) + (scaling.passiveNightDanger || 5)
    );
  }

  // Blind auction (The Armoury / The Envelope / Smuggler's Cove) with fair random tie-breaking on equal bids
  if (features.signatureMechanic) {
    for (const perk of ['alibi', 'extra_ballot', 'leaked_tally'] as const) {
      const bids = shuffle(
        Object.entries(auctionSubs).filter(
          ([uid, b]: [string, any]) =>
            b.perk === perk && b.amount > 0 && (pub.players?.[uid]?.dirtyCash || 0) >= b.amount
        )
      ).sort((a: any, b: any) => b[1].amount - a[1].amount);
      if (bids.length === 0) continue;
      const [winUid, winBid] = bids[0] as [string, any];
      updates[`public/players/${winUid}/dirtyCash`] =
        (pub.players[winUid].dirtyCash || 0) - winBid.amount;
      if (perk === 'alibi') updates[`secrets/${winUid}/activePerks/alibi`] = true;
      if (perk === 'extra_ballot') updates[`secrets/${winUid}/activePerks/extraBallot`] = true;
      if (perk === 'leaked_tally' && pub.currentSquads?.length > 0) {
        const sq = pub.currentSquads[0];
        const cnt = (sq.memberUids || []).filter((m: string) => secrets[m]?.faction === 'HIDDEN')
          .length;
        const prev = secrets[winUid]?.powerResults || [];
        updates[`secrets/${winUid}/powerResults`] = [
          ...prev,
          { day: pub.day, summary: `Blind Bid Leak: ${sq.name} contained ${cnt} Hidden operative(s).` },
        ];
      }
    }
  }

  // Specialist powers (only when specialists are active today)
  const effectiveFaction = (u: string) =>
    spoofedUid === u ? 'HIDDEN' : secrets[u]?.faction || 'LOYAL';
  const dayHist = pub.history?.days?.[String(pub.day)];
  if (features.specialists) {
    Object.entries(nightSubs).forEach(([uid, sub]: [string, any]) => {
      const sec = secrets[uid];
      if (!sec || sec.powerUsed || !sub?.targetUid) return;
      const prev = sec.powerResults || [];
      if (['accountant', 'quartermaster', 'seer'].includes(sec.roleId) && sub.secondTargetUid) {
        const same = effectiveFaction(sub.targetUid) === effectiveFaction(sub.secondTargetUid);
        updates[`secrets/${uid}/powerUsed`] = true;
        updates[`secrets/${uid}/powerResults`] = [
          ...prev,
          {
            day: pub.day,
            summary: `${pub.players[sub.targetUid]?.displayName} & ${pub.players[sub.secondTargetUid]?.displayName}: ${same ? 'SAME_SIDE' : 'DIFFERENT_SIDES'}`,
          },
        ];
      } else if (['wiretap', 'lookout', 'eavesdropper'].includes(sec.roleId)) {
        updates[`secrets/${uid}/powerUsed`] = true;
        if (sub.inspectorMode === 'ballot') {
          const ballot = (dayHist?.voteRevealOrder || []).find(
            (v: any) => v.voterUid === sub.targetUid
          );
          updates[`secrets/${uid}/powerResults`] = [
            ...prev,
            {
              day: pub.day,
              summary: `Ballot Inspect: ${pub.players[sub.targetUid]?.displayName} voted for ${ballot?.targetName || 'Abstain'}.`,
            },
          ];
        } else {
          const sq = pub.currentSquads?.[0];
          const cnt = sq
            ? (sq.memberUids || []).filter((m: string) => effectiveFaction(m) === 'HIDDEN').length
            : 0;
          updates[`secrets/${uid}/powerResults`] = [
            ...prev,
            {
              day: pub.day,
              summary: `Squad Scan: ${sq?.name || 'Squad 1'} contained ${cnt} Hidden operative(s).`,
            },
          ];
        }
      } else if (['enforcer', 'bosun', 'guardian'].includes(sec.roleId) && sub.targetUid !== uid) {
        updates[`secrets/${uid}/powerUsed`] = true;
        updates[`secrets/${sub.targetUid}/activePerks/alibi`] = true;
        updates[`secrets/${uid}/powerResults`] = [
          ...prev,
          { day: pub.day, summary: `Shielded ${pub.players[sub.targetUid]?.displayName} for the night.` },
        ];
      } else if (['consigliere', 'navigator', 'silencer'].includes(sec.roleId)) {
        updates[`secrets/${uid}/powerUsed`] = true;
        updates['serverMeta/suppressedUid'] = sub.targetUid;
        updates[`secrets/${uid}/powerResults`] = [
          ...prev,
          {
            day: pub.day,
            summary: `Quietly nullified ${pub.players[sub.targetUid]?.displayName}'s next evening ballot.`,
          },
        ];
      }
    });
  }

  // Night hits / Recruit-Flip
  const isTruce =
    pub.activeEventId === 'truce_night' ||
    pub.activeEventId === 'calm_seas' ||
    pub.activeEventId === 'truce_at_the_turret';
  const summaries: string[] = [];

  if (!isTruce && aliveHidden.length > 0) {
    const flipSub = aliveHidden
      .map((h) => nightSubs[h.uid])
      .find((sub: any) => sub?.useFlip && sub?.targetUid);

    if (pub.flipUnlocked && !game.serverMeta?.flipUsed && flipSub?.targetUid) {
      if (secrets[flipSub.targetUid]?.faction === 'LOYAL') {
        updates[`secrets/${flipSub.targetUid}/faction`] = 'HIDDEN';
        updates[`secrets/${flipSub.targetUid}/isRecruited`] = true;
        updates['serverMeta/flipUsed'] = true;
        updates['public/flipUnlocked'] = false;
        summaries.push('Whispers spread in the dark — no casualty reported.');
      }
    } else {
      const totalPlayers = Object.keys(pub.players || {}).length;
      const allowTwin =
        scaling.nightMode === 'TWIN_HITS' &&
        ((totalPlayers <= 23 && aliveHidden.length > 2) ||
          (totalPlayers >= 24 && aliveHidden.length >= 4));
      const maxHits = allowTwin ? 2 : 1;

      const targetVotes: Record<string, number> = {};
      const addValidVote = (candidateUid: unknown) => {
        const uid = typeof candidateUid === 'string' ? candidateUid : '';
        if (!uid) return;
        const p = pub.players?.[uid];
        if (!p || (p.status !== 'ACTIVE' && p.status !== 'COMPROMISED')) return;
        if (secrets[uid]?.faction === 'HIDDEN') return;
        targetVotes[uid] = (targetVotes[uid] || 0) + 1;
      };
      aliveHidden.forEach((h) => {
        const sub = nightSubs[h.uid];
        addValidVote(sub?.targetUid);
        if (allowTwin) addValidVote(sub?.secondTargetUid);
      });

      const targets = shuffle(Object.entries(targetVotes))
        .sort((a, b) => b[1] - a[1])
        .map(([uid]) => uid);

      for (const targetUid of targets.slice(0, maxHits)) {
        const target = pub.players[targetUid];
        if (!target) continue;
        const shielded = Boolean(
          secrets[targetUid]?.activePerks?.alibi || updates[`secrets/${targetUid}/activePerks/alibi`]
        );
        if (shielded) {
          updates[`secrets/${targetUid}/activePerks/alibi`] = false;
          summaries.push(`${target.displayName} survived an ambush thanks to protection!`);
        } else if ((pub.day === 1 && scaling.day1Mercy) || scaling.nightMode === 'COMPROMISE') {
          if (target.status === 'COMPROMISED') {
            updates[`public/players/${targetUid}/status`] = 'ELIMINATED';
            updates[`public/players/${targetUid}/eliminatedDay`] = pub.day;
            summaries.push(`${target.displayName} took a second hit and was eliminated!`);
          } else {
            updates[`public/players/${targetUid}/status`] = 'COMPROMISED';
            summaries.push(`${target.displayName} was COMPROMISED overnight.`);
          }
        } else {
          updates[`public/players/${targetUid}/status`] = 'ELIMINATED';
          updates[`public/players/${targetUid}/eliminatedDay`] = pub.day;
          if (!config.blindEliminations) {
            updates[`public/players/${targetUid}/revealedFaction`] =
              secrets[targetUid]?.faction || 'LOYAL';
          }
          summaries.push(`${target.displayName} was eliminated in the night.`);
        }
      }
    }
  }

  updates[`public/history/days/${pub.day}/nightSummary`] =
    summaries.length > 0 ? summaries.join(' ') : 'A quiet night — no casualties reported.';

  await gameRef.update(updates);
}

async function enterDebriefServer(
  gameRef: admin.database.Reference,
  game: any,
  winner: string,
  winReason: string
): Promise<void> {
  const pub = game.public || {};
  const config = game.config || {};
  const theme = resolveTheme(config.theme);
  const secrets = game.secrets || {};
  const players = Object.values(pub.players || {}) as Array<any>;
  const trueRoles: Record<string, any> = {};
  const updates: Record<string, any> = {
    'public/phase': 'DEBRIEF',
    'public/winner': winner,
    'public/winReason': winReason,
  };

  players.forEach((p: any) => {
    const sec = secrets[p.uid];
    updates[`public/players/${p.uid}/revealedFaction`] = sec?.faction || 'LOYAL';
    trueRoles[p.uid] = {
      faction: sec?.faction || 'LOYAL',
      roleId: sec?.roleId || 'soldier',
      displayName: p.displayName,
    };
  });

  // Build chronological debrief timeline from recorded daily history
  const timeline: Array<{ day: number; phase: string; timestamp: number; text: string; category: string }> = [];
  const daysObj = pub.history?.days || {};
  Object.keys(daysObj)
    .map(Number)
    .sort((a, b) => a - b)
    .forEach((d) => {
      const dh = daysObj[String(d)];
      if (!dh) return;
      Object.values(dh.squadResults || {}).forEach((r: any) => {
        timeline.push({
          day: d,
          phase: 'MIDDAY',
          timestamp: Date.now(),
          text: r.summary,
          category: r.outcome === 'SABOTAGED' ? 'sabotage' : 'system',
        });
      });
      if (dh.eliminatedUid) {
        timeline.push({
          day: d,
          phase: 'REVEAL',
          timestamp: Date.now(),
          text: dh.eliminatedReason || `${pub.players?.[dh.eliminatedUid]?.displayName} was eliminated.`,
          category: 'vote',
        });
      }
      if (dh.nightSummary) {
        timeline.push({
          day: d,
          phase: 'NIGHT',
          timestamp: Date.now(),
          text: dh.nightSummary,
          category: 'night',
        });
      }
    });

  // Compute automated End-Game Awards
  const hiddenPlayers = players.filter((p) => secrets[p.uid]?.faction === 'HIDDEN');
  const smooth = [...hiddenPlayers].sort(
    (a, b) => (b.eliminatedDay ?? 99) - (a.eliminatedDay ?? 99)
  )[0];

  const suspectHits: Record<string, number> = {};
  const voteChanges: Record<string, number> = {};
  const friendlyFire: Record<string, number> = {};

  Object.entries(game.submissions || {}).forEach(([, daySubs]: [string, any]) => {
    Object.entries(daySubs?.night || {}).forEach(([uid, sub]: [string, any]) => {
      if (sub?.suspectPick && secrets[sub.suspectPick]?.faction === 'HIDDEN') {
        suspectHits[uid] = (suspectHits[uid] || 0) + 1;
      }
    });
    const ballots = [
      ...Object.entries(daySubs?.eveningVote || {}),
      ...Object.entries(daySubs?.vote || {}),
    ];
    ballots.forEach(([uid, sub]: [string, any]) => {
      if (typeof sub?.changesCount === 'number') {
        voteChanges[uid] = (voteChanges[uid] || 0) + sub.changesCount;
      }
      if (
        secrets[uid]?.faction === 'LOYAL' &&
        sub?.targetUid &&
        secrets[sub.targetUid]?.faction === 'LOYAL'
      ) {
        friendlyFire[uid] = (friendlyFire[uid] || 0) + 1;
      }
    });
  });

  const topBy = (map: Record<string, number>) =>
    Object.entries(map).sort((a, b) => b[1] - a[1])[0];

  const topDetective = topBy(suspectHits);
  const topTrigger = topBy(voteChanges);
  const topFriendly = topBy(friendlyFire);

  const awards = [
    {
      id: 'smooth',
      title: theme === 'mafia' ? 'Smooth Operator' : theme === 'pirates' ? 'Silver Tongue' : 'Master Deceiver',
      winnerName: smooth?.displayName || 'None',
      detail: smooth ? 'Longest surviving Hidden operative.' : 'No Hidden operatives.',
    },
    {
      id: 'bloodhound',
      title: theme === 'mafia' ? 'Bloodhound' : theme === 'pirates' ? 'Master Navigator' : 'Sharpest Faithful',
      winnerName: topDetective ? pub.players?.[topDetective[0]]?.displayName || 'TBD' : 'TBD',
      detail: topDetective ? `${topDetective[1]} accurate Suspect Ledger pick(s).` : 'No Suspect Ledger hits logged.',
    },
    {
      id: 'trigger',
      title: 'Trigger Happy',
      winnerName: topTrigger ? pub.players?.[topTrigger[0]]?.displayName || 'None' : 'None',
      detail: topTrigger ? `${topTrigger[1]} ballot lock(s)/change(s) across the game.` : 'Steady ballots all game.',
    },
    {
      id: 'friendly',
      title: 'Friendly Fire',
      winnerName: topFriendly ? pub.players?.[topFriendly[0]]?.displayName || 'None' : 'None',
      detail: topFriendly ? `${topFriendly[1]} vote(s) cast against Loyal teammates.` : 'Zero friendly fire!',
    },
  ];

  updates['debrief'] = {
    trueRoles,
    timeline,
    awards,
  };

  await gameRef.update(updates);

  // Persist server-side player win stats for live Win-Rate Handicaps
  const db = getDb();
  await Promise.all(
    players.map(async (p) => {
      const key = String(p.displayName || '')
        .trim()
        .toLowerCase()
        .replace(/[.#$\[\]\/]/g, '_');
      if (!key) return;
      const faction = secrets[p.uid]?.faction || 'LOYAL';
      const won = Boolean(winner && faction === winner);
      const statRef = db.ref(`groupStats/players/${key}`);
      const snap = await statRef.get();
      const cur = snap.val() || { displayName: p.displayName, gamesPlayed: 0, wins: 0 };
      await statRef.set({
        displayName: p.displayName,
        gamesPlayed: (cur.gamesPlayed || 0) + 1,
        wins: (cur.wins || 0) + (won ? 1 : 0),
        updatedAt: Date.now(),
      });
    })
  );
}

export async function swapTodaysMissionServer(
  gameRef: admin.database.Reference,
  targetBucket: 'SOCIAL' | 'PUZZLE' | 'STRATEGY' = 'SOCIAL',
  allowedMissionBuckets?: Array<'SOCIAL' | 'PUZZLE' | 'STRATEGY'>
): Promise<{ missionIds: string[] }> {
  const snap = await gameRef.get();
  if (!snap.exists()) throw new Error('Game not found');
  const game = snap.val() || {};
  const pub = game.public || {};
  if (pub.phase !== 'MORNING' && pub.phase !== 'MIDDAY') {
    throw new Error('Mission can only be swapped during Morning or Midday');
  }
  const theme = resolveTheme(game.config?.theme);
  const missionPool = MISSION_IDS[theme];
  const recent: string[] = Array.isArray(pub.recentMissionIds) ? [...pub.recentMissionIds] : [];
  const squads: any[] = Array.isArray(pub.currentSquads) ? pub.currentSquads : [];
  const bucketPool = missionPool.filter((m) => getServerMissionBucket(m) === targetBucket);
  const pool = bucketPool.length > 0 ? bucketPool : missionPool;

  const intakeSubs = game.submissions?.day_0?.intake || {};
  const configuredPrompts: string[] = [
    ...(Array.isArray(game.config?.day0Prompts) ? game.config.day0Prompts : []),
    ...(Array.isArray(game.config?.customPrompts) ? game.config.customPrompts : []),
  ];

  const buildTriviaClue = () => {
    const entries: Array<{ uid: string; prompt: string; answer: string }> = [];
    Object.entries(intakeSubs).forEach(([uid, prof]: [string, any]) => {
      Object.entries(prof?.answers || {}).forEach(([idx, ans]: [string, any]) => {
        if (String(ans || '').trim()) {
          entries.push({
            uid,
            prompt: configuredPrompts[Number(idx)] || `Day-0 Dossier Question #${Number(idx) + 1}`,
            answer: String(ans).trim(),
          });
        }
      });
    });
    if (entries.length === 0) return null;
    const pick = entries[Math.floor(Math.random() * entries.length)];
    const ownerName = pub.players?.[pick.uid]?.displayName || 'Unknown';
    const decoys = shuffle(
      Object.values(pub.players || {})
        .filter((p: any) => p.uid !== pick.uid)
        .map((p: any) => p.displayName)
    ).slice(0, 2);
    return {
      prompt: pick.prompt,
      answer: pick.answer,
      candidateNames: shuffle([ownerName, ...decoys]),
    };
  };

  const buildTwoTruthsClue = () => {
    const entries = Object.entries(intakeSubs).filter(
      ([, prof]: [string, any]) =>
        prof?.twoTruths?.truths?.[0] && prof?.twoTruths?.truths?.[1] && prof?.twoTruths?.lie
    ) as Array<[string, any]>;
    if (entries.length === 0) return null;
    const [uid, prof] = entries[Math.floor(Math.random() * entries.length)];
    const ownerName = pub.players?.[uid]?.displayName || 'A Guest';
    const tt = prof.twoTruths;
    return {
      playerName: ownerName,
      statements: shuffle([tt.truths[0], tt.truths[1], tt.lie]),
    };
  };

  const nextSquads = squads.map((sq) => {
    const fresh = pool.filter((m) => !recent.includes(m));
    const candidates = fresh.length > 0 ? fresh : pool;
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    recent.push(picked);
    return {
      ...sq,
      missionId: picked,
      triviaClue: TRIVIA_MISSION_IDS.has(picked) ? buildTriviaClue() : null,
      twoTruthsClue: TWO_TRUTHS_MISSION_IDS.has(picked) ? buildTwoTruthsClue() : null,
    };
  });

  const updates: Record<string, any> = {
    'public/currentSquads': nextSquads,
    'public/recentMissionIds': recent.slice(-24),
    'public/lastMissionBucket': targetBucket,
  };
  if (Array.isArray(allowedMissionBuckets) && allowedMissionBuckets.length > 0) {
    updates['config/allowedMissionBuckets'] = allowedMissionBuckets;
  }
  await gameRef.update(updates);
  return { missionIds: nextSquads.map((s) => s.missionId) };
}
