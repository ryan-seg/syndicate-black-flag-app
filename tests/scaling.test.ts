import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getScalingProfile } from '../src/config/scaling.ts';

// [players, Traitors, planned days, squads, starting Bullets, Bullets a night at most]
const TABLE: Array<[number[], number, number, number, number, number]> = [
  [[4], 1, 3, 1, 1, 1],
  [[5], 1, 3, 1, 2, 1],
  [[6], 1, 4, 2, 3, 1],
  [[7], 2, 5, 2, 1, 1],
  [[8, 9], 2, 5, 2, 2, 1],
  [[10, 11], 2, 5, 2, 3, 1],
  [[12, 13], 3, 6, 3, 3, 1],
  [[14, 15], 3, 6, 3, 4, 1],
  [[16], 3, 6, 3, 3, 1],
  [[17, 18], 3, 6, 4, 5, 2],
  [[19, 20, 21, 22, 23], 4, 7, 4, 4, 2],
  [[24, 25, 26], 4, 8, 5, 6, 2],
  [[27, 28, 29, 30], 4, 8, 6, 6, 2],
];

describe('getScalingProfile — Rules v11 table (4 to 30 players)', () => {
  for (const [sizes, hidden, days, squads, bullets, perNight] of TABLE) {
    it(`${sizes.join(', ')} players`, () => {
      for (const n of sizes) {
        const p = getScalingProfile(n);
        assert.equal(p.hiddenCount, hidden);
        assert.equal(p.targetDays, days);
        assert.equal(p.dailySquads, squads);
        assert.equal(p.startingBullets, bullets);
        assert.equal(p.maxBulletsPerNight, perNight);
        assert.equal(p.silencing, n <= 11);
      }
    });
  }

  it('planned days never drop as the group grows: 3 at 4-5 players, 8 at 30', () => {
    const days = Array.from({ length: 27 }, (_, i) => getScalingProfile(i + 4).targetDays);
    days.forEach((d, i) => assert.ok(i === 0 || d >= days[i - 1], `${i + 4} players`));
    assert.deepEqual([days[0], days[1], days[26]], [3, 3, 8]);
  });
});
