// Small-table rules and the per-game rules version. A game keeps the rules it was dealt with,
// so deploying a balance change never alters a game people are already playing.
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { GAME_ID, makeGame } from './helpers/gameFixture.ts';
import { getActiveFeatures } from '../src/config/unlocks.ts';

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

const smallScaling = (g: any, n: number) => {
  g.config.scaling = {
    ...g.config.scaling,
    hiddenCount: n >= 7 ? 2 : 1,
    targetDays: n <= 5 ? 3 : 4,
    dailySquads: 2,
    day1Mercy: true,
    nightMode: n <= 5 ? 'COMPROMISE' : 'STANDARD',
  };
  if (n < 7) g.secrets.u2 = { ...g.secrets.u2, faction: 'LOYAL', roleId: 'soldier' };
};

const eveningVotes = (votes: Record<string, string>) => ({
  day_1: { vote: Object.fromEntries(Object.entries(votes).map(([u, t]) => [u, { targetUid: t, changesCount: 1 }])) },
});

describe('Day-1 warning vote (new games, 4–6 players)', () => {
  it('keeps the top-voted player in and marks them, whichever side they are on', async () => {
    await seed(
      makeGame({
        phase: 'EVENING',
        day: 1,
        playerCount: 5,
        submissions: eveningVotes({ u2: 'u1', u3: 'u1', u4: 'u1', u5: 'u2', u1: 'u2' }),
        extra: (g) => smallScaling(g, 5),
      })
    );
    await advance();
    const g = await readGame();
    assert.equal(g.public.players.u1.status, 'ACTIVE', 'the lone Hidden survives the warning vote');
    assert.equal(g.public.players.u1.warnedDay, 1);
    assert.equal(g.public.history.days['1'].eliminatedUid ?? null, null);
    assert.match(g.public.history.days['1'].eliminatedReason, /warning vote/);
  });

  it('does not apply to games dealt before the update', async () => {
    await seed(
      makeGame({
        phase: 'EVENING',
        day: 1,
        playerCount: 5,
        rulesVersion: null,
        submissions: eveningVotes({ u2: 'u1', u3: 'u1', u4: 'u1', u5: 'u2', u1: 'u2' }),
        extra: (g) => smallScaling(g, 5),
      })
    );
    await advance();
    const g = await readGame();
    assert.equal(g.public.players.u1.status, 'ELIMINATED');
  });

  it('only applies on day 1 and at 6 players or fewer', async () => {
    await seed(
      makeGame({
        phase: 'EVENING',
        day: 1,
        playerCount: 7,
        submissions: eveningVotes({ u3: 'u1', u4: 'u1', u5: 'u1', u6: 'u2' }),
        extra: (g) => smallScaling(g, 7),
      })
    );
    await advance();
    assert.equal((await readGame()).public.players.u1.status, 'ELIMINATED');
  });
});

describe('Small-table fairness (all games, including ones already running)', () => {
  it('lets Compromised players vote at 7 or fewer players', async () => {
    await seed(
      makeGame({
        phase: 'EVENING',
        day: 2,
        playerCount: 5,
        rulesVersion: null,
        statuses: { u3: 'COMPROMISED', u4: 'COMPROMISED' },
        submissions: { day_2: { vote: { u3: { targetUid: 'u1', changesCount: 1 }, u4: { targetUid: 'u1', changesCount: 1 }, u1: { targetUid: 'u5', changesCount: 1 } } } },
        extra: (g) => smallScaling(g, 5),
      })
    );
    await advance();
    assert.equal((await readGame()).public.players.u1.status, 'ELIMINATED', 'two Compromised votes counted');
  });

  it('removes inactive players after 3 missed votes instead of 2 at small tables', async () => {
    const game = makeGame({ phase: 'EVENING', day: 2, playerCount: 6, rulesVersion: null, extra: (g) => smallScaling(g, 6) });
    game.public.players.u6.afkMisses = 1;
    await seed(game);
    await advance();
    let g = await readGame();
    assert.equal(g.public.players.u6.status, 'ACTIVE', 'second miss is forgiven');
    assert.equal(g.public.players.u6.afkMisses, 2);
  });
});

describe('Small squads (new games, 4–5 players)', () => {
  it('splits 5 players into two squads, but keeps one squad for older games', async () => {
    for (const [rv, expected] of [[2, 2], [null, 1]] as const) {
      await seed(makeGame({ phase: 'NIGHT', day: 1, playerCount: 5, rulesVersion: rv, extra: (g) => smallScaling(g, 5) }));
      await advance();
      const g = await readGame();
      assert.equal(g.public.phase, 'MORNING');
      assert.equal(g.public.currentSquads.length, expected, `rules ${rv}`);
    }
  });
});

describe('Rules version keeps a running game unchanged', () => {
  it('still pays no-shows in games dealt before the update', async () => {
    await seed(
      makeGame({
        phase: 'MIDDAY',
        day: 2,
        rulesVersion: null,
        submissions: { day_2: { mission: { u3: { choice: 'x', sabotage: false } } } },
        extra: (g) => {
          g.public.currentSquads = [{ squadId: 'sq_2_1', name: 'Crew A', memberUids: ['u3', 'u4'], leadUid: 'u3', missionId: 'the_laundry' }];
        },
      })
    );
    await advance();
    const g = await readGame();
    assert.equal(g.public.players.u4.dirtyCash, g.public.players.u3.dirtyCash);
  });

  it('keeps the old unlock days for older games and the new ones for new games', () => {
    const base: any = { theme: 'mafia', preset: 'standard', progressiveUnlocks: true, scaling: { targetDays: 4 } };
    assert.equal(getActiveFeatures(base, 1).specialists, false, 'old game: powers from day 2');
    assert.equal(getActiveFeatures({ ...base, rulesVersion: 2 }, 1).specialists, true, 'new game: powers from night 1');
    const five: any = { ...base, scaling: { targetDays: 5 } };
    assert.equal(getActiveFeatures(five, 2).signatureMechanic, false);
    assert.equal(getActiveFeatures({ ...five, rulesVersion: 2 }, 2).signatureMechanic, true);
  });

  it('plays a full day of a game saved by the previous server version', async () => {
    // What a live game looks like after the old server: no rules version, no Back snapshots,
    // no rolesFinal flag, no scheduler index, and Firebase has dropped empty ledger lists.
    const game = makeGame({ phase: 'NIGHT', day: 1, rulesVersion: null });
    for (const s of Object.values<any>(game.secrets)) delete s.powerResults;
    delete game.serverMeta;
    game.submissions = { day_1: { night: { u1: { targetUid: 'u3' }, u2: { targetUid: 'u3' }, u5: { targetUid: null, suspectPick: 'u1' } } } };
    await seed(game);
    const roles = JSON.stringify((await readGame()).secrets, ['faction']);
    const phases: string[] = [];
    for (let i = 0; i < 5; i++) {
      await advance();
      phases.push((await readGame()).public.phase);
    }
    const g = await readGame();
    assert.deepEqual(phases, ['MORNING', 'MIDDAY', 'EVENING', 'REVEAL', 'NIGHT']);
    assert.equal(JSON.stringify(g.secrets, ['faction']), roles, 'roles are never re-dealt');
    assert.equal(g.config.rulesVersion, undefined, 'the running game keeps its rules');
    assert.match(g.secrets.u5.powerResults[0].summary, /marked Player 1/);
  });
});
