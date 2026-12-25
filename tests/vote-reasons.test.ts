// One-line vote reasons, and the later default voting hours for new games.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/browserStubs.ts';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { advanceGamePhaseServer, computePhaseDeadline, setEngineDatabase } from '../server/src/engine.ts';
import { buildNewGameRecord } from '../server/src/newGame.ts';
import { cleanVoteReason, reasonForBallot, voteReasonUpdates } from '../server/src/game/voteReasons.ts';
import { botSubmissions } from '../src/services/demo/bots.ts';
import { setupStateForPreset } from '../src/config/gameSetup.ts';

const ids = ['p1', 'p2', 'p3', 'p4', 'p5'];
const newGame = (schedule?: any) => {
  const setup = setupStateForPreset('classic', 5);
  const { record } = buildNewGameRecord(
    {
      theme: 'mafia', preset: 'classic', ...setup, organiserName: 'p1', seatNames: ['p1'], schedule,
      extras: { missionSquad: setup.missionSquad, nightChoice: false, prizePot: false },
    } as any,
    { uid: 'p1', gameId: 'g', joinCode: 'x', startingCash: 100 }
  );
  for (const u of ids) record.public.players[u] = { ...record.public.players.p1, uid: u, displayName: u };
  return record as any;
};

/** Real engine game, stopped at the first evening. */
async function atEvening() {
  const db = new FakeRtdb();
  setEngineDatabase(() => db as any);
  db.root = { games: { g: newGame() } };
  const game = () => structuredClone(db.peek('games/g'));
  while (game().public.phase !== 'EVENING') {
    await db.ref('games/g').update(botSubmissions(game(), ids));
    await advanceGamePhaseServer('g', { force: true });
  }
  return { db, game };
}

describe('Vote reasons', () => {
  const game = (over: any = {}) => ({
    config: { rulesVersion: 10 },
    public: {
      phase: 'EVENING',
      day: 2,
      players: {
        a: { status: 'ACTIVE' }, b: { status: 'ACTIVE' }, s: { status: 'ACTIVE', silenced: true }, x: { status: 'ELIMINATED' },
      },
      ...over,
    },
  });

  it('keeps one plain line of at most 100 characters', () => {
    assert.equal(cleanVoteReason('  too\n\nquiet\u202e  today '), 'too quiet today');
    assert.equal([...cleanVoteReason('😀'.repeat(150))].length, 100);
    assert.equal(cleanVoteReason(null), '');
  });

  it('is only for players voting this evening, never on an anonymous ballot', () => {
    const ok = voteReasonUpdates(game(), 'a', { targetUid: 'b', text: 'hm' });
    assert.deepEqual(ok, { updates: { 'secrets/a/voteReasons/day_2': { target: 'b', text: 'hm' } } });
    assert.deepEqual(voteReasonUpdates(game(), 'a', { targetUid: null, text: ' ' }), {
      updates: { 'secrets/a/voteReasons/day_2': null },
    });
    for (const [g, u, t] of [
      [game(), 'a', 'a'], [game(), 'a', 'x'], [game(), 'x', 'a'], [game(), 's', 'a'],
      [game({ phase: 'NIGHT' }), 'a', 'b'], [game({ phase: 'FINALE' }), 'a', 'b'],
      [game({ activeEventId: 'thick_fog' }), 'a', 'b'],
    ] as const)
      assert.ok('error' in voteReasonUpdates(g, u, { targetUid: t, text: 'hm' }));
  });

  it('drops a reason written for a different vote', () => {
    const g = { ...game(), secrets: { a: { voteReasons: { day_2: { target: 'b', text: 'hm' } } } } };
    assert.equal(reasonForBallot(g, 'a', 'b'), 'hm');
    assert.equal(reasonForBallot(g, 'a', 's'), null);
    assert.equal(reasonForBallot(g, 'a', null), null);
  });

  for (const anonymous of [false, true]) {
    it(anonymous ? 'publishes nothing on an anonymous day' : 'stays private until the ballots are revealed', async () => {
      const { db, game: live } = await atEvening();
      if (anonymous) await db.ref('games/g').update({ 'public/activeEventId': 'thick_fog' });
      const vote = (u: string, t: string | null) => ({ [`submissions/day_1/vote/${u}`]: { targetUid: t, changesCount: 1, updatedAt: 1 } });
      const why = (u: string, target: string, text: string) => ({ [`secrets/${u}/voteReasons/day_1`]: { target, text } });
      await db.ref('games/g').update({
        ...vote('p1', 'p2'), ...why('p1', 'p2', 'reason one'),
        ...vote('p2', null), ...why('p2', '', 'not sure yet'),
        ...vote('p3', 'p4'), ...why('p3', 'p2', 'stale reason'),
        ...why('p4', '', 'never voted'),
        ...vote('p5', 'p5'), ...why('p5', '', 'voted for myself'),
      });
      assert.doesNotMatch(JSON.stringify(live().public), /reason one/);
      await advanceGamePhaseServer('g', { force: true });
      const shown = live().public.history.days[1].voteRevealOrder.filter((b: any) => b.reason);
      if (anonymous) {
        assert.deepEqual(shown, []);
        assert.doesNotMatch(JSON.stringify(live().public), /reason one|not sure yet/);
      } else {
        assert.deepEqual(
          Object.fromEntries(shown.map((b: any) => [b.voterUid, b.reason])),
          { p1: 'reason one', p2: 'not sure yet' }
        );
      }
    });
  }
});

describe('Default voting hours', () => {
  it('runs the vote 17:00–20:00 in new games, and keeps times the host chose', () => {
    const s = newGame().config.schedule;
    assert.deepEqual([s.morning, s.midday, s.evening, s.night], ['07:30', '08:00', '17:00', '20:00']);
    const utc = { ...s, timezone: 'UTC' };
    const at = (hm: string, day = 10) => Date.parse(`2026-01-${day}T${hm}:00Z`);
    assert.equal(computePhaseDeadline(utc, 'MIDDAY', at('07:30')), at('17:00'));
    assert.equal(computePhaseDeadline(utc, 'EVENING', at('17:00')), at('20:00'));
    assert.equal(computePhaseDeadline(utc, 'NIGHT', at('20:00')), at('07:30', 11));
    assert.equal(newGame({ evening: '12:00', night: '18:00' }).config.schedule.night, '18:00');
  });
});
