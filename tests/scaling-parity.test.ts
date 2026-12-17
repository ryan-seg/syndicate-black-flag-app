// The server's size table decides real games; the app's copy drives the lobby preview and the
// offline demo. If they drift, players are told one thing and get another.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeScalingProfile } from '../src/config/scaling.ts';

const { computeServerScaling } = await import('../server/src/scaling.ts');

const FIELDS = [
  'hiddenCount',
  'loyalSpecialists',
  'targetDays',
  'dailySquads',
  'nightMode',
  'sabotageDelta',
  'sabotageCapPerDay',
  'eliminatedCollectiveVoteWeight',
  'passiveNightDanger',
  'day1Mercy',
  'missedGoalDanger',
] as const;

describe('Game size table', () => {
  it('is the same in the app and on the server for every group size', () => {
    for (let n = 4; n <= 30; n++) {
      const app = computeScalingProfile(n) as any;
      const server = computeServerScaling(n) as any;
      for (const f of FIELDS) assert.equal(app[f], server[f], `${f} differs at ${n} players`);
    }
  });

  it('always gives the Loyal a majority and at least two squads', () => {
    for (let n = 4; n <= 30; n++) {
      const s = computeServerScaling(n);
      assert.ok(s.hiddenCount * 2 < n, `${n} players`);
      assert.ok(s.dailySquads >= 2, `${n} players`);
    }
  });
});
