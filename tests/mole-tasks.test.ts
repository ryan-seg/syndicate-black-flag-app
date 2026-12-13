// Secret tasks for the Hidden, call-outs, and the shared prize pot.
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { GAME_ID, makeGame } from './helpers/gameFixture.ts';
import {
  assignMoleTasks,
  checkCallOut,
  CALLOUTS_PER_GAME,
  potDeltaForSquad,
  settleMoleTasks,
  splitPrizePot,
} from '../server/src/moleTasks.ts';

let engine: typeof import('../server/src/engine.ts');
let db: FakeRtdb;
beforeEach(async () => {
  engine ??= await import('../server/src/engine.ts');
  db = new FakeRtdb();
  engine.setEngineDatabase(() => db as any);
});
afterEach(() => engine.setEngineDatabase(null));
const read = async () => (await db.ref(`games/${GAME_ID}`).get()).val();

const players = {
  m: { uid: 'm', displayName: 'Mo', status: 'ACTIVE' },
  a: { uid: 'a', displayName: 'Ana', status: 'ACTIVE' },
  b: { uid: 'b', displayName: 'Ben', status: 'ELIMINATED' },
};
const secrets: any = { m: { faction: 'HIDDEN' }, a: { faction: 'LOYAL' }, b: { faction: 'LOYAL' } };

describe('Secret tasks', () => {
  it('only living Hidden players get a task, naming a living non-Hidden player', () => {
    const u = assignMoleTasks(players, secrets, 2, () => 0);
    assert.deepEqual(Object.keys(u), ['secrets/m/moleTask']);
    const task = u['secrets/m/moleTask'];
    assert.equal(task.day, 2);
    assert.equal(task.status, 'OPEN');
    assert.ok(!task.text.includes('{name}'));
    if (task.targetUid) assert.equal(task.targetUid, 'a');
  });

  it('never repeats yesterday\'s task', () => {
    const first = assignMoleTasks(players, secrets, 2, () => 0)['secrets/m/moleTask'];
    const next = assignMoleTasks(players, { ...secrets, m: { faction: 'HIDDEN', moleTask: first } }, 3, () => 0)[
      'secrets/m/moleTask'
    ];
    assert.notEqual(next.id, first.id);
  });

  it('pays a done task with an Extra Ballot, not a foiled one, and reports only counts', () => {
    const s = {
      m: { faction: 'HIDDEN', moleTask: { day: 2, status: 'DONE' } },
      n: { faction: 'HIDDEN', moleTask: { day: 2, status: 'FOILED' } },
      o: { faction: 'HIDDEN', moleTask: { day: 2, status: 'OPEN' } },
      old: { faction: 'HIDDEN', moleTask: { day: 1, status: 'DONE' } },
    };
    const r = settleMoleTasks(s, 2);
    assert.deepEqual(r.report, { done: 1, foiled: 1 });
    assert.deepEqual(r.rewarded, ['m']);
    assert.equal(r.updates['secrets/m/activePerks/extraBallot'], true);
    assert.equal(r.updates['secrets/n/activePerks/extraBallot'], undefined);
    assert.equal(r.updates['secrets/old/moleTask/settled'], undefined);
  });
});

describe('Call-outs', () => {
  const s = (extra: any = {}) => ({
    m: { faction: 'HIDDEN', moleTask: { day: 2, status: 'DONE' } },
    a: { faction: 'LOYAL', ...extra },
    b: { faction: 'LOYAL' },
  });
  const ps = { ...players, b: { ...players.b, status: 'ACTIVE' } };

  it('foils a Hidden player with a task today; a call on anyone else does nothing', () => {
    assert.deepEqual(checkCallOut('MIDDAY', 2, 'a', 'm', ps, s()), { ok: true, foils: true });
    assert.deepEqual(checkCallOut('MIDDAY', 2, 'a', 'b', ps, s()), { ok: true, foils: false });
  });

  it('allows one a day, a limited number per game, in day phases only', () => {
    assert.equal(checkCallOut('NIGHT', 2, 'a', 'm', ps, s()).ok, false);
    assert.equal(checkCallOut('MIDDAY', 2, 'a', 'm', ps, s({ calloutDay: 2 })).ok, false);
    assert.equal(checkCallOut('MIDDAY', 2, 'a', 'm', ps, s({ calloutsUsed: CALLOUTS_PER_GAME })).ok, false);
    assert.equal(checkCallOut('MIDDAY', 2, 'a', 'a', ps, s()).ok, false);
  });
});

describe('Prize pot', () => {
  it('clean adds, sabotage takes, a missed target adds less', () => {
    assert.equal(potDeltaForSquad('CLEAN'), 100);
    assert.equal(potDeltaForSquad('CLEAN', true), 50);
    assert.equal(potDeltaForSquad('SABOTAGED'), -50);
  });

  it("goes to the winning side's survivors", () => {
    const r = splitPrizePot(301, 'LOYAL', players, secrets);
    assert.deepEqual(r.winnerUids, ['a']);
    assert.equal(r.share, 301);
    assert.deepEqual(splitPrizePot(200, 'HIDDEN', players, secrets).winnerUids, ['m']);
  });
});

describe('Engine: tasks and pot over a day', () => {
  it('missions move the pot, a new day hands out tasks, and the night settles them', async () => {
    const game = makeGame({
      phase: 'MIDDAY',
      day: 2,
      submissions: { day_2: { mission: { u3: { choice: 'A' }, u4: { choice: 'A' } } } },
      extra: (g) => {
        g.public.currentSquads = [
          { squadId: 'sq1', name: 'Team 1', memberUids: ['u3', 'u4'], missionId: 'two_truths' },
          { squadId: 'sq2', name: 'Team 2', memberUids: ['u1', 'u5'], missionId: 'two_truths' },
        ];
        g.submissions.day_2.mission.u1 = { choice: 'A', sabotage: true };
        g.public.prizePot = 20;
      },
    });
    await db.ref(`games/${GAME_ID}`).set(game);
    await engine.advanceGamePhaseServer(GAME_ID, { force: true }); // MIDDAY -> EVENING
    let g = await read();
    assert.equal(g.public.phase, 'EVENING');
    assert.equal(g.public.prizePot, 20 + 100 - 50);

    // Give u1 (Hidden) a finished task, then run the vote and the reveal
    await db.ref(`games/${GAME_ID}/secrets/u1/moleTask`).set({ day: 2, id: 'gif', text: 't', status: 'DONE' });
    await engine.advanceGamePhaseServer(GAME_ID, { force: true }); // EVENING -> REVEAL
    await engine.advanceGamePhaseServer(GAME_ID, { force: true }); // REVEAL -> NIGHT
    g = await read();
    assert.equal(g.public.phase, 'NIGHT');
    assert.deepEqual(g.public.history.days['2'].moleTaskReport, { done: 1, foiled: 0 });
    assert.equal(g.secrets.u1.activePerks.extraBallot, true);

    await engine.advanceGamePhaseServer(GAME_ID, { force: true }); // NIGHT -> MORNING day 3
    g = await read();
    assert.equal(g.public.day, 3);
    for (const uid of ['u1', 'u2']) {
      if (g.public.players[uid].status === 'ACTIVE') assert.equal(g.secrets[uid].moleTask.day, 3);
    }
    assert.equal(g.secrets.u3.moleTask ?? null, null, 'Loyal players get no task');
  });

  it('the host can switch both off', async () => {
    const game = makeGame({
      phase: 'NIGHT',
      day: 2,
      extra: (g) => {
        g.config.moleTasks = false;
        g.config.prizePot = false;
      },
    });
    await db.ref(`games/${GAME_ID}`).set(game);
    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    const g = await read();
    assert.equal(g.public.phase, 'MORNING');
    assert.equal(g.secrets.u1.moleTask ?? null, null);
  });
});
