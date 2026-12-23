import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeActiveSquads,
  computeServerScaling,
  getNightKillLimit,
} from '../server/src/scaling.ts';

describe('Milestone 1 / Rules v8.1: Scaling, Danger Cap, Dynamic Squad Floor & Night Modes', () => {
  it('has a Danger meter from 8 players up, and a longer Shortlist after failed missions below that', () => {
    for (let n = 4; n <= 30; n++) {
      const s = computeServerScaling(n);
      assert.equal(s.dangerMeter, n >= 8);
      assert.equal(s.failShortlistExtra, n >= 8 ? 0 : 1);
      for (const v of [s.failDangerDelta, s.dailyMissionDangerCap, s.passiveNightDanger, s.tieVoteDangerDelta]) {
        assert.equal(v > 0, n >= 8, `${n}p`);
      }
      assert.ok(s.failDangerDelta <= s.dailyMissionDangerCap);
      assert.equal(s.redAlertResetTo, 40);
      assert.equal(s.eliminatedCollectiveVoteWeight, 0);
    }
  });

  it('prevents 19–30p games from reloading before Day 3 even if every squad fails daily', () => {
    for (const n of [19, 20, 24, 30]) {
      const s = computeServerScaling(n);
      const maxDailyGain = s.dailyMissionDangerCap + s.passiveNightDanger;
      const dangerAfterDay2 = maxDailyGain * 2;
      assert.ok(
        dangerAfterDay2 < 100,
        `${n}p game hit ${dangerAfterDay2}% by Day 2 (expected < 100%)`
      );
    }
  });

  it('enforces dynamic 3-player squad floor as players are eliminated', () => {
    assert.equal(computeActiveSquads(4, 17, false), 4);
    assert.equal(computeActiveSquads(4, 11, false), 3);
    assert.equal(computeActiveSquads(4, 8, false), 2);
    assert.equal(computeActiveSquads(2, 5, false), 1);
    assert.equal(computeActiveSquads(2, 7, true), 1);
  });

  it('preserves legacy v7 getNightKillLimit behavior for pre-v8 games', () => {
    assert.deepEqual(getNightKillLimit('private_mark', 1, 1), { kills: 0, marks: 1 });
    assert.deepEqual(getNightKillLimit('standard', 1, 3), { kills: 0, marks: 1 });
    assert.deepEqual(getNightKillLimit('escalating', 1, 4), { kills: 0, marks: 1 });
    assert.deepEqual(getNightKillLimit('private_mark', 3, 2), { kills: 0, marks: 1 });
    assert.deepEqual(getNightKillLimit('paced', 1, 1), { kills: 0, marks: 1 });
    assert.deepEqual(getNightKillLimit('paced', 2, 1), { kills: 1, marks: 0 });
    assert.deepEqual(getNightKillLimit('paced', 3, 1), { kills: 0, marks: 1 });
    assert.deepEqual(getNightKillLimit('paced', 4, 2), { kills: 1, marks: 0 });
    assert.deepEqual(getNightKillLimit('standard', 2, 3), { kills: 1, marks: 0 });
    assert.deepEqual(getNightKillLimit('escalating', 4, 4), { kills: 1, marks: 0 });
    assert.deepEqual(getNightKillLimit('escalating', 5, 3), { kills: 2, marks: 0 });
    assert.deepEqual(getNightKillLimit('escalating', 5, 2), { kills: 1, marks: 0 });
    assert.deepEqual(getNightKillLimit('escalating', 7, 1), { kills: 1, marks: 0 });
  });
});
