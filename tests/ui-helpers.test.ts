// Ballot evidence and who counts as "still to go".
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { playerEvidence } from '../src/services/evidence.ts';
import { checkInStatus } from '../src/services/checkIns.ts';
import { decideTick, expectedActors, graceExtension } from '../server/src/tick.ts';

const P = (uid: string, extra: Record<string, any> = {}) => ({
  uid,
  displayName: uid.toUpperCase(),
  status: 'ACTIVE',
  hasSubmittedPhase: false,
  busyToday: false,
  ...extra,
});
const eight = (extra: Record<string, Record<string, any>> = {}) =>
  Object.fromEntries('abcdefgh'.split('').map((u) => [u, P(u, extra[u])]));

describe('Ballot evidence', () => {
  const pub: any = {
    phase: 'EVENING',
    day: 2,
    players: { a: P('a', { warnedDay: 1 }), b: P('b'), c: P('c', { status: 'COMPROMISED' }) },
    history: {
      days: {
        1: {
          squads: [{ squadId: 's1', name: 'Team 1', memberUids: ['a', 'b'] }],
          squadResults: { s1: { outcome: 'CLEAN' } },
          voteRevealOrder: [{ voterUid: 'a', targetUid: 'b', targetName: 'B' }],
        },
        2: {
          squads: [{ squadId: 's1', name: 'Team 2', memberUids: ['a', 'c'] }],
          squadResults: { s1: { outcome: 'SABOTAGED' } },
          voteRevealOrder: [],
        },
      },
    },
  };

  it('lists public marks, then the most recent squad results and votes', () => {
    assert.deepEqual(
      playerEvidence(pub, 'a').map((e) => e.text),
      ['Top suspect Day 1', 'Day 2: Team 2 sabotaged', 'Day 1: Team 1 clean']
    );
    assert.deepEqual(
      playerEvidence(pub, 'c').map((e) => e.text),
      ['Compromised', 'Day 2: Team 2 sabotaged']
    );
  });

  it("never names voters from an anonymous-ballot day", () => {
    const anon = structuredClone(pub);
    anon.history.days[1].voteRevealOrder = [{ voterUid: 'anon_1', targetUid: 'b', targetName: 'B' }];
    anon.history.days[1].squadResults = {};
    assert.ok(!playerEvidence(anon, 'a', 5).some((e) => e.text.includes('voted')));
  });
});

describe('Who has to act', () => {
  it("doesn't wait on Compromised players who've lost their vote (8+ players)", () => {
    const players = eight({ c: { status: 'COMPROMISED' } });
    assert.equal(expectedActors('EVENING', players).length, 7);
    assert.equal(expectedActors('NIGHT', players).length, 8);
    const s = checkInStatus({ phase: 'EVENING', day: 2, players } as any);
    assert.equal(s.kind === 'day' && s.expected, 7);
    assert.ok(s.kind === 'day' && !s.waitingOn.includes('C'));
  });

  it('still waits on them at small tables, where they keep their vote', () => {
    const players = Object.fromEntries(
      Object.entries(eight({ c: { status: 'COMPROMISED' } })).slice(0, 6)
    );
    assert.equal(expectedActors('EVENING', players).length, 6);
  });

  it('a Compromised player alone does not hold up the vote or trigger extra time', () => {
    const players = eight(
      Object.fromEntries('abdefgh'.split('').map((u) => [u, { hasSubmittedPhase: true }]))
    );
    players.c.status = 'COMPROMISED';
    const NOW = 1_800_000_000_000;
    const v: any = {
      phase: 'EVENING', paused: false, day: 2, phaseEndsAt: NOW + 3600_000, joinClosesAt: null,
      earlyAutoAdvance: true, earlyAdvanceAt: null, jitterScheduledForPhase: null, players,
    };
    assert.equal(decideTick(v, NOW, 600_000).kind, 'scheduleEarly');
    assert.equal(graceExtension('EVENING', 2, players, null, null, NOW), null);
  });
});

describe('Case file', () => {
  it('lists each day oldest first, with squads, the vote, named ballots and the night', async () => {
    const { buildCaseFile } = await import('../src/services/caseFile.ts');
    const pub: any = {
      players: { a: P('a'), b: P('b') },
      history: {
        days: {
          2: {
            day: 2,
            squads: [{ squadId: 's', name: 'Team 1', memberUids: ['a'] }],
            squadResults: {},
            voteRevealOrder: [{ voterUid: 'anon_1', voterName: 'Ballot #1', targetUid: 'b', targetName: 'B' }],
            eliminatedReason: null,
            nightSummary: null,
          },
          1: {
            day: 1,
            squads: [{ squadId: 's', name: 'Team 1', memberUids: ['a', 'b'] }],
            squadResults: { s: { outcome: 'SABOTAGED', summary: 'x' } },
            voteRevealOrder: [{ voterUid: 'a', voterName: 'A', targetUid: null, targetName: 'Abstain' }],
            eliminatedReason: 'Tied vote.',
            nightSummary: 'A quiet night.',
          },
        },
      },
    };
    const days = buildCaseFile(pub);
    assert.deepEqual(days.map((d) => d.day), [1, 2]);
    assert.deepEqual(days[0].squads[0], { name: 'Team 1', members: ['A', 'B'], outcome: 'SABOTAGED', summary: 'x' });
    assert.deepEqual(days[0].ballots, ['A → No vote']);
    assert.equal(days[0].vote, 'Tied vote.');
    assert.equal(days[0].night, 'A quiet night.');
    assert.equal(days[1].ballots, null, 'anonymous day names nobody');
  });
});
