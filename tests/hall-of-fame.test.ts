// Hall of Fame: team and individual scores, compared by team size.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildHallEntry, cleanTeamName } from '../server/src/hallOfFame.ts';

describe('Hall of Fame', () => {
  const game = {
    config: { theme: 'traitors' },
    public: {
      day: 3,
      winner: 'LOYAL',
      players: {
        a: { displayName: 'Megan', dirtyCash: 310 },
        b: { displayName: 'Philip', dirtyCash: 200, status: 'ELIMINATED' },
        c: { displayName: 'Zara', dirtyCash: 250 },
        d: { displayName: 'Ryan', dirtyCash: 210 },
        e: { displayName: 'Mum', dirtyCash: 0 },
      },
    },
  };

  it('scores the team on everyone\'s Gold, eliminated players included', () => {
    const e = buildHallEntry('g1', game, 'The Castle Crew', 123);
    assert.equal(e.playerCount, 5);
    assert.equal(e.totalGold, 970);
    assert.equal(e.goldPerPlayer, 194);
    assert.equal(e.days, 3);
    assert.equal(e.winner, 'LOYAL');
    assert.deepEqual(e.players, ['Megan', 'Mum', 'Philip', 'Ryan', 'Zara']);
  });

  it('keeps each player\'s own score, best first, for the individual board', () => {
    const e = buildHallEntry('g1', game, 'The Castle Crew');
    assert.deepEqual(e.scores[0], { name: 'Megan', gold: 310 });
    assert.equal(e.scores.at(-1)!.gold, 0);
  });

  it('accepts a sensible team name and rejects the rest', () => {
    assert.equal(cleanTeamName('  The   Castle Crew '), 'The Castle Crew');
    assert.equal(cleanTeamName('x'), null);
    assert.equal(cleanTeamName('y'.repeat(31)), null);
    assert.equal(cleanTeamName(42), null);
  });
});
