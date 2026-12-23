// Stand-ins (rules v11): after two missed votes in a row the host can hand a seat to someone new,
// who takes over the same secret side. Also keeps every reference to a seat right when it moves.
import { canHaveStandIn } from './rulesV11.ts';

export const STAND_IN_NAME_MAX = 24;

export function cleanStandInName(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, STAND_IN_NAME_MAX);
}

/** Why this seat can't be handed to a stand-in, or null when it can. */
export function standInError(game: any, uid: unknown, name: string): string | null {
  const pub = game?.public || {};
  if (typeof uid !== 'string' || !pub.players?.[uid]) return 'Player not found';
  if (pub.organiserUid === uid || pub.hostUid === uid || pub.players[uid].isOrganiser) {
    return "The host's own seat can't be handed over";
  }
  if (!canHaveStandIn(game?.config, pub, uid)) return 'Only a player with two missed votes in a row can be replaced';
  if (!name) return "Type the stand-in's name";
  const taken = Object.values<any>(pub.players).some(
    (p) => String(p.displayName || '').trim().toLowerCase() === name.toLowerCase()
  );
  return taken ? 'Someone in this game already has that name' : null;
}

/** Server-written places in `public` and `serverMeta` that name players by uid. */
const SHARED_PATHS = [
  'public/history',
  'public/shortlistUids',
  'public/currentObservers',
  'public/teamLeader',
  'public/meetings',
  'public/eveningRunoffUids',
  'public/firePitRunoffUids',
  'public/firePitSecretUid',
  'public/finaleRunoff',
  'public/finalPleas',
  'serverMeta/nightGuessScores',
  'serverMeta/votedBeforeRunoff',
];

/** Swaps one uid for another wherever it is a whole key or value. Undefined when it isn't there. */
function swapUid(value: unknown, from: string, to: string): unknown {
  if (value === undefined || value === null) return undefined;
  const text = JSON.stringify(value);
  const old = JSON.stringify(from);
  return text.includes(old) ? JSON.parse(text.split(old).join(JSON.stringify(to))) : undefined;
}

/** Everything else that points at a seat when it moves to a new uid. */
export function seatReferenceUpdates(game: any, from: string, to: string): Record<string, unknown> {
  const updates: Record<string, unknown> = {};
  for (const path of SHARED_PATHS) {
    const [root, key] = path.split('/');
    const next = swapUid(game?.[root]?.[key], from, to);
    if (next !== undefined) updates[path] = next;
  }
  for (const [uid, secret] of Object.entries<any>(game?.secrets || {})) {
    if (uid === from) continue;
    for (const key of ['reads', 'meetingAsked', 'meetingRequests', 'voteReasons', 'predictions']) {
      const next = swapUid(secret?.[key], from, to);
      if (next !== undefined) updates[`secrets/${uid}/${key}`] = next;
    }
  }
  // Choices already made today that name this seat
  const day = `day_${Number(game?.public?.day || 0)}`;
  for (const [type, entries] of Object.entries<any>(game?.submissions?.[day] || {})) {
    if (!entries || typeof entries !== 'object') continue;
    for (const [uid, entry] of Object.entries<any>(entries)) {
      if (uid === from) continue;
      const next = swapUid(entry, from, to);
      if (next !== undefined) updates[`submissions/${day}/${type}/${uid}`] = next;
    }
  }
  return updates;
}

/** Turns an ordinary seat move into a handover: new name, clean slate, and no way back in for the old player. */
export function standInOverrides(game: any, from: string, to: string, name: string): Record<string, unknown> {
  const was = game.public.players[from];
  return {
    [`public/players/${to}`]: {
      ...was,
      uid: to,
      displayName: name,
      avatarUrl: '',
      afkMisses: 0,
      busyToday: false,
      hasPin: false,
      newDeviceAlert: null,
      standInFor: was.displayName ?? null,
    },
    [`serverMeta/playerPins/${to}`]: null,
    [`serverMeta/playerPins/${from}`]: null,
    [`serverMeta/pinAttempts/${from}`]: null,
    [`serverMeta/pinResetAllowedUntil/${from}`]: null,
    [`serverMeta/deviceFingerprints/${from}`]: null,
    [`organisers/${from}`]: null,
    [`organisers/${to}`]: null,
    [`public/coHostUids/${from}`]: null,
    [`public/coHostUids/${to}`]: null,
  };
}
