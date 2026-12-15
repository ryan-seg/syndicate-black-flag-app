// Base game + extras: recommendations by size and experience, size limits at the deal, lobby helpers.
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { GAME_ID, makeGame } from './helpers/gameFixture.ts';
import {
  SETUP_RULES,
  baseGameSetup,
  enforceSetupLimits,
  recommendSetup,
  resolveExperience,
} from '../server/src/setupRules.ts';
import {
  SETUP_GROUPS,
  isBaseGame,
  presetFor,
  setupFromConfig,
  setupWarnings,
} from '../src/config/gameSetup.ts';

describe('Game setup recommendations', () => {
  it('the base game has every extra off', () => {
    const base = baseGameSetup();
    assert.ok(Object.values(base).every((v) => v === false));
    assert.equal(isBaseGame(base), true);
    assert.equal(presetFor(base), 'casual');
  });

  it('first games (new) get only the core helpers: clues, last words, and Mission squad of 3 at 4–7p', () => {
    const r5 = recommendSetup(5, 'new');
    assert.equal(r5.evidenceAids, true);
    assert.equal(r5.dyingDeclarationsEnabled, true);
    assert.equal(r5.missionSquad, true);
    assert.equal(r5.progressiveUnlocks, true);
    assert.equal(r5.specialistsEnabled, false);
    assert.equal(r5.comebacks, false);

    const r8 = recommendSetup(8, 'new');
    assert.equal(r8.missionSquad, false, 'Mission squad of 3 is 4–7 players only');
    assert.equal(r8.evidenceAids, true);
    assert.equal(r8.dyingDeclarationsEnabled, true);
    assert.equal(r8.progressiveUnlocks, true);
    for (const k of [...SETUP_GROUPS[1].keys, ...SETUP_GROUPS[2].keys]) assert.equal(r8[k], false, k);
    assert.deepEqual(setupWarnings(r8, 8, 'new'), []);
  });

  it('settling in adds background drama & Tide, plus Specialists for 17+ players', () => {
    const r8 = recommendSetup(8, 'settling');
    assert.equal(r8.comebacks, true);
    assert.equal(r8.prizePot, true);
    assert.equal(r8.ghostHaunting, true);
    assert.equal(r8.gossipEnabled, true);
    assert.equal(r8.evidenceAids, true);
    assert.equal(r8.specialistsEnabled, false);
    assert.deepEqual(setupWarnings(r8, 8, 'settling'), []);

    const r17 = recommendSetup(17, 'settling');
    assert.equal(r17.specialistsEnabled, true, '17+ groups get Specialists from Stage 2');
    assert.deepEqual(setupWarnings(r17, 17, 'settling'), []);
  });

  it('recommends Mission squad of 3 for 4–7 players at every experience stage and never above 7', () => {
    for (const exp of ['new', 'settling', 'some', 'veteran'] as const) {
      for (let n = 4; n <= 7; n++) {
        assert.equal(recommendSetup(n, exp).missionSquad, true, `${n}p (${exp})`);
      }
      for (let n = 8; n <= 30; n++) {
        assert.equal(recommendSetup(n, exp).missionSquad, false, `${n}p (${exp})`);
      }
    }
  });

  it('experienced groups add everyday tactics & economy, not the veteran twists', () => {
    const r = recommendSetup(8, 'some');
    assert.equal(r.specialistsEnabled, true);
    assert.equal(r.moleTasks, true);
    assert.equal(r.handoff, true);
    assert.equal(r.evidenceAids, false);
    assert.equal(r.nightChoice, false);
    assert.equal(r.blindEliminations, false);
    assert.deepEqual(setupWarnings(r, 8, 'some'), []);
  });

  it('veterans get the twists, but only at sizes where they work', () => {
    const r12 = recommendSetup(12, 'veteran');
    assert.equal(r12.nightChoice, true);
    assert.equal(r12.blindEliminations, true);
    assert.equal(r12.neutralEnabled, true);
    assert.equal(r12.progressiveUnlocks, false);
    const r6 = recommendSetup(6, 'veteran');
    assert.equal(r6.nightChoice, false);
    assert.equal(r6.neutralEnabled, false);
  });

  it('never recommends an extra outside its valid group size across all 4 stages', () => {
    for (const exp of ['new', 'settling', 'some', 'veteran'] as const) {
      for (let n = 4; n <= 30; n++) {
        const r = recommendSetup(n, exp);
        for (const rule of SETUP_RULES) {
          if (n < rule.minPlayers) assert.equal(r[rule.key], false, `${rule.key} at ${n} (${exp})`);
          if (rule.maxPlayers !== undefined && n > rule.maxPlayers) {
            assert.equal(r[rule.key], false, `${rule.key} at ${n} (${exp})`);
          }
        }
        assert.deepEqual(setupWarnings(r, n, exp), [], `warnings at ${n} (${exp})`);
      }
    }
  });

  it('small groups skip whispers and secret tasks', () => {
    const r = recommendSetup(5, 'veteran');
    assert.equal(r.gossipEnabled, false);
    assert.equal(r.moleTasks, false);
  });

  it('resolves all 4 experience stages and defaults unknown to "some"', () => {
    assert.equal(resolveExperience(undefined), 'some');
    assert.equal(resolveExperience('new'), 'new');
    assert.equal(resolveExperience('settling'), 'settling');
    assert.equal(resolveExperience('veteran'), 'veteran');
  });
});

describe('Lobby warnings', () => {
  it('warns when new players are given too much to learn', () => {
    const all = Object.fromEntries(SETUP_RULES.map((r) => [r.key, true])) as any;
    const w = setupWarnings(all, 12, 'new');
    assert.ok(w.some((x) => x.includes('new players')));
  });

  it('warns about blind eliminations with no clue sources, and kill-or-recruit under 8', () => {
    const s = { ...baseGameSetup(), blindEliminations: true, nightChoice: true };
    const w = setupWarnings(s, 7, 'veteran');
    assert.ok(w.some((x) => x.includes('very few clues')));
    assert.ok(w.some((x) => x.includes('under 8')));
  });

  it('lists extras that will switch off unless more people join', () => {
    const s = { ...baseGameSetup(), gossipEnabled: true, neutralEnabled: true };
    const w = setupWarnings(s, 5, 'veteran');
    assert.ok(w.some((x) => x.includes('Anonymous whispers (6+)') && x.includes('Wildcard player (10+)')));
  });

  it('reads a saved game back, filling gaps with the server defaults', () => {
    const s = setupFromConfig({ preset: 'casual', theme: 'mafia', prizePot: false } as any);
    assert.equal(s.prizePot, false);
    assert.equal(s.moleTasks, true);
    assert.equal(s.specialistsEnabled, false);
    assert.equal(s.evidenceAids, false);
  });
});

describe('Size limits when roles are dealt', () => {
  let engine: typeof import('../server/src/engine.ts');
  let db: FakeRtdb;
  beforeEach(async () => {
    engine ??= await import('../server/src/engine.ts');
    db = new FakeRtdb();
    engine.setEngineDatabase(() => db as any);
  });
  afterEach(() => engine.setEngineDatabase(null));

  it('only switches off extras below their minimum', () => {
    assert.deepEqual(enforceSetupLimits({ gossipEnabled: true, nightChoice: false }, 5), {
      gossipEnabled: false,
      blindEliminations: false,
      neutralEnabled: false,
    });
    assert.deepEqual(enforceSetupLimits({ gossipEnabled: true }, 10), {});
  });

  it('switches off whispers and secret tasks in a 4-player game when roles are dealt', async () => {
    const lobby = makeGame({ phase: 'LOBBY', day: 0, playerCount: 4 });
    delete lobby.secrets;
    lobby.config.scaling = undefined;
    Object.assign(lobby.config, { gossipEnabled: true, moleTasks: true, specialistsEnabled: true });
    await db.ref(`games/${GAME_ID}`).set(lobby);

    await engine.advanceGamePhaseServer(GAME_ID); // LOBBY -> DAY_0
    const game = (await db.ref(`games/${GAME_ID}`).get()).val();
    assert.equal(game.public.phase, 'DAY_0');
    assert.equal(game.config.gossipEnabled, false);
    assert.equal(game.config.moleTasks, false);
    assert.equal(game.config.specialistsEnabled, true);
  });
});

describe('Size table changes and running games', () => {
  let engine: typeof import('../server/src/engine.ts');
  let db: FakeRtdb;
  beforeEach(async () => {
    engine ??= await import('../server/src/engine.ts');
    db = new FakeRtdb();
    engine.setEngineDatabase(() => db as any);
  });
  afterEach(() => engine.setEngineDatabase(null));

  it('a game already dealt keeps its own table through a full day', async () => {
    const game = makeGame({ phase: 'MORNING', day: 2, playerCount: 12 });
    const oldTable = { ...game.config.scaling, hiddenCount: 2, sabotageDelta: 22, nightMode: 'STANDARD' };
    game.config.scaling = oldTable;
    await db.ref(`games/${GAME_ID}`).set(game);
    for (let i = 0; i < 5; i++) await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    const after = (await db.ref(`games/${GAME_ID}`).get()).val();
    assert.deepEqual(after.config.scaling, oldTable);
  });
});
