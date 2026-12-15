// Clues to talk about: the morning suspicion board (anonymous count of the private night picks)
// and "who picked what" in each mission (never who sabotaged).
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { GAME_ID, makeGame } from './helpers/gameFixture.ts';
import { tallySuspicion } from '../server/src/extras.ts';

const engine = await import('../server/src/engine.ts');

let db: FakeRtdb;
const seed = (game: any) => db.ref(`games/${GAME_ID}`).set(game);
const readGame = async () => (await db.ref(`games/${GAME_ID}`).get()).val();
const advance = () => engine.advanceGamePhaseServer(GAME_ID, { force: true });

beforeEach(() => {
  db = new FakeRtdb();
  engine.setEngineDatabase(() => db as any);
});
afterEach(() => engine.setEngineDatabase(null));

describe('Suspicion board', () => {
  it('counts picks of players still in, most-suspected first, top three only', () => {
    const players = Object.fromEntries(
      ['a', 'b', 'c', 'd', 'e', 'f'].map((u) => [u, { displayName: u.toUpperCase() }])
    );
    const board = tallySuspicion(
      {
        a: { suspectPick: 'b' },
        c: { suspectPick: 'b' },
        d: { suspectPick: 'c' },
        e: { suspectPick: 'f' }, // f is out
        f: { suspectPick: 'e' },
        b: { suspectPick: 'b' }, // picking yourself never counts
        x: { suspectPick: 'a' }, // not a player
      },
      players,
      (uid) => uid !== 'f'
    );
    assert.deepEqual(board, [
      { uid: 'b', name: 'B', count: 2 },
      { uid: 'c', name: 'C', count: 1 },
      { uid: 'e', name: 'E', count: 1 },
    ]);
  });

  const nightGame = (opts: { off?: boolean } = {}) =>
    makeGame({
      phase: 'NIGHT',
      day: 2,
      playerCount: 5,
      rulesVersion: 6,
      submissions: {
        day_2: {
          night: {
            // u1 is Hidden: their pick counts like anyone else's
            u1: { suspectPick: 'u4' },
            u3: { suspectPick: 'u4' },
            u4: { suspectPick: 'u3' },
            u5: { suspectPick: 'u4' },
          },
        },
      },
      extra: (g) => {
        g.secrets.u2 = { ...g.secrets.u2, faction: 'LOYAL', roleId: 'soldier' };
        if (opts.off) g.config.suspicionBoard = false;
      },
    });

  it('publishes the board with the night news, counting the Hidden picks too', async () => {
    await seed(nightGame());
    await advance(); // night -> morning
    const g = await readGame();
    assert.deepEqual(g.public.history.days['2'].suspicionBoard, [
      { uid: 'u4', name: 'Player 4', count: 3 },
      { uid: 'u3', name: 'Player 3', count: 1 },
    ]);
    // The board never says who picked whom
    assert.ok(!JSON.stringify(g.public.history.days['2'].suspicionBoard).includes('u1'));
  });

  it('can be switched off by the host', async () => {
    await seed(nightGame({ off: true }));
    await advance();
    const g = await readGame();
    assert.equal(g.public.history.days['2'].suspicionBoard ?? null, null);
  });
});

describe('Who picked what in missions', () => {
  const missionGame = (opts: { off?: boolean } = {}) =>
    makeGame({
      phase: 'MIDDAY',
      day: 2,
      playerCount: 5,
      rulesVersion: 4,
      submissions: {
        day_2: {
          mission: {
            u1: { choice: 'Steer left', sabotage: true },
            u2: { choice: 'Steer right', sabotage: false },
            u3: { choice: 'u4', sabotage: false },
            u4: { choice: 'NUM:5', sabotage: false },
          },
        },
      },
      extra: (g) => {
        g.secrets.u2 = { ...g.secrets.u2, faction: 'LOYAL', roleId: 'soldier' };
        g.config.compromisedPenalty = false;
        if (opts.off) g.config.missionChoices = false;
        g.public.currentSquads = [
          { squadId: 'sq_2_1', name: 'Team A', memberUids: ['u1', 'u2'], leadUid: 'u1', missionId: 'the_laundry' },
          { squadId: 'sq_2_2', name: 'Team B', memberUids: ['u3', 'u4', 'u5'], leadUid: 'u3', missionId: 'the_laundry' },
        ];
      },
    });

  it("shows each member's answer, in plain words, and nothing about sabotage", async () => {
    await seed(missionGame());
    await advance(); // missions close
    const g = await readGame();
    const results = g.public.history.days['2'].squadResults;
    assert.deepEqual(results.sq_2_1.choices, [
      { name: 'Player 1', answer: 'Steer left' },
      { name: 'Player 2', answer: 'Steer right' },
    ]);
    // A player id shows as their name; a number pick as the number; no answer = not listed
    assert.deepEqual(results.sq_2_2.choices, [
      { name: 'Player 3', answer: 'Player 4' },
      { name: 'Player 4', answer: '5' },
    ]);
    assert.ok(!JSON.stringify(results.sq_2_1.choices).toLowerCase().includes('sabot'));
  });

  it('can be switched off by the host', async () => {
    await seed(missionGame({ off: true }));
    await advance();
    const g = await readGame();
    assert.equal(g.public.history.days['2'].squadResults.sq_2_1.choices, undefined);
  });

  it('waits for dawn along with the rest of the results when Results at dawn is on', async () => {
    const game = missionGame();
    game.config.resultsAtDawn = true;
    await seed(game);
    await advance(); // missions close: nothing team-specific yet
    let g = await readGame();
    assert.equal(g.public.history.days['2'].squadResults, undefined);
    await advance(); // evening -> reveal
    await advance(); // reveal -> night
    await advance(); // night -> morning
    g = await readGame();
    assert.equal(g.public.history.days['2'].squadResults.sq_2_1.choices.length, 2);
  });
});

describe('formatMissionChoice', () => {
  it('turns stored answers into plain words', () => {
    const players = { u7: { displayName: 'Ana' } };
    assert.equal(engine.formatMissionChoice('the_laundry', 'u7', 1, 's', players), 'Ana');
    assert.equal(engine.formatMissionChoice('the_laundry', 'NUM:4', 1, 's', players), '4');
    assert.equal(engine.formatMissionChoice('the_laundry', '', 1, 's', players), 'no answer');
    assert.equal(engine.formatMissionChoice('the_laundry', 'x'.repeat(60), 1, 's', players).length, 48);
  });
});
