import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { decideTick, type TickView } from '../server/src/tick.ts';
import { MISSIONS, getMissionBucket } from '../src/config/missions.ts';
import { CATALOG_PATH, renderCatalog } from '../scripts/gen-mission-catalog.ts';
import { MISSION_CATALOG } from '../server/src/missionCatalog.ts';

const NOW = 1_800_000_000_000;
const view = (v: Partial<TickView>): TickView => ({
  phase: 'MORNING',
  paused: false,
  day: 2,
  phaseEndsAt: NOW + 60_000,
  joinClosesAt: null,
  earlyAutoAdvance: false,
  earlyAdvanceAt: null,
  jitterScheduledForPhase: null,
  ...v,
});

describe('Scheduler tick decisions', () => {
  it('drops deleted and finished games from the index', () => {
    assert.deepEqual(decideTick(null, NOW, 0), { kind: 'drop' });
    assert.deepEqual(decideTick(view({ phase: 'DEBRIEF' }), NOW, 0), { kind: 'drop' });
  });

  it('leaves paused games alone', () => {
    assert.deepEqual(decideTick(view({ paused: true, phaseEndsAt: NOW - 1 }), NOW, 0), { kind: 'none' });
  });

  it('with "move on early" off, waits for the scheduled deadline even when everyone is in', () => {
    const players = { a: { uid: 'a', status: 'ACTIVE', hasSubmittedPhase: true } };
    const off = view({ phase: 'MIDDAY', players, earlyAutoAdvance: false, earlyAdvanceAt: NOW - 1 });
    assert.deepEqual(decideTick(off, NOW, 0), { kind: 'none' });
    const on = view({ phase: 'MIDDAY', players, earlyAutoAdvance: true, earlyAdvanceAt: NOW - 1, jitterScheduledForPhase: '2_MIDDAY' });
    assert.deepEqual(decideTick(on, NOW, 0), { kind: 'advance' });
  });

  it('advances once the phase deadline has passed', () => {
    assert.deepEqual(decideTick(view({ phaseEndsAt: NOW + 1 }), NOW, 0), { kind: 'none' });
    assert.deepEqual(decideTick(view({ phaseEndsAt: NOW }), NOW, 0), { kind: 'advance' });
  });

  it('only loads players for a lobby whose sign-up deadline has passed', () => {
    const lobby = view({ phase: 'LOBBY', joinClosesAt: NOW - 1 });
    assert.deepEqual(decideTick(view({ phase: 'LOBBY', joinClosesAt: NOW + 1 }), NOW, 0), { kind: 'none' });
    assert.deepEqual(decideTick(lobby, NOW, 0), { kind: 'needPlayers' });
    const players = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${i}`, {}]));
    assert.deepEqual(decideTick({ ...lobby, players: players(3) }, NOW, 0), { kind: 'none' });
    assert.deepEqual(decideTick({ ...lobby, players: players(4) }, NOW, 0), { kind: 'advance' });
  });

  it('schedules a jittered early advance once every living player has submitted', () => {
    const v = view({ earlyAutoAdvance: true, phaseEndsAt: NOW + 3600_000 });
    assert.deepEqual(decideTick(v, NOW, 0), { kind: 'needPlayers' });
    const players = {
      a: { status: 'ACTIVE', hasSubmittedPhase: true },
      b: { status: 'ELIMINATED', hasSubmittedPhase: false },
    };
    assert.deepEqual(decideTick({ ...v, players }, NOW, 600_000), {
      kind: 'scheduleEarly',
      at: NOW + 600_000,
      marker: '2_MORNING',
    });
  });

  it('never ends Day 0 early', () => {
    const v = view({ phase: 'DAY_0', earlyAutoAdvance: true, earlyAdvanceAt: NOW - 1, phaseEndsAt: NOW + 1 });
    assert.deepEqual(decideTick(v, NOW, 0), { kind: 'none' });
  });
});

describe('Server mission catalog', () => {
  it('is up to date with src/config/missions.ts (run `npm run gen:missions` if this fails)', () => {
    // Windows checkouts can have CRLF line endings; only the content matters
    const lf = (s: string) => s.replace(/\r\n/g, '\n');
    assert.equal(lf(fs.readFileSync(CATALOG_PATH, 'utf8')), lf(renderCatalog()));
  });

  it('puts every mission in the same category as the app', () => {
    for (const m of MISSIONS) {
      assert.equal(MISSION_CATALOG[m.id]?.bucket, getMissionBucket(m), m.id);
    }
  });

  it('advertises each dilemma payout in its option labels', () => {
    for (const [id, m] of Object.entries(MISSION_CATALOG)) {
      if (!m.dilemma) continue;
      assert.ok(m.dilemma.safeCash > 0 && m.dilemma.boldCash > m.dilemma.safeCash, id);
    }
  });
});
