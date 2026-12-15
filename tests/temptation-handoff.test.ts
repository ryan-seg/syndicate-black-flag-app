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

  it('a greedy Ally gets the Gold, the team comes back dirty and unpaid, and the meter rises a little', async () => {
    await seed(
      midday('the_armoury_run', ['u3', 'u4', 'u5'], {
        u3: { choice: 'Carry Light Satchel', sabotage: false, grab: true },
        u4: { choice: 'Carry Light Satchel', sabotage: false },
        u5: { choice: 'Carry Light Satchel', sabotage: false },
      }, on)
    );
    await advance();
    const g = await readGame();
    const r = g.public.history.days['2'].squadResults.sq_2_1;
    assert.equal(r.outcome, 'SABOTAGED');
    assert.equal(r.tempted, true);
    assert.match(r.summary, /came back dirty: someone sabotaged it or grabbed extra Gold/);
    assert.equal(r.dangerDelta, 0, 'a dirty team never shows its own danger change');
    assert.equal(g.public.dangerMeter, 30);
    assert.equal(g.public.players.u3.dirtyCash, 100 + engine.GREED_GOLD);
    assert.equal(g.public.players.u4.dirtyCash, 100, 'teammates get nothing');
  });

  it('a sabotaged team reads exactly the same as a greedy one', async () => {
    await seed(
      midday('the_armoury_run', ['u1', 'u3', 'u4'], {
        u1: { choice: 'Carry Light Satchel', sabotage: true },
        u3: { choice: 'Carry Light Satchel', sabotage: false },
      }, on)
    );
    await advance();
    const r = (await readGame()).public.history.days['2'].squadResults.sq_2_1;
    assert.match(r.summary, /^Crew A came back dirty: someone sabotaged it or grabbed extra Gold\.$/);
    assert.equal(r.dangerDelta, 0);
  });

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

  it('deals it at dawn, passes on lock-in, and a dirty card spoils the mission', async () => {
    await seed(makeGame({ phase: 'NIGHT', day: 1, extra: (g) => (g.config.handoff = true) }));
    await advance();
    let g = await readGame();
    assert.equal(g.public.day, 2);
    const sq = g.public.currentSquads.find((s: any) => s.handoff);
    assert.ok(sq, 'one team gets the handoff');
    assert.equal(sq.missionId, 'handoff_mafia');
    const { courierUid, receiverUid } = sq.handoff;
    const hand = g.secrets[courierUid].handoff.hand;
    assert.equal(hand.length, 3);
    assert.equal(g.secrets[receiverUid].handoff.hand ?? null, null, 'the receiver waits for the pass');
    assert.equal(g.public.currentSquads.some((s: any) => s.hand), false, 'cards never go public');

    // Courier keeps a dirty card (throws a clean one away), receiver plays a dirty one
    const clean = hand.indexOf('C');
    await db.ref(`games/${GAME_ID}/public/phase`).set('MIDDAY');
    await db.ref(`games/${GAME_ID}/submissions/day_2/mission/${courierUid}`).set({ choice: `DISCARD:${clean}`, sabotage: false });
    assert.equal(await engine.passHandoffCardsServer(GAME_ID, courierUid), receiverUid);
    g = await readGame();
    const passed = g.secrets[receiverUid].handoff.hand;
    assert.equal(passed.length, 2);
    assert.equal(await engine.passHandoffCardsServer(GAME_ID, courierUid), null, 'the pass is final');

    const dirty = passed.indexOf('D');
    await db.ref(`games/${GAME_ID}/submissions/day_2/mission/${receiverUid}`).set({ choice: `PLAY:${dirty}`, sabotage: false });
    await db.ref(`games/${GAME_ID}/public/phaseEndsAt`).set(Date.now() - 1000);
    await advance();
    g = await readGame();
    const r = g.public.history.days['2'].squadResults[sq.squadId];
    assert.equal(r.outcome, 'SABOTAGED');
    assert.equal(r.handoff.card, 'dirty');
    assert.match(r.summary, /a dirty card was played\. .+ passed two cards to /);
    assert.equal(g.serverMeta?.handoff ?? null, null, 'cards cleared after the mission');

    const copy = THEMES.mafia.copy.pg;
    const pack = buildClues({ ...g.public, phase: 'EVENING' }, { ...g.config, evidenceAids: true }, copy);
    const clue = pack.clues.find((c) => c.id.startsWith('sab_'));
    assert.match(clue!.meaning, /chose the dirty one/);
  });
});
