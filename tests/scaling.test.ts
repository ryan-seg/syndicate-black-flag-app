import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getScalingProfile } from '../src/config/scaling.ts';

describe('getScalingProfile (n = 4..30)', () => {
  it('handles 4–5 players (night 1 marks, night kills from night 2, two small squads)', () => {
    for (const n of [4, 5]) {
      const p = getScalingProfile(n);
      assert.equal(p.hiddenCount, 1);
      assert.equal(p.loyalSpecialists, 1);
      assert.equal(p.targetDays, 3);
      assert.equal(p.dailySquads, 2);
      assert.equal(p.nightMode, 'STANDARD');
      assert.equal(p.sabotageDelta, n === 5 ? 35 : 25);
      assert.equal(p.passiveNightDanger, 5);
      assert.equal(p.sabotageCapPerDay, 2);
      assert.equal(p.eliminatedCollectiveVoteWeight, 1);
      assert.equal(p.day1Mercy, true);
    }
  });

  it('handles 6–7 players (1 hidden at 6, 2 hidden at 7)', () => {
    const p6 = getScalingProfile(6);
    assert.equal(p6.hiddenCount, 1);
    assert.equal(p6.dailySquads, 2);
    assert.equal(p6.sabotageDelta, 25);
    assert.equal(p6.eliminatedCollectiveVoteWeight, 1);

    const p7 = getScalingProfile(7);
    assert.equal(p7.hiddenCount, 2);
    assert.equal(p7.dailySquads, 2);
    assert.equal(p7.sabotageDelta, 12);
    assert.equal(p7.nightMode, 'COMPROMISE');
    assert.equal(p6.nightMode, 'COMPROMISE');
  });

  it('handles 8–11 players', () => {
    for (let n = 8; n <= 11; n++) {
      const p = getScalingProfile(n);
      assert.equal(p.hiddenCount, 2);
      assert.equal(p.targetDays, 5);
      assert.equal(p.dailySquads, 2);
      assert.equal(p.sabotageDelta, n === 11 ? 15 : n === 10 ? 14 : n === 8 ? 8 : 12);
      assert.equal(p.nightMode, n <= 9 ? 'COMPROMISE' : 'STANDARD');
    }
  });

  it('handles 12–16 players', () => {
    for (let n = 12; n <= 16; n++) {
      const p = getScalingProfile(n);
      assert.equal(p.hiddenCount, 3);
      assert.equal(p.dailySquads, 3);
      assert.equal(p.nightMode, n === 12 ? 'COMPROMISE' : 'STANDARD');
      assert.equal(p.sabotageDelta, n >= 15 ? 12 : n === 14 ? 10 : 6);
      assert.ok(p.targetDays >= 6 && p.targetDays <= 7);
    }
  });

  it('handles 17–23 players (one night hit, collective vote weight 2)', () => {
    for (let n = 17; n <= 23; n++) {
      const p = getScalingProfile(n);
      assert.equal(p.hiddenCount, n >= 20 ? 4 : 3);
      assert.equal(p.dailySquads, 4);
      assert.equal(p.nightMode, 'STANDARD');
      assert.equal(p.sabotageDelta, n >= 20 ? 12 : 20);
      assert.equal(p.eliminatedCollectiveVoteWeight, 2);
      assert.ok(p.targetDays >= 7 && p.targetDays <= 8);
    }
  });

  it('handles 24–30 players', () => {
    for (let n = 24; n <= 30; n++) {
      const p = getScalingProfile(n);
      assert.equal(p.hiddenCount, n >= 28 ? 5 : 4);
      assert.ok(p.dailySquads >= 5 && p.dailySquads <= 6);
      assert.equal(p.nightMode, 'STANDARD');
      assert.equal(p.sabotageDelta, 16);
      assert.equal(p.eliminatedCollectiveVoteWeight, 2);
      assert.ok(p.targetDays >= 8 && p.targetDays <= 10);
    }
  });
});
