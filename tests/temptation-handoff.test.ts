// Ally temptation (grab extra Gold) and the handoff mission, through the real server engine.
// Needs the server dependencies: `npm --prefix server install`.
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { GAME_ID, makeGame } from './helpers/gameFixture.ts';
import { dealHand, handoffChoiceText, handoffDay, resolveHandoff } from '../server/src/handoff.ts';
import { buildClues } from '../src/services/clues.ts';
import { THEMES } from '../src/config/themes.ts';

const engine = await import('../server/src/engine.ts');

let db: FakeRtdb;
const seed = (game: any) => db.ref(`games/${GAME_ID}`).set(game);
const readGame = async () => (await db.ref(`games/${GAME_ID}`).get()).val();
const advance = (opts?: any) => engine.advanceGamePhaseServer(GAME_ID, opts);

beforeEach(() => {
  db = new FakeRtdb();
  engine.setEngineDatabase(() => db as any);
});
afterEach(() => engine.setEngineDatabase(null));

function midday(missionId: string, members: string[], subs: Record<string, any>, extra?: (g: any) => void) {
  return makeGame({
    phase: 'MIDDAY',
    day: 2,
    submissions: { day_2: { mission: subs } },
    extra: (g) => {
      g.public.currentSquads = [{ squadId: 'sq_2_1', name: 'Crew A', memberUids: members, leadUid: members[0], missionId }];
      extra?.(g);
    },
  });
}

describe('Ally temptation', () => {
  const on = (g: any) => (g.config.temptation = true);

  // Ally temptation is retired (design review): greed now lives inside the dilemma missions.


  it('is ignored unless the host switched it on', async () => {
    await seed(
      midday('the_armoury_run', ['u3', 'u4'], {
        u3: { choice: 'Carry Light Satchel', sabotage: false, grab: true },
        u4: { choice: 'Carry Light Satchel', sabotage: false },
      })
    );
    await advance();
    const g = await readGame();
    assert.equal(g.public.history.days['2'].squadResults.sq_2_1.outcome, 'CLEAN');
    assert.equal(g.public.players.u3.dirtyCash, 200);
  });
});

describe('Handoff mission', () => {
  it('always deals one or two dirty cards out of three', () => {
    for (let i = 0; i < 200; i++) {
      const hand = dealHand();
      const dirty = hand.filter((c) => c === 'D').length;
      assert.equal(hand.length, 3);
      assert.ok(dirty === 1 || dirty === 2);
    }
  });

  it('fills in for a courier or receiver who runs out of time', () => {
    const meta = { courierUid: 'a', receiverUid: 'b', hand: ['C', 'D', 'D'] as Array<'C' | 'D'> };
    assert.deepEqual(resolveHandoff(meta, 'DISCARD:1', 'PLAY:0'), { passed: ['C', 'D'], played: 'C', autoPass: false, autoPlay: false });
    const late = resolveHandoff(meta, undefined, undefined, () => 0);
    assert.equal(late.autoPass, true);
    assert.equal(late.autoPlay, true);
  });

  it('never shows anyone what the pair held', () => {
    const meta = { courierUid: 'a', receiverUid: 'b' };
    const players = { c: { displayName: 'Cat' } };
    assert.equal(handoffChoiceText('a', meta, 'DISCARD:0', players), 'passed two cards on');
    assert.equal(handoffChoiceText('b', meta, 'PLAY:1', players), 'played a card');
    assert.equal(handoffChoiceText('x', meta, 'TRUST:c', players), 'trusted Cat more');
  });

  it('runs every other day from Day 2, only when switched on', () => {
    assert.deepEqual([1, 2, 3, 4].map((d) => handoffDay({ handoff: true }, d)), [false, true, false, true]);
    assert.equal(handoffDay({}, 2), false);
  });

  // The handoff is no longer dealt as its own mission: it was folded into The Safehouse Drop and
  // The Courier. The card helpers above stay covered.
});
