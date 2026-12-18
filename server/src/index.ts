import express, { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import cors from 'cors';
import * as admin from 'firebase-admin';
import {
  advanceGamePhaseServer,
  passHandoffCardsServer,
  computeEarlyAdvanceJitterMs,
  computeNextScheduledTimeMs,
  rewindGamePhaseServer,
  deadlineAfterResume,
  everyoneCheckedInTonight,
  ledgerList,
  SUBMISSION_TYPE_FOR_PHASE,
  swapTodaysMissionServer,
  repickOwnTwoTruthsServer,
} from './engine';
import { computeServerScaling } from './scaling';
import { CALLOUTS_PER_GAME, checkCallOut, TASK_PHASES } from './moleTasks';
import { buildHallEntry, cleanTeamName, TEAM_NAME_MAX } from './hallOfFame';
import { checkHaunt } from './extras';
import {
  REMATCH_MAX_MS,
  REMATCH_MIN_MS,
  REMATCH_PENDING_PATH,
  startDueRematches,
  startRematch,
  type StartRematchDeps,
} from './rematch';
import {
  ACTIVE_GAMES_PATH,
  decideTick,
  GRACE_PHASES,
  graceExtension,
  loadPlayers,
  readTickView,
} from './tick';
import {
  getVapidPublicKey,
  initPush,
  maybeSendNudges,
  sendToPlayers,
  notifyPhaseChange,
  parseSubscription,
  PUSH_SUBS_PATH,
  subscriptionId,
} from './push';
import { SMALL_DANGER } from './scaling.ts';
import { simpleModeUpdates } from './simpleMode.ts';
import {
  clampReadyCheckMinutes,
  normalizeReadyCheckScope,
  startOrConfirmReadyCheck,
} from './readyCheck.ts';

admin.initializeApp({
  databaseURL: process.env.FIREBASE_DATABASE_URL,
});

const allowedOrigin = (process.env.ALLOWED_ORIGIN || '*').trim().replace(/\/+$/, '');
const app = express();
app.set('trust proxy', 1);
app.use(
  cors({
    origin: allowedOrigin || '*',
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Admin-Password'],
  })
);
app.use(express.json());

// Express 4 does not catch errors thrown by async handlers: an uncaught rejection would
// terminate the Node process (and with it the phase scheduler for every game). Wrap every
// GET/POST handler so failures are forwarded to the error middleware registered below.
type AnyHandler = (req: any, res: any, next: any) => unknown;
function wrapAsync(fn: AnyHandler): AnyHandler {
  return (req, res, next) => {
    try {
      Promise.resolve(fn(req, res, next)).catch(next);
    } catch (err) {
      next(err);
    }
  };
}
for (const method of ['get', 'post'] as const) {
  const original = (app[method] as (...args: any[]) => any).bind(app);
  (app as any)[method] = (...args: any[]) => {
    // app.get('setting') with a single argument is Express's settings getter
    if (args.length < 2) return original(...args);
    return original(
      args[0],
      ...args.slice(1).map((h) => (typeof h === 'function' ? wrapAsync(h) : h))
    );
  };
}

// IDs from request bodies are interpolated into RTDB paths. Reject anything that is not a
// plain key: characters like . # $ [ ] / would either throw inside the Firebase SDK or let a
// caller point the path at a different subtree.
const SAFE_KEY_RE = /^[A-Za-z0-9_-]{1,128}$/;
const PATH_KEY_FIELDS = ['gameId', 'targetUid', 'hostUid', 'token'] as const;
export function isSafeKey(value: unknown): value is string {
  return typeof value === 'string' && SAFE_KEY_RE.test(value);
}
app.use((req: Request, res: Response, next: NextFunction) => {
  const body = req.body;
  if (body && typeof body === 'object') {
    for (const field of PATH_KEY_FIELDS) {
      const value = (body as Record<string, unknown>)[field];
      if (value !== undefined && value !== null && value !== '' && !isSafeKey(value)) {
        res.status(400).json({ error: `Invalid ${field}` });
        return;
      }
    }
  }
  next();
});

// Sliding-window in-memory rate limiter for brute-force prevention on game codes & PINs
const rateLimitStore = new Map<string, { failures: number[]; lockedUntil: number }>();

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function isRateLimited(bucket: string, key: string, windowMs = 15 * 60_000): { limited: boolean; retryAfterSecs: number } {
  const fullKey = `${bucket}:${key}`;
  const entry = rateLimitStore.get(fullKey);
  if (!entry) return { limited: false, retryAfterSecs: 0 };
  const now = Date.now();
  if (entry.lockedUntil > now) {
    return { limited: true, retryAfterSecs: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)) };
  }
  entry.failures = entry.failures.filter((t) => now - t < windowMs);
  if (entry.failures.length === 0) {
    rateLimitStore.delete(fullKey);
  }
  return { limited: false, retryAfterSecs: 0 };
}

function recordRateFailure(
  bucket: string,
  key: string,
  maxAttempts = 10,
  windowMs = 15 * 60_000,
  lockDurationMs = 15 * 60_000
): { locked: boolean; remaining: number } {
  const fullKey = `${bucket}:${key}`;
  const now = Date.now();
  const entry = rateLimitStore.get(fullKey) || { failures: [], lockedUntil: 0 };
  entry.failures = entry.failures.filter((t) => now - t < windowMs);
  entry.failures.push(now);
  let locked = false;
  if (entry.failures.length >= maxAttempts) {
    entry.lockedUntil = now + lockDurationMs;
    locked = true;
  }
  rateLimitStore.set(fullKey, entry);
  return { locked, remaining: Math.max(0, maxAttempts - entry.failures.length) };
}

function clearRateFailures(bucket: string, key: string): void {
  rateLimitStore.delete(`${bucket}:${key}`);
}

interface AuthedRequest extends Request {
  uid?: string;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    if (!token) {
      res.status(401).json({ error: 'Missing Bearer token' });
      return;
    }
    const decoded = await admin.auth().verifyIdToken(token);
    req.uid = decoded.uid;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid Firebase ID token' });
  }
}

async function getServerStartingCash(
  displayName: string,
  handicapsEnabled: boolean
): Promise<number> {
  if (!handicapsEnabled) return 100;
  const key = statsKey(displayName);
  if (!key) return 100;
  const snap = await admin.database().ref(`groupStats/players/${key}`).get();
  if (!snap.exists()) return 100;
  const stat = snap.val();
  return startingCashFor(Number(stat.gamesPlayed || 0), Number(stat.wins || 0));
}

function statsKey(displayName: unknown): string {
  return String(displayName || '')
    .trim()
    .toLowerCase()
    .replace(/[.#$\[\]\/]/g, '_');
}

function startingCashFor(games: number, wins: number): number {
  if (games < 2) return 100;
  const rate = Math.round((wins / games) * 100);
  if (rate >= 60) return 50;
  if (rate <= 35) return 150;
  return 100;
}

const ROOM_CODE_WORDS = [
  'amber', 'anchor', 'apple', 'arrow', 'ash', 'badge', 'barrel', 'beacon',
  'birch', 'blade', 'cedar', 'chalk', 'cinder', 'cliff', 'clover', 'cobble',
  'comet', 'copper', 'coral', 'crest', 'crow', 'crown', 'dagger', 'dawn',
  'delta', 'drift', 'dusk', 'eagle', 'ember', 'falcon', 'fern', 'flint',
  'fog', 'forge', 'frost', 'gale', 'garnet', 'harbor', 'hawk', 'hazel',
  'heron', 'holly', 'iron', 'ivory', 'jade', 'juniper', 'keel', 'lantern',
  'lark', 'maple', 'marsh', 'meadow', 'mist', 'moss', 'oak', 'olive',
  'onyx', 'opal', 'otter', 'pearl', 'pebble', 'pine', 'plum', 'quartz',
  'raven', 'reed', 'ridge', 'river', 'robin', 'ruby', 'sage', 'sail',
  'seal', 'shadow', 'slate', 'spark', 'spruce', 'star', 'stone', 'storm',
  'summit', 'swift', 'thorn', 'tide', 'timber', 'torch', 'trail', 'vale',
  'velvet', 'viper', 'walnut', 'wave', 'willow', 'wind', 'wolf', 'wren',
];

function generateThreeWordCode(): string {
  const pick = () => ROOM_CODE_WORDS[Math.floor(Math.random() * ROOM_CODE_WORDS.length)];
  return `${pick()}-${pick()}-${pick()}`;
}

async function ensureRoomCode(
  db: admin.database.Database,
  gameId: string,
  existingCode?: string | null
): Promise<string> {
  const cleanExisting = typeof existingCode === 'string' ? existingCode.trim().toLowerCase() : '';
  if (cleanExisting && /^[a-z]+-[a-z]+-[a-z]+$/.test(cleanExisting)) {
    const idxSnap = await db.ref(`roomCodes/${cleanExisting}`).get();
    if (!idxSnap.exists()) {
      await db.ref(`roomCodes/${cleanExisting}`).set(gameId);
    }
    return cleanExisting;
  }
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = generateThreeWordCode();
    const taken = await db.ref(`roomCodes/${candidate}`).get();
    if (!taken.exists()) {
      await db.ref().update({
        [`games/${gameId}/public/roomCode`]: candidate,
        [`roomCodes/${candidate}`]: gameId,
      });
      return candidate;
    }
  }
  const fallback = `${generateThreeWordCode()}-${Math.floor(10 + Math.random() * 89)}`;
  await db.ref().update({
    [`games/${gameId}/public/roomCode`]: fallback,
    [`roomCodes/${fallback}`]: gameId,
  });
  return fallback;
}

const TRIVIAL_PINS = new Set([
  '0123', '1234', '2345', '3456', '4567', '5678', '6789',
  '9876', '8765', '7654', '6543', '5432', '4321', '3210',
  '2580', '0852', '1470', '0741', '3690', '0963', '1590',
  '0951', '3570', '0753', '1230', '4560', '7890',
]);

function validateHardenedPinServer(pin: string): { valid: boolean; reason?: string } {
  const clean = String(pin || '').trim();
  if (!/^\d{4}$/.test(clean)) return { valid: false, reason: 'PIN must be exactly 4 digits' };
  if (/^(\d)\1{3}$/.test(clean)) {
    return { valid: false, reason: 'Avoid repeating digits (like 0000 or 7777)' };
  }
  if (TRIVIAL_PINS.has(clean)) {
    return { valid: false, reason: 'Avoid easy sequences or keypad lines (like 1234 or 2580)' };
  }
  return { valid: true };
}

function hashPinWithSalt(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.createHash('sha256').update(`${salt}:${pin}`, 'utf8').digest('hex');
  return `${salt}:${hash}`;
}

function verifySaltedOrLegacyPin(pin: string, stored: string): boolean {
  if (stored.includes(':')) {
    const [salt, expectedHex] = stored.split(':');
    if (!salt || !expectedHex) return false;
    const actualHex = crypto.createHash('sha256').update(`${salt}:${pin}`, 'utf8').digest('hex');
    return (
      expectedHex.length === actualHex.length &&
      crypto.timingSafeEqual(Buffer.from(expectedHex, 'utf8'), Buffer.from(actualHex, 'utf8'))
    );
  }
  const legacyHex = crypto.createHash('sha256').update(pin, 'utf8').digest('hex');
  return (
    stored.length === legacyHex.length &&
    crypto.timingSafeEqual(Buffer.from(stored, 'utf8'), Buffer.from(legacyHex, 'utf8'))
  );
}

const PIN_RESET_WINDOW_MS = 30 * 60_000;

function isPinResetWindowOpen(game: any, uid: string, now: number = Date.now()): boolean {
  const until = Number(game?.serverMeta?.pinResetAllowedUntil?.[uid] || 0);
  return until > now;
}

function getDeviceFingerprint(req: Request): string {
  const ua = String(req.headers['user-agent'] || 'unknown');
  const lang = String(req.headers['accept-language'] || '');
  return crypto.createHash('sha256').update(`${ua}|${lang}`, 'utf8').digest('hex').slice(0, 24);
}

app.get('/healthz', (_req, res) => {
  res.json({ status: 'ok', service: 'alibi', version: '2.0.0' });
});

app.post('/api/createGame', requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.uid!;
  const {
    title,
    theme,
    preset,
    tone,
    organiserName,
    joinClosesAt,
    seatNames,
    customPrompts,
    day0Prompts,
    progressiveUnlocks,
    specialistsEnabled,
    wildcardsEnabled,
    signatureMechanicEnabled,
    firePitFinale,
    gossipEnabled,
    dyingDeclarationsEnabled,
    blindEliminations,
    winRateHandicapsEnabled,
    day0Hours,
    allowedMissionBuckets,
    schedule,
    experience,
    neutralEnabled,
    extras,
    readyCheckMinutes,
    readyCheckScope,
    singleSquadWatchtower,
  } = req.body;
  const validBuckets = new Set(['SOCIAL', 'PUZZLE', 'STRATEGY']);
  const resolvedAllowedBuckets = Array.isArray(allowedMissionBuckets)
    ? allowedMissionBuckets.filter((b: any) => validBuckets.has(b))
    : ['SOCIAL', 'PUZZLE', 'STRATEGY'];
  const finalAllowedBuckets =
    resolvedAllowedBuckets.length > 0 ? resolvedAllowedBuckets : ['SOCIAL', 'PUZZLE', 'STRATEGY'];
  const resolvedDay0Hours = Math.max(1, Math.min(48, Number(day0Hours ?? schedule?.day0Hours ?? 24) || 24));
  const cleanHm = (val: any, fb: string) =>
    typeof val === 'string' && /^\d{1,2}:\d{2}$/.test(val.trim()) ? val.trim() : fb;
  const resolvedSchedule = {
    morning: cleanHm(schedule?.morning, '07:30'),
    midday: cleanHm(schedule?.midday, '08:00'),
    evening: cleanHm(schedule?.evening, '13:30'),
    night: cleanHm(schedule?.night, '19:30'),
    day0Hours: resolvedDay0Hours,
    ...(typeof schedule?.timezone === 'string' && schedule.timezone
      ? { timezone: schedule.timezone.slice(0, 64) }
      : {}),
    ...(typeof schedule?.utcOffsetMinutes === 'number' && Number.isFinite(schedule.utcOffsetMinutes)
      ? { utcOffsetMinutes: schedule.utcOffsetMinutes }
      : {}),
  };
  const resolvedTheme = theme === 'pirates' || theme === 'traitors' ? theme : 'mafia';
  const hostName = String(organiserName || seatNames?.[0] || 'Host').trim().slice(0, 24);
  const scaling = computeServerScaling(Math.max(4, seatNames?.length || 4));
  const gameId = `game_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const joinCode = `alibi_${Math.random().toString(36).slice(2, 8)}`;
  const deadlineMs =
    typeof joinClosesAt === 'number' && joinClosesAt > Date.now()
      ? joinClosesAt
      : Date.now() + 24 * 3600_000;
  const invites: Record<string, any> = {};

  (seatNames || []).slice(0, 30).forEach((name: string, idx: number) => {
    const token = `tok_${Math.random().toString(36).slice(2, 10)}`;
    invites[token] = {
      token,
      seatName: String(name).trim() || `Player ${idx + 1}`,
      claimedByUid: idx === 0 ? uid : null,
      isOrganiser: idx === 0,
    };
  });

  await admin.database().ref(`${ACTIVE_GAMES_PATH}/${gameId}`).set(true);
  await admin.database().ref(`games/${gameId}`).set({
    config: {
      theme: resolvedTheme,
      preset: preset || 'standard',
      tone: tone || 'pg',
      progressiveUnlocks: progressiveUnlocks ?? true,
      specialistsEnabled: specialistsEnabled ?? preset !== 'casual',
      wildcardsEnabled: wildcardsEnabled ?? preset !== 'casual',
      signatureMechanicEnabled: signatureMechanicEnabled ?? preset !== 'casual',
      firePitFinale: firePitFinale ?? resolvedTheme === 'traitors',
      blindEliminations: blindEliminations ?? preset === 'hardcore',
      gossipEnabled: gossipEnabled ?? preset !== 'casual',
      dyingDeclarationsEnabled: dyingDeclarationsEnabled ?? preset !== 'casual',
      winRateHandicapsEnabled: Boolean(winRateHandicapsEnabled),
      neutralEnabled: typeof neutralEnabled === 'boolean' ? neutralEnabled : preset === 'hardcore',
      ...(experience === 'new' || experience === 'settling' || experience === 'some' || experience === 'veteran'
        ? { experience }
        : {}),
      ...Object.fromEntries(
        Object.entries(setupExtrasUpdates(extras)).map(([k, v]) => [k.replace('config/', ''), v])
      ),
      tieBreakerMode: 'hung_or_captain',
      earlyAutoAdvance: extras?.earlyAutoAdvance !== false,
      threePhaseDay: true,
      singleSquadWatchtower: Boolean(singleSquadWatchtower),
      missionStakes: extras?.missionStakes !== false,
      missionSquad: extras?.missionSquad !== false,
      readyCheckMinutes: clampReadyCheckMinutes(readyCheckMinutes),
      readyCheckScope: normalizeReadyCheckScope(readyCheckScope),
      allowedMissionBuckets: finalAllowedBuckets,
      customPrompts: Array.isArray(customPrompts) ? customPrompts.slice(0, 5) : [],
      day0Prompts: Array.isArray(day0Prompts) ? day0Prompts.slice(0, 6) : [],
      schedule: resolvedSchedule,
      scaling,
    },
    public: {
      gameId,
      title:
        title ||
        (resolvedTheme === 'pirates'
          ? 'Black Flag'
          : resolvedTheme === 'traitors'
          ? 'The Castle'
          : 'The Syndicate'),
      phase: 'LOBBY',
      day: 0,
      phaseEndsAt: deadlineMs,
      joinCode,
      joinClosesAt: deadlineMs,
      paused: false,
      dangerMeter: 0,
      activeEventId: null,
      manifestRoleIds: [],
      captainUid: null,
      lastCaptainUid: null,
      winner: null,
      winReason: null,
      recentMissionIds: [],
      currentSquads: [],
      hostUid: uid,
      players: {
        [uid]: {
          uid,
          displayName: hostName,
          avatarUrl: '',
          status: 'ACTIVE',
          eliminatedDay: null,
          revealedFaction: null,
          hasSubmittedPhase: false,
          busyToday: false,
          dirtyCash: await getServerStartingCash(hostName, Boolean(winRateHandicapsEnabled)),
          afkMisses: 0,
          day0Completed: false,
        },
      },
      history: { days: {} },
    },
    organisers: { [uid]: true },
    invites,
  });

  const roomCode = await ensureRoomCode(admin.database(), gameId);
  res.json({ gameId, roomCode, joinCode, joinClosesAt: deadlineMs, invites });
});

app.post('/api/joinOpenGame', requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.uid!;
  const { gameId, joinCode, displayName, pin } = req.body;
  const cleanName = String(displayName || '').trim().slice(0, 24);
  const cleanPin = typeof pin === 'string' ? pin.trim() : '';
  if (!cleanName) {
    res.status(400).json({ error: 'Name is required' });
    return;
  }
  if (cleanPin) {
    const check = validateHardenedPinServer(cleanPin);
    if (!check.valid) {
      res.status(400).json({ error: check.reason || 'Choose a stronger 4-digit PIN' });
      return;
    }
  }

  const db = admin.database();
  const gameRef = db.ref(`games/${gameId}`);
  const snap = await gameRef.get();
  if (!snap.exists()) {
    res.status(404).json({ error: 'Game not found' });
    return;
  }

  const game = snap.val();
  const pub = game.public || {};
  if (pub.phase !== 'LOBBY') {
    res.status(400).json({ error: 'Signups closed — game already started' });
    return;
  }
  if (pub.joinCode && pub.joinCode !== joinCode) {
    res.status(403).json({ error: 'Invalid join link' });
    return;
  }
  if (pub.joinClosesAt && Date.now() >= pub.joinClosesAt) {
    res.status(400).json({ error: 'Signup deadline has passed' });
    return;
  }

  const players = pub.players || {};
  const existingCount = Object.keys(players).length;
  if (!players[uid] && existingCount >= 30) {
    res.status(409).json({ error: 'Lobby is full (max 30 players)' });
    return;
  }

  const normalizedIncoming = cleanName.toLowerCase();
  const duplicate = Object.values<any>(players).find(
    (p) =>
      p.uid !== uid &&
      String(p.displayName || '').trim().toLowerCase() === normalizedIncoming
  );
  if (duplicate) {
    res.status(409).json({
      error: `"${cleanName}" has already joined this lobby. Tap "Already Joined? Switch Browser" above and enter your 4-digit PIN (or ask the host for a Transfer Link).`,
    });
    return;
  }

  const newCount = players[uid] ? existingCount : existingCount + 1;
  const scaling = computeServerScaling(Math.max(4, newCount));
  const startCash = await getServerStartingCash(
    cleanName,
    Boolean(game.config?.winRateHandicapsEnabled)
  );

  const updates: Record<string, any> = {
    [`public/players/${uid}`]: {
      uid,
      displayName: cleanName,
      avatarUrl: '',
      status: 'ACTIVE',
      eliminatedDay: null,
      revealedFaction: null,
      hasSubmittedPhase: false,
      busyToday: false,
      busyUsesCount: 0,
      dirtyCash: startCash,
      afkMisses: 0,
      day0Completed: false,
      hasPin: Boolean(cleanPin),
    },
    [`serverMeta/deviceFingerprints/${uid}`]: getDeviceFingerprint(req),
    'config/scaling': scaling,
    'public/flipUnlocked': newCount === 6,
  };
  if (cleanPin) {
    updates[`serverMeta/playerPins/${uid}`] = hashPinWithSalt(cleanPin);
  }
  // Auto-backfill hostUid on older lobbies created before v1.11.0
  if (!pub.hostUid && game.organisers) {
    const firstOrg = Object.keys(game.organisers).find((k) => Boolean(game.organisers[k]));
    if (firstOrg) updates['public/hostUid'] = firstOrg;
  }

  await gameRef.update(updates);

  res.json({ uid, playerCount: newCount });
});

// Self-service: leave a lobby before the game starts (frees up your name & updates scaling)
app.post('/api/leaveLobby', requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.uid!;
  const { gameId } = req.body;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const db = admin.database();
  const gameRef = db.ref(`games/${gameId}`);
  const snap = await gameRef.get();
  if (!snap.exists()) {
    res.status(404).json({ error: 'Game not found' });
    return;
  }
  const game = snap.val() || {};
  const pub = game.public || {};
  if (pub.phase !== 'LOBBY') {
    res.status(400).json({ error: 'You can only leave a lobby before the game starts.' });
    return;
  }
  const players = pub.players || {};
  if (!players[uid]) {
    res.json({ ok: true, alreadyLeft: true });
    return;
  }
  const orgs = Object.keys(game.organisers || {}).filter((k) => Boolean(game.organisers?.[k]));
  if (orgs.includes(uid) && orgs.length <= 1) {
    res.status(400).json({
      error: 'You are the Host of this lobby. Assign another Host first if you want to leave.',
    });
    return;
  }

  const remainingKeys = Object.keys(players).filter((k) => k !== uid);
  await gameRef.update({
    [`public/players/${uid}`]: null,
    [`secrets/${uid}`]: null,
    [`serverMeta/playerPins/${uid}`]: null,
    'config/scaling': computeServerScaling(Math.max(4, remainingKeys.length)),
    'public/flipUnlocked': remainingKeys.length === 6,
  });

  res.json({ ok: true, remainingCount: remainingKeys.length });
});

app.post('/api/organiserSetJoinDeadline', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, joinClosesAt } = req.body;
  const orgSnap = await admin.database().ref(`games/${gameId}/organisers/${req.uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  const deadlineMs = Number(joinClosesAt);
  if (Number.isNaN(deadlineMs) || deadlineMs <= Date.now()) {
    res.status(400).json({ error: 'Deadline must be in the future' });
    return;
  }
  await admin.database().ref(`games/${gameId}/public`).update({
    joinClosesAt: deadlineMs,
    phaseEndsAt: deadlineMs,
  });
  res.json({ ok: true, joinClosesAt: deadlineMs });
});

app.post('/api/organiserRemovePlayer', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, targetUid } = req.body;
  const orgSnap = await admin.database().ref(`games/${gameId}/organisers/${req.uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  if (!targetUid || targetUid === req.uid) {
    res.status(400).json({ error: 'Cannot remove host' });
    return;
  }
  const db = admin.database();
  const phaseSnap = await db.ref(`games/${gameId}/public/phase`).get();
  if (phaseSnap.val() !== 'LOBBY') {
    res.status(400).json({ error: 'Players can only be removed in LOBBY' });
    return;
  }
  await db.ref(`games/${gameId}/public/players/${targetUid}`).remove();
  const playersSnap = await db.ref(`games/${gameId}/public/players`).get();
  const newCount = playersSnap.exists() ? Object.keys(playersSnap.val()).length : 1;
  await db.ref(`games/${gameId}/config/scaling`).set(computeServerScaling(Math.max(4, newCount)));
  res.json({ ok: true, playerCount: newCount });
});

/** The extras that can also change mid-game, sent from the lobby's setup card as explicit on/off. */
function setupExtrasUpdates(extras: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (!extras || typeof extras !== 'object') return out;
  for (const key of LIVE_OPTIONS) {
    const v = (extras as Record<string, unknown>)[key];
    if (typeof v === 'boolean') out[`config/${key}`] = v;
  }
  return out;
}

app.post('/api/organiserUpdateSettings', requireAuth, async (req: AuthedRequest, res: Response) => {
  const {
    gameId,
    title,
    theme,
    preset,
    tone,
    organiserName,
    joinClosesAt,
    customPrompts,
    day0Prompts,
    progressiveUnlocks,
    specialistsEnabled,
    wildcardsEnabled,
    signatureMechanicEnabled,
    firePitFinale,
    gossipEnabled,
    dyingDeclarationsEnabled,
    blindEliminations,
    winRateHandicapsEnabled,
    day0Hours,
    allowedMissionBuckets,
    schedule,
    experience,
    neutralEnabled,
    extras,
    readyCheckMinutes,
    readyCheckScope,
    singleSquadWatchtower,
  } = req.body;
  const uid = req.uid!;
  const db = admin.database();
  const gameSnap = await db.ref(`games/${gameId}`).get();
  if (!gameSnap.exists()) {
    res.status(404).json({ error: 'Game not found' });
    return;
  }
  const game = gameSnap.val();
  const isHostOrOrg = Boolean(
    game.organisers?.[uid] ||
      game.public?.hostUid === uid ||
      game.public?.coHostUids?.[uid]
  );
  if (!isHostOrOrg) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  if (game.public?.phase !== 'LOBBY') {
    res.status(400).json({ error: 'Settings can only be changed while in LOBBY' });
    return;
  }

  const resolvedTheme = theme === 'pirates' || theme === 'traitors' ? theme : 'mafia';
  const players = game.public?.players || {};
  const playerCount = Object.keys(players).length;
  const validBuckets = new Set(['SOCIAL', 'PUZZLE', 'STRATEGY']);
  const cleanBuckets = Array.isArray(allowedMissionBuckets)
    ? allowedMissionBuckets.filter((b: any) => validBuckets.has(b))
    : null;
  const updates: Record<string, any> = {
    'config/theme': resolvedTheme,
    'config/preset': preset || game.config?.preset || 'standard',
    'config/tone': tone || game.config?.tone || 'pg',
    'config/progressiveUnlocks': Boolean(progressiveUnlocks),
    'config/specialistsEnabled': Boolean(specialistsEnabled),
    'config/wildcardsEnabled': Boolean(wildcardsEnabled),
    'config/signatureMechanicEnabled': Boolean(signatureMechanicEnabled),
    'config/firePitFinale': Boolean(firePitFinale),
    'config/gossipEnabled': Boolean(gossipEnabled),
    'config/dyingDeclarationsEnabled': Boolean(dyingDeclarationsEnabled),
    'config/blindEliminations': Boolean(blindEliminations),
    'config/winRateHandicapsEnabled': Boolean(winRateHandicapsEnabled),
    'config/neutralEnabled':
      typeof neutralEnabled === 'boolean' ? neutralEnabled : preset === 'hardcore' && playerCount >= 10,
    'config/customPrompts': Array.isArray(customPrompts) ? customPrompts.slice(0, 5) : [],
  };
  if (readyCheckMinutes !== undefined) {
    updates['config/readyCheckMinutes'] = clampReadyCheckMinutes(readyCheckMinutes);
  }
  if (readyCheckScope !== undefined) {
    updates['config/readyCheckScope'] = normalizeReadyCheckScope(readyCheckScope);
  }
  if (typeof singleSquadWatchtower === 'boolean') {
    updates['config/singleSquadWatchtower'] = singleSquadWatchtower;
  }
  if (cleanBuckets && cleanBuckets.length > 0) {
    updates['config/allowedMissionBuckets'] = cleanBuckets;
  }
  if (experience === 'new' || experience === 'settling' || experience === 'some' || experience === 'veteran') {
    updates['config/experience'] = experience;
  }
  Object.assign(updates, setupExtrasUpdates(extras));
  if (typeof day0Hours === 'number' && day0Hours >= 1 && day0Hours <= 48) {
    updates['config/schedule/day0Hours'] = day0Hours;
  }
  if (schedule && typeof schedule === 'object') {
    const cleanHm = (val: any) =>
      typeof val === 'string' && /^\d{1,2}:\d{2}$/.test(val.trim()) ? val.trim() : null;
    for (const k of ['morning', 'midday', 'evening', 'night'] as const) {
      const v = cleanHm(schedule[k]);
      if (v) updates[`config/schedule/${k}`] = v;
    }
    if (typeof schedule.timezone === 'string' && schedule.timezone) {
      updates['config/schedule/timezone'] = schedule.timezone.slice(0, 64);
    }
    if (typeof schedule.utcOffsetMinutes === 'number' && Number.isFinite(schedule.utcOffsetMinutes)) {
      updates['config/schedule/utcOffsetMinutes'] = schedule.utcOffsetMinutes;
    }
  }
  if (Array.isArray(day0Prompts) && day0Prompts.length > 0) {
    updates['config/day0Prompts'] = day0Prompts.slice(0, 6);
  }
  if (typeof title === 'string' && title.trim()) {
    updates['public/title'] = title.trim().slice(0, 40);
  }
  if (!game.organisers?.[uid]) {
    updates[`organisers/${uid}`] = true;
  }
  const cleanOrgName =
    typeof organiserName === 'string' && organiserName.trim()
      ? organiserName.trim().slice(0, 24)
      : null;
  if (cleanOrgName && players[uid]) {
    updates[`public/players/${uid}/displayName`] = cleanOrgName;
  }
  const deadlineMs = Number(joinClosesAt);
  if (!Number.isNaN(deadlineMs) && deadlineMs > Date.now()) {
    updates['public/joinClosesAt'] = deadlineMs;
    updates['public/phaseEndsAt'] = deadlineMs;
  }
  // Recompute starting cash for all joined players if handicap toggle changed
  const handicapsOn = Boolean(winRateHandicapsEnabled);
  for (const [pUid, pl] of Object.entries(players) as Array<[string, any]>) {
    const name = pUid === uid && cleanOrgName ? cleanOrgName : pl.displayName;
    updates[`public/players/${pUid}/dirtyCash`] = await getServerStartingCash(name, handicapsOn);
  }

  await db.ref(`games/${gameId}`).update(updates);
  if (cleanOrgName) {
    await db.ref(`profiles/${uid}`).update({
      displayName: cleanOrgName,
      updatedAt: Date.now(),
    });
  }
  res.json({ ok: true });
});

app.post('/api/getProfile', requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.uid!;
  const snap = await admin.database().ref(`profiles/${uid}`).get();
  const val = snap.val() || {};
  res.json({
    ok: true,
    uid,
    displayName: typeof val.displayName === 'string' ? val.displayName : null,
  });
});

app.post('/api/updateProfile', requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.uid!;
  const { displayName, gameId } = req.body || {};
  const cleaned = typeof displayName === 'string' ? displayName.trim().slice(0, 24) : '';
  if (!cleaned) {
    res.status(400).json({ error: 'Display name is required' });
    return;
  }
  const db = admin.database();
  await db.ref(`profiles/${uid}`).update({
    displayName: cleaned,
    updatedAt: Date.now(),
  });
  if (typeof gameId === 'string' && gameId && !gameId.startsWith('demo_')) {
    const gameSnap = await db.ref(`games/${gameId}`).get();
    const game = gameSnap.val();
    if (game?.public?.phase === 'LOBBY' && game?.public?.players?.[uid]) {
      await db.ref(`games/${gameId}/public/players/${uid}/displayName`).set(cleaned);
    }
  }
  res.json({ ok: true, uid, displayName: cleaned });
});

app.post('/api/organiserUpdateDay0', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, day0Prompts, phaseEndsAt, delayToTomorrowMorning } = req.body;
  const uid = req.uid!;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const db = admin.database();
  const orgSnap = await db.ref(`games/${gameId}/organisers/${uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  const gameSnap = await db.ref(`games/${gameId}`).get();
  const game = gameSnap.val() || {};
  if (game.public?.phase !== 'DAY_0') {
    res.status(400).json({ error: 'Day 0 options can only be updated during DAY_0' });
    return;
  }
  const updates: Record<string, any> = {};
  if (Array.isArray(day0Prompts) && day0Prompts.length > 0) {
    updates['config/day0Prompts'] = day0Prompts.slice(0, 6);
  }
  if (delayToTomorrowMorning) {
    const nextMorning = computeNextScheduledTimeMs(
      game.config?.schedule,
      'morning',
      Date.now(),
      8 * 3600_000
    );
    updates['public/phaseEndsAt'] = nextMorning;
    updates['serverMeta/earlyAdvanceAt'] = null;
    updates['serverMeta/jitterScheduledForPhase'] = null;
  } else {
    const nextEndsAt = Number(phaseEndsAt);
    if (!Number.isNaN(nextEndsAt) && nextEndsAt > Date.now() + 60_000) {
      updates['public/phaseEndsAt'] = nextEndsAt;
      updates['serverMeta/earlyAdvanceAt'] = null;
      updates['serverMeta/jitterScheduledForPhase'] = null;
    }
  }
  if (Object.keys(updates).length > 0) {
    await db.ref(`games/${gameId}`).update(updates);
  }
  res.json({ ok: true, phaseEndsAt: updates['public/phaseEndsAt'] ?? game.public?.phaseEndsAt });
});

app.post('/api/organiserSetCoHost', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, targetUid, isCoHost } = req.body;
  const uid = req.uid!;
  if (!gameId || typeof gameId !== 'string' || !targetUid || typeof targetUid !== 'string') {
    res.status(400).json({ error: 'gameId and targetUid are required' });
    return;
  }
  const db = admin.database();
  const orgSnap = await db.ref(`games/${gameId}/organisers/${uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  const hostUidSnap = await db.ref(`games/${gameId}/public/hostUid`).get();
  if (hostUidSnap.val() === targetUid && !isCoHost) {
    res.status(400).json({ error: 'Cannot remove the primary host' });
    return;
  }
  const playerSnap = await db.ref(`games/${gameId}/public/players/${targetUid}`).get();
  if (!playerSnap.exists()) {
    res.status(404).json({ error: 'Player not found in this game' });
    return;
  }
  const updates: Record<string, any> = {
    [`organisers/${targetUid}`]: isCoHost ? true : null,
    [`public/coHostUids/${targetUid}`]: isCoHost ? true : null,
  };
  await db.ref(`games/${gameId}`).update(updates);
  res.json({ ok: true });
});

app.post('/api/organiserResetMissionEntries', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId } = req.body;
  const uid = req.uid!;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const db = admin.database();
  const orgSnap = await db.ref(`games/${gameId}/organisers/${uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  const pubSnap = await db.ref(`games/${gameId}/public`).get();
  const pub = pubSnap.val() || {};
  if (pub.phase !== 'MIDDAY' && pub.phase !== 'MORNING') {
    res.status(400).json({ error: 'Mission entries can only be reset during Morning or Midday' });
    return;
  }
  const day = pub.day || 1;
  const updates: Record<string, any> = {
    [`submissions/day_${day}/mission`]: null,
    'serverMeta/earlyAdvanceAt': null,
    'serverMeta/jitterScheduledForPhase': null,
  };
  if (pub.phase === 'MIDDAY') {
    Object.keys(pub.players || {}).forEach((pUid) => {
      updates[`public/players/${pUid}/hasSubmittedPhase`] = false;
    });
  }
  await db.ref(`games/${gameId}`).update(updates);
  res.json({ ok: true });
});

app.post('/api/organiserSwapMission', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, bucket, allowedMissionBuckets } = req.body;
  const uid = req.uid!;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const db = admin.database();
  const orgSnap = await db.ref(`games/${gameId}/organisers/${uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  const targetBucket =
    bucket === 'PUZZLE' || bucket === 'STRATEGY' || bucket === 'SOCIAL' ? bucket : 'SOCIAL';
  const validBuckets = new Set(['SOCIAL', 'PUZZLE', 'STRATEGY']);
  const cleanAllowed = Array.isArray(allowedMissionBuckets)
    ? allowedMissionBuckets.filter((b: any) => validBuckets.has(b))
    : undefined;
  try {
    const result = await swapTodaysMissionServer(
      db.ref(`games/${gameId}`),
      targetBucket,
      cleanAllowed && cleanAllowed.length > 0 ? cleanAllowed : undefined
    );
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Could not swap mission' });
  }
});

// Today's Two Truths gave a team one of its own members' facts: give them someone else's
app.post('/api/organiserRepickTwoTruths', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId } = req.body;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const db = admin.database();
  const orgSnap = await db.ref(`games/${gameId}/organisers/${req.uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  try {
    const result = await repickOwnTwoTruthsServer(db.ref(`games/${gameId}`));
    if (result.teams.length > 0) {
      const day = (await db.ref(`games/${gameId}/public/day`).get()).val();
      const squads = ((await db.ref(`games/${gameId}/public/currentSquads`).get()).val() || []) as any[];
      const uids = squads
        .filter((s) => result.teams.includes(s?.name))
        .flatMap((s) => (Array.isArray(s.memberUids) ? s.memberUids : []));
      const message = {
        title: 'Mission updated',
        body: `Day ${day}: your Two Truths & a Lie has new statements. Please answer again.`,
        tag: `alibi-mission-${gameId}-${day}`,
        url: `./?game=${encodeURIComponent(gameId)}`,
      };
      await sendToPlayers(db as any, gameId, Object.fromEntries(uids.map((u) => [u, message])), 'phase').catch(
        () => 0
      );
    }
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Could not change the mission' });
  }
});

// A player has read a pop-up notice (stored privately with their secrets)
app.post('/api/dismissNotice', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, noticeId } = req.body;
  if (!gameId || typeof gameId !== 'string' || typeof noticeId !== 'string' || !/^[A-Za-z0-9_]{1,60}$/.test(noticeId)) {
    res.status(400).json({ error: 'Invalid notice' });
    return;
  }
  const db = admin.database();
  const playerSnap = await db.ref(`games/${gameId}/public/players/${req.uid}`).get();
  if (!playerSnap.exists()) {
    res.status(403).json({ error: 'Not a player in this game' });
    return;
  }
  await db.ref(`games/${gameId}/secrets/${req.uid}/notices/${noticeId}/seen`).set(true);
  res.json({ ok: true });
});

app.post('/api/claimInviteToken', requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.uid!;
  const { gameId, token } = req.body;
  const db = admin.database();
  const invRef = db.ref(`games/${gameId}/invites/${token}`);
  const snap = await invRef.get();

  if (!snap.exists()) {
    res.status(404).json({ error: 'Invalid invite token' });
    return;
  }
  const invite = snap.val();
  if (invite.claimedByUid && invite.claimedByUid !== uid) {
    res.status(409).json({ error: 'Seat already claimed on another device' });
    return;
  }

  await invRef.update({ claimedByUid: uid });
  await db.ref(`games/${gameId}/public/players/${uid}`).update({
    uid,
    displayName: invite.seatName,
    status: 'ACTIVE',
    dirtyCash: 100,
    afkMisses: 0,
    busyToday: false,
    hasSubmittedPhase: false,
  });

  if (invite.isOrganiser) {
    await db.ref(`games/${gameId}/organisers/${uid}`).set(true);
  }
  res.json({ uid });
});

app.post('/api/organiserAdvancePhase', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, expectedPhase, expectedDay } = req.body;
  const orgSnap = await admin.database().ref(`games/${gameId}/organisers/${req.uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  // expectedPhase/expectedDay make the click idempotent: a double-tap, or a click that races
  // the scheduler, is ignored instead of skipping an extra phase.
  const result = await advanceGamePhaseServer(gameId, {
    force: true,
    expectedPhase: typeof expectedPhase === 'string' ? expectedPhase : undefined,
    expectedDay: Number.isFinite(expectedDay) ? Number(expectedDay) : undefined,
  });
  if (result.advanced) {
    await admin.database().ref(`games/${gameId}/serverMeta/lastManualAdvanceAt`).set(Date.now());
    announcePhase(gameId);
  }
  res.json({ ok: true, ...result });
});

app.post('/api/organiserRewindPhase', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId } = req.body;
  const orgSnap = await admin.database().ref(`games/${gameId}/organisers/${req.uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  try {
    const result = await rewindGamePhaseServer(gameId);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Cannot move back phase' });
  }
});

// Rules are locked once Day 1 starts.
app.post('/api/organiserSetEvidenceAids', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, on } = req.body;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const db = admin.database();
  const orgSnap = await db.ref(`games/${gameId}/organisers/${req.uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  const phase = (await db.ref(`games/${gameId}/public/phase`).get()).val();
  if (!phase || phase === 'DEBRIEF') {
    res.status(400).json({ error: 'This game has finished' });
    return;
  }
  if (phase !== 'LOBBY' && phase !== 'DAY_0') {
    res.status(403).json({ error: 'Game rules are locked once Day 1 starts.' });
    return;
  }
  await db.ref(`games/${gameId}/config/evidenceAids`).set(Boolean(on));
  res.json({ evidenceAids: Boolean(on) });
});

// Operational options allowed before Day 1 starts (all gameplay rules lock once Day 1 begins).
const LIVE_OPTIONS = new Set([
  'evidenceAids',
  'moleTasks',
  'prizePot',
  'ghostHaunting',
  'comebacks',
  'nightChoice',
  'earlyAutoAdvance',
  'compromisedPenalty',
  'nightKills',
  'slowDanger',
  'resultsAtDawn',
  'highTide',
  'suspicionBoard',
  'missionChoices',
  'simpleMode',
  'temptation',
  'handoff',
  'threePhaseDay',
  'missionStakes',
  'smallTeams',
  'missionSquad',
]);
app.post('/api/organiserSetOption', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, key, on } = req.body;
  if (!gameId || typeof gameId !== 'string' || !LIVE_OPTIONS.has(key)) {
    res.status(400).json({ error: 'Unknown option' });
    return;
  }
  const db = admin.database();
  const orgSnap = await db.ref(`games/${gameId}/organisers/${req.uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  const phase = (await db.ref(`games/${gameId}/public/phase`).get()).val();
  if (!phase || phase === 'DEBRIEF') {
    res.status(400).json({ error: 'This game has finished' });
    return;
  }
  if (phase !== 'LOBBY' && phase !== 'DAY_0') {
    res.status(403).json({ error: 'Game rules are locked once Day 1 starts.' });
    return;
  }
  const optionUpdates: Record<string, any> = { [`config/${key}`]: Boolean(on) };
  if (key === 'slowDanger') {
    // 4–6 players: switch the game's sabotage swing and nightly danger between the two tables
    const count = Object.keys((await db.ref(`games/${gameId}/public/players`).get()).val() || {}).length;
    const row = SMALL_DANGER[count];
    if (!row) {
      res.status(400).json({ error: 'Only for games of 4–6 players' });
      return;
    }
    const [delta, passive] = on ? row.slow : row.classic;
    optionUpdates['config/scaling/sabotageDelta'] = delta;
    optionUpdates['config/scaling/passiveNightDanger'] = passive;
  }
  if (key === 'comebacks') {
    // The catch-up switch now means the Tide, in a running game too
    optionUpdates['config/tide'] = Boolean(on);
  }
  if (key === 'nightKills') {
    // On: night 1 marks (day-1 mercy), later hits take players out. Off: hits only mark,
    // and a second hit is needed. Games with two hits a night keep their own night rules.
    const mode = (await db.ref(`games/${gameId}/config/scaling/nightMode`).get()).val();
    if (mode !== 'STANDARD' && mode !== 'COMPROMISE') {
      res.status(400).json({ error: "This game's night rules can't be changed" });
      return;
    }
    delete optionUpdates['config/nightKills'];
    optionUpdates['config/scaling/nightMode'] = on ? 'STANDARD' : 'COMPROMISE';
  }
  if (key === 'simpleMode') {
    // One switch for all the extras: saves them, switches them off (clue helpers on), and puts
    // them back as they were when switched off again
    const config = (await db.ref(`games/${gameId}/config`).get()).val() || {};
    await db.ref(`games/${gameId}`).update(simpleModeUpdates(config, Boolean(on)));
    res.json({ simpleMode: Boolean(on) });
    return;
  }
  if (key === 'earlyAutoAdvance') {
    // Drop any early finish already lined up, so the phase follows the new setting
    optionUpdates['serverMeta/earlyAdvanceAt'] = null;
    optionUpdates['serverMeta/jitterScheduledForPhase'] = null;
  }
  await db.ref(`games/${gameId}`).update(optionUpdates);
  res.json({ [key]: Boolean(on) });
});

// A mole marks today's secret task as done (honour system; rewarded tonight unless called out)
app.post('/api/moleTaskDone', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId } = req.body;
  const uid = req.uid!;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const db = admin.database();
  const [pubSnap, taskSnap, statusSnap] = await Promise.all([
    db.ref(`games/${gameId}/public`).child('phase').get(),
    db.ref(`games/${gameId}/secrets/${uid}/moleTask`).get(),
    db.ref(`games/${gameId}/public/players/${uid}/status`).get(),
  ]);
  const day = (await db.ref(`games/${gameId}/public/day`).get()).val();
  const task = taskSnap.val();
  if (!TASK_PHASES.has(String(pubSnap.val())) || !task || task.day !== day || task.settled) {
    res.status(400).json({ error: 'No secret task to mark right now.' });
    return;
  }
  if (statusSnap.val() !== 'ACTIVE' && statusSnap.val() !== 'COMPROMISED') {
    res.status(400).json({ error: "You're out of the game." });
    return;
  }
  if (task.status !== 'OPEN') {
    res.json({ status: task.status });
    return;
  }
  await db.ref(`games/${gameId}/secrets/${uid}/moleTask/status`).set('DONE');
  res.json({ status: 'DONE' });
});

// Eliminated players: one anonymous haunting per game, printed in the next morning's news.
app.post('/api/ghostHaunt', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, text } = req.body;
  const uid = req.uid!;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const gameRef = admin.database().ref(`games/${gameId}`);
  const [cfg, phase, status, used] = await Promise.all([
    gameRef.child('config/ghostHaunting').get().then((x) => x.val()),
    gameRef.child('public/phase').get().then((x) => String(x.val() || '')),
    gameRef.child(`public/players/${uid}/status`).get().then((x) => String(x.val() || '')),
    gameRef.child(`secrets/${uid}/hauntUsed`).get().then((x) => Boolean(x.val())),
  ]);
  if (cfg === false) {
    res.status(400).json({ error: 'Hauntings are switched off for this game.' });
    return;
  }
  const check = checkHaunt(phase, status, used, text);
  if (!check.ok) {
    res.status(400).json({ error: check.error });
    return;
  }
  await gameRef.update({
    [`secrets/${uid}/hauntUsed`]: true,
    [`serverMeta/pendingHaunts/${uid}`]: check.text,
  });
  res.json({ ok: true });
});

// Anyone may call out a player they think is doing a secret task. Nobody is told if it hit.
app.post('/api/callOut', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, targetUid } = req.body;
  const uid = req.uid!;
  if (!gameId || typeof gameId !== 'string' || typeof targetUid !== 'string') {
    res.status(400).json({ error: 'gameId and targetUid are required' });
    return;
  }
  const db = admin.database();
  const gameRef = db.ref(`games/${gameId}`);
  const [cfg, phase, day, players, secrets] = await Promise.all([
    gameRef.child('config/moleTasks').get().then((x) => x.val()),
    gameRef.child('public/phase').get().then((x) => String(x.val() || '')),
    gameRef.child('public/day').get().then((x) => Number(x.val() || 0)),
    gameRef.child('public/players').get().then((x) => x.val() || {}),
    gameRef.child('secrets').get().then((x) => x.val() || {}),
  ]);
  if (cfg === false) {
    res.status(400).json({ error: 'Secret tasks are switched off for this game.' });
    return;
  }
  const check = checkCallOut(phase, day, uid, targetUid, players, secrets);
  if (!check.ok) {
    res.status(400).json({ error: check.error });
    return;
  }
  const name = players[targetUid]?.displayName || 'them';
  const updates: Record<string, any> = {
    [`secrets/${uid}/calloutsUsed`]: Number(secrets[uid]?.calloutsUsed || 0) + 1,
    [`secrets/${uid}/calloutDay`]: day,
    [`secrets/${uid}/powerResults`]: [
      ...ledgerList(secrets[uid]?.powerResults),
      { day, summary: `You called out ${name}. You won't be told if it landed.` },
    ],
  };
  if (check.foils) {
    updates[`secrets/${targetUid}/moleTask/status`] = 'FOILED';
    updates[`secrets/${targetUid}/powerResults`] = [
      ...ledgerList(secrets[targetUid]?.powerResults),
      { day, summary: 'Someone called you out today: your secret task is foiled.' },
    ];
  }
  await gameRef.update(updates);
  res.json({ ok: true, left: CALLOUTS_PER_GAME - Number(secrets[uid]?.calloutsUsed || 0) - 1 });
});

// ---- Play again? ----
const rematchDeps = (): StartRematchDeps => ({
  startingCash: (name, handicaps) => getServerStartingCash(name, handicaps),
  makeRoomCode: (gid) => ensureRoomCode(admin.database(), gid),
});

/** Tell the yes-voters their new lobby is ready. */
async function announceRematch(oldGameId: string, newGameId: string | null): Promise<void> {
  if (!newGameId) return;
  const db = admin.database();
  const votes = (await db.ref(`games/${oldGameId}/public/rematch/votes`).get()).val() || {};
  const messages: Record<string, any> = {};
  for (const [uid, yes] of Object.entries(votes)) {
    if (yes !== true) continue;
    messages[uid] = {
      title: 'New game ready',
      body: "You're in the new lobby. Tap to open it.",
      tag: `rematch_${newGameId}`,
      url: `/?game=${encodeURIComponent(newGameId)}`,
    };
  }
  await sendToPlayers(db, oldGameId, messages, 'phase').catch(() => 0);
  await db.ref(`${PUSH_SUBS_PATH}/${oldGameId}`).remove().catch(() => undefined);
}

app.post('/api/rematchVote', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, yes } = req.body;
  const uid = req.uid!;
  if (!gameId || typeof gameId !== 'string' || typeof yes !== 'boolean') {
    res.status(400).json({ error: 'gameId and yes are required' });
    return;
  }
  const gameRef = admin.database().ref(`games/${gameId}`);
  const [rematch, inGame] = await Promise.all([
    gameRef.child('public/rematch').get().then((x) => x.val()),
    gameRef.child(`public/players/${uid}`).get().then((x) => x.exists()),
  ]);
  if (!inGame) {
    res.status(403).json({ error: "You weren't in this game." });
    return;
  }
  if (!rematch || rematch.status !== 'OPEN' || Date.now() >= Number(rematch.closesAt || 0)) {
    res.status(400).json({ error: 'The play-again vote has closed.' });
    return;
  }
  await gameRef.child(`public/rematch/votes/${uid}`).set(yes);
  res.json({ ok: true });
});

// Hall of Fame: the host posts (or renames) the group's Gold score once the game is over.
app.post('/api/hallOfFame', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, teamName, remove } = req.body;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const db = admin.database();
  const gameRef = db.ref(`games/${gameId}`);
  const [isOrg, game] = await Promise.all([
    gameRef.child(`organisers/${req.uid}`).get().then((x) => x.exists()),
    gameRef.get().then((x) => x.val()),
  ]);
  if (!game) {
    res.status(404).json({ error: 'Game not found' });
    return;
  }
  if (!isOrg && game.public?.hostUid !== req.uid) {
    res.status(403).json({ error: 'Host only' });
    return;
  }
  if (game.public?.phase !== 'DEBRIEF') {
    res.status(400).json({ error: 'You can post once the game is over.' });
    return;
  }
  if (remove === true) {
    await db.ref().update({ [`hallOfFame/${gameId}`]: null, [`games/${gameId}/public/hallOfFame`]: null });
    res.json({ removed: true });
    return;
  }
  const name = cleanTeamName(teamName);
  if (!name) {
    res.status(400).json({ error: `Pick a team name of 2–${TEAM_NAME_MAX} characters.` });
    return;
  }
  const entry = buildHallEntry(gameId, game, name);
  await db.ref().update({
    [`hallOfFame/${gameId}`]: entry,
    [`games/${gameId}/public/hallOfFame`]: { teamName: name, goldPerPlayer: entry.goldPerPlayer, totalGold: entry.totalGold },
  });
  res.json(entry);
});

app.post('/api/rematchHost', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, closesInMinutes, nextHostUid, startNow } = req.body;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const db = admin.database();
  const gameRef = db.ref(`games/${gameId}`);
  const [isOrg, pub] = await Promise.all([
    gameRef.child(`organisers/${req.uid}`).get().then((x) => x.exists()),
    gameRef.child('public').get().then((x) => x.val() || {}),
  ]);
  if (!isOrg && pub.hostUid !== req.uid) {
    res.status(403).json({ error: 'Host only' });
    return;
  }
  if (pub.phase !== 'DEBRIEF' || pub.rematch?.status !== 'OPEN') {
    res.status(400).json({ error: 'The play-again vote is not open.' });
    return;
  }
  if (startNow === true) {
    const result = await startRematch(gameId, rematchDeps());
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    await announceRematch(gameId, result.newGameId);
    res.json(result);
    return;
  }
  const updates: Record<string, any> = {};
  if (closesInMinutes !== undefined) {
    const ms = Number(closesInMinutes) * 60_000;
    if (!Number.isFinite(ms) || ms < REMATCH_MIN_MS || ms > REMATCH_MAX_MS) {
      res.status(400).json({ error: 'Pick between 5 minutes and 3 days.' });
      return;
    }
    const closesAt = Date.now() + ms;
    updates['public/rematch/closesAt'] = closesAt;
    await db.ref(`${REMATCH_PENDING_PATH}/${gameId}`).set(closesAt);
  }
  if (nextHostUid !== undefined) {
    if (typeof nextHostUid !== 'string' || !pub.players?.[nextHostUid]) {
      res.status(400).json({ error: 'Pick a player from this game.' });
      return;
    }
    updates['public/rematch/nextHostUid'] = nextHostUid;
  }
  if (Object.keys(updates).length) await gameRef.update(updates);
  res.json({ ok: true });
});

app.post('/api/organiserTogglePause', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId } = req.body;
  const db = admin.database();
  const orgSnap = await db.ref(`games/${gameId}/organisers/${req.uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  const gameRef = db.ref(`games/${gameId}`);
  const snap = await gameRef.get();
  if (!snap.exists()) {
    res.status(404).json({ error: 'Game not found' });
    return;
  }
  const game = snap.val() || {};
  const currentlyPaused = Boolean(game.public?.paused);
  const nextPaused = !currentlyPaused;
  const now = Date.now();
  const updates: Record<string, any> = {
    'public/paused': nextPaused,
    'serverMeta/earlyAdvanceAt': null,
    'serverMeta/jitterScheduledForPhase': null,
  };
  if (nextPaused) {
    updates['serverMeta/pausedAt'] = now;
  } else {
    const pausedAt = Number(game.serverMeta?.pausedAt || 0);
    const prevEndsAt = Number(game.public?.phaseEndsAt || 0);
    const phase = String(game.public?.phase || '');
    // Lobby and Day 0 deadlines are set by hand; elsewhere keep to the daily timetable
    if (prevEndsAt > 0 && phase !== 'LOBBY' && phase !== 'DAY_0') {
      updates['public/phaseEndsAt'] = deadlineAfterResume(phase, prevEndsAt, pausedAt, now);
    } else if (prevEndsAt > 0 && pausedAt > 0) {
      updates['public/phaseEndsAt'] = Math.max(now + 30 * 60_000, prevEndsAt + Math.max(0, now - pausedAt));
    }
    updates['serverMeta/pausedAt'] = null;
    updates['public/readyCheck'] = null;
    updates['public/autoPausedForReady'] = null;
  }
  await gameRef.update(updates);
  // Tell everyone, so nobody thinks the clock is still running (or that it stopped for good)
  const players = Object.keys(game.public?.players || {});
  const message = {
    title: game.public?.title || 'Alibi',
    body: nextPaused
      ? 'The organiser has paused the game. The clock is stopped.'
      : 'The game is back on. Check the app for your deadline.',
    tag: `alibi-pause-${gameId}`,
    url: `./?game=${encodeURIComponent(gameId)}`,
  };
  sendToPlayers(db as any, gameId, Object.fromEntries(players.map((u) => [u, message])), 'phase').catch(
    () => 0
  );
  res.json({ paused: nextPaused });
});

// Live timed "Everyone ready?" check: eligible players can press Ready to alert others with a countdown.
// When all required players confirm before expiresAt, the game automatically unpauses (and resolves Finale if all votes are in).
app.post('/api/readyCheck', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, durationMinutes, scope } = req.body;
  const uid = req.uid!;
  if (!isSafeKey(gameId)) {
    res.status(400).json({ error: 'Invalid gameId' });
    return;
  }
  const db = admin.database();
  const gameRef = db.ref(`games/${gameId}`);
  const snap = await gameRef.get();
  if (!snap.exists()) {
    res.status(404).json({ error: 'Game not found' });
    return;
  }
  const game = snap.val() || {};
  const now = Date.now();
  // Only an organiser may override the configured timer or scope when starting a check
  const isOrg = Boolean(game.organisers?.[uid]);
  const result = startOrConfirmReadyCheck(game.public, game.config, uid, now, {
    overrideMinutes: isOrg && durationMinutes !== undefined ? durationMinutes : undefined,
    overrideScope: isOrg && scope !== undefined ? scope : undefined,
    nightCheckins: game.serverMeta?.nightCheckins ?? null,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  const { status, readyCheck } = result;
  if (status === 'started') {
    await gameRef.update({ 'public/readyCheck': readyCheck });
    const others = readyCheck.requiredUids.filter((u) => u !== uid);
    const title =
      readyCheck.action === 'resolve_finale'
        ? `${game.public?.title || 'Alibi'} — Final Reveal Ready Check`
        : `${game.public?.title || 'Alibi'} — Ready Check`;
    const body =
      readyCheck.action === 'resolve_finale'
        ? `${readyCheck.startedByName} is ready for the Final Reveal! Tap Ready within ${readyCheck.durationMinutes} mins.`
        : `${readyCheck.startedByName} is ready to continue! Tap Ready within ${readyCheck.durationMinutes} mins.`;
    const message = {
      title,
      body,
      tag: `alibi-ready-${gameId}`,
      url: `./?game=${encodeURIComponent(gameId)}`,
    };
    sendToPlayers(db as any, gameId, Object.fromEntries(others.map((u) => [u, message])), 'phase').catch(
      () => 0
    );
    res.json({ status, readyCheck });
    return;
  }

  if (status === 'waiting') {
    await gameRef.update({ [`public/readyCheck/readyUids/${uid}`]: readyCheck.readyUids[uid] });
    res.json({ status, readyCheck });
    return;
  }

  // Everyone required is ready within the timer! Clear the ready check, unpause, and continue.
  const updates: Record<string, any> = {
    'public/readyCheck': null,
    'public/autoPausedForReady': null,
    'public/paused': false,
    'serverMeta/pausedAt': null,
    'serverMeta/earlyAdvanceAt': null,
    'serverMeta/jitterScheduledForPhase': null,
  };
  if (game.public?.paused) {
    const pausedAt = Number(game.serverMeta?.pausedAt || 0);
    const prevEndsAt = Number(game.public?.phaseEndsAt || 0);
    const phase = String(game.public?.phase || '');
    if (prevEndsAt > 0 && phase !== 'LOBBY' && phase !== 'DAY_0') {
      updates['public/phaseEndsAt'] = deadlineAfterResume(phase, prevEndsAt, pausedAt, now);
    } else if (prevEndsAt > 0 && pausedAt > 0) {
      updates['public/phaseEndsAt'] = Math.max(now + 30 * 60_000, prevEndsAt + Math.max(0, now - pausedAt));
    }
  }
  await gameRef.update(updates);

  if (readyCheck.action === 'resolve_finale') {
    await advanceGamePhaseServer(gameId, { force: true });
    await notifyPhaseChange(db as any, gameId).catch(() => 0);
  } else {
    const allPlayers = Object.keys(game.public?.players || {});
    const message = {
      title: game.public?.title || 'Alibi',
      body: 'Everyone is ready — the game is back on!',
      tag: `alibi-ready-${gameId}`,
      url: `./?game=${encodeURIComponent(gameId)}`,
    };
    sendToPlayers(
      db as any,
      gameId,
      Object.fromEntries(allPlayers.map((u) => [u, message])),
      'phase'
    ).catch(() => 0);
  }
  res.json({ status: 'completed', action: readyCheck.action });
});

app.post('/api/cancelReadyCheck', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId } = req.body;
  const uid = req.uid!;
  if (!isSafeKey(gameId)) {
    res.status(400).json({ error: 'Invalid gameId' });
    return;
  }
  const db = admin.database();
  const [orgSnap, starterSnap] = await Promise.all([
    db.ref(`games/${gameId}/organisers/${uid}`).get(),
    db.ref(`games/${gameId}/public/readyCheck/startedByUid`).get(),
  ]);
  if (!orgSnap.exists() && starterSnap.val() !== uid) {
    res.status(403).json({ error: 'Only the organiser or starter can cancel the ready check' });
    return;
  }
  await db.ref(`games/${gameId}/public/readyCheck`).set(null);
  res.json({ cancelled: true });
});

app.post('/api/organiserSetReadyCheckMinutes', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, minutes, scope } = req.body;
  if (!isSafeKey(gameId)) {
    res.status(400).json({ error: 'Invalid gameId' });
    return;
  }
  const db = admin.database();
  const orgSnap = await db.ref(`games/${gameId}/organisers/${req.uid}`).get();
  if (!orgSnap.exists()) {
    res.status(403).json({ error: 'Organiser only' });
    return;
  }
  const updates: Record<string, any> = {};
  if (minutes !== undefined) {
    updates['config/readyCheckMinutes'] = clampReadyCheckMinutes(minutes);
  }
  if (scope !== undefined) {
    updates['config/readyCheckScope'] = normalizeReadyCheckScope(scope);
  }
  if (Object.keys(updates).length > 0) {
    await db.ref(`games/${gameId}`).update(updates);
  }
  res.json({
    ...(minutes !== undefined ? { readyCheckMinutes: updates['config/readyCheckMinutes'] } : {}),
    ...(scope !== undefined ? { readyCheckScope: updates['config/readyCheckScope'] } : {}),
  });
});

// Win-rate table for the Records tab. Handicaps are worked out from the server's stats, so the
// table must show those (not a per-phone copy). Only the players in this game are returned.
app.post('/api/playerStats', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId } = req.body;
  if (!isSafeKey(gameId)) {
    res.status(400).json({ error: 'Invalid gameId' });
    return;
  }
  const db = admin.database();
  const playersSnap = await db.ref(`games/${gameId}/public/players`).get();
  const players = playersSnap.val() || {};
  if (!players[req.uid!]) {
    res.status(403).json({ error: 'Not a player in this game' });
    return;
  }
  const stats = await Promise.all(
    Object.values<any>(players).map(async (p) => {
      const key = statsKey(p?.displayName);
      if (!key) return null;
      const stat = (await db.ref(`groupStats/players/${key}`).get()).val();
      if (!stat) return null;
      const gamesPlayed = Number(stat.gamesPlayed || 0);
      const wins = Number(stat.wins || 0);
      return {
        displayName: String(p.displayName),
        gamesPlayed,
        wins,
        winRate: gamesPlayed > 0 ? Math.round((wins / gamesPlayed) * 100) : 0,
        startingCash: startingCashFor(gamesPlayed, wins),
      };
    })
  );
  res.json({ stats: stats.filter(Boolean) });
});

// ---- Push alerts ----
app.get('/api/push/publicKey', (_req: Request, res: Response) => {
  const key = getVapidPublicKey();
  if (!key) {
    res.status(503).json({ error: 'Push alerts are not ready yet' });
    return;
  }
  res.json({ publicKey: key });
});

app.post('/api/push/subscribe', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, subscription, preset } = req.body;
  if (!isSafeKey(gameId)) {
    res.status(400).json({ error: 'Invalid gameId' });
    return;
  }
  const sub = parseSubscription(subscription, preset);
  if (!sub) {
    res.status(400).json({ error: 'Invalid push subscription' });
    return;
  }
  const db = admin.database();
  const player = await db.ref(`games/${gameId}/public/players/${req.uid}/uid`).get();
  if (!player.exists()) {
    res.status(403).json({ error: 'Not a player in this game' });
    return;
  }
  const mine = db.ref(`${PUSH_SUBS_PATH}/${gameId}/${req.uid}`);
  const existing = (await mine.get()).val() || {};
  // A few devices per player is plenty; drop the oldest beyond that
  const ids = Object.entries<any>(existing)
    .sort((a, b) => (b[1]?.createdAt || 0) - (a[1]?.createdAt || 0))
    .map(([id]) => id)
    .filter((id) => id !== subscriptionId(sub.endpoint));
  const updates: Record<string, any> = { [subscriptionId(sub.endpoint)]: sub };
  ids.slice(4).forEach((id) => (updates[id] = null));
  await mine.update(updates);
  res.json({ ok: true });
});

app.post('/api/push/unsubscribe', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, endpoint } = req.body;
  if (!isSafeKey(gameId) || typeof endpoint !== 'string') {
    res.status(400).json({ error: 'Invalid request' });
    return;
  }
  await admin
    .database()
    .ref(`${PUSH_SUBS_PATH}/${gameId}/${req.uid}/${subscriptionId(endpoint)}`)
    .remove();
  res.json({ ok: true });
});

app.post('/api/setBusyToday', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, busy } = req.body;
  const uid = req.uid!;
  const db = admin.database();
  const [playerSnap, maxSnap] = await Promise.all([
    db.ref(`games/${gameId}/public/players/${uid}`).get(),
    db.ref(`games/${gameId}/config/maxBusyUses`).get(),
  ]);
  if (!playerSnap.exists()) {
    res.status(403).json({ error: 'Not a player in this game' });
    return;
  }
  const player = playerSnap.val();
  const st = player?.status;
  if (st !== 'ACTIVE' && st !== 'COMPROMISED') {
    res.status(400).json({ error: 'Only active players can toggle Busy Today' });
    return;
  }
  const maxUses = typeof maxSnap.val() === 'number' ? maxSnap.val() : 2;
  const used = Number(player?.busyUsesCount || 0);
  const wantBusy = Boolean(busy);
  if (wantBusy && !player?.busyToday) {
    if (used >= maxUses) {
      res.status(400).json({ error: `Busy Today limit reached (${maxUses} uses per game)` });
      return;
    }
    await db.ref(`games/${gameId}/public/players/${uid}`).update({
      busyToday: true,
      busyUsesCount: used + 1,
    });
  } else if (!wantBusy && player?.busyToday) {
    await db.ref(`games/${gameId}/public/players/${uid}`).update({
      busyToday: false,
      busyUsesCount: Math.max(0, used - 1),
    });
  }
  res.json({ busy: wantBusy });
});

app.post('/api/syncSubmissionFlag', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, day, type, avatarUrl } = req.body;
  const uid = req.uid!;
  const allowedTypes = new Set(['intake', 'mission', 'vote', 'night']);
  if (!allowedTypes.has(type)) {
    res.status(400).json({ error: 'Invalid submission type' });
    return;
  }
  const db = admin.database();
  const [subSnap, phaseSnap, daySnap] = await Promise.all([
    db.ref(`games/${gameId}/submissions/day_${Number(day)}/${type}/${uid}`).get(),
    db.ref(`games/${gameId}/public/phase`).get(),
    db.ref(`games/${gameId}/public/day`).get(),
  ]);
  if (!subSnap.exists()) {
    res.status(400).json({ error: 'Submission not found' });
    return;
  }
  const phase = String(phaseSnap.val() || '');
  if (!SUBMISSION_TYPE_FOR_PHASE[phase]?.includes(type) || Number(daySnap.val() || 0) !== Number(day)) {
    res.status(409).json({ error: 'That phase has already moved on' });
    return;
  }
  if (type === 'night') {
    await db.ref(`games/${gameId}/serverMeta/nightCheckins/${uid}`).set(true);
    const [playersSnap, checkinsSnap] = await Promise.all([
      db.ref(`games/${gameId}/public/players`).get(),
      db.ref(`games/${gameId}/serverMeta/nightCheckins`).get(),
    ]);
    if (everyoneCheckedInTonight(playersSnap.val(), checkinsSnap.val())) {
      await db.ref(`games/${gameId}/public/nightAllIn`).set(true);
    }
    res.json({ ok: true });
    return;
  }
  const updates: Record<string, any> = {
    [`public/players/${uid}/hasSubmittedPhase`]: true,
  };
  if (type === 'intake') {
    updates[`public/players/${uid}/day0Completed`] = true;
    if (typeof avatarUrl === 'string' && avatarUrl.startsWith('data:image/') && avatarUrl.length < 250_000) {
      updates[`public/players/${uid}/avatarUrl`] = avatarUrl;
    }
  }
  await db.ref(`games/${gameId}`).update(updates);
  if (type === 'mission') {
    // The handoff: a courier's pass goes to the receiver straight away
    const receiverUid = await passHandoffCardsServer(gameId, uid).catch(() => null);
    if (receiverUid) {
      const message = {
        title: 'Your cards have arrived',
        body: 'Two cards were passed to you. Open the app and choose which one to play.',
        tag: `alibi-handoff-${gameId}-${day}`,
        url: `./?game=${encodeURIComponent(gameId)}`,
      };
      await sendToPlayers(db as any, gameId, { [receiverUid]: message }, 'phase').catch(() => 0);
    }
  }
  res.json({ ok: true });
});

app.post('/api/submitDyingDeclaration', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, text } = req.body;
  const uid = req.uid!;
  const statusSnap = await admin
    .database()
    .ref(`games/${gameId}/public/players/${uid}/status`)
    .get();
  if (statusSnap.val() !== 'ELIMINATED') {
    res.status(400).json({ error: 'Only eliminated players can submit final words' });
    return;
  }
  await admin
    .database()
    .ref(`games/${gameId}/public/players/${uid}/dyingDeclaration`)
    .set(String(text || '').trim().slice(0, 140));
  res.json({ ok: true });
});

app.post('/api/useCounterIntel', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, mode, targetUid } = req.body;
  const uid = req.uid!;
  const db = admin.database();
  const [factionSnap, statusSnap, usedSnap] = await Promise.all([
    db.ref(`games/${gameId}/secrets/${uid}/faction`).get(),
    db.ref(`games/${gameId}/public/players/${uid}/status`).get(),
    db.ref(`games/${gameId}/covert/counterIntelUsed`).get(),
  ]);
  if (factionSnap.val() !== 'HIDDEN') {
    res.status(403).json({ error: 'Hidden faction only' });
    return;
  }
  if (statusSnap.val() !== 'ACTIVE' && statusSnap.val() !== 'COMPROMISED') {
    res.status(403).json({ error: 'Only surviving Hidden operatives can deploy Counter-Intel' });
    return;
  }
  if (usedSnap.val()) {
    res.status(409).json({ error: 'Counter-Intel already used' });
    return;
  }
  if (mode === 'spoof') {
    const targetStatus = targetUid
      ? (await db.ref(`games/${gameId}/public/players/${targetUid}/status`).get()).val()
      : null;
    if (targetStatus !== 'ACTIVE' && targetStatus !== 'COMPROMISED') {
      res.status(400).json({ error: 'Pick a player who is still in the game to spoof' });
      return;
    }
  }
  // Claim the one-time use atomically, so two Hidden players can't both spend it
  const claim = await db
    .ref(`games/${gameId}/covert/counterIntelUsed`)
    .transaction((used) => (used ? undefined : true));
  if (!claim.committed) {
    res.status(409).json({ error: 'Counter-Intel already used' });
    return;
  }
  const updates: Record<string, any> = {};
  if (mode === 'spoof') updates['serverMeta/spoofedUid'] = targetUid;
  else updates['serverMeta/delaySabotageActive'] = true;
  await db.ref(`games/${gameId}`).update(updates);
  res.json({ ok: true });
});

app.post('/api/captainAssignSquads', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, squads } = req.body;
  const pubSnap = await admin.database().ref(`games/${gameId}/public`).get();
  const pub = pubSnap.val();
  if (!pub || pub.captainUid !== req.uid) {
    res.status(403).json({ error: 'Only current Captain can assign squads' });
    return;
  }
  if (pub.phase !== 'MORNING' || pub.activeEventId === 'storm_surge') {
    res.status(400).json({ error: 'Captain can only assign squads during Morning when Storm Surge is not active' });
    return;
  }
  const existing: Array<any> = Array.isArray(pub.currentSquads) ? pub.currentSquads : [];
  if (!Array.isArray(squads) || squads.length !== existing.length) {
    res.status(400).json({ error: 'Invalid squad structure' });
    return;
  }
  // Enforce exact preservation of squadIds, missionIds, and active member set (anti-tamper)
  const expectedMembers = existing
    .flatMap((s) => (Array.isArray(s.memberUids) ? s.memberUids : []))
    .sort();
  const incomingMembers = squads
    .flatMap((s) => (Array.isArray(s.memberUids) ? s.memberUids : []))
    .sort();
  const sameMembers =
    expectedMembers.length === incomingMembers.length &&
    expectedMembers.every((u, idx) => u === incomingMembers[idx]);
  if (!sameMembers) {
    res.status(400).json({ error: 'All active players must remain assigned across squads' });
    return;
  }
  // Every squad must have someone in it (an empty squad would "complete" its mission and cool
  // the Danger Meter for free), as long as there are enough players to go round.
  const incomingSizes = squads.map((s: any) => (Array.isArray(s.memberUids) ? s.memberUids.length : 0));
  if (expectedMembers.length >= squads.length && incomingSizes.some((n: number) => n === 0)) {
    res.status(400).json({ error: 'Every squad needs at least one member' });
    return;
  }
  const sanitized = existing.map((orig, idx) => {
    const memberUids: string[] = squads[idx].memberUids;
    return {
      ...orig,
      memberUids,
      // Keep the squad lead only if they are still in this squad
      leadUid: memberUids.includes(orig.leadUid) ? orig.leadUid : memberUids[0] ?? null,
    };
  });
  await admin.database().ref(`games/${gameId}/public/currentSquads`).set(sanitized);
  res.json({ ok: true });
});

app.post('/api/createSeatTransfer', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId } = req.body;
  const uid = req.uid!;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const db = admin.database();
  const [playerSnap, orgSnap] = await Promise.all([
    db.ref(`games/${gameId}/public/players/${uid}`).get(),
    db.ref(`games/${gameId}/organisers/${uid}`).get(),
  ]);
  if (!playerSnap.exists() && !orgSnap.exists()) {
    res.status(403).json({ error: 'You are not seated in this game' });
    return;
  }
  const token = crypto.randomBytes(12).toString('base64url');
  const now = Date.now();
  const expiresAt = now + 24 * 3600_000;
  await db.ref(`games/${gameId}/serverMeta/seatTransfers/${token}`).set({
    fromUid: uid,
    createdAt: now,
    expiresAt,
    used: false,
  });
  res.json({ token, expiresAt });
});

function buildSeatMigrationUpdates(
  game: any,
  fromUid: string,
  newUid: string,
  playerExtra?: Record<string, any>
): Record<string, any> {
  const updates: Record<string, any> = {};
  const players = game.public?.players || {};

  // 1. Public player record
  if (players[fromUid]) {
    updates[`public/players/${newUid}`] = {
      ...players[fromUid],
      uid: newUid,
      ...(playerExtra || {}),
    };
    updates[`public/players/${fromUid}`] = null;
  }

  // 2. Private secrets
  if (game.secrets?.[fromUid]) {
    updates[`secrets/${newUid}`] = game.secrets[fromUid];
    updates[`secrets/${fromUid}`] = null;
  }

  // 3. Organiser / co-host / hostUid pointers
  if (game.organisers?.[fromUid]) {
    updates[`organisers/${newUid}`] = true;
    updates[`organisers/${fromUid}`] = null;
  }
  if (game.public?.coHostUids?.[fromUid]) {
    updates[`public/coHostUids/${newUid}`] = true;
    updates[`public/coHostUids/${fromUid}`] = null;
  }
  if (game.public?.hostUid === fromUid) {
    updates['public/hostUid'] = newUid;
  }

  // 4. Captain pointers
  if (game.public?.captainUid === fromUid) {
    updates['public/captainUid'] = newUid;
  }
  if (game.public?.lastCaptainUid === fromUid) {
    updates['public/lastCaptainUid'] = newUid;
  }

  // 5. Current squads (including handoff courier/receiver pointers)
  if (Array.isArray(game.public?.currentSquads)) {
    let squadChanged = false;
    const nextSquads = game.public.currentSquads.map((sq: any) => {
      const members = Array.isArray(sq.memberUids)
        ? sq.memberUids.map((u: string) => {
            if (u === fromUid) {
              squadChanged = true;
              return newUid;
            }
            return u;
          })
        : [];
      const leadUid = sq.leadUid === fromUid ? ((squadChanged = true), newUid) : sq.leadUid;
      let handoff = sq.handoff;
      if (handoff && typeof handoff === 'object') {
        const nextCourier = handoff.courierUid === fromUid ? ((squadChanged = true), newUid) : handoff.courierUid;
        const nextReceiver = handoff.receiverUid === fromUid ? ((squadChanged = true), newUid) : handoff.receiverUid;
        handoff = { ...handoff, courierUid: nextCourier, receiverUid: nextReceiver };
      }
      return {
        ...sq,
        memberUids: members,
        ...(leadUid !== undefined ? { leadUid } : {}),
        ...(handoff !== undefined ? { handoff } : {}),
      };
    });
    if (squadChanged) {
      updates['public/currentSquads'] = nextSquads;
    }
  }

  // 6. Invite claims
  if (game.invites && typeof game.invites === 'object') {
    for (const [invKey, inv] of Object.entries<any>(game.invites)) {
      if (inv?.claimedByUid === fromUid) {
        updates[`invites/${invKey}/claimedByUid`] = newUid;
      }
    }
  }

  // 7. Submissions across all days
  if (game.submissions && typeof game.submissions === 'object') {
    for (const [dayKey, buckets] of Object.entries<any>(game.submissions)) {
      if (!buckets || typeof buckets !== 'object') continue;
      for (const [bucketKey, entries] of Object.entries<any>(buckets)) {
        if (entries && typeof entries === 'object' && entries[fromUid] !== undefined) {
          updates[`submissions/${dayKey}/${bucketKey}/${newUid}`] = entries[fromUid];
          updates[`submissions/${dayKey}/${bucketKey}/${fromUid}`] = null;
        }
      }
    }
  }

  // 8. Eliminated collective ballots
  if (game.eliminatedChat?.collectiveBallots?.[fromUid] !== undefined) {
    updates[`eliminatedChat/collectiveBallots/${newUid}`] =
      game.eliminatedChat.collectiveBallots[fromUid];
    updates[`eliminatedChat/collectiveBallots/${fromUid}`] = null;
  }

  // 9. ServerMeta references (spoof, suppress, handoff, nightCheckins, pendingHaunts, PINs, Day 0)
  if (game.serverMeta?.spoofedUid === fromUid) {
    updates['serverMeta/spoofedUid'] = newUid;
  }
  if (game.serverMeta?.suppressedUid === fromUid) {
    updates['serverMeta/suppressedUid'] = newUid;
  }
  if (game.serverMeta?.handoff && typeof game.serverMeta.handoff === 'object') {
    for (const [sqId, ho] of Object.entries<any>(game.serverMeta.handoff)) {
      if (!ho || typeof ho !== 'object') continue;
      if (ho.courierUid === fromUid) updates[`serverMeta/handoff/${sqId}/courierUid`] = newUid;
      if (ho.receiverUid === fromUid) updates[`serverMeta/handoff/${sqId}/receiverUid`] = newUid;
    }
  }
  for (const metaMap of [
    'day0Answers',
    'twoTruths',
    'rolePreferences',
    'playerPins',
    'nightCheckins',
    'pendingHaunts',
  ] as const) {
    if (game.serverMeta?.[metaMap]?.[fromUid] !== undefined) {
      updates[`serverMeta/${metaMap}/${newUid}`] = game.serverMeta[metaMap][fromUid];
      updates[`serverMeta/${metaMap}/${fromUid}`] = null;
    }
  }

  return updates;
}

async function migratePushSubscriptions(
  db: admin.database.Database,
  gameId: string,
  fromUid: string,
  newUid: string
): Promise<void> {
  const fromRef = db.ref(`${PUSH_SUBS_PATH}/${gameId}/${fromUid}`);
  const snap = await fromRef.get();
  if (!snap.exists()) return;
  const subs = snap.val();
  await db.ref(`${PUSH_SUBS_PATH}/${gameId}`).update({
    [newUid]: subs,
    [fromUid]: null,
  });
}

app.post('/api/claimSeatTransfer', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, token } = req.body;
  const newUid = req.uid!;
  if (!gameId || !token || typeof gameId !== 'string' || typeof token !== 'string') {
    res.status(400).json({ error: 'gameId and token are required' });
    return;
  }
  const db = admin.database();
  const gameRef = db.ref(`games/${gameId}`);
  const snap = await gameRef.get();
  if (!snap.exists()) {
    res.status(404).json({ error: 'Game not found' });
    return;
  }
  const game = snap.val();
  const transfer = game.serverMeta?.seatTransfers?.[token];
  if (!transfer) {
    res.status(404).json({ error: 'Invalid or unknown transfer link' });
    return;
  }
  if (transfer.used) {
    res.status(409).json({ error: 'This transfer link has already been used' });
    return;
  }
  if (typeof transfer.expiresAt === 'number' && Date.now() > transfer.expiresAt) {
    res.status(410).json({ error: 'This transfer link has expired — generate a new one' });
    return;
  }

  const fromUid = String(transfer.fromUid || '');
  if (!fromUid) {
    res.status(400).json({ error: 'Malformed transfer token' });
    return;
  }

  // Already on the same browser / UID
  if (fromUid === newUid) {
    await gameRef.update({
      [`serverMeta/seatTransfers/${token}/used`]: true,
      [`serverMeta/seatTransfers/${token}/claimedByUid`]: newUid,
    });
    res.json({ ok: true, uid: newUid, gameId });
    return;
  }

  const players = game.public?.players || {};
  if (players[newUid]) {
    res.status(409).json({
      error: 'This browser is already seated as another player in this game.',
    });
    return;
  }

  const updates: Record<string, any> = {
    [`serverMeta/seatTransfers/${token}/used`]: true,
    [`serverMeta/seatTransfers/${token}/claimedByUid`]: newUid,
    ...buildSeatMigrationUpdates(game, fromUid, newUid),
  };

  await gameRef.update(updates);
  await migratePushSubscriptions(db, gameId, fromUid, newUid).catch(() => undefined);
  res.json({ ok: true, uid: newUid, gameId });
});

app.post('/api/setPlayerPin', requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.uid!;
  const { gameId, pin } = req.body;
  const cleanPin = String(pin || '').trim();
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const check = validateHardenedPinServer(cleanPin);
  if (!check.valid) {
    res.status(400).json({ error: check.reason || 'Choose a stronger 4-digit PIN' });
    return;
  }
  const db = admin.database();
  const playerSnap = await db.ref(`games/${gameId}/public/players/${uid}`).get();
  if (!playerSnap.exists()) {
    res.status(403).json({ error: 'You are not seated in this game' });
    return;
  }
  await db.ref(`games/${gameId}`).update({
    [`serverMeta/playerPins/${uid}`]: hashPinWithSalt(cleanPin),
    [`serverMeta/pinAttempts/${uid}`]: null,
    [`serverMeta/pinResetAllowedUntil/${uid}`]: null,
    [`serverMeta/deviceFingerprints/${uid}`]: getDeviceFingerprint(req),
    [`public/players/${uid}/hasPin`]: true,
  });
  res.json({ ok: true });
});

app.post('/api/dismissDeviceAlert', requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.uid!;
  const { gameId } = req.body;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  await admin
    .database()
    .ref(`games/${gameId}/public/players/${uid}/newDeviceAlert`)
    .remove();
  res.json({ ok: true });
});

app.post('/api/submitGhostPrediction', requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.uid!;
  const { gameId, targetUid } = req.body;
  if (!gameId || !targetUid || typeof gameId !== 'string' || typeof targetUid !== 'string') {
    res.status(400).json({ error: 'gameId and targetUid are required' });
    return;
  }
  const db = admin.database();
  const playerSnap = await db.ref(`games/${gameId}/public/players/${uid}`).get();
  if (!playerSnap.exists() || playerSnap.val()?.status !== 'ELIMINATED') {
    res.status(403).json({ error: 'Only eliminated players can lock a Ghost Detective prediction' });
    return;
  }
  const targetSnap = await db.ref(`games/${gameId}/public/players/${targetUid}`).get();
  if (!targetSnap.exists() || targetUid === uid) {
    res.status(400).json({ error: 'Pick another player in this game' });
    return;
  }
  await db
    .ref(`games/${gameId}/public/players/${uid}/ghostPredictionUid`)
    .set(targetUid);
  res.json({ ok: true });
});

// Self-service browser switch: reclaim an existing seat using Name + 4-digit PIN
// Enforces 4-attempt brute-force lockout (15 mins) & records new-device alert
app.get('/api/lookupGame/:codeOrId', async (req: Request, res: Response) => {
  const clientIp = getClientIp(req);
  const ipLimit = isRateLimited('lookupGame', clientIp);
  if (ipLimit.limited) {
    res.setHeader('Retry-After', String(ipLimit.retryAfterSecs));
    res.status(429).json({
      error: `Too many game code attempts. Wait ${Math.ceil(ipLimit.retryAfterSecs / 60)} min(s) and try again.`,
    });
    return;
  }

  const raw = Array.isArray(req.params.codeOrId)
    ? req.params.codeOrId[0]
    : String(req.params.codeOrId || '');
  const clean = raw.trim().toLowerCase().replace(/\s+/g, '-');
  if (!clean || clean.length > 64) {
    res.status(400).json({ error: 'Enter a 3-word game code or game ID.' });
    return;
  }

  const db = admin.database();
  let gameId = '';
  if (!isSafeKey(clean) || (clean.startsWith('game_') && !isSafeKey(raw.trim()))) {
    recordRateFailure('lookupGame', clientIp, 12, 15 * 60_000, 15 * 60_000);
    res.status(400).json({ error: 'Enter a 3-word game code or game ID.' });
    return;
  }
  if (clean.startsWith('game_')) {
    gameId = raw.trim();
  } else {
    const idxSnap = await db.ref(`roomCodes/${clean}`).get();
    if (idxSnap.exists() && typeof idxSnap.val() === 'string') {
      gameId = idxSnap.val();
    }
  }

  if (!gameId) {
    recordRateFailure('lookupGame', clientIp, 12, 15 * 60_000, 15 * 60_000);
    res.status(404).json({ error: `No game found for code "${clean}". Check the 3 words and try again.` });
    return;
  }

  const gameSnap = await db.ref(`games/${gameId}`).get();
  if (!gameSnap.exists()) {
    recordRateFailure('lookupGame', clientIp, 12, 15 * 60_000, 15 * 60_000);
    res.status(404).json({ error: 'Game not found.' });
    return;
  }
  clearRateFailures('lookupGame', clientIp);
  const game = gameSnap.val() || {};
  const pub = game.public || {};
  const roomCode = await ensureRoomCode(db, gameId, pub.roomCode);
  const pins = game.serverMeta?.playerPins || {};
  const players = Object.values<any>(pub.players || {}).map((p) => ({
    uid: String(p.uid),
    displayName: String(p.displayName || 'Player'),
    hasPin: Boolean(pins[p.uid] || p.hasPin),
    pinResetOpen: isPinResetWindowOpen(game, String(p.uid)),
  }));

  res.json({
    gameId,
    roomCode,
    title: pub.title || 'Alibi',
    phase: pub.phase || 'LOBBY',
    joinCode: pub.joinCode || 'open',
    players,
  });
});

app.post('/api/reclaimSeatByPin', requireAuth, async (req: AuthedRequest, res: Response) => {
  const newUid = req.uid!;
  const clientIp = getClientIp(req);
  const ipLimit = isRateLimited('pinIp', clientIp);
  if (ipLimit.limited) {
    res.setHeader('Retry-After', String(ipLimit.retryAfterSecs));
    res.status(429).json({
      error: `Too many PIN attempts from this network. Try again in ${Math.ceil(ipLimit.retryAfterSecs / 60)} min(s).`,
    });
    return;
  }
  const { gameId, displayName, pin } = req.body;
  const cleanName = String(displayName || '').trim();
  const cleanPin = String(pin || '').trim();
  if (!gameId || typeof gameId !== 'string' || !cleanName || !/^\d{4}$/.test(cleanPin)) {
    res.status(400).json({ error: 'Enter your exact name and 4-digit PIN.' });
    return;
  }

  const db = admin.database();
  const gameRef = db.ref(`games/${gameId}`);
  const snap = await gameRef.get();
  if (!snap.exists()) {
    recordRateFailure('pinIp', clientIp, 12, 15 * 60_000, 15 * 60_000);
    res.status(404).json({ error: 'Game not found' });
    return;
  }
  const game = snap.val() || {};
  const players = game.public?.players || {};
  const normalized = cleanName.toLowerCase();
  const match = Object.values<any>(players).find(
    (p) => String(p.displayName || '').trim().toLowerCase() === normalized
  );
  if (!match) {
    recordRateFailure('pinIp', clientIp, 12, 15 * 60_000, 15 * 60_000);
    res.status(404).json({ error: `No player named "${cleanName}" was found in this game.` });
    return;
  }

  const fromUid = String(match.uid);
  const now = Date.now();
  const attemptState = game.serverMeta?.pinAttempts?.[fromUid] || { count: 0, lockedUntil: 0 };
  if (typeof attemptState.lockedUntil === 'number' && now < attemptState.lockedUntil) {
    const minsLeft = Math.max(1, Math.ceil((attemptState.lockedUntil - now) / 60_000));
    res.status(429).json({
      error: `PIN locked after 4 failed attempts. Try again in ${minsLeft} min(s), or ask the host to unlock your PIN.`,
    });
    return;
  }

  const storedHash = game.serverMeta?.playerPins?.[fromUid];
  let newPinHashToSave: string | null = null;
  if (!storedHash || typeof storedHash !== 'string') {
    // A seat with no PIN must never be claimable by "setting" a PIN here: anyone who can see
    // the player list could otherwise take over that seat and read its secret role. Only an
    // admin-initiated PIN reset opens a short, one-time window for the owner to choose a new PIN.
    if (!isPinResetWindowOpen(game, fromUid, now)) {
      recordRateFailure('pinIp', clientIp, 12, 15 * 60_000, 15 * 60_000);
      res.status(403).json({
        error:
          'This seat has no PIN yet, so it can’t be reclaimed by name. Open a seat-transfer link from your original device, or ask the game admin to reset your PIN.',
      });
      return;
    }
    const pinCheck = validateHardenedPinServer(cleanPin);
    if (!pinCheck.valid) {
      res.status(400).json({ error: pinCheck.reason || 'Choose a stronger 4-digit PIN.' });
      return;
    }
    newPinHashToSave = hashPinWithSalt(cleanPin);
  } else if (!verifySaltedOrLegacyPin(cleanPin, storedHash)) {
    recordRateFailure('pinIp', clientIp, 12, 15 * 60_000, 15 * 60_000);
    const nextCount = Number(attemptState.count || 0) + 1;
    const lockedUntil = nextCount >= 4 ? now + 15 * 60_000 : 0;
    await gameRef.child(`serverMeta/pinAttempts/${fromUid}`).set({
      count: nextCount,
      lockedUntil,
    });
    res.status(lockedUntil ? 429 : 401).json({
      error: lockedUntil
        ? '4 incorrect PIN attempts — seat locked for 15 minutes. Ask the host to unlock it if needed.'
        : `Incorrect 4-digit PIN (${4 - nextCount} attempts remaining).`,
    });
    return;
  }
  clearRateFailures('pinIp', clientIp);

  const currentFp = getDeviceFingerprint(req);
  const prevFp = game.serverMeta?.deviceFingerprints?.[fromUid];
  const isDifferentDevice = Boolean(prevFp && prevFp !== currentFp);

  if (fromUid === newUid) {
    const sameUidUpdates: Record<string, any> = {
      [`serverMeta/pinAttempts/${fromUid}`]: null,
      [`serverMeta/pinResetAllowedUntil/${fromUid}`]: null,
      [`serverMeta/deviceFingerprints/${fromUid}`]: currentFp,
    };
    if (newPinHashToSave) {
      sameUidUpdates[`serverMeta/playerPins/${fromUid}`] = newPinHashToSave;
      sameUidUpdates[`public/players/${fromUid}/hasPin`] = true;
    }
    await gameRef.update(sameUidUpdates);
    res.json({ ok: true, uid: newUid, gameId });
    return;
  }
  if (players[newUid]) {
    res.status(409).json({
      error: 'This browser is already seated as another player in this game.',
    });
    return;
  }

  const updates: Record<string, any> = {
    [`serverMeta/pinAttempts/${fromUid}`]: null,
    [`serverMeta/pinResetAllowedUntil/${fromUid}`]: null,
    [`serverMeta/deviceFingerprints/${newUid}`]: currentFp,
    [`serverMeta/deviceFingerprints/${fromUid}`]: null,
    ...buildSeatMigrationUpdates(game, fromUid, newUid, {
      ...(newPinHashToSave ? { hasPin: true } : {}),
      ...(isDifferentDevice ? { newDeviceAlert: now } : {}),
    }),
  };
  if (newPinHashToSave) {
    updates[`serverMeta/playerPins/${newUid}`] = newPinHashToSave;
  }

  await gameRef.update(updates);
  await migratePushSubscriptions(db, gameId, fromUid, newUid).catch(() => undefined);
  res.json({ ok: true, uid: newUid, gameId });
});

function hashSecret(val: string): Buffer {
  return crypto.createHash('sha256').update(val, 'utf8').digest();
}

function requireAdminPassword(req: Request, res: Response, next: NextFunction): void {
  const configured = (process.env.ADMIN_PASSWORD || '').trim();
  if (!configured) {
    res.status(503).json({
      error: 'ADMIN_PASSWORD is not configured on the Oracle server (.env).',
    });
    return;
  }
  const provided = String(req.headers['x-admin-password'] || '').trim();
  if (!provided) {
    res.status(401).json({ error: 'Admin password required' });
    return;
  }
  const a = hashSecret(configured);
  const b = hashSecret(provided);
  if (!crypto.timingSafeEqual(a, b)) {
    res.status(401).json({ error: 'Invalid admin password' });
    return;
  }
  next();
}

function resolveGameCreatedAt(gameId: string, pub: any): number {
  if (typeof pub?.createdAt === 'number' && pub.createdAt > 0) return pub.createdAt;
  // Parse base36 timestamp embedded in game_{ts}_{rand}
  const match = /^game_([a-z0-9]+)_/i.exec(gameId);
  if (match) {
    const parsed = parseInt(match[1], 36);
    if (!Number.isNaN(parsed) && parsed > 1_600_000_000_000 && parsed < 4_000_000_000_000) {
      return parsed;
    }
  }
  if (typeof pub?.joinClosesAt === 'number') return pub.joinClosesAt - 24 * 3600_000;
  return Date.now();
}

function buildPublicMissionLog(pub: any) {
  const players: Record<string, any> = pub?.players || {};
  const nameOf = (uid: string | null | undefined) =>
    uid ? players[uid]?.displayName || uid : null;
  const daysObj = pub?.history?.days || {};
  return Object.entries<any>(daysObj)
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([dayKey, record]) => {
      const squadResults = Object.values<any>(record?.squadResults || {}).map((sr: any) => ({
        squadId: sr.squadId,
        missionId: sr.missionId,
        outcome: sr.outcome,
        dangerDelta: sr.dangerDelta ?? 0,
        memberNames: Array.isArray(sr.memberUids) ? sr.memberUids.map(nameOf) : [],
      }));
      return {
        day: Number(dayKey),
        activeEventId: record?.activeEventId ?? null,
        dangerMeterAfter: record?.dangerMeterAfter ?? null,
        eliminatedName: nameOf(record?.eliminatedUid),
        compromisedName: nameOf(record?.compromisedUid),
        nightHitNames: Array.isArray(record?.nightHitUids)
          ? record.nightHitUids.map(nameOf)
          : [],
        squads: squadResults,
        gossipCount: Array.isArray(record?.gossipPrinted) ? record.gossipPrinted.length : 0,
      };
    });
}

// Strictly read-only, spoiler-free list of games for the admin panel
app.get('/api/admin/games', requireAdminPassword, async (_req: Request, res: Response) => {
  const db = admin.database();
  const snap = await db.ref('games').get();
  if (!snap.exists()) {
    res.json({ games: [], generatedAt: Date.now() });
    return;
  }
  const now = Date.now();
  const games: any[] = [];

  const entries: Array<[string, any]> = [];
  snap.forEach((child) => {
    entries.push([child.key!, child.val() || {}]);
  });

  for (const [gameId, game] of entries) {
    const pub = game.public || {};
    const cfg = game.config || {};
    const playersObj = pub.players || {};
    const createdAt = resolveGameCreatedAt(gameId, pub);
    const roomCode = await ensureRoomCode(db, gameId, pub.roomCode);

    // Never expose secret roles/factions here — only public player info
    const players = Object.values<any>(playersObj).map((p) => ({
      uid: p.uid,
      displayName: p.displayName || 'Unknown',
      status: p.status || 'ACTIVE',
      eliminatedDay: p.eliminatedDay ?? null,
      revealedFaction: p.revealedFaction ?? null,
      busyToday: Boolean(p.busyToday),
      day0Completed: Boolean(p.day0Completed),
    }));

    const activeCount = players.filter(
      (p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED'
    ).length;

    const currentSquads = Array.isArray(pub.currentSquads)
      ? pub.currentSquads.map((sq: any) => ({
          squadId: sq.squadId,
          missionId: sq.missionId,
          memberNames: Array.isArray(sq.memberUids)
            ? sq.memberUids.map((u: string) => playersObj[u]?.displayName || u)
            : [],
        }))
      : [];

    const organiserUids = Object.keys(game.organisers || {}).filter((k) => Boolean(game.organisers?.[k]));
    const hostUid = pub.hostUid || organiserUids[0] || null;

    games.push({
      gameId,
      roomCode,
      title: pub.title || 'Alibi',
      theme: cfg.theme || 'mafia',
      preset: cfg.preset || 'standard',
      phase: pub.phase || 'LOBBY',
      day: pub.day ?? 0,
      paused: Boolean(pub.paused),
      dangerMeter: pub.dangerMeter ?? 0,
      winner: pub.winner ?? null,
      winReason: pub.winReason ?? null,
      createdAt,
      elapsedMs: Math.max(0, now - createdAt),
      hostUid,
      organiserUids,
      playerCount: players.length,
      activeCount,
      players,
      currentSquads,
      missionLog: buildPublicMissionLog(pub),
    });
  }

  // Active games first (newest first), then finished DEBRIEF games
  games.sort((a, b) => {
    const aDone = a.phase === 'DEBRIEF' ? 1 : 0;
    const bDone = b.phase === 'DEBRIEF' ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    return b.createdAt - a.createdAt;
  });

  res.json({ games, generatedAt: now });
});

// Admin power: remove a duplicate/errant player in LOBBY (deletes seat & recomputes scaling),
// or mark AFK_REMOVED if game is already in progress. Spoiler-free response.
app.post('/api/admin/removePlayer', requireAdminPassword, async (req: Request, res: Response) => {
  const { gameId, targetUid } = req.body;
  if (!gameId || !targetUid || typeof gameId !== 'string' || typeof targetUid !== 'string') {
    res.status(400).json({ error: 'gameId and targetUid are required' });
    return;
  }
  const db = admin.database();
  const gameRef = db.ref(`games/${gameId}`);
  const snap = await gameRef.get();
  if (!snap.exists()) {
    res.status(404).json({ error: 'Game not found' });
    return;
  }
  const game = snap.val() || {};
  const pub = game.public || {};
  const players = pub.players || {};
  if (!players[targetUid]) {
    res.status(404).json({ error: 'Player not found in this game' });
    return;
  }

  if (pub.phase === 'LOBBY') {
    const remainingKeys = Object.keys(players).filter((k) => k !== targetUid);
    if (remainingKeys.length === 0) {
      res.status(400).json({ error: 'Cannot remove the last remaining player in the lobby' });
      return;
    }
    const updates: Record<string, any> = {
      [`public/players/${targetUid}`]: null,
      [`organisers/${targetUid}`]: null,
      [`secrets/${targetUid}`]: null,
      'config/scaling': computeServerScaling(Math.max(4, remainingKeys.length)),
      'public/flipUnlocked': remainingKeys.length === 6,
    };
    if (pub.hostUid === targetUid) {
      const nextOrg = Object.keys(game.organisers || {}).find((k) => k !== targetUid) || remainingKeys[0];
      updates['public/hostUid'] = nextOrg;
      updates[`organisers/${nextOrg}`] = true;
    }
    await gameRef.update(updates);
    res.json({ ok: true, mode: 'deleted', remainingCount: remainingKeys.length });
    return;
  }

  // Ongoing game: safely mark AFK_REMOVED without corrupting history/records
  await gameRef.update({
    [`public/players/${targetUid}/status`]: 'AFK_REMOVED',
  });
  res.json({ ok: true, mode: 'afk_removed' });
});

// Admin power: designate the true Host / Organiser (fixes misassigned host or organiser access)
app.post('/api/admin/setHost', requireAdminPassword, async (req: Request, res: Response) => {
  const { gameId, hostUid } = req.body;
  if (!gameId || !hostUid || typeof gameId !== 'string' || typeof hostUid !== 'string') {
    res.status(400).json({ error: 'gameId and hostUid are required' });
    return;
  }
  const db = admin.database();
  const gameRef = db.ref(`games/${gameId}`);
  const playerSnap = await gameRef.child(`public/players/${hostUid}`).get();
  if (!playerSnap.exists()) {
    res.status(404).json({ error: 'Player not found in this game' });
    return;
  }
  await gameRef.update({
    'public/hostUid': hostUid,
    organisers: { [hostUid]: true },
  });
  res.json({ ok: true, hostUid });
});

// Admin power: generate a one-time transfer link for ANY player so they can reconnect on a new browser
app.post(
  '/api/admin/createTransferForPlayer',
  requireAdminPassword,
  async (req: Request, res: Response) => {
    const { gameId, targetUid } = req.body;
    if (!gameId || !targetUid || typeof gameId !== 'string' || typeof targetUid !== 'string') {
      res.status(400).json({ error: 'gameId and targetUid are required' });
      return;
    }
    const db = admin.database();
    const playerSnap = await db.ref(`games/${gameId}/public/players/${targetUid}`).get();
    if (!playerSnap.exists()) {
      res.status(404).json({ error: 'Player not found in this game' });
      return;
    }
    const token = crypto.randomBytes(12).toString('base64url');
    const now = Date.now();
    const expiresAt = now + 24 * 3600_000;
    await db.ref(`games/${gameId}/serverMeta/seatTransfers/${token}`).set({
      fromUid: targetUid,
      createdAt: now,
      expiresAt,
      used: false,
    });
    res.json({ token, expiresAt });
  }
);

// Admin power: close an active game (moves to DEBRIEF while keeping exportable logs)
// or permanently delete a test/abandoned game when deleteGame: true
app.post('/api/admin/closeGame', requireAdminPassword, async (req: Request, res: Response) => {
  const { gameId, deleteGame } = req.body;
  if (!gameId || typeof gameId !== 'string') {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const db = admin.database();
  const gameRef = db.ref(`games/${gameId}`);
  const snap = await gameRef.get();
  if (!snap.exists()) {
    res.status(404).json({ error: 'Game not found' });
    return;
  }

  await db.ref(`${ACTIVE_GAMES_PATH}/${gameId}`).remove();
  await db.ref(`${REMATCH_PENDING_PATH}/${gameId}`).remove();
  await db.ref(`${PUSH_SUBS_PATH}/${gameId}`).remove();
  if (deleteGame) {
    await gameRef.remove();
    res.json({ ok: true, mode: 'deleted', gameId });
    return;
  }

  await gameRef.update({
    'public/phase': 'DEBRIEF',
    'public/paused': true,
    'public/winReason': 'Closed by Admin',
  });
  res.json({ ok: true, mode: 'closed', gameId });
});

// Admin power: unlock a brute-force locked PIN or reset it so the player can set a new one
app.post('/api/admin/unlockPin', requireAdminPassword, async (req: Request, res: Response) => {
  const { gameId, targetUid, resetPin } = req.body;
  if (!gameId || !targetUid || typeof gameId !== 'string' || typeof targetUid !== 'string') {
    res.status(400).json({ error: 'gameId and targetUid are required' });
    return;
  }
  const db = admin.database();
  const updates: Record<string, any> = {
    [`serverMeta/pinAttempts/${targetUid}`]: null,
  };
  if (resetPin) {
    updates[`serverMeta/playerPins/${targetUid}`] = null;
    updates[`serverMeta/pinResetAllowedUntil/${targetUid}`] = Date.now() + PIN_RESET_WINDOW_MS;
    updates[`public/players/${targetUid}/hasPin`] = false;
  }
  await db.ref(`games/${gameId}`).update(updates);
  res.json({ ok: true, resetPin: Boolean(resetPin) });
});

app.post('/api/organiserResetPlayerPin', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { gameId, targetUid } = req.body;
  if (!gameId || !targetUid || typeof gameId !== 'string' || typeof targetUid !== 'string') {
    res.status(400).json({ error: 'gameId and targetUid are required' });
    return;
  }
  const db = admin.database();
  const snap = await db.ref(`games/${gameId}/public`).get();
  if (!snap.exists()) {
    res.status(404).json({ error: 'Game not found' });
    return;
  }
  const pub = snap.val() || {};
  const caller = req.uid!;
  const isHostOrOrg = Boolean(
    pub.organiserUid === caller ||
      pub.coHostUids?.[caller] ||
      pub.players?.[caller]?.isOrganiser
  );
  if (!isHostOrOrg) {
    res.status(403).json({ error: 'Organiser or co-host only' });
    return;
  }
  await db.ref(`games/${gameId}`).update({
    [`serverMeta/pinAttempts/${targetUid}`]: null,
    [`serverMeta/playerPins/${targetUid}`]: null,
    [`serverMeta/pinResetAllowedUntil/${targetUid}`]: Date.now() + PIN_RESET_WINDOW_MS,
    [`public/players/${targetUid}/hasPin`]: false,
  });
  res.json({ ok: true });
});

// Strictly read-only export for Gemini analysis.
// Public summary is readable; hidden roles/sabotages/night targets are Base64-sealed
// in `geminiSealedAnalysis` so the host isn't spoiled when downloading/copying.
app.get('/api/admin/export/:gameId', requireAdminPassword, async (req: Request, res: Response) => {
  const rawGameId = req.params.gameId;
  const gameId = Array.isArray(rawGameId) ? rawGameId[0] : String(rawGameId || '').trim();
  if (!gameId) {
    res.status(400).json({ error: 'gameId is required' });
    return;
  }
  const snap = await admin.database().ref(`games/${gameId}`).get();
  if (!snap.exists()) {
    res.status(404).json({ error: 'Game not found' });
    return;
  }
  const game = snap.val() || {};
  const pub = game.public || {};
  const cfg = game.config || {};
  const playersObj = pub.players || {};
  const createdAt = resolveGameCreatedAt(gameId, pub);

  const sealedPayload = {
    note: 'Sealed hidden-state telemetry for Gemini balance & gameplay analysis. Do not display hidden roles to the host during an active game.',
    secrets: game.secrets || {},
    submissions: game.submissions || {},
    covertMeta: {
      counterIntelUsed: Boolean(game.covert?.counterIntelUsed),
      messageCount: Object.keys(game.covert?.messages || {}).length,
    },
    eliminatedChatMeta: {
      messageCount: Object.keys(game.eliminatedChat?.messages || {}).length,
      collectiveBallots: game.eliminatedChat?.collectiveBallots || {},
    },
    serverMeta: {
      spoofedUid: game.serverMeta?.spoofedUid ?? null,
      delaySabotageActive: Boolean(game.serverMeta?.delaySabotageActive),
      rolePreferences: game.serverMeta?.rolePreferences || {},
    },
    debrief: game.debrief || null,
  };

  const geminiSealedAnalysis = Buffer.from(JSON.stringify(sealedPayload), 'utf8').toString(
    'base64'
  );

  res.json({
    schemaVersion: '1.0',
    exportedAt: new Date().toISOString(),
    spoilerFreeForHost: true,
    instructionsForGemini:
      'Analyze game balance, pacing, mission outcomes, and player engagement. The base64 field `geminiSealedAnalysis` contains hidden roles, factions, sabotage actions, and night targets—decode it internally for analysis, and NEVER reveal active game traitor/hidden identities to the user.',
    publicSummary: {
      gameId,
      title: pub.title || 'Alibi',
      theme: cfg.theme || 'mafia',
      preset: cfg.preset || 'standard',
      phase: pub.phase || 'LOBBY',
      day: pub.day ?? 0,
      createdAt: new Date(createdAt).toISOString(),
      elapsedMinutes: Math.round(Math.max(0, Date.now() - createdAt) / 60_000),
      dangerMeter: pub.dangerMeter ?? 0,
      winner: pub.winner ?? null,
      winReason: pub.winReason ?? null,
      config: {
        progressiveUnlocks: cfg.progressiveUnlocks,
        specialistsEnabled: cfg.specialistsEnabled,
        wildcardsEnabled: cfg.wildcardsEnabled,
        signatureMechanicEnabled: cfg.signatureMechanicEnabled,
        firePitFinale: cfg.firePitFinale,
        blindEliminations: cfg.blindEliminations,
        gossipEnabled: cfg.gossipEnabled,
        dyingDeclarationsEnabled: cfg.dyingDeclarationsEnabled,
        winRateHandicapsEnabled: cfg.winRateHandicapsEnabled,
        scaling: cfg.scaling,
      },
      players: Object.values<any>(playersObj).map((p) => ({
        uid: p.uid,
        displayName: p.displayName,
        status: p.status,
        eliminatedDay: p.eliminatedDay ?? null,
        revealedFaction: p.revealedFaction ?? null,
        busyToday: Boolean(p.busyToday),
        afkMisses: p.afkMisses ?? 0,
        dirtyCash: p.dirtyCash ?? 0,
      })),
      currentSquads: pub.currentSquads || [],
      missionLog: buildPublicMissionLog(pub),
      recentMissionIds: pub.recentMissionIds || [],
    },
    geminiSealedAnalysis,
  });
});

/** Gives a phase one extra half hour when too few players have acted by the deadline. */
async function maybeExtendForStragglers(
  db: admin.database.Database,
  gameId: string,
  view: NonNullable<Awaited<ReturnType<typeof readTickView>>>,
  now: number
): Promise<boolean> {
  if (!GRACE_PHASES.has(String(view.phase))) return false;
  const field = async (p: string) => (await db.ref(`games/${gameId}/${p}`).get()).val();
  const [enabled, graceFor, checkins, title] = await Promise.all([
    field('config/graceExtension'),
    field('public/graceFor'),
    view.phase === 'NIGHT' ? field('serverMeta/nightCheckins') : Promise.resolve(null),
    field('public/title'),
  ]);
  if (enabled === false) return false;
  const players = view.players ?? (await loadPlayers(db, gameId));
  const ext = graceExtension(view.phase, view.day, players, checkins, graceFor, now);
  if (!ext) return false;
  await db.ref(`games/${gameId}`).update({
    'public/phaseEndsAt': ext.extendTo,
    'public/graceFor': ext.marker,
    'serverMeta/earlyAdvanceAt': null,
  });
  const url = `./?game=${encodeURIComponent(gameId)}`;
  const messages: Record<string, any> = {};
  ext.waitingUids.forEach((uid) => {
    messages[uid] = {
      title: title || 'Alibi',
      body: 'Extra 30 minutes: not enough moves are in yet. Lock yours in now.',
      tag: `alibi-grace-${ext.marker}`,
      url,
    };
  });
  await sendToPlayers(db as any, gameId, messages, 'nudge').catch(() => 0);
  return true;
}

let phaseTickRunning = false;

async function runPhaseTick(): Promise<void> {
  // A slow tick must not overlap the next one, or both could advance the same game.
  if (phaseTickRunning) return;
  phaseTickRunning = true;
  try {
    await runPhaseTickOnce();
  } finally {
    phaseTickRunning = false;
  }
}

async function runPhaseTickOnce(): Promise<void> {
  const db = admin.database();
  const indexSnap = await db.ref(ACTIVE_GAMES_PATH).get();
  const gameIds = Object.keys(indexSnap.val() || {});
  const now = Date.now();

  const results = await Promise.allSettled(
    gameIds.map(async (gameId) => {
      const view = await readTickView(db, gameId);
      if (view && (view.paused || view.phase === 'FINALE')) {
        const expSnap = await db.ref(`games/${gameId}/public/readyCheck/expiresAt`).get();
        if (expSnap.exists() && Number(expSnap.val() || 0) <= now) {
          await db.ref(`games/${gameId}/public/readyCheck`).set(null);
        }
      }
      let action = decideTick(view, now, computeEarlyAdvanceJitterMs());
      if (action.kind === 'needPlayers' && view) {
        view.players = await loadPlayers(db, gameId);
        action = decideTick(view, now, computeEarlyAdvanceJitterMs());
      }
      switch (action.kind) {
        case 'drop':
          await db.ref(`${ACTIVE_GAMES_PATH}/${gameId}`).remove();
          return;
        case 'scheduleEarly':
          await db.ref(`games/${gameId}`).update({
            'serverMeta/earlyAdvanceAt': action.at,
            'serverMeta/jitterScheduledForPhase': action.marker,
          });
          return;
        case 'advance': {
          if (await maybeExtendForStragglers(db, gameId, view!, now)) return;
          await advanceFromTick(gameId, { phase: view!.phase, day: view!.day });
          return;
        }
        default:
          if (view) await maybeSendNudges(db, gameId, view, now);
          return;
      }
    })
  );
  // allSettled: one failing game must not hide errors from (or abort reporting on) the others
  results.forEach((r) => {
    if (r.status === 'rejected') console.error('Phase tick error:', r.reason);
  });

  // Play-again votes whose answer window has closed
  try {
    const pending = (await db.ref(REMATCH_PENDING_PATH).get()).val() || {};
    const due = Object.entries<any>(pending).filter(([, at]) => Number(at) <= now);
    if (due.length) {
      await startDueRematches(rematchDeps());
      for (const [oldId] of due) {
        const newId = (await db.ref(`games/${oldId}/public/rematch/newGameId`).get()).val();
        await announceRematch(oldId, newId);
      }
    }
  } catch (err) {
    console.error('Play-again tick error:', err);
  }
}

async function advanceFromTick(gameId: string, pub: any): Promise<void> {
  // Pass the phase this tick observed so a game that has already moved on (organiser click,
  // another worker) is not advanced a second time.
  const result = await advanceGamePhaseServer(gameId, {
    expectedPhase: pub.phase,
    expectedDay: Number(pub.day || 0),
  });
  if (result.advanced) announcePhase(gameId);
}

/** Push the new phase to players' phones. Never blocks or fails the phase change itself. */
function announcePhase(gameId: string): void {
  notifyPhaseChange(admin.database(), gameId).catch((err) =>
    console.warn(`Phase alert for ${gameId} failed:`, err?.message || err)
  );
}

// Run authoritative phase tick every 60 seconds in-process
setInterval(() => {
  runPhaseTick().catch((err) => console.error('Phase tick error:', err));
}, 60 * 1000);

// Final error handler: anything thrown by a route ends here instead of crashing the process.
app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
  const status = Number(err?.status || err?.statusCode) || 500;
  if (status >= 500) console.error(`Unhandled error on ${req.method} ${req.path}:`, err);
  if (res.headersSent) return;
  res.status(status).json({ error: status >= 500 ? 'Internal server error' : err?.message || 'Bad request' });
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});

const port = Number(process.env.PORT || 8788);
app.listen(port, '0.0.0.0', () => {
  console.log(`Alibi API listening on :${port}`);
  // Web Push needs a contact address or site URL ("subject"); Apple rejects localhost ones.
  const pushSubject =
    process.env.VAPID_SUBJECT?.trim() ||
    (/^https:\/\//.test(allowedOrigin) ? allowedOrigin : 'mailto:alibi-admin@example.com');
  initPush(admin.database(), pushSubject)
    .then(() => console.log('Push alerts ready'))
    .catch((err) => console.error('Push alerts disabled:', err?.message || err));
  // Backfill 3-word room codes for any already-active games
  admin
    .database()
    .ref('games')
    .get()
    .then(async (snap) => {
      if (!snap.exists()) return;
      const jobs: Promise<unknown>[] = [];
      const activeIndex: Record<string, true | null> = {};
      snap.forEach((child) => {
        const g = child.val();
        if (g?.public?.phase && g.public.phase !== 'DEBRIEF') {
          jobs.push(ensureRoomCode(admin.database(), child.key!, g.public.roomCode));
          // One-off backfill of the scheduler's index for games created before it existed
          activeIndex[child.key!] = true;
        }
      });
      if (Object.keys(activeIndex).length > 0) {
        jobs.push(admin.database().ref(ACTIVE_GAMES_PATH).update(activeIndex));
      }
      await Promise.all(jobs);
    })
    .catch(() => undefined);
});
