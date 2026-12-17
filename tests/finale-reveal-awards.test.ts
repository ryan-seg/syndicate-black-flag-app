import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildFinaleRevealOrder } from '../src/services/finaleReveal.ts';
import { buildAwards, buildHiddenReveal } from '../server/src/debrief.ts';

describe('buildFinaleRevealOrder', () => {
  it('orders Loyal finalists first, Traitors last, and flags dramatic pause before second-to-last', () => {
    const pub = {
      day: 3,
      players: {
        dad: { uid: 'dad', displayName: 'Dad', status: 'ELIMINATED', eliminatedDay: 2, eliminatedBy: 'night' },
        megan: { uid: 'megan', displayName: 'Megan', status: 'ACTIVE' },
        nicnak: { uid: 'nicnak', displayName: 'Nicnak', status: 'ELIMINATED', eliminatedDay: 3, eliminatedBy: 'vote' },
        philip: { uid: 'philip', displayName: 'Philip', status: 'ACTIVE' },
        ryan: { uid: 'ryan', displayName: 'Ryan', status: 'ACTIVE' },
      },
    } as any;

    const debrief = {
      trueRoles: {
        dad: { displayName: 'Dad', faction: 'LOYAL', roleId: 'faithful' },
        megan: { displayName: 'Megan', faction: 'LOYAL', roleId: 'faithful' },
        nicnak: { displayName: 'Nicnak', faction: 'HIDDEN', roleId: 'traitor' },
        philip: { displayName: 'Philip', faction: 'LOYAL', roleId: 'faithful' },
        ryan: { displayName: 'Ryan', faction: 'LOYAL', roleId: 'faithful' },
      },
    } as any;

    const order = buildFinaleRevealOrder(pub, debrief);
    // Excludes Dad (eliminated Day 2), includes the 3 survivors + Nicnak banished at Fire Pit on Day 3
    assert.deepEqual(
      order.map((e) => e.uid),
      ['megan', 'philip', 'ryan', 'nicnak']
    );
    assert.equal(order[3].faction, 'HIDDEN');
    assert.equal(order[3].banishedAtFinale, true);
    // Dramatic pause is strictly on the second-to-last player (index 2: Ryan)
    assert.deepEqual(
      order.map((e) => e.dramaticPauseBefore),
      [false, false, true, false]
    );
  });

  it('places surviving Hidden players after banished Hidden players at the very end', () => {
    const pub = {
      day: 3,
      players: {
        a: { uid: 'a', displayName: 'Alice', status: 'ACTIVE' },
        b: { uid: 'b', displayName: 'Bob', status: 'ACTIVE' },
        c: { uid: 'c', displayName: 'Cara', status: 'ELIMINATED', eliminatedDay: 3, eliminatedBy: 'vote' },
      },
    } as any;
    const debrief = {
      trueRoles: {
        a: { displayName: 'Alice', faction: 'LOYAL', roleId: 'faithful' },
        b: { displayName: 'Bob', faction: 'HIDDEN', roleId: 'traitor' },
        c: { displayName: 'Cara', faction: 'HIDDEN', roleId: 'traitor' },
      },
    } as any;

    const order = buildFinaleRevealOrder(pub, debrief);
    assert.deepEqual(
      order.map((e) => e.uid),
      ['a', 'c', 'b']
    );
    assert.equal(order[1].dramaticPauseBefore, true);
  });
});

describe('debrief awards and hiddenReveal fixes', () => {
  function makeSampleGame(signatureMechanicEnabled = false) {
    return {
      config: {
        theme: 'traitors',
        firePitFinale: true,
        signatureMechanicEnabled,
      },
      public: {
        day: 3,
        players: {
          megan: { uid: 'megan', displayName: 'Megan', status: 'ACTIVE', dirtyCash: 350 },
          ryan: { uid: 'ryan', displayName: 'Ryan', status: 'ACTIVE', dirtyCash: 400 },
          philip: { uid: 'philip', displayName: 'Philip', status: 'ACTIVE', dirtyCash: 600 },
          nicnak: {
            uid: 'nicnak',
            displayName: 'Nicnak',
            status: 'ELIMINATED',
            eliminatedDay: 3,
            eliminatedBy: 'vote',
            dirtyCash: 300,
          },
          dad: {
            uid: 'dad',
            displayName: 'Dad',
            status: 'ELIMINATED',
            eliminatedDay: 2,
            eliminatedBy: 'night',
            dirtyCash: 200,
          },
        },
        history: {
          days: {
            '1': {
              eliminatedUid: null,
              voteRevealOrder: [
                { voterUid: 'megan', targetUid: 'nicnak', weight: 1 },
                { voterUid: 'ryan', targetUid: 'philip', weight: 1 },
                { voterUid: 'nicnak', targetUid: 'megan', weight: 1 },
              ],
            },
            '2': {
              eliminatedUid: null,
              voteRevealOrder: [
                { voterUid: 'megan', targetUid: 'nicnak', weight: 1 },
                { voterUid: 'philip', targetUid: 'ryan', weight: 1 },
              ],
            },
            '3': {
              eliminatedUid: null,
              // Evening ballots still live in voteRevealOrder when Fire Pit runs
              voteRevealOrder: [
                { voterUid: 'megan', targetUid: 'nicnak', weight: 1 },
                { voterUid: 'ryan', targetUid: 'nicnak', weight: 1 },
                { voterUid: 'philip', targetUid: 'ryan', weight: 1 },
              ],
            },
          },
        },
      },
      secrets: {
        megan: { faction: 'LOYAL', roleId: 'faithful' },
        ryan: { faction: 'LOYAL', roleId: 'faithful' },
        philip: { faction: 'LOYAL', roleId: 'faithful' },
        dad: { faction: 'LOYAL', roleId: 'faithful' },
        nicnak: { faction: 'HIDDEN', roleId: 'traitor' },
      },
      submissions: {
        day_3: {
          // Archived copy of the exact same Day 3 evening vote
          eveningVote: {
            megan: { targetUid: 'nicnak' },
            ryan: { targetUid: 'nicnak' },
            philip: { targetUid: 'ryan' },
          },
        },
      },
      serverMeta: {
        finaleBallots: {
          day_3: [
            {
              eliminatedUid: 'nicnak',
              ballots: [
                { voterUid: 'megan', targetUid: 'nicnak', weight: 1 },
                { voterUid: 'ryan', targetUid: 'nicnak', weight: 1 },
                { voterUid: 'philip', targetUid: 'nicnak', weight: 1 },
              ],
            },
          ],
        },
      },
    };
  }

  it('does not double-count evening ballots on finale day and omits Tycoon when Gold/Armoury is off', () => {
    const awards = buildAwards(makeSampleGame(false), 'LOYAL');
    const byId = Object.fromEntries(awards.map((a) => [a.id, a]));

    // Tycoon must NOT appear when signatureMechanicEnabled is false
    assert.equal(byId.tycoon, undefined);

    // Master of Disguise must NOT be awarded to a caught Traitor who drew heavy votes
    assert.equal(byId.deceiver, undefined);

    // Megan cast 4 votes at Nicnak (Days 1, 2, 3 evening, 3 Fire Pit — NOT 5 from double counting Day 3!)
    assert.equal(byId.hunter?.winnerUid, 'megan');
    assert.equal(byId.hunter?.stat, '4 votes at the Traitors');

    // Escape Artist: Nicnak survived 4 votes across Days 1 (1), 2 (1), 3 evening (2) — NOT 6!
    assert.equal(byId.escape?.winnerUid, 'nicnak');
    assert.equal(byId.escape?.stat, 'Survived 4 votes against');
  });

  it('includes Tycoon when signatureMechanicEnabled is true', () => {
    const g = makeSampleGame(true);
    g.public.players.ryan.dirtyCash = 650;
    const awards = buildAwards(g, 'LOYAL');
    const tycoon = awards.find((a) => a.id === 'tycoon');
    assert.ok(tycoon);
    assert.equal(tycoon.winnerUid, 'ryan');
  });

  it('marks Fire Pit banished Hidden players as how: VOTE in buildHiddenReveal', () => {
    const reveal = buildHiddenReveal(makeSampleGame(false));
    assert.equal(reveal.remaining.length, 0);
    assert.equal(reveal.caught.length, 1);
    assert.equal(reveal.caught[0].uid, 'nicnak');
    assert.equal(reveal.caught[0].how, 'VOTE');
    assert.equal(reveal.caught[0].day, 3);
  });
});
