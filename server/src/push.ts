import { expectedActors } from './tick.ts';
// Web Push alerts. Phase alerts used to be shown by the open page only, so nobody got them once
// the app was closed or the phone was locked. The server now sends them itself.
//
// Every message is role-blind: everyone still in the game gets the same text for the same
// phase, so a lock screen never hints at who is Hidden.
import crypto from 'crypto';
import webpush from 'web-push';

export const PUSH_SUBS_PATH = 'pushSubscriptions';
const VAPID_PATH = 'serverConfig/vapid';

type Preset = 'all_key' | 'deadlines_only';

export interface StoredSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  preset: Preset;
  createdAt: number;
}

interface RefLike {
  get(): Promise<{ exists(): boolean; val(): any }>;
  set(v: any): Promise<any>;
  remove(): Promise<any>;
  update?(v: any): Promise<any>;
}
interface DbLike {
  ref(path: string): RefLike;
}

export interface PushMessage {
  title: string;
  body: string;
  tag: string;
  url: string;
}

type Sender = (sub: StoredSubscription, payload: string) => Promise<unknown>;

let sender: Sender | null = null;
let publicKey: string | null = null;

/** Tests swap in a fake sender. */
export function setPushSender(fn: Sender | null): void {
  sender = fn;
}

export function getVapidPublicKey(): string | null {
  return publicKey;
}

/**
 * Loads VAPID keys from the environment, else from the database, else makes a pair and saves
 * it, so push works with no extra setup and keeps working across restarts.
 */
export async function initPush(db: DbLike, subject: string): Promise<void> {
  let pub = process.env.VAPID_PUBLIC_KEY?.trim();
  let priv = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!pub || !priv) {
    const stored = (await db.ref(VAPID_PATH).get()).val();
    if (stored?.publicKey && stored?.privateKey) {
      pub = stored.publicKey;
      priv = stored.privateKey;
    } else {
      const keys = webpush.generateVAPIDKeys();
      pub = keys.publicKey;
      priv = keys.privateKey;
      await db.ref(VAPID_PATH).set({ publicKey: pub, privateKey: priv, createdAt: Date.now() });
    }
  }
  webpush.setVapidDetails(subject, pub!, priv!);
  publicKey = pub!;
  sender = (sub, payload) =>
    webpush.sendNotification(
      { endpoint: sub.endpoint, keys: sub.keys },
      payload,
      // Alerts are about the current phase: drop them if the phone stays offline for hours
      { TTL: 4 * 3600, urgency: 'high' }
    );
}

export function subscriptionId(endpoint: string): string {
  return crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 32);
}

/** Checks a PushSubscription JSON from the browser; returns null if it is unusable. */
export function parseSubscription(raw: any, preset: unknown): StoredSubscription | null {
  const endpoint = raw?.endpoint;
  const p256dh = raw?.keys?.p256dh;
  const auth = raw?.keys?.auth;
  if (typeof endpoint !== 'string' || !/^https:\/\//.test(endpoint) || endpoint.length > 1000) {
    return null;
  }
  if (typeof p256dh !== 'string' || typeof auth !== 'string') return null;
  if (p256dh.length > 200 || auth.length > 100) return null;
  return {
    endpoint,
    keys: { p256dh, auth },
    preset: preset === 'deadlines_only' ? 'deadlines_only' : 'all_key',
    createdAt: Date.now(),
  };
}

const MORNING_LABEL: Record<string, string> = {
  mafia: 'The Morning Paper',
  pirates: "The Captain's Log",
  traitors: 'Breakfast',
};

const isAlive = (p: any) => p?.status === 'ACTIVE' || p?.status === 'COMPROMISED';

/** The alert for a player when the game enters a new phase, or null for no alert. */
export function phaseMessage(
  gameId: string,
  pub: any,
  config: any,
  player: any
): PushMessage | null {
  if (!player) return null;
  const title = pub?.title || 'Alibi';
  const url = `./?game=${encodeURIComponent(gameId)}`;
  const day = Number(pub?.day || 0);
  const tag = `alibi-phase-${day}-${pub?.phase}`;
  const alive = isAlive(player);
  const make = (body: string): PushMessage => ({ title, body, tag, url });

  const morningLabel = MORNING_LABEL[config?.theme] || 'The morning briefing';

  switch (pub?.phase) {
    case 'DAY_0':
      return make('The game has started: fill in your Day 0 dossier.');
    case 'MORNING':
      return make(`${morningLabel} is out. See what happened overnight.`);
    case 'MIDDAY':
      if (day > 1) {
        return make(
          alive
            ? `${morningLabel} is out — see what happened overnight and lock in today's mission.`
            : `${morningLabel} is out. See what happened overnight.`
        );
      }
      return alive
        ? make("Day 1 has begun — lock in today's mission.")
        : make('Day 1 has begun.');
    case 'EVENING': {
      const runoff = Array.isArray(pub?.redAlertRunoffUids) && pub.redAlertRunoffUids.length > 1;
      if (runoff) {
        return alive
          ? make('Red Alert runoff is open (1 hour) — cast your tie-breaker ballot.')
          : make('Red Alert runoff vote is underway.');
      }
      if (Array.isArray(pub?.eveningRunoffUids) && pub.eveningRunoffUids.length > 1) {
        return alive ? make('Revote (1 hour): the first vote didn’t settle it. Vote again.') : null;
      }
      if (pub?.redAlert) {
        return alive
          ? make('Red Alert vote is open — no abstentions. Cast your ballot.')
          : make('Red Alert vote is open.');
      }
      return alive ? make('Voting is open. Cast your ballot.') : null;
    }
    case 'REVEAL':
      return make('Ballots are sealed. Watch the reveal.');
    case 'NIGHT':
      return make(
        alive
          ? 'Ballots are sealed — watch the reveal and complete your 2-min night check-in.'
          : 'Ballots are sealed. Watch the reveal.'
      );
    case 'FINALE':
      if (pub?.finaleRunoff) return alive ? make('Final revote (1 hour): the last places tied. Vote again.') : null;
      return make('The final vote is open.');
    case 'DEBRIEF':
      return make('Game over. See who was who.');
    default:
      return null;
  }
}

const NUDGE_PHASES = new Set(['MIDDAY', 'EVENING', 'NIGHT', 'FINALE']);

/** A reminder for a player who hasn't acted yet, or null. */
export function deadlineNudge(
  gameId: string,
  pub: any,
  player: any,
  now: number
): PushMessage | null {
  if (!player || !isAlive(player) || pub?.paused) return null;
  const msLeft = Number(pub?.phaseEndsAt || 0) - now;
  if (!(msLeft > 0)) return null;
  const title = pub?.title || 'Alibi';
  const url = `./?game=${encodeURIComponent(gameId)}`;
  const mins = Math.max(1, Math.round(msLeft / 60_000));
  if (pub?.phase === 'DAY_0') {
    if (player.day0Completed || msLeft > 2 * 3600_000) return null;
    return { title, body: 'Day 0 closes soon. Finish your dossier.', tag: 'alibi-nudge-DAY0', url };
  }
  if (!NUDGE_PHASES.has(pub?.phase) || msLeft > 60 * 60_000) return null;
  if (player.hasSubmittedPhase || player.busyToday || (player.silenced && pub.phase === 'EVENING')) return null;
  return {
    title,
    body: `About ${mins} min left to lock in your move.`,
    tag: `alibi-nudge-${pub?.day}-${pub?.phase}`,
    url,
  };
}

/** Is it time to send deadline reminders for this phase? */
export function nudgeWindowOpen(pub: any, now: number): boolean {
  if (!pub || pub.paused) return false;
  const msLeft = Number(pub.phaseEndsAt || 0) - now;
  if (!(msLeft > 0)) return false;
  if (pub.phase === 'DAY_0') return msLeft <= 2 * 3600_000;
  return NUDGE_PHASES.has(pub.phase) && msLeft <= 60 * 60_000;
}

/**
 * Sends one message per player (each may have several devices). Subscriptions the push
 * service reports as gone are deleted. Returns how many pushes were delivered.
 */
export async function sendToPlayers(
  db: DbLike,
  gameId: string,
  messages: Record<string, PushMessage | null>,
  kind: 'phase' | 'nudge'
): Promise<number> {
  if (!sender) return 0;
  const all = (await db.ref(`${PUSH_SUBS_PATH}/${gameId}`).get()).val() || {};
  let delivered = 0;
  const jobs: Promise<void>[] = [];
  for (const [uid, msg] of Object.entries(messages)) {
    if (!msg) continue;
    const subs: Record<string, StoredSubscription> = all[uid] || {};
    for (const [subId, sub] of Object.entries(subs)) {
      if (!sub?.endpoint) continue;
      if (kind === 'phase' && sub.preset === 'deadlines_only') continue;
      const send = sender;
      jobs.push(
        send(sub, JSON.stringify(msg))
          .then(() => {
            delivered++;
          })
          .catch(async (err: any) => {
            const code = Number(err?.statusCode);
            if (code === 404 || code === 410) {
              await db.ref(`${PUSH_SUBS_PATH}/${gameId}/${uid}/${subId}`).remove();
            } else {
              console.warn(`Push to ${uid} failed:`, code || err?.message || err);
            }
          })
      );
    }
  }
  await Promise.all(jobs);
  return delivered;
}

/** Called after a phase change: tell everyone what just opened. */
export async function notifyPhaseChange(db: DbLike, gameId: string): Promise<number> {
  const [pub, config] = await Promise.all([
    db.ref(`games/${gameId}/public`).get().then((s) => s.val()),
    db.ref(`games/${gameId}/config`).get().then((s) => s.val()),
  ]);
  if (!pub) return 0;
  const messages: Record<string, PushMessage | null> = {};
  for (const [uid, player] of Object.entries<any>(pub.players || {})) {
    messages[uid] = phaseMessage(gameId, pub, config, player);
  }
  const sent = await sendToPlayers(db, gameId, messages, 'phase');
  if (pub.phase === 'DEBRIEF' && pub.rematch?.status !== 'OPEN') {
    // Keep subscriptions while the Play Again vote is open so rematch alerts can still send
    await db.ref(`${PUSH_SUBS_PATH}/${gameId}`).remove();
  }
  return sent;
}

/**
 * Called from the scheduler tick with the few fields it already read: once per phase, remind
 * the players who haven't acted. The marker is stored first so overlapping ticks can't both
 * send. Players are only loaded when reminders are actually due.
 */
export async function maybeSendNudges(
  db: DbLike,
  gameId: string,
  view: { phase: string | null; day: number; paused: boolean; phaseEndsAt: number | null },
  now: number
): Promise<number> {
  if (!nudgeWindowOpen(view, now)) return 0;
  const marker = `${view.day}_${view.phase}`;
  const markerRef = db.ref(`games/${gameId}/serverMeta/pushNudged`);
  if ((await markerRef.get()).val() === marker) return 0;
  await markerRef.set(marker);
  const [players, title, nightCheckins] = await Promise.all([
    db.ref(`games/${gameId}/public/players`).get().then((s) => s.val() || {}),
    db.ref(`games/${gameId}/public/title`).get().then((s) => s.val()),
    view.phase === 'NIGHT'
      ? db.ref(`games/${gameId}/serverMeta/nightCheckins`).get().then((s) => s.val() || {})
      : Promise.resolve({}),
  ]);
  const pub = { ...view, title };
  const messages: Record<string, PushMessage | null> = {};
  // Only nudge players who can act (e.g. not Compromised players who've lost their vote)
  const expected = new Set(
    view.phase === 'DAY_0' ? Object.keys(players) : expectedActors(view.phase, players).map(([uid]) => uid)
  );
  for (const [uid, player] of Object.entries<any>(players)) {
    if (!expected.has(uid)) continue;
    // Night check-ins are kept off the public player record
    const p = nightCheckins[uid] ? { ...player, hasSubmittedPhase: true } : player;
    messages[uid] = deadlineNudge(gameId, pub, p, now);
  }
  return sendToPlayers(db, gameId, messages, 'nudge');
}
