// Player quizzes and Two Truths & a Lie: the right answer is kept private while the mission is
// open, then revealed with the results; a right guess pays in full, a wrong one 75%.
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { GAME_ID, makeGame } from './helpers/gameFixture.ts';

let engine: typeof import('../server/src/engine.ts');
let db: FakeRtdb;
beforeEach(async () => {
  engine ??= await import('../server/src/engine.ts');
  db = new FakeRtdb();
  engine.setEngineDatabase(() => db as any);
});
afterEach(() => engine.setEngineDatabase(null));
const read = async () => (await db.ref(`games/${GAME_ID}`).get()).val();

describe('Quiz answers', () => {
  it('keeps the answer off the public squad list', () => {
    const { squads, keys } = engine.splitMissionAnswers([
      { squadId: 'sq_1_1', triviaClue: { prompt: 'P', answer: 'A', candidateNames: ['X', 'Y'], __answer: 'Y' } },
      { squadId: 'sq_1_2', twoTruthsClue: { playerName: 'Z', statements: ['a', 'b', 'c'], __answer: 'b' } },
      { squadId: 'sq_1_3', triviaClue: null },
    ]);
    assert.deepEqual(keys, { sq_1_1: 'Y', sq_1_2: 'b' });
    assert.equal(JSON.stringify(squads).includes('__answer'), false);
  });

  it('reveals who wrote it when missions close and pays right guesses in full', async () => {
    const game = makeGame({ phase: 'MIDDAY', day: 2, playerCount: 8 });
    const names = Object.fromEntries(Object.values<any>(game.public.players).map((p) => [p.uid, p.displayName]));
    const members = ['u3', 'u4', 'u5'];
    game.public.currentSquads = [
      {
        squadId: 'sq_2_1',
        name: 'Team 1',
        memberUids: members,
        leadUid: 'u3',
        missionId: 'breakfast_alibis',
        triviaClue: { prompt: 'Favourite film?', answer: 'Jaws', candidateNames: [names.u6, names.u7, names.u8] },
      },
    ];
    game.serverMeta = { ...(game.serverMeta || {}), missionAnswers: { sq_2_1: names.u7 } };
    game.submissions = {
      day_2: {
        mission: {
          u3: { choice: names.u7, sabotage: false },
          u4: { choice: names.u6, sabotage: false },
          u5: { choice: names.u7, sabotage: false },
        },
      },
    };
    const cashBefore = Object.fromEntries(members.map((u) => [u, game.public.players[u].dirtyCash || 0]));
    await db.ref(`games/${GAME_ID}`).set(game);

    await engine.advanceGamePhaseServer(GAME_ID, { force: true }); // MIDDAY -> EVENING
    const after = await read();
    const result = after.public.history.days['2'].squadResults.sq_2_1;
    assert.deepEqual(result.answerReveal, {
      kind: 'quiz',
      prompt: 'Favourite film?',
      answer: 'Jaws',
      writer: names.u7,
      correct: 2,
      total: 3,
    });
    assert.equal(after.public.players.u3.dirtyCash - cashBefore.u3, 100);
    assert.equal(after.public.players.u4.dirtyCash - cashBefore.u4, 75);
    assert.equal(after.serverMeta?.missionAnswers ?? null, null);
  });

  it('pays everyone in full when no answer was recorded (squads set before this update)', () => {
    const r = engine.cleanMissionReward('breakfast_alibis', 'Anyone', { day: 1, squadId: 's', thresholdHit: false });
    assert.equal(r, 100);
  });
});
