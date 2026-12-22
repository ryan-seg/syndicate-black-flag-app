import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeActiveSquads,
  computeServerScaling,
  getNightKillLimit,
} from '../server/src/scaling.ts';

describe('Milestone 1 / Rules v8.1: Scaling, Danger Cap, Dynamic Squad Floor & Night Modes', () => {
  it('matches all Rules v10 scaling table bands (4–30 players)', () => {
    for (const n of [4, 5]) {
      const s = computeServerScaling(n);
      assert.equal(s.hiddenCount, 1);
      assert.equal(s.targetDays, n === 4 ? 3 : 4);
      assert.equal(s.baseSquads, 1);
      assert.equal(s.startingBullets, n === 4 ? 1 : 2);
      assert.equal(s.failDangerDelta, n === 4 ? 35 : 38);
      assert.equal(s.dailyMissionDangerCap, n === 4 ? 35 : 38);
      assert.equal(s.passiveNightDanger, n === 4 ? 10 : 12);
      assert.equal(s.tieVoteDangerDelta, 5);
      assert.equal(s.redAlertResetTo, 40);
      assert.equal(s.eliminatedCollectiveVoteWeight, 0);
    }

    for (const n of [6, 7]) {
      const s = computeServerScaling(n);
      assert.equal(s.hiddenCount, n === 6 ? 1 : 2);
      assert.equal(s.targetDays, n === 6 ? 3 : 5);
      assert.equal(s.baseSquads, 2);
      assert.equal(s.startingBullets, n === 6 ? 2 : 1);
      assert.equal(s.failDangerDelta, n === 6 ? 22 : 20);
      assert.equal(s.dailyMissionDangerCap, n === 6 ? 38 : 34);
      assert.equal(s.passiveNightDanger, n === 6 ? 12 : 8);
      assert.equal(s.redAlertResetTo, 40);

      const single = computeServerScaling(n, { singleSquadWatchtower: true });
      assert.equal(single.baseSquads, 1);
      assert.equal(single.failDangerDelta, single.dailyMissionDangerCap);
      assert.equal(single.dailyMissionDangerCap, n === 6 ? 38 : 34);
    }

    for (let n = 8; n <= 11; n++) {
      const s = computeServerScaling(n);
      assert.equal(s.hiddenCount, 2);
      assert.equal(s.targetDays, 6);
      assert.equal(s.baseSquads, 2);
      assert.equal(s.startingBullets, n <= 9 ? 1 : n === 10 ? 2 : 3);
      assert.equal(s.redAlertResetTo, 40);
    }

    for (let n = 12; n <= 18; n++) {
      const s = computeServerScaling(n);
      assert.equal(s.hiddenCount, 3);
      assert.equal(s.targetDays, n === 12 ? 7 : 8);
      assert.equal(s.baseSquads, n <= 16 ? 3 : 4);
      assert.equal(s.startingBullets, n === 12 ? 1 : n === 13 ? 2 : n <= 16 ? 3 : 4);
      assert.equal(s.redAlertResetTo, 40);
    }

    for (let n = 19; n <= 23; n++) {
      const s = computeServerScaling(n);
      assert.equal(s.hiddenCount, 4);
      assert.equal(s.targetDays, 9);
      assert.equal(s.baseSquads, 4);
      assert.equal(s.maxBulletsPerNight, 2);
      assert.equal(s.doubleBulletFromNight, 4);
      assert.equal(s.failDangerDelta, 11);
      assert.equal(s.dailyMissionDangerCap, 26);
      assert.equal(s.passiveNightDanger, 9);
      assert.equal(s.redAlertResetTo, 40);
    }

    for (let n = 24; n <= 30; n++) {
      const s = computeServerScaling(n);
      assert.equal(s.hiddenCount, 4);
      assert.equal(s.targetDays, n >= 28 ? 10 : 9);
      assert.equal(s.baseSquads, n >= 27 ? 6 : 5);
      assert.equal(s.maxBulletsPerNight, 2);
      assert.equal(s.doubleBulletFromNight, 4);
      assert.equal(s.dailyMissionDangerCap, 26);
      assert.equal(s.passiveNightDanger, 8);
      assert.equal(s.redAlertResetTo, 40);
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
