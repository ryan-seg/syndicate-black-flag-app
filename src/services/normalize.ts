import type { PlayerSecret, PowerResult } from '../types/game';

/**
 * Firebase drops empty arrays and objects, and stores arrays written by the server as
 * objects with numeric keys once an entry is removed. Screens assume a complete shape, so
 * fill in anything missing here instead of guarding every read.
 */
export function normalizeSecret(raw: unknown): PlayerSecret | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Partial<PlayerSecret> & { powerResults?: unknown };
  const rawResults = value.powerResults;
  const list: unknown[] = Array.isArray(rawResults)
    ? rawResults
    : rawResults && typeof rawResults === 'object'
    ? Object.values(rawResults as Record<string, unknown>)
    : [];
  const powerResults = list.filter(
    (r): r is PowerResult =>
      Boolean(r) &&
      typeof (r as PowerResult).summary === 'string' &&
      typeof (r as PowerResult).day === 'number'
  );
  return {
    ...(value as PlayerSecret),
    faction: value.faction ?? 'LOYAL',
    powerUsed: Boolean(value.powerUsed),
    isRecruited: Boolean(value.isRecruited),
    powerResults,
    activePerks: value.activePerks ?? {},
  };
}
