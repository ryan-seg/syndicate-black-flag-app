// Phase deadlines in the host's time zone.


export interface ServerScheduleConfig {
  morning?: string;
  midday?: string;
  evening?: string;
  night?: string;
  day0Hours?: number;
  timezone?: string;
  utcOffsetMinutes?: number;
}

/** What a new game starts with: voting runs 17:00-20:00, so a 1-hour revote finishes by 21:00. */
export const NEW_GAME_SCHEDULE_TIMES = {
  morning: '07:30',
  midday: '08:00',
  evening: '17:00',
  night: '20:00',
} as const;

/** Only for older games saved without a time. New games always store all four. */
export const DEFAULT_SCHEDULE_TIMES: Record<'morning' | 'midday' | 'evening' | 'night', string> = {
  morning: '07:30',
  midday: '08:00',
  evening: '13:30',
  night: '19:30',
};

export function parseHm(raw: string | undefined, fallback: string): [number, number] {
  const str = typeof raw === 'string' && /^\d{1,2}:\d{2}$/.test(raw.trim()) ? raw.trim() : fallback;
  const [h, m] = str.split(':').map(Number);
  return [
    Number.isFinite(h) && h >= 0 && h <= 23 ? h : 7,
    Number.isFinite(m) && m >= 0 && m <= 59 ? m : 30,
  ];
}

export function getZonedParts(ms: number, timeZone: string): { year: number; month: number; day: number; hour: number; minute: number } {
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

export function zonedWallClockToUtcMs(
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

/**
 * The deadline after the organiser un-pauses. The daily timetable wins: a pause doesn't push
 * the deadline (or the rest of the day) later. Players still get back the time they had left
 * when the pause began, up to the phase's catch-up window, if the deadline is now too close
 * or has already passed. Phases after it then snap back onto the usual times.
 */
export function deadlineAfterResume(
  phase: string,
  prevEndsAt: number,
  pausedAt: number,
  now: number
): number {
  const catchUp = PHASE_TIMING[phase]?.catchUpMs ?? 30 * 60_000;
  const leftAtPause = pausedAt > 0 && prevEndsAt > 0 ? Math.max(0, prevEndsAt - pausedAt) : catchUp;
  const owed = Math.max(15 * 60_000, Math.min(leftAtPause, catchUp));
  return Math.max(prevEndsAt || 0, now + owed);
}

export type SlotKey = 'morning' | 'midday' | 'evening' | 'night';
export const SLOT_ORDER: SlotKey[] = ['morning', 'midday', 'evening', 'night'];

/** How each timed phase ends: its schedule slot, the least time it gets, and the short
 * window it gets when it starts too late for today's slot. */
export const PHASE_TIMING: Record<string, { endKey: SlotKey; minMs: number; catchUpMs: number }> = {
  MORNING: { endKey: 'midday', minMs: 15 * 60_000, catchUpMs: 30 * 60_000 },
  MIDDAY: { endKey: 'evening', minMs: 30 * 60_000, catchUpMs: 90 * 60_000 },
  EVENING: { endKey: 'night', minMs: 30 * 60_000, catchUpMs: 60 * 60_000 },
  FINALE: { endKey: 'night', minMs: 60 * 60_000, catchUpMs: 60 * 60_000 },
  NIGHT: { endKey: 'morning', minMs: 60 * 60_000, catchUpMs: 120 * 60_000 },
};

/**
 * When a phase starting now should end, keeping the game on its daily timetable.
 *
 * Normally that's the phase's next schedule slot. But if the phase starts too late for today's
 * slot (after a pause, a server restart, a late manual Advance or a grace extension), the next
 * slot is tomorrow and a whole day would be lost. In that case the phase gets a short catch-up
 * window instead (at most half the time left before the following slot), and the phases after
 * it snap back onto the usual times.
 */
export function computePhaseDeadline(
  schedule: ServerScheduleConfig | undefined,
  phase: string,
  now: number = Date.now()
): number {
  const t = PHASE_TIMING[phase];
  if (!t) return now + 30 * 60_000;
  const natural = computeNextScheduledTimeMs(schedule, t.endKey, now, t.minMs);
  // The Finale is the end of the game: never crush it into a 1-hour overnight catch-up window
  // if it opens in the evening; always let players vote until the next scheduled evening deadline.
  if (phase === 'FINALE') return natural;
  const followKey = SLOT_ORDER[(SLOT_ORDER.indexOf(t.endKey) + 1) % SLOT_ORDER.length];
  const following = computeNextScheduledTimeMs(schedule, followKey, now, 0);
  if (natural <= following) return natural;
  return now + Math.max(t.minMs, Math.min(t.catchUpMs, Math.floor((following - now) / 2)));
}
