import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeActiveSquads,
  computeServerScaling,
  getNightKillLimit,
} from '../server/src/scaling.ts';

describe('Milestone 1: Rebalanced Scaling, Danger Cap, Dynamic Squad Floor & Night Modes', () => {
  it('matches all Milestone 1.1 scaling table bands (4–30 players)', () => {
    // 4–5p
    for (const n of [4, 5]) {
      const s = computeServerScaling(n);
      assert.equal(s.hiddenCount, 1);
      assert.equal(s.targetDays, 3);
      assert.equal(s.baseSquads, 1);
      assert.equal(s.nightMode, 'paced');
      assert.equal(s.failDangerDelta, n === 4 ? 40 : 45);
      assert.equal(s.dailyMissionDangerCap, n === 4 ? 40 : 45);
      assert.equal(s.passiveNightDanger, 10);
      assert.equal(s.tieVoteDangerDelta, 5);
      assert.equal(s.redAlertResetTo, 65);
      assert.equal(s.eliminatedCollectiveVoteWeight, 0);
    }

    // 6–7p default (6p defaults to 1-Squad Watchtower, 7p defaults to 2 squads) & host override
    for (const n of [6, 7]) {
      const s = computeServerScaling(n);
      assert.equal(s.hiddenCount, n === 6 ? 1 : 2);
      assert.equal(s.targetDays, 4);
      assert.equal(s.baseSquads, n === 6 ? 1 : 2);
      assert.equal(s.nightMode, 'paced');
      assert.equal(s.failDangerDelta, n === 6 ? 30 : 16);
      assert.equal(s.dailyMissionDangerCap, 30);
      assert.equal(s.passiveNightDanger, 5);
      assert.equal(s.redAlertResetTo, 65);

      const single = computeServerScaling(n, { singleSquadWatchtower: true });
      assert.equal(single.baseSquads, 1);
      assert.equal(single.failDangerDelta, 30);
      assert.equal(single.dailyMissionDangerCap, 30);
    }

    // 8–11p
    for (let n = 8; n <= 11; n++) {
      const s = computeServerScaling(n);
      assert.equal(s.hiddenCount, 2);
      assert.equal(s.targetDays, 5);
      assert.equal(s.baseSquads, 2);
      assert.equal(s.nightMode, n <= 9 ? 'paced' : 'standard');
      assert.equal(s.failDangerDelta, 12);
      assert.equal(s.dailyMissionDangerCap, 24);
      assert.equal(s.passiveNightDanger, 5);
      assert.equal(s.redAlertResetTo, 65);
    }

    // 12–16p
    for (let n = 12; n <= 16; n++) {
      const s = computeServerScaling(n);
      assert.equal(s.hiddenCount, 3);
      assert.equal(s.targetDays, n <= 13 ? 6 : 7);
      assert.equal(s.baseSquads, 3);
      assert.equal(s.nightMode, 'standard');
      assert.equal(s.failDangerDelta, 9);
      assert.equal(s.dailyMissionDangerCap, 18);
      assert.equal(s.passiveNightDanger, 4);
      assert.equal(s.redAlertResetTo, 65);
    }

    // 17–23p
    for (let n = 17; n <= 23; n++) {
      const s = computeServerScaling(n);
      assert.equal(s.hiddenCount, n >= 20 ? 4 : 3);
      assert.equal(s.targetDays, n >= 20 ? 8 : 7);
      assert.equal(s.baseSquads, 4);
      assert.equal(s.nightMode, n >= 20 ? 'escalating' : 'standard');
      assert.equal(s.failDangerDelta, 6);
      assert.equal(s.dailyMissionDangerCap, 15);
      assert.equal(s.passiveNightDanger, 3);
      assert.equal(s.redAlertResetTo, 70);
    }

    // 24–30p
    for (let n = 24; n <= 30; n++) {
      const s = computeServerScaling(n);
      assert.equal(s.hiddenCount, n >= 28 ? 5 : 4);
      assert.equal(s.targetDays, n >= 27 ? 10 : 9);
      assert.equal(s.baseSquads, n >= 27 ? 6 : 5);
      assert.equal(s.nightMode, 'escalating');
      assert.equal(s.failDangerDelta, 4);
      assert.equal(s.dailyMissionDangerCap, 12);
      assert.equal(s.passiveNightDanger, 2);
      assert.equal(s.redAlertResetTo, 70);
    }
  });

  it('prevents 17–30p games from hitting 100% Danger before Day 5 even if every squad fails daily', () => {
    for (const n of [17, 20, 24, 30]) {
      const s = computeServerScaling(n);
      const maxDailyGain = s.dailyMissionDangerCap + s.passiveNightDanger;
      const dangerAfterDay4 = maxDailyGain * 4;
      assert.ok(
        dangerAfterDay4 < 100,
        `${n}p game hit ${dangerAfterDay4}% by Day 4 (expected < 100%)`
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

  it('enforces Night 1 Warning Strike and escalating 2-kill threshold (livingHidden >= 3 on Night 5+)', () => {
    // Day 1 is always 0 kills, 1 mark across all modes
    assert.deepEqual(getNightKillLimit('private_mark', 1, 1), { kills: 0, marks: 1 });
    assert.deepEqual(getNightKillLimit('standard', 1, 3), { kills: 0, marks: 1 });
    assert.deepEqual(getNightKillLimit('escalating', 1, 4), { kills: 0, marks: 1 });

    // private_mark (older games) stays 0 kills, 1 mark on Day 2+
    assert.deepEqual(getNightKillLimit('private_mark', 3, 2), { kills: 0, marks: 1 });

    // paced: odd nights mark, even nights kill
    assert.deepEqual(getNightKillLimit('paced', 1, 1), { kills: 0, marks: 1 });
    assert.deepEqual(getNightKillLimit('paced', 2, 1), { kills: 1, marks: 0 });
    assert.deepEqual(getNightKillLimit('paced', 3, 1), { kills: 0, marks: 1 });
    assert.deepEqual(getNightKillLimit('paced', 4, 2), { kills: 1, marks: 0 });

    // standard is 1 kill on Day 2+
    assert.deepEqual(getNightKillLimit('standard', 2, 3), { kills: 1, marks: 0 });

    // escalating: 1 kill Nights 2-4; 2 kills Night 5+ ONLY when livingHidden >= 3
    assert.deepEqual(getNightKillLimit('escalating', 4, 4), { kills: 1, marks: 0 });
    assert.deepEqual(getNightKillLimit('escalating', 5, 3), { kills: 2, marks: 0 });
    assert.deepEqual(getNightKillLimit('escalating', 5, 2), { kills: 1, marks: 0 });
    assert.deepEqual(getNightKillLimit('escalating', 7, 1), { kills: 1, marks: 0 });
  });
});
