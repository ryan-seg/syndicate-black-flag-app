// Fire-Pit revote runoff on tied Banish votes + mission question display helper.
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { GAME_ID, makeGame } from './helpers/gameFixture.ts';
import { THEMES } from '../src/config/themes.ts';
import { buildNotableEvent } from '../src/services/notableEvents.ts';
import { missionQuestionText } from '../src/services/missionQuestion.ts';
import { buildCaseFile } from '../src/services/caseFile.ts';

let engine: typeof import('../server/src/engine.ts');
let db: FakeRtdb;

beforeEach(async () => {
  engine ??= await import('../server/src/engine.ts');
  db = new FakeRtdb();
  engine.setEngineDatabase(() => db as any);
});
afterEach(() => engine.setEngineDatabase(null));

const copy = THEMES.traitors.copy.pg;

function makeFinaleGame() {
  const g = makeGame({ phase: 'FINALE', day: 3, playerCount: 4 });
  g.config.firePitFinale = true;
  g.public.players.u1.status = 'ACTIVE';
  g.public.players.u2.status = 'ACTIVE';
  g.public.players.u3.status = 'ACTIVE';
  g.public.players.u4.status = 'ACTIVE';
  g.secrets.u1 = { faction: 'LOYAL', roleId: 'faithful', powerUsed: false, powerResults: [], isRecruited: false };
  g.secrets.u2 = { faction: 'HIDDEN', roleId: 'traitor', powerUsed: false, powerResults: [], isRecruited: false };
  g.secrets.u3 = { faction: 'LOYAL', roleId: 'faithful', powerUsed: false, powerResults: [], isRecruited: false };
  g.secrets.u4 = { faction: 'LOYAL', roleId: 'faithful', powerUsed: false, powerResults: [], isRecruited: false };
  return g;
}

describe('Fire-Pit revote runoff', () => {
  it('opens a revote runoff on the first tie, then banishes the winner when the revote breaks the tie', async () => {
    const g = makeFinaleGame();
    // 2 votes for u2, 2 votes for u3 -> tie!
    g.submissions = {
      day_3: {
        vote: {
          u1: { targetUid: 'u2' },
          u3: { targetUid: 'u2' },
          u2: { targetUid: 'u3' },
          u4: { targetUid: 'u3' },
        },
      },
    };
    for (const u of ['u1', 'u2', 'u3', 'u4']) g.public.players[u].hasSubmittedPhase = true;
    const ref = db.ref(`games/${GAME_ID}`);
    await ref.set(g);

    // First resolution: should open runoff, eliminate nobody
    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    let state = (await ref.get()).val();
    assert.equal(state.public.phase, 'FINALE');
    assert.deepEqual([...state.public.firePitRunoffUids].sort(), ['u2', 'u3']);
    assert.equal(state.public.players.u2.status, 'ACTIVE');
    assert.equal(state.public.players.u3.status, 'ACTIVE');
    assert.equal(state.public.players.u1.hasSubmittedPhase, false);
    assert.equal(state.submissions?.day_3?.vote ?? null, null);

    // Notable-event popup announces the runoff
    const evt = buildNotableEvent(state.public, state.config, copy);
    assert.ok(evt);
    assert.match(evt!.eyebrow, /REVOTE RUNOFF/i);
    assert.match(evt!.title, /Player 2/);
    assert.match(evt!.title, /Player 3/);

    // Revote: u4 switches to u2 -> u2 is banished (3-1), last Traitor is out -> Loyal win!
    await ref.update({
      'submissions/day_3/vote': {
        u1: { targetUid: 'u2' },
        u3: { targetUid: 'u2' },
        u4: { targetUid: 'u2' },
        u2: { targetUid: 'u3' },
      },
    });
    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    state = (await ref.get()).val();
    assert.equal(state.public.players.u2.status, 'ELIMINATED');
    assert.equal(state.public.firePitRunoffUids ?? null, null);
    assert.equal(state.public.phase, 'DEBRIEF');
    assert.equal(state.public.winner, 'LOYAL');
  });

  it('falls back to tie-breaker if the revote runoff ties a second time', async () => {
    const g = makeFinaleGame();
    g.public.firePitRunoffUids = ['u2', 'u3'];
    // Still tied 2-2 in the runoff
    g.submissions = {
      day_3: {
        vote: {
          u1: { targetUid: 'u2' },
          u3: { targetUid: 'u2' },
          u2: { targetUid: 'u3' },
          u4: { targetUid: 'u3' },
        },
      },
    };
    const ref = db.ref(`games/${GAME_ID}`);
    await ref.set(g);

    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    const state = (await ref.get()).val();
    const elim = ['u2', 'u3'].filter((u) => state.public.players[u].status === 'ELIMINATED');
    assert.equal(elim.length, 1, 'exactly one of the tied runoff players must be banished');
    assert.equal(state.public.firePitRunoffUids ?? null, null);
  });
});

describe('Mission question display', () => {
  it('resolves the mission question for quiz, two-truths, cipher, and tactical missions', () => {
    const quiz = missionQuestionText(
      {
        missionId: 'breakfast_alibis',
        answerReveal: {
          kind: 'quiz',
          prompt: 'What is your guilty pleasure?',
          answer: 'Reality TV',
          writer: 'Ana',
          correct: 2,
          total: 3,
        },
      },
      undefined
    );
    assert.equal(quiz, 'Breakfast Alibis: “What is your guilty pleasure?”');

    const twoTruths = missionQuestionText(
      {
        missionId: 'breakfast_alibis',
        answerReveal: { kind: 'two_truths', playerName: 'Ben', lie: 'I lived in Mars', correct: 1, total: 3 },
      },
      undefined
    );
    assert.equal(twoTruths, "Breakfast Alibis: Spot Ben's lie");

    const cipher = missionQuestionText({ missionId: 'the_bell_tower' }, undefined);
    assert.match(cipher!, /^The Bell Tower: Chime Sequence:/);

    const tactical = missionQuestionText({ missionId: 'the_armoury_run' }, undefined);
    assert.equal(tactical, 'The Armoury Run — Choose your load');
  });

  it('includes the mission question in Case File when missionId is present', () => {
    const pub: any = {
      players: { u1: { uid: 'u1', displayName: 'Ana' }, u2: { uid: 'u2', displayName: 'Ben' } },
      history: {
        days: {
          1: {
            day: 1,
            squads: [{ squadId: 's1', name: 'Team 1', memberUids: ['u1', 'u2'], missionId: 'the_armoury_run' }],
            squadResults: {
              s1: {
                squadId: 's1',
                name: 'Team 1',
                missionId: 'the_armoury_run',
                outcome: 'CLEAN',
                summary: 'Clean.',
                choices: [{ name: 'Ana', answer: 'Carry Heavy Gold Chest' }],
              },
            },
            voteRevealOrder: [],
            eliminatedReason: null,
            nightSummary: null,
          },
        },
      },
    };
    const days = buildCaseFile(pub);
    assert.equal(days[0].squads[0].question, 'The Armoury Run — Choose your load');
  });
});
