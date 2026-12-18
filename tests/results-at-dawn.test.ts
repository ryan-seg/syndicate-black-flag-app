// "Results at dawn": which team was sabotaged, pay and healing stay secret until the next
// morning. The Danger Meter still moves when missions close.
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { GAME_ID, makeGame } from './helpers/gameFixture.ts';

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

// 5 players: u1 is the only Hidden. Team A (u1, u2) is sabotaged; team B (u3, u4, u5) is clean
// and u3 is injured.
const missionDay = (opts: { resultsAtDawn?: boolean; rulesVersion?: number; votes?: Record<string, string> } = {}) =>
  makeGame({
    phase: 'MIDDAY',
    day: 2,
    playerCount: 5,
    rulesVersion: opts.rulesVersion ?? 4,
    statuses: { u3: 'COMPROMISED' },
    submissions: {
      day_2: {
        mission: {
          u1: { choice: 'x', sabotage: true },
          u2: { choice: 'x', sabotage: false },
          u3: { choice: 'x', sabotage: false },
          u4: { choice: 'x', sabotage: false },
          u5: { choice: 'x', sabotage: false },
        },
        ...(opts.votes
          ? { vote: Object.fromEntries(Object.entries(opts.votes).map(([u, t]) => [u, { targetUid: t, changesCount: 1 }])) }
          : {}),
      },
    },
    extra: (g) => {
      g.secrets.u2 = { ...g.secrets.u2, faction: 'LOYAL', roleId: 'soldier' };
      if (typeof opts.resultsAtDawn === 'boolean') g.config.resultsAtDawn = opts.resultsAtDawn;
      g.config.compromisedPenalty = false;
      g.public.dangerMeter = 20;
      g.public.currentSquads = [
        { squadId: 'sq_2_1', name: 'Team A', memberUids: ['u1', 'u2'], leadUid: 'u1', missionId: 'the_laundry' },
        { squadId: 'sq_2_2', name: 'Team B', memberUids: ['u3', 'u4', 'u5'], leadUid: 'u3', missionId: 'the_laundry' },
      ];
    },
  });

describe('Results at dawn', () => {
  it('holds back team results, pay and healing when missions close', async () => {
    await seed(missionDay({ resultsAtDawn: true }));
    await advance(); // missions close -> evening
    const g = await readGame();
    assert.equal(g.public.phase, 'EVENING');
    assert.ok(g.public.dangerMeter > 20, 'the meter still rises straight away');
    assert.equal(g.public.history.days['2'].squadResults ?? null, null, 'no team results yet');
    assert.ok(g.public.history.days['2'].resultsPending.dangerChange > 0);
    assert.equal(g.public.players.u4.dirtyCash, 100, 'no pay yet');
    assert.equal(g.public.players.u3.status, 'COMPROMISED', 'not healed yet');
    assert.equal(Object.values(g.secrets.u4.powerResults ?? {}).length, 0, 'no receipt yet');
    assert.equal(g.secrets.u3.notices ?? null, null, 'no healed pop-up yet');
    assert.ok(g.serverMeta.dawnResults, 'kept privately on the server');
  });

  it('reveals everything at dawn', async () => {
    await seed(missionDay({ resultsAtDawn: true }));
    await advance(); // -> evening
    await advance(); // -> night (opens with the ballot reveal)
    await advance(); // -> day 3 mission
    const g = await readGame();
    assert.equal(g.public.phase, 'MIDDAY');
    const results = Object.values<any>(g.public.history.days['2'].squadResults);
    assert.equal(results.find((r) => r.name === 'Team A').outcome, 'SABOTAGED');
    assert.equal(results.find((r) => r.name === 'Team B').outcome, 'CLEAN');
    assert.equal(g.public.history.days['2'].resultsAtDawn, true);
    assert.equal(g.public.history.days['2'].resultsPending ?? null, null);
    assert.ok(g.public.players.u4.dirtyCash > 100, 'clean team paid at dawn');
    assert.equal(g.public.players.u2.dirtyCash, 100, 'sabotaged team not paid');
    assert.equal(g.public.players.u3.status, 'COMPROMISED', 'clean missions no longer heal');
    assert.ok(Object.values<any>(g.secrets.u4.powerResults).some((r) => /clean mission/.test(r.summary)));
    assert.equal(g.serverMeta.dawnResults ?? null, null);
  });

  it('still shows the results if the game ends at the evening vote', async () => {
    await seed(missionDay({ resultsAtDawn: true, votes: { u2: 'u1', u3: 'u1', u4: 'u1', u5: 'u1', u1: 'u2' } }));
    await advance(); // -> evening
    await advance(); // -> result
    const g = await readGame();
    assert.equal(g.public.phase, 'DEBRIEF');
    assert.equal(g.public.winner, 'LOYAL');
    assert.equal(Object.keys(g.public.history.days['2'].squadResults).length, 2);
  });

  it('Back from the evening drops the held-back results', async () => {
    await seed(missionDay({ resultsAtDawn: true }));
    await advance();
    await engine.rewindGamePhaseServer(GAME_ID);
    const g = await readGame();
    assert.equal(g.public.phase, 'MIDDAY');
    assert.equal(g.serverMeta?.dawnResults ?? null, null);
  });

  it('leaves older games as they were unless the host switches it on', async () => {
    await seed(missionDay({ rulesVersion: 4 }));
    await advance();
    const g = await readGame();
    assert.equal(Object.keys(g.public.history.days['2'].squadResults).length, 2);
    assert.ok(g.public.players.u4.dirtyCash > 100);
    assert.equal(g.public.players.u3.status, 'COMPROMISED', 'clean missions no longer heal');
  });

  it('is on by default only for new 5-player games', () => {
    assert.equal(engine.resultsAtDawn({ rulesVersion: 5 }, 5), true);
    assert.equal(engine.resultsAtDawn({ rulesVersion: 5 }, 4), false);
    assert.equal(engine.resultsAtDawn({ rulesVersion: 5 }, 6), false);
    assert.equal(engine.resultsAtDawn({ rulesVersion: 4 }, 5), false);
    assert.equal(engine.resultsAtDawn({ rulesVersion: 4, resultsAtDawn: true }, 5), true);
    assert.equal(engine.resultsAtDawn({ rulesVersion: 5, resultsAtDawn: false }, 5), false);
  });
});
