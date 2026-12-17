// Timed "Everyone Ready?" check scopes (living / actors / all) + short off-schedule auto-pause tests.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clampReadyCheckMinutes,
  DEFAULT_READY_CHECK_MINUTES,
  DEFAULT_READY_CHECK_SCOPE,
  determineReadyCheckAction,
  eligibleReadyCheckUids,
  shouldAutoPauseShortPhase,
  startOrConfirmReadyCheck,
} from '../server/src/readyCheck.ts';

function makePub(extra: Record<string, any> = {}) {
  return {
    phase: 'FINALE',
    paused: true,
    day: 3,
    players: {
      u1: { uid: 'u1', displayName: 'Ryan', status: 'ELIMINATED', hasSubmittedPhase: false },
      u2: { uid: 'u2', displayName: 'Mum', status: 'ACTIVE', hasSubmittedPhase: false },
      u3: { uid: 'u3', displayName: 'Megan', status: 'ACTIVE', hasSubmittedPhase: true },
      u4: { uid: 'u4', displayName: 'Sam', status: 'ACTIVE', hasSubmittedPhase: true },
    },
    readyCheck: null,
    ...extra,
  };
}

describe('Timed Ready Check scopes & auto-pause', () => {
  const NOW = 1_800_000_000_000;

  it('clamps configurable timer duration to 5–120 minutes with a 30-minute default and living scope default', () => {
    assert.equal(clampReadyCheckMinutes(undefined), DEFAULT_READY_CHECK_MINUTES);
    assert.equal(DEFAULT_READY_CHECK_SCOPE, 'living');
    assert.equal(clampReadyCheckMinutes(2), 5);
    assert.equal(clampReadyCheckMinutes(15), 15);
    assert.equal(clampReadyCheckMinutes(999), 120);
  });

  it('defaults to remaining living players only (excluding eliminated players)', () => {
    const pub = makePub();
    const cfg = { readyCheckMinutes: 30 };

    // Eliminated player u1 is not required under default 'living' scope
    const bad = startOrConfirmReadyCheck(pub, cfg, 'u1', NOW);
    assert.equal(bad.ok, false);

    // Living player u2 starts the ready check -> only living players u2, u3, u4 required
    const r1 = startOrConfirmReadyCheck(pub, cfg, 'u2', NOW);
    assert.equal(r1.ok, true);
    if (!r1.ok) return;
    assert.equal(r1.status, 'started');
    assert.equal(r1.readyCheck.scope, 'living');
    assert.deepEqual(r1.readyCheck.requiredUids.sort(), ['u2', 'u3', 'u4']);
    pub.readyCheck = r1.readyCheck;

    const r2 = startOrConfirmReadyCheck(pub, cfg, 'u3', NOW + 60_000);
    assert.equal(r2.ok && r2.status, 'waiting');
    if (r2.ok) pub.readyCheck = r2.readyCheck;

    const r3 = startOrConfirmReadyCheck(pub, cfg, 'u4', NOW + 120_000);
    assert.equal(r3.ok, true);
    if (!r3.ok) return;
    assert.equal(r3.status, 'completed');
    assert.equal(r3.readyCheck.action, 'resume');
  });

  it('supports actors scope (living players with remaining actions) and all scope (including eliminated)', () => {
    const pub = makePub();
    // u2 is the only living player who hasn't voted yet
    assert.deepEqual(eligibleReadyCheckUids(pub, 'actors'), ['u2']);
    assert.deepEqual(eligibleReadyCheckUids(pub, 'living').sort(), ['u2', 'u3', 'u4']);
    assert.deepEqual(eligibleReadyCheckUids(pub, 'all').sort(), ['u1', 'u2', 'u3', 'u4']);

    // When configured as 'all', eliminated u1 can start the check
    const allRes = startOrConfirmReadyCheck(pub, { readyCheckScope: 'all' }, 'u1', NOW);
    assert.equal(allRes.ok, true);
    if (!allRes.ok) return;
    assert.equal(allRes.readyCheck.scope, 'all');
    assert.deepEqual(allRes.readyCheck.requiredUids.sort(), ['u1', 'u2', 'u3', 'u4']);

    // When all living voters have submitted in FINALE, action becomes resolve_finale and actors falls back to all living
    pub.players.u2.hasSubmittedPhase = true;
    assert.equal(determineReadyCheckAction(pub), 'resolve_finale');
    assert.deepEqual(eligibleReadyCheckUids(pub, 'actors').sort(), ['u2', 'u3', 'u4']);
  });

  it('auto-pauses short (<1h) action phases at non-standard times and uses actors scope for Ready Check', () => {
    const sched = { timezone: 'UTC', morning: '07:30', midday: '08:00', evening: '13:30', night: '19:30' };
    const players = makePub().players;

    // 30-min Fire-Pit runoff at 21:00 UTC -> short (<1h) and off-schedule -> auto-pause!
    const at21 = Date.UTC(2026, 11, 17, 21, 0);
    assert.equal(
      shouldAutoPauseShortPhase('FINALE', sched, at21 + 30 * 60_000, at21, players, true),
      true
    );

    // 45-min EVENING catch-up at 19:45 UTC -> short (<1h) and off-schedule -> auto-pause!
    const at1945 = Date.UTC(2026, 11, 17, 19, 45);
    assert.equal(
      shouldAutoPauseShortPhase('EVENING', sched, at1945 + 45 * 60_000, at1945, players, false),
      true
    );

    // Normal 6-hour EVENING at 13:30 UTC -> NOT short -> do not auto-pause
    const at1330 = Date.UTC(2026, 11, 17, 13, 30);
    assert.equal(
      shouldAutoPauseShortPhase('EVENING', sched, at1330 + 6 * 3600_000, at1330, players, false),
      false
    );

    // Short phase starting right at its standard scheduled slot (13:30 UTC) -> NOT non-standard -> do not auto-pause
    assert.equal(
      shouldAutoPauseShortPhase('EVENING', sched, at1330 + 30 * 60_000, at1330, players, false),
      false
    );

    // Passive MORNING phase -> no player actions -> do not auto-pause
    assert.equal(
      shouldAutoPauseShortPhase('MORNING', sched, at21 + 30 * 60_000, at21, players, false),
      false
    );

    // When autoPausedForReady is true, Ready Check automatically uses 'actors' scope even if config is 'all'
    const autoPausedPub = makePub({ autoPausedForReady: true });
    const res = startOrConfirmReadyCheck(autoPausedPub, { readyCheckScope: 'all' }, 'u2', NOW);
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.readyCheck.scope, 'actors');
    assert.deepEqual(res.readyCheck.requiredUids, ['u2']);
    assert.equal(res.status, 'completed', 'u2 was the only remaining actor, so confirming immediately resumes');
  });

  it('treats an expired ready check as cleared and starts a fresh one', () => {
    const pub = makePub();
    const r1 = startOrConfirmReadyCheck(pub, { readyCheckMinutes: 10 }, 'u2', NOW);
    assert.equal(r1.ok, true);
    if (!r1.ok) return;
    pub.readyCheck = r1.readyCheck;

    const r2 = startOrConfirmReadyCheck(pub, { readyCheckMinutes: 10 }, 'u3', NOW + 11 * 60_000);
    assert.equal(r2.ok, true);
    if (!r2.ok) return;
    assert.equal(r2.status, 'started');
    assert.equal(r2.readyCheck.startedByUid, 'u3');
    assert.deepEqual(Object.keys(r2.readyCheck.readyUids), ['u3']);
  });
});
