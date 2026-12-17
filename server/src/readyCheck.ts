// Live timed "Everyone ready?" check: when any player presses Ready while paused
// (or before the Final Reveal), everyone gets a timed countdown alert. If all players
// confirm before expiresAt, the game automatically unpauses (and resolves the Finale if all votes are in).
import { expectedActors } from './tick.ts';

export const DEFAULT_READY_CHECK_MINUTES = 30;
export const MIN_READY_CHECK_MINUTES = 5;
export const MAX_READY_CHECK_MINUTES = 120;

export interface ReadyCheckState {
  id: string;
  startedByUid: string;
  startedByName: string;
  startedAt: number;
  expiresAt: number;
  durationMinutes: number;
  action: 'resume' | 'resolve_finale';
  requiredUids: string[];
  readyUids: Record<string, number>;
}

export function clampReadyCheckMinutes(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_READY_CHECK_MINUTES;
  return Math.max(MIN_READY_CHECK_MINUTES, Math.min(MAX_READY_CHECK_MINUTES, Math.round(n)));
}

/** Everyone still part of the game (living + eliminated spectators, excluding AFK_REMOVED). */
export function eligibleReadyCheckUids(players: Record<string, any> | null | undefined): string[] {
  return Object.entries(players || {})
    .filter(([, p]) => p && p.status !== 'AFK_REMOVED')
    .map(([uid]) => uid);
}

/**
 * If the game is in FINALE and every living voter has already locked in a vote,
 * completing the Ready Check immediately resolves the Finale so everyone watches the reveal together.
 */
export function determineReadyCheckAction(pub: any): 'resume' | 'resolve_finale' {
  if (pub?.phase !== 'FINALE') return 'resume';
  const actors = expectedActors('FINALE', pub.players).map(([, p]) => p);
  const allVotesIn = actors.length > 0 && actors.every((p) => Boolean(p?.hasSubmittedPhase));
  return allVotesIn ? 'resolve_finale' : 'resume';
}

export type ReadyCheckResult =
  | { ok: false; error: string }
  | { ok: true; status: 'started' | 'waiting' | 'completed'; readyCheck: ReadyCheckState };

export function startOrConfirmReadyCheck(
  pub: any,
  config: any,
  uid: string,
  now: number,
  overrideMinutes?: unknown
): ReadyCheckResult {
  const players = pub?.players || {};
  const me = players[uid];
  if (!me || me.status === 'AFK_REMOVED') {
    return { ok: false, error: 'You are not an active participant in this game.' };
  }
  if (!pub?.phase || pub.phase === 'LOBBY' || pub.phase === 'DEBRIEF') {
    return { ok: false, error: 'Ready check is not available in this phase.' };
  }

  const existing: ReadyCheckState | null =
    pub.readyCheck && typeof pub.readyCheck === 'object' && Number(pub.readyCheck.expiresAt) > now
      ? pub.readyCheck
      : null;

  if (existing) {
    const required = Array.isArray(existing.requiredUids)
      ? existing.requiredUids.filter((u) => Boolean(players[u]) && players[u].status !== 'AFK_REMOVED')
      : eligibleReadyCheckUids(players);
    const readyUids: Record<string, number> = {
      ...(existing.readyUids || {}),
      [uid]: existing.readyUids?.[uid] ?? now,
    };
    const updated: ReadyCheckState = {
      ...existing,
      requiredUids: required,
      readyUids,
    };
    const allReady = required.length > 0 && required.every((u) => Boolean(readyUids[u]));
    return {
      ok: true,
      status: allReady ? 'completed' : 'waiting',
      readyCheck: updated,
    };
  }

  // Starting a brand-new ready check: allowed whenever paused, or in FINALE once all votes are in
  const action = determineReadyCheckAction(pub);
  if (!pub.paused && action !== 'resolve_finale') {
    return {
      ok: false,
      error: 'Ready check can be started while the game is paused or once all Finale votes are in.',
    };
  }

  const durationMinutes = clampReadyCheckMinutes(
    overrideMinutes !== undefined ? overrideMinutes : config?.readyCheckMinutes
  );
  const requiredUids = eligibleReadyCheckUids(players);
  const readyUids: Record<string, number> = { [uid]: now };
  const readyCheck: ReadyCheckState = {
    id: `rc_${now}_${uid.slice(0, 6)}`,
    startedByUid: uid,
    startedByName: String(me.displayName || 'A player'),
    startedAt: now,
    expiresAt: now + durationMinutes * 60_000,
    durationMinutes,
    action,
    requiredUids,
    readyUids,
  };
  const allReady = requiredUids.length > 0 && requiredUids.every((u) => Boolean(readyUids[u]));
  return {
    ok: true,
    status: allReady ? 'completed' : 'started',
    readyCheck,
  };
}
