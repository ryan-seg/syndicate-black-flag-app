// Live timed "Everyone ready?" check + short off-schedule phase auto-pause helpers.
import { expectedActors } from './tick.ts';

export const DEFAULT_READY_CHECK_MINUTES = 30;
export const MIN_READY_CHECK_MINUTES = 5;
export const MAX_READY_CHECK_MINUTES = 120;
export const SHORT_PHASE_THRESHOLD_MS = 60 * 60_000; // 1 hour
export const STANDARD_TIME_TOLERANCE_MS = 10 * 60_000; // ±10 mins of scheduled slot

export type ReadyCheckScope = 'actors' | 'living' | 'all';
export const DEFAULT_READY_CHECK_SCOPE: ReadyCheckScope = 'living';

export interface ReadyCheckState {
  id: string;
  startedByUid: string;
  startedByName: string;
  startedAt: number;
  expiresAt: number;
  durationMinutes: number;
  action: 'resume' | 'resolve_finale';
  scope: ReadyCheckScope;
  requiredUids: string[];
  readyUids: Record<string, number>;
}

export function clampReadyCheckMinutes(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_READY_CHECK_MINUTES;
  return Math.max(MIN_READY_CHECK_MINUTES, Math.min(MAX_READY_CHECK_MINUTES, Math.round(n)));
}

export function normalizeReadyCheckScope(raw: unknown): ReadyCheckScope {
  if (raw === 'actors' || raw === 'living' || raw === 'all') return raw;
  return DEFAULT_READY_CHECK_SCOPE;
}

const isLiving = (p: any) => p && (p.status === 'ACTIVE' || p.status === 'COMPROMISED');

/**
 * Computes which player UIDs must press Ready for the given scope:
 * - 'living' (default): all remaining living players (ACTIVE / COMPROMISED)
 * - 'actors': living players with remaining actions in this phase (falls back to all living if everyone acted)
 * - 'all': all players in the game (living + eliminated spectators, excluding AFK_REMOVED)
 */
export function eligibleReadyCheckUids(
  pub: any,
  scope: ReadyCheckScope = DEFAULT_READY_CHECK_SCOPE,
  nightCheckins?: Record<string, any> | null
): string[] {
  const players = pub?.players || {};
  if (scope === 'all') {
    return Object.entries(players)
      .filter(([, p]: [string, any]) => p && p.status !== 'AFK_REMOVED')
      .map(([uid]) => uid);
  }
  const livingEntries = Object.entries(players).filter(([, p]) => isLiving(p));
  if (scope === 'living') {
    return livingEntries.map(([uid]) => uid);
  }
  // scope === 'actors': living players who still have an action to take in this phase
  const phase = String(pub?.phase || '');
  const actors = expectedActors(phase, players);
  const remaining = actors.filter(([uid, p]) => {
    if (phase === 'NIGHT') {
      return !Boolean(nightCheckins?.[uid]);
    }
    if (p?.busyToday && phase !== 'FINALE') return false;
    return !Boolean(p?.hasSubmittedPhase);
  });
  if (remaining.length > 0) return remaining.map(([uid]) => uid);
  if (actors.length > 0) return actors.map(([uid]) => uid);
  return livingEntries.map(([uid]) => uid);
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

const ACTION_PHASES = new Set(['MIDDAY', 'EVENING', 'FINALE', 'NIGHT']);

const DEFAULT_SLOTS: Record<'morning' | 'midday' | 'evening' | 'night', string> = {
  morning: '07:30',
  midday: '08:00',
  evening: '13:30',
  night: '19:30',
};

function parseHmMinutes(hm: unknown, fallback: string): number {
  const str = typeof hm === 'string' && /^\d{1,2}:\d{2}$/.test(hm.trim()) ? hm.trim() : fallback;
  const [h, m] = str.split(':').map(Number);
  return (h % 24) * 60 + (m % 60);
}

function localMinutesOfDay(nowMs: number, schedule: any): number {
  const tz = typeof schedule?.timezone === 'string' && schedule.timezone ? schedule.timezone : undefined;
  const offsetMin = Number.isFinite(schedule?.utcOffsetMinutes) ? Number(schedule.utcOffsetMinutes) : 0;
  if (tz) {
    try {
      const fmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: tz,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
      const parts = fmt.formatToParts(new Date(nowMs));
      const hh = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
      const mm = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
      return hh * 60 + mm;
    } catch {
      // fall through to offsetMin
    }
  }
  const d = new Date(nowMs + offsetMin * 60_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/**
 * True if a phase is a short action phase (< 1 hour) starting at a non-standard time
 * (more than ±10 minutes away from its scheduled start slot). Such phases start paused
 * until living players with actions in that phase press Ready.
 */
export function shouldAutoPauseShortPhase(
  phase: string,
  schedule: any,
  phaseEndsAt: number,
  now: number,
  players: Record<string, any> | null | undefined,
  threePhaseDay?: boolean
): boolean {
  if (!ACTION_PHASES.has(phase)) return false;
  if (!Number.isFinite(phaseEndsAt) || phaseEndsAt - now >= SHORT_PHASE_THRESHOLD_MS) return false;
  if (expectedActors(phase, players).length === 0) return false;

  const slotKey: 'morning' | 'midday' | 'evening' | 'night' =
    phase === 'MIDDAY'
      ? threePhaseDay
        ? 'morning'
        : 'midday'
      : phase === 'EVENING'
        ? 'evening'
        : phase === 'NIGHT'
          ? 'night'
          : 'morning';
  const expectedMin = parseHmMinutes(schedule?.[slotKey], DEFAULT_SLOTS[slotKey]);
  const actualMin = localMinutesOfDay(now, schedule);
  const diff = Math.min(Math.abs(actualMin - expectedMin), 1440 - Math.abs(actualMin - expectedMin));
  const toleranceMin = STANDARD_TIME_TOLERANCE_MS / 60_000;
  return diff > toleranceMin;
}

export type ReadyCheckResult =
  | { ok: false; error: string }
  | { ok: true; status: 'started' | 'waiting' | 'completed'; readyCheck: ReadyCheckState };

export function startOrConfirmReadyCheck(
  pub: any,
  config: any,
  uid: string,
  now: number,
  options?: {
    overrideMinutes?: unknown;
    overrideScope?: unknown;
    nightCheckins?: Record<string, any> | null;
  }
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
    const scope = normalizeReadyCheckScope(existing.scope);
    const required = Array.isArray(existing.requiredUids)
      ? existing.requiredUids.filter((u) => Boolean(players[u]) && players[u].status !== 'AFK_REMOVED')
      : eligibleReadyCheckUids(pub, scope, options?.nightCheckins);
    if (!required.includes(uid)) {
      return {
        ok: false,
        error: 'Only the players listed in this Ready Check need to confirm.',
      };
    }
    const readyUids: Record<string, number> = {
      ...(existing.readyUids || {}),
      [uid]: existing.readyUids?.[uid] ?? now,
    };
    const updated: ReadyCheckState = {
      ...existing,
      scope,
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

  // Short off-schedule phases that auto-paused specifically require living players with actions
  const scope: ReadyCheckScope = pub.autoPausedForReady
    ? 'actors'
    : normalizeReadyCheckScope(
        options?.overrideScope !== undefined ? options.overrideScope : config?.readyCheckScope
      );

  const requiredUids = eligibleReadyCheckUids(pub, scope, options?.nightCheckins);
  if (!requiredUids.includes(uid)) {
    return {
      ok: false,
      error:
        scope === 'actors'
          ? 'Only living players with remaining actions in this phase can press Ready.'
          : 'Only remaining living players need to press Ready for this check.',
    };
  }

  const durationMinutes = clampReadyCheckMinutes(
    options?.overrideMinutes !== undefined ? options.overrideMinutes : config?.readyCheckMinutes
  );
  const readyUids: Record<string, number> = { [uid]: now };
  const readyCheck: ReadyCheckState = {
    id: `rc_${now}_${uid.slice(0, 6)}`,
    startedByUid: uid,
    startedByName: String(me.displayName || 'A player'),
    startedAt: now,
    expiresAt: now + durationMinutes * 60_000,
    durationMinutes,
    action,
    scope,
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
