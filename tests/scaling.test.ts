import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getScalingProfile } from '../src/config/scaling.ts';

describe('getScalingProfile — Rules v8.1 calibrated table (n = 4..30)', () => {
  it('handles 4–5 players (1 Hidden, 1 Squad + Watchtower, Reload reset 40%)', () => {
    const p4 = getScalingProfile(4);
    assert.equal(p4.hiddenCount, 1);
    assert.equal(p4.targetDays, 3);
    assert.equal(p4.dailySquads, 1);
    assert.equal(p4.startingBullets, 0);
    assert.equal(p4.failDangerDelta, 40);
    assert.equal(p4.dailyMissionDangerCap, 40);
    assert.equal(p4.passiveNightDanger, 15);
    assert.equal(p4.redAlertResetTo, 40);

    const p5 = getScalingProfile(5);
    assert.equal(p5.hiddenCount, 1);
    assert.equal(p5.targetDays, 4);
    assert.equal(p5.dailySquads, 1);
    assert.equal(p5.startingBullets, 1);
    assert.equal(p5.failDangerDelta, 35);
    assert.equal(p5.dailyMissionDangerCap, 35);
    assert.equal(p5.passiveNightDanger, 10);
    assert.equal(p5.redAlertResetTo, 40);
  });

  it('handles 6–7 players (6p: 1H/4d/2B Watchtower default; 7p: 2H/5d/0B 2 squads default)', () => {
    const p6 = getScalingProfile(6);
    assert.equal(p6.hiddenCount, 1);
    assert.equal(p6.targetDays, 4);
    assert.equal(p6.dailySquads, 1);
    assert.equal(p6.startingBullets, 2);
    assert.equal(p6.failDangerDelta, 35);
    assert.equal(p6.dailyMissionDangerCap, 35);
    assert.equal(p6.passiveNightDanger, 10);

    const p7 = getScalingProfile(7);
    assert.equal(p7.hiddenCount, 2);
    assert.equal(p7.targetDays, 5);
    assert.equal(p7.dailySquads, 2);
    assert.equal(p7.startingBullets, 0);
    assert.equal(p7.failDangerDelta, 18);
    assert.equal(p7.dailyMissionDangerCap, 32);
    assert.equal(p7.passiveNightDanger, 10);
  });

  it('handles 8–11 players (2 Hidden, 5 days, Bullets 1/1/2/3)', () => {
    for (let n = 8; n <= 11; n++) {
      const p = getScalingProfile(n);
      assert.equal(p.hiddenCount, 2);
      assert.equal(p.targetDays, 5);
      assert.equal(p.dailySquads, n === 11 ? 3 : 2);
      assert.equal(p.startingBullets, n <= 9 ? 1 : n === 10 ? 2 : 3);
      assert.equal(p.redAlertResetTo, 40);
      assert.equal(p.eliminatedCollectiveVoteWeight, 0);
    }
  });

  it('handles 12–18 players (3 Hidden, 6 days, Bullets 1/2/3/4)', () => {
    for (let n = 12; n <= 18; n++) {
      const p = getScalingProfile(n);
      assert.equal(p.hiddenCount, 3);
      assert.equal(p.targetDays, 6);
      assert.equal(p.dailySquads, n <= 16 ? 3 : 4);
      assert.equal(p.startingBullets, n === 12 ? 1 : n === 13 ? 2 : n <= 16 ? 3 : 4);
      assert.equal(p.maxBulletsPerNight, 1);
      assert.equal(p.redAlertResetTo, 40);
    }
  });

  it('handles 19–23 players (4 Hidden, 8 days, 2 Bullets/night from N4+)', () => {
    for (let n = 19; n <= 23; n++) {
      const p = getScalingProfile(n);
      assert.equal(p.hiddenCount, 4);
      assert.equal(p.targetDays, 8);
      assert.equal(p.dailySquads, 4);
      assert.equal(p.startingBullets, n <= 21 ? 4 : 5);
      assert.equal(p.maxBulletsPerNight, 2);
      assert.equal(p.doubleBulletFromNight, 4);
      assert.equal(p.failDangerDelta, 7);
      assert.equal(p.dailyMissionDangerCap, 18);
      assert.equal(p.redAlertResetTo, 40);
    }
  });

  it('handles 24–30 players (4H at 24–26p, 5H at 27–30p, 2 Bullets/night from N4+)', () => {
    for (let n = 24; n <= 30; n++) {
      const p = getScalingProfile(n);
      assert.equal(p.hiddenCount, n >= 27 ? 5 : 4);
      assert.equal(p.targetDays, n >= 27 ? 9 : 8);
      assert.equal(p.dailySquads, n >= 27 ? 6 : 5);
      assert.equal(p.maxBulletsPerNight, 2);
      assert.equal(p.doubleBulletFromNight, 4);
      assert.equal(p.dailyMissionDangerCap, 18);
      assert.equal(p.passiveNightDanger, 4);
      assert.equal(p.redAlertResetTo, 40);
    }
  });
});
