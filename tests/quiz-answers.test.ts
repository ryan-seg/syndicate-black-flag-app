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

describe('Estimates, Group Sync and code puzzles', () => {
  it('pays estimates within the tolerance in full', () => {
    const ctx = { day: 1, squadId: 's', thresholdHit: false };
    assert.equal(engine.cleanMissionReward('castle_gold_estimate', 'EST:13', ctx), 120);
    assert.equal(engine.cleanMissionReward('castle_gold_estimate', 'EST:25', ctx), 90);
    assert.equal(engine.cleanMissionReward('nyc_blackout_estimate', 'EST:1977', ctx), 120);
    assert.equal(engine.cleanMissionReward('nyc_blackout_estimate', 'EST:1978', ctx), 90);
  });

  it('finds the Group Sync pick only when more than half agree', () => {
    assert.deepEqual(engine.syncPick(['Ana', 'Ana', 'Ben']), { pick: 'Ana', matched: 2 });
    assert.deepEqual(engine.syncPick(['Ana', 'Ben']), { pick: '', matched: 0 });
    assert.deepEqual(engine.syncPick(['Ana', 'Ana', 'Ben', 'Cat']), { pick: '', matched: 0 });
    const ctx = { day: 1, squadId: 's', thresholdHit: false, squadChoices: ['Ana', 'Ana', 'Ben'] };
    assert.equal(engine.cleanMissionReward('torchlight_march', 'Ana', ctx), 100);
    assert.equal(engine.cleanMissionReward('torchlight_march', 'Ben', ctx), 75);
  });

  it('reveals the answer to estimates, codes and Group Sync', () => {
    const est = engine.missionAnswerReveal({ missionId: 'castle_gold_estimate' }, undefined, ['EST:11', 'EST:20']);
    assert.deepEqual(est, { kind: 'estimate', answer: 12.4, unit: 'kg', closest: 11, correct: 1, total: 2 });
    const code = engine.missionAnswerReveal({ missionId: 'midtown_numbers' }, undefined, ['482', '111']);
    assert.deepEqual(code, { kind: 'code', answer: '482', correct: 1, total: 2 });
    const sync = engine.missionAnswerReveal({ missionId: 'torchlight_march' }, undefined, ['Ana', 'Ana']);
    assert.deepEqual(sync, { kind: 'sync', pick: 'Ana', matched: 2, total: 2 });
  });
});

describe('Two Truths subject choice', () => {
  const facts = (who: string) => ({ twoTruths: { truths: [`${who} t1`, `${who} t2`], lie: `${who} lie` } });
  const players = Object.fromEntries(['u1', 'u2', 'u3', 'u4'].map((u) => [u, { uid: u, displayName: u.toUpperCase() }]));

  it("never gives a team one of its own members' facts when someone else filled them in", () => {
    for (let i = 0; i < 50; i++) {
      const clue: any = engine.buildTwoTruthsClueFor({ u1: facts('u1'), u2: facts('u2'), u3: facts('u3') }, players, ['u1', 'u2'], new Set());
      assert.equal(clue.subjectUid, 'u3');
      assert.equal(clue.playerName, 'U3');
      assert.deepEqual([...clue.statements].sort(), ['u3 lie', 'u3 t1', 'u3 t2']);
    }
  });

  it('gives each team a different person where it can', () => {
    for (let i = 0; i < 50; i++) {
      const used = new Set<string>();
      const intake = { u1: facts('u1'), u2: facts('u2'), u3: facts('u3'), u4: facts('u4') };
      const a: any = engine.buildTwoTruthsClueFor(intake, players, ['u1', 'u2'], used);
      const b: any = engine.buildTwoTruthsClueFor(intake, players, ['u3', 'u4'], used);
      assert.notEqual(a.subjectUid, b.subjectUid);
      assert.ok(!['u1', 'u2'].includes(a.subjectUid));
      assert.ok(!['u3', 'u4'].includes(b.subjectUid));
    }
  });

  it("falls back to a team member only when nobody else has facts", () => {
    const clue: any = engine.buildTwoTruthsClueFor({ u1: facts('u1') }, players, ['u1', 'u2'], new Set());
    assert.equal(clue.subjectUid, 'u1');
  });
});

describe("Organiser fix for a team given its own member's Two Truths", () => {
  const facts = (who: string) => ({ twoTruths: { truths: [`${who} t1`, `${who} t2`], lie: `${who} lie` } });

  it("gives the team someone else's statements and clears their answers", async () => {
    await db.ref(`games/${GAME_ID}`).set(
      makeGame({
        phase: 'MIDDAY',
        day: 2,
        submissions: {
          day_0: { intake: { u3: facts('u3'), u5: facts('u5') } },
          day_2: { mission: { u4: { choice: 'u3 t1', sabotage: false }, u6: { choice: 'x', sabotage: false } } },
        },
        extra: (g) => {
          g.public.players.u4.hasSubmittedPhase = true;
          g.public.currentSquads = [
            {
              squadId: 'sq_2_1', name: 'Crew A', memberUids: ['u3', 'u4'], missionId: 'two_truths_parlour',
              twoTruthsClue: { playerName: 'Player 3', statements: ['u3 t1', 'u3 lie', 'u3 t2'] },
            },
            { squadId: 'sq_2_2', name: 'Crew B', memberUids: ['u5', 'u6'], missionId: 'the_laundry' },
          ];
          g.serverMeta.missionAnswers = { sq_2_1: 'u3 lie' };
        },
      })
    );
    const res = await engine.repickOwnTwoTruthsServer(db.ref(`games/${GAME_ID}`) as any);
    assert.deepEqual(res.teams, ['Crew A']);
    const g = (await db.ref(`games/${GAME_ID}`).get()).val();
    const clue = g.public.currentSquads[0].twoTruthsClue;
    assert.equal(clue.subjectUid, 'u5');
    assert.equal(clue.playerName, 'Player 5');
    assert.ok(!('__answer' in clue), 'the lie stays on the server');
    assert.equal(g.serverMeta.missionAnswers.sq_2_1, 'u5 lie');
    assert.equal(g.submissions.day_2.mission.u4 ?? null, null, 'old answer cleared');
    assert.equal(g.public.players.u4.hasSubmittedPhase, false);
    assert.ok(g.submissions.day_2.mission.u6, 'other team untouched');
  });

  it('does nothing when no team has its own facts', async () => {
    await db.ref(`games/${GAME_ID}`).set(
      makeGame({
        phase: 'MIDDAY',
        day: 2,
        extra: (g) => {
          g.public.currentSquads = [
            {
              squadId: 'sq_2_1', name: 'Crew A', memberUids: ['u3', 'u4'], missionId: 'two_truths_parlour',
              twoTruthsClue: { playerName: 'Player 5', subjectUid: 'u5', statements: ['a', 'b', 'c'] },
            },
          ];
        },
      })
    );
    const res = await engine.repickOwnTwoTruthsServer(db.ref(`games/${GAME_ID}`) as any);
    assert.deepEqual(res.teams, []);
  });
});
