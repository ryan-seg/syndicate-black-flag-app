import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getScalingProfile } from '../src/config/scaling.ts';

describe('getScalingProfile (n = 4..30)', () => {
  it('handles 4–5 players (paced nights, 1 Squad of 3, +40/45% fail / +10% passive)', () => {
    for (const n of [4, 5]) {
      const p = getScalingProfile(n);
      assert.equal(p.hiddenCount, 1);
      assert.equal(p.targetDays, 3);
      assert.equal(p.dailySquads, 1);
      assert.equal(p.nightMode, 'paced');
      assert.equal(p.failDangerDelta, n === 4 ? 40 : 45);
      assert.equal(p.dailyMissionDangerCap, n === 4 ? 40 : 45);
      assert.equal(p.passiveNightDanger, 10);
      assert.equal(p.eliminatedCollectiveVoteWeight, 0);
      assert.equal(p.redAlertResetTo, 65);
    }
  });

  it('handles 6–7 players (1 hidden at 6 with 1-Squad Watchtower default, 2 hidden at 7 with 2 squads, paced nights)', () => {
    const p6 = getScalingProfile(6);
    assert.equal(p6.hiddenCount, 1);
    assert.equal(p6.dailySquads, 1);
    assert.equal(p6.failDangerDelta, 30);
    assert.equal(p6.dailyMissionDangerCap, 30);
    assert.equal(p6.nightMode, 'paced');
    assert.equal(p6.eliminatedCollectiveVoteWeight, 0);

    const p7 = getScalingProfile(7);
    assert.equal(p7.hiddenCount, 2);
    assert.equal(p7.dailySquads, 2);
    assert.equal(p7.failDangerDelta, 16);
    assert.equal(p7.nightMode, 'paced');
  });

  it('handles 8–11 players (paced 8–9, standard 10–11)', () => {
    for (let n = 8; n <= 11; n++) {
      const p = getScalingProfile(n);
      assert.equal(p.hiddenCount, 2);
      assert.equal(p.targetDays, 5);
      assert.equal(p.dailySquads, 2);
      assert.equal(p.failDangerDelta, 12);
      assert.equal(p.dailyMissionDangerCap, 24);
      assert.equal(p.nightMode, n <= 9 ? 'paced' : 'standard');
    }
  });

  it('handles 12–16 players (standard nights)', () => {
    for (let n = 12; n <= 16; n++) {
      const p = getScalingProfile(n);
      assert.equal(p.hiddenCount, 3);
      assert.equal(p.dailySquads, 3);
      assert.equal(p.nightMode, 'standard');
      assert.equal(p.failDangerDelta, 9);
      assert.equal(p.dailyMissionDangerCap, 18);
      assert.equal(p.targetDays, n <= 13 ? 6 : 7);
    }
  });

  it('handles 17–23 players (standard 17–19, escalating 20–23, Red Alert reset 70%)', () => {
    for (let n = 17; n <= 23; n++) {
      const p = getScalingProfile(n);
      assert.equal(p.hiddenCount, n >= 20 ? 4 : 3);
      assert.equal(p.dailySquads, 4);
      assert.equal(p.nightMode, n >= 20 ? 'escalating' : 'standard');
      assert.equal(p.failDangerDelta, 6);
      assert.equal(p.dailyMissionDangerCap, 15);
      assert.equal(p.eliminatedCollectiveVoteWeight, 0);
      assert.equal(p.redAlertResetTo, 70);
    }
  });

  it('handles 24–30 players (escalating nights, Red Alert reset 70%)', () => {
    for (let n = 24; n <= 30; n++) {
      const p = getScalingProfile(n);
      assert.equal(p.hiddenCount, n >= 28 ? 5 : 4);
      assert.equal(p.dailySquads, n >= 27 ? 6 : 5);
      assert.equal(p.nightMode, 'escalating');
      assert.equal(p.failDangerDelta, 4);
      assert.equal(p.dailyMissionDangerCap, 12);
      assert.equal(p.eliminatedCollectiveVoteWeight, 0);
      assert.equal(p.redAlertResetTo, 70);
    }
  });
});
