// Shared HTTP setup: the Express app, CORS, auth, rate limits, PIN and room-code helpers.
import express, { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import cors from 'cors';
import * as admin from 'firebase-admin';
import { setEngineDatabase } from '../engine';

export const allowedOrigin = (process.env.ALLOWED_ORIGIN || '*').trim().replace(/\/+$/, '');
admin.initializeApp({
  databaseURL: process.env.FIREBASE_DATABASE_URL,
});
setEngineDatabase(() => admin.database());

export const app = express();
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
export type AnyHandler = (req: any, res: any, next: any) => unknown;
export function wrapAsync(fn: AnyHandler): AnyHandler {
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
export const SAFE_KEY_RE = /^[A-Za-z0-9_-]{1,128}$/;
export const PATH_KEY_FIELDS = ['gameId', 'targetUid', 'hostUid', 'token'] as const;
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
export const rateLimitStore = new Map<string, { failures: number[]; lockedUntil: number }>();

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function isRateLimited(bucket: string, key: string, windowMs = 15 * 60_000): { limited: boolean; retryAfterSecs: number } {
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

export function recordRateFailure(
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

export function clearRateFailures(bucket: string, key: string): void {
  rateLimitStore.delete(`${bucket}:${key}`);
}

export interface AuthedRequest extends Request {
  uid?: string;
}

export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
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

export async function getServerStartingCash(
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

export function statsKey(displayName: unknown): string {
  return String(displayName || '')
    .trim()
    .toLowerCase()
    .replace(/[.#$\[\]\/]/g, '_');
}

export function startingCashFor(games: number, wins: number): number {
  if (games < 2) return 100;
  const rate = Math.round((wins / games) * 100);
  if (rate >= 60) return 50;
  if (rate <= 35) return 150;
  return 100;
}

export const ROOM_CODE_WORDS = [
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

export function generateThreeWordCode(): string {
  const pick = () => ROOM_CODE_WORDS[Math.floor(Math.random() * ROOM_CODE_WORDS.length)];
  return `${pick()}-${pick()}-${pick()}`;
}

export async function ensureRoomCode(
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

export const TRIVIAL_PINS = new Set([
  '0123', '1234', '2345', '3456', '4567', '5678', '6789',
  '9876', '8765', '7654', '6543', '5432', '4321', '3210',
  '2580', '0852', '1470', '0741', '3690', '0963', '1590',
  '0951', '3570', '0753', '1230', '4560', '7890',
]);

export function validateHardenedPinServer(pin: string): { valid: boolean; reason?: string } {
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

export function hashPinWithSalt(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.createHash('sha256').update(`${salt}:${pin}`, 'utf8').digest('hex');
  return `${salt}:${hash}`;
}

export function verifySaltedOrLegacyPin(pin: string, stored: string): boolean {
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

export const PIN_RESET_WINDOW_MS = 30 * 60_000;

export function isPinResetWindowOpen(game: any, uid: string, now: number = Date.now()): boolean {
  const until = Number(game?.serverMeta?.pinResetAllowedUntil?.[uid] || 0);
  return until > now;
}

export function getDeviceFingerprint(req: Request): string {
  const ua = String(req.headers['user-agent'] || 'unknown');
  const lang = String(req.headers['accept-language'] || '');
  return crypto.createHash('sha256').update(`${ua}|${lang}`, 'utf8').digest('hex').slice(0, 24);
}
