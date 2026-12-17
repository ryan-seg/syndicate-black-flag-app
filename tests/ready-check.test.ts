// Timed "Everyone Ready?" check state machine tests.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clampReadyCheckMinutes,
  DEFAULT_READY_CHECK_MINUTES,
  determineReadyCheckAction,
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

describe('Timed Ready Check', () => {
  const NOW = 1_800_000_000_000;

  it('clamps configurable timer duration to 5–120 minutes with a 30-minute default', () => {
    assert.equal(clampReadyCheckMinutes(undefined), DEFAULT_READY_CHECK_MINUTES);
    assert.equal(clampReadyCheckMinutes(2), 5);
    assert.equal(clampReadyCheckMinutes(15), 15);
    assert.equal(clampReadyCheckMinutes(999), 120);
  });

  it('starts a 30-minute ready check when an eliminated or active player presses Ready while paused, and completes once all players confirm', () => {
    const pub = makePub();
    const cfg = { readyCheckMinutes: 30 };

    // Eliminated host Ryan starts the ready check
    const r1 = startOrConfirmReadyCheck(pub, cfg, 'u1', NOW);
    assert.equal(r1.ok, true);
    if (!r1.ok) return;
    assert.equal(r1.status, 'started');
    assert.equal(r1.readyCheck.durationMinutes, 30);
    assert.equal(r1.readyCheck.expiresAt, NOW + 30 * 60_000);
    assert.equal(r1.readyCheck.action, 'resume', 'u2 has not voted yet, so completing resumes rather than resolving');
    assert.deepEqual(r1.readyCheck.requiredUids.sort(), ['u1', 'u2', 'u3', 'u4']);
    assert.ok(r1.readyCheck.readyUids.u1);

    pub.readyCheck = r1.readyCheck;

    // u2 and u3 confirm -> still waiting on u4
    const r2 = startOrConfirmReadyCheck(pub, cfg, 'u2', NOW + 60_000);
    assert.equal(r2.ok && r2.status, 'waiting');
    if (r2.ok) pub.readyCheck = r2.readyCheck;

    const r3 = startOrConfirmReadyCheck(pub, cfg, 'u3', NOW + 120_000);
    assert.equal(r3.ok && r3.status, 'waiting');
    if (r3.ok) pub.readyCheck = r3.readyCheck;

    // u4 confirms before expiresAt -> completed!
    const r4 = startOrConfirmReadyCheck(pub, cfg, 'u4', NOW + 180_000);
    assert.equal(r4.ok, true);
    if (!r4.ok) return;
    assert.equal(r4.status, 'completed');
    assert.equal(r4.readyCheck.action, 'resume');
  });

  it('sets action to resolve_finale when in FINALE and all living voters have already voted', () => {
    const pub = makePub();
    pub.players.u2.hasSubmittedPhase = true;
    assert.equal(determineReadyCheckAction(pub), 'resolve_finale');

    const res = startOrConfirmReadyCheck(pub, { readyCheckMinutes: 15 }, 'u1', NOW);
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.status, 'started');
    assert.equal(res.readyCheck.durationMinutes, 15);
    assert.equal(res.readyCheck.action, 'resolve_finale');
  });

  it('treats an expired ready check as cleared and starts a fresh one', () => {
    const pub = makePub();
    const r1 = startOrConfirmReadyCheck(pub, { readyCheckMinutes: 10 }, 'u1', NOW);
    assert.equal(r1.ok, true);
    if (!r1.ok) return;
    pub.readyCheck = r1.readyCheck;

    // 11 minutes later -> expired, so u2 starts a brand-new check
    const r2 = startOrConfirmReadyCheck(pub, { readyCheckMinutes: 10 }, 'u2', NOW + 11 * 60_000);
    assert.equal(r2.ok, true);
    if (!r2.ok) return;
    assert.equal(r2.status, 'started');
    assert.equal(r2.readyCheck.startedByUid, 'u2');
    assert.deepEqual(Object.keys(r2.readyCheck.readyUids), ['u2']);
  });

  it('rejects starting a ready check during unpaused gameplay when Finale votes are not all in', () => {
    const pub = makePub({ paused: false });
    const res = startOrConfirmReadyCheck(pub, {}, 'u1', NOW);
    assert.equal(res.ok, false);
  });
});
