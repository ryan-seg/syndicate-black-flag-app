// Keeping each day on its timetable: late starts, pauses and too few players acting.
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { graceExtension, GRACE_MS } from '../server/src/tick.ts';

let engine: typeof import('../server/src/engine.ts');
before(async () => {
  engine = await import('../server/src/engine.ts');
});

const SCHED = { timezone: 'UTC' } as any; // default slots 07:30 / 08:00 / 13:30 / 19:30
const at = (hhmm: string, dayOffset = 0) => {
  const [h, m] = hhmm.split(':').map(Number);
  return Date.UTC(2026, 11, 14 + dayOffset, h, m);
};
const MIN = 60_000;

describe('Phase deadlines keep the daily timetable', () => {
  it('uses the usual slots when on time', () => {
    assert.equal(engine.computePhaseDeadline(SCHED, 'MORNING', at('07:30')), at('08:00'));
    assert.equal(engine.computePhaseDeadline(SCHED, 'MIDDAY', at('08:00')), at('13:30'));
    assert.equal(engine.computePhaseDeadline(SCHED, 'EVENING', at('13:30')), at('19:30'));
    assert.equal(engine.computePhaseDeadline(SCHED, 'NIGHT', at('20:00')), at('07:30', 1));
  });

  it("an early night still waits for tomorrow's morning", () => {
    // Everyone checked in by 21:00: Morning starts early but missions still open at 08:00
    assert.equal(engine.computePhaseDeadline(SCHED, 'MORNING', at('21:10')), at('08:00', 1));
  });

  it("a late start gets a catch-up window instead of losing a day", () => {
    // Voting starting at 19:45 used to run until 19:30 the NEXT day
    assert.equal(engine.computePhaseDeadline(SCHED, 'EVENING', at('19:45')), at('20:45'));
    // Missions starting at 14:00 used to run until 13:30 the next day
    assert.equal(engine.computePhaseDeadline(SCHED, 'MIDDAY', at('14:00')), at('15:30'));
    // Morning starting at 09:00 (after a long pause) used to last until 08:00 tomorrow
    assert.equal(engine.computePhaseDeadline(SCHED, 'MORNING', at('09:00')), at('09:30'));
    // Morning starting 07:50 (night ran over) gets 15 minutes, then missions start late
    assert.equal(engine.computePhaseDeadline(SCHED, 'MORNING', at('07:50')), at('08:20'));
  });

  it('the catch-up window never takes more than half the time before the next slot', () => {
    // Missions starting at 18:30: one hour to 19:30, so at most 30 minutes (the minimum)
    assert.equal(engine.computePhaseDeadline(SCHED, 'MIDDAY', at('18:30')), at('19:00'));
  });

  it('the Finale always runs until the next scheduled evening deadline, never a 1-hour midnight window', () => {
    // Opening on time at 07:30 -> ends 19:30 same day
    assert.equal(engine.computePhaseDeadline(SCHED, 'FINALE', at('07:30')), at('19:30'));
    // Opening late at 22:00 (e.g. manual advance or round 2) -> ends 19:30 tomorrow, NOT 23:00 tonight
    assert.equal(engine.computePhaseDeadline(SCHED, 'FINALE', at('22:00')), at('19:30', 1));
    // Opening at 19:15 (under 60 min left before 19:30) -> gives until 19:30 tomorrow
    assert.equal(engine.computePhaseDeadline(SCHED, 'FINALE', at('19:15')), at('19:30', 1));
  });
});

describe('Resuming after a pause', () => {
  it("keeps the original deadline when there's plenty of time left", () => {
    // Paused 10:00-11:00 during missions ending 13:30: still ends 13:30
    assert.equal(
      engine.deadlineAfterResume('MIDDAY', at('13:30'), at('10:00'), at('11:00')),
      at('13:30')
    );
  });

  it('gives back the time players had left if the deadline is close or passed', () => {
    // Paused at 19:10 with 20 min of voting left, resumed 21:00: 20 more minutes
    assert.equal(
      engine.deadlineAfterResume('EVENING', at('19:30'), at('19:10'), at('21:00')),
      at('21:20')
    );
    // Paused overnight with hours left: capped at the night catch-up (2 hours)
    assert.equal(
      engine.deadlineAfterResume('NIGHT', at('07:30', 1), at('22:00'), at('09:00', 1)),
      at('11:00', 1)
    );
    // Always at least 15 minutes
    assert.equal(
      engine.deadlineAfterResume('EVENING', at('19:30'), at('19:29'), at('20:00')),
      at('20:15')
    );
  });
});

describe('Extra time when too few players have acted', () => {
  const P = (extra: Record<string, any> = {}) => ({ status: 'ACTIVE', hasSubmittedPhase: false, ...extra });
  const NOW = at('19:30');

  it('extends once when fewer than 60% are in', () => {
    const players = { a: P({ hasSubmittedPhase: true }), b: P(), c: P(), d: P() };
    const ext = graceExtension('EVENING', 3, players, null, null, NOW);
    assert.deepEqual(ext, { extendTo: NOW + GRACE_MS, marker: '3_EVENING', waitingUids: ['b', 'c', 'd'] });
    assert.equal(graceExtension('EVENING', 3, players, null, '3_EVENING', NOW), null, 'only once');
  });

  it('closes on time when enough are in', () => {
    const players = { a: P({ hasSubmittedPhase: true }), b: P({ hasSubmittedPhase: true }), c: P({ hasSubmittedPhase: true }), d: P() };
    assert.equal(graceExtension('EVENING', 3, players, null, null, NOW), null);
  });

  it("doesn't count players away today in the day, or anyone out of the game", () => {
    const players = {
      a: P({ hasSubmittedPhase: true }),
      b: P({ hasSubmittedPhase: true }),
      c: P({ busyToday: true }),
      d: P({ status: 'ELIMINATED' }),
      e: P(),
    };
    assert.equal(graceExtension('MIDDAY', 3, players, null, null, NOW), null);
  });

  it('uses the private check-ins at night', () => {
    const players = { a: P(), b: P(), c: P() };
    assert.ok(graceExtension('NIGHT', 3, players, { a: true }, null, NOW));
    assert.equal(graceExtension('NIGHT', 3, players, { a: true, b: true }, null, NOW), null);
  });

  it('never extends Morning, Reveal or Day 0', () => {
    for (const ph of ['MORNING', 'REVEAL', 'DAY_0']) {
      assert.equal(graceExtension(ph, 3, { a: P() }, null, null, NOW), null);
    }
  });
});
