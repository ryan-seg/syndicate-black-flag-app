// "Play again?" after a game ends: everyone votes, and when the vote closes (or the host starts
// it early) the yes-voters are put straight into a new lobby with the same settings. The host
// stays the host unless they nominated someone else, and can adjust settings in the new lobby.
import { computeServerScaling } from './scaling.ts';
import { getEngineDb } from './engine.ts';
import { ACTIVE_GAMES_PATH } from './tick.ts';

/** Top-level index of finished games with an open play-again vote, checked by the tick. */
export const REMATCH_PENDING_PATH = 'rematchPending';
/** Default time to answer, from the end of the game. */
export const REMATCH_DEFAULT_MS = 12 * 3600_000;
export const REMATCH_MIN_MS = 5 * 60_000;
export const REMATCH_MAX_MS = 72 * 3600_000;

export interface RematchState {
  status: 'OPEN' | 'STARTING' | 'STARTED' | 'CLOSED';
  closesAt: number;
  nextHostUid: string | null;
  votes?: Record<string, boolean>;
  newGameId?: string | null;
  newRoomCode?: string | null;
}

export function openRematch(hostUid: string | null, now = Date.now()): RematchState {
  return {
    status: 'OPEN',
    closesAt: now + REMATCH_DEFAULT_MS,
    nextHostUid: hostUid,
    // The host is counted in unless they say otherwise
    votes: hostUid ? { [hostUid]: true } : {},
    newGameId: null,
  };
}

/** Who goes into the new game, and who hosts it. */
export function rematchLineup(
  rematch: RematchState,
  players: Record<string, any>,
  originalHostUid: string | null
): { uids: string[]; hostUid: string | null } {
  const votes = rematch.votes || {};
  const uids = Object.keys(players || {}).filter((u) => votes[u] === true);
  const preferred = [rematch.nextHostUid, originalHostUid].filter(Boolean) as string[];
  const hostUid = preferred.find((u) => uids.includes(u)) || uids[0] || null;
  return { uids, hostUid };
}

/** Settings carried into the new game; per-game stamps are dropped and recomputed. */
export function rematchConfig(oldConfig: Record<string, any>, playerCount: number): Record<string, any> {
  const { rulesVersion: _rv, scaling: _sc, ...rest } = oldConfig || {};
  return { ...rest, scaling: computeServerScaling(Math.max(4, playerCount)) };
}

export interface StartRematchDeps {
  startingCash: (displayName: string, handicapsOn: boolean) => Promise<number>;
  makeRoomCode: (gameId: string) => Promise<string>;
  now?: number;
}

/**
 * Create the new lobby. Safe to call twice (tick and host button racing): only the call that
 * moves the vote from OPEN to STARTING creates a game.
 */
export async function startRematch(
  gameId: string,
  deps: StartRematchDeps
): Promise<{ ok: true; newGameId: string | null } | { ok: false; error: string }> {
  const db = getEngineDb();
  const now = deps.now ?? Date.now();
  const statusRef = db.ref(`games/${gameId}/public/rematch/status`);
  // A transaction may first run against a stale local null: write null back (a no-op that the
  // server rejects if the real value differs, so it reruns) rather than aborting on it.
  const claim = await statusRef.transaction((cur: any) =>
    cur === null ? null : cur === 'OPEN' ? 'STARTING' : undefined
  );
  if (!claim.committed || claim.snapshot.val() !== 'STARTING') {
    const cur = (await db.ref(`games/${gameId}/public/rematch`).get()).val();
    return cur?.newGameId ? { ok: true, newGameId: cur.newGameId } : { ok: false, error: 'The vote is already closed.' };
  }
  const game = (await db.ref(`games/${gameId}`).get()).val() || {};
  const pub = game.public || {};
  const rematch: RematchState = pub.rematch;
  const { uids, hostUid } = rematchLineup(rematch, pub.players || {}, pub.hostUid || null);
  if (!uids.length || !hostUid) {
    await db.ref().update({
      [`games/${gameId}/public/rematch/status`]: 'CLOSED',
      [`${REMATCH_PENDING_PATH}/${gameId}`]: null,
      [`pushSubscriptions/${gameId}`]: null,
    });
    return { ok: true, newGameId: null };
  }

  const config = rematchConfig(game.config || {}, uids.length);
  const handicaps = Boolean(config.winRateHandicapsEnabled);
  const newGameId = `game_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const joinCode = `alibi_${Math.random().toString(36).slice(2, 8)}`;
  const joinClosesAt = now + 24 * 3600_000;
  const players: Record<string, any> = {};
  const pins: Record<string, any> = {};
  const fingerprints: Record<string, any> = {};
  for (const uid of uids) {
    const old = pub.players[uid] || {};
    players[uid] = {
      uid,
      displayName: old.displayName || 'Player',
      avatarUrl: old.avatarUrl || '',
      status: 'ACTIVE',
      eliminatedDay: null,
      revealedFaction: null,
      hasSubmittedPhase: false,
      busyToday: false,
      busyUsesCount: 0,
      dirtyCash: await deps.startingCash(old.displayName || '', handicaps),
      afkMisses: 0,
      day0Completed: false,
      hasPin: Boolean(old.hasPin),
    };
    const pin = game.serverMeta?.playerPins?.[uid];
    if (pin) pins[uid] = pin;
    const fp = game.serverMeta?.deviceFingerprints?.[uid];
    if (fp) fingerprints[uid] = fp;
  }

  await db.ref(`games/${newGameId}`).set({
    config,
    public: {
      gameId: newGameId,
      title: pub.title || 'Alibi',
      phase: 'LOBBY',
      day: 0,
      phaseEndsAt: joinClosesAt,
      joinCode,
      joinClosesAt,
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
      hostUid,
      players,
      history: { days: {} },
      rematchOf: gameId,
    },
    organisers: { [hostUid]: true },
    serverMeta: { playerPins: pins, deviceFingerprints: fingerprints },
  });
  await db.ref(`${ACTIVE_GAMES_PATH}/${newGameId}`).set(true);
  const roomCode = await deps.makeRoomCode(newGameId).catch(() => null);
  await db.ref().update({
    [`games/${gameId}/public/rematch/status`]: 'STARTED',
    [`games/${gameId}/public/rematch/newGameId`]: newGameId,
    [`games/${gameId}/public/rematch/newRoomCode`]: roomCode,
    [`games/${gameId}/public/rematch/newJoinCode`]: joinCode,
    [`${REMATCH_PENDING_PATH}/${gameId}`]: null,
  });
  return { ok: true, newGameId };
}

/** Called from the tick: start any play-again whose answer window has closed. */
export async function startDueRematches(deps: StartRematchDeps): Promise<string[]> {
  const db = getEngineDb();
  const now = deps.now ?? Date.now();
  const pending = (await db.ref(REMATCH_PENDING_PATH).get()).val() || {};
  const started: string[] = [];
  for (const [gameId, closesAt] of Object.entries<any>(pending)) {
    if (Number(closesAt) > now) continue;
    const r = await startRematch(gameId, deps);
    if (r.ok && r.newGameId) started.push(r.newGameId);
    // Clear stale entries (vote already settled elsewhere)
    if (!r.ok) await db.ref(`${REMATCH_PENDING_PATH}/${gameId}`).remove();
  }
  return started;
}
