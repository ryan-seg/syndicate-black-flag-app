// The Tide (catch-up help from public facts) and High Tide on the planned last day.
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { GAME_ID, makeGame } from './helpers/gameFixture.ts';

const engine = await import('../server/src/engine.ts');
const { tideForDay } = await import('../server/src/extras.ts');

let db: FakeRtdb;
const seed = (game: any) => db.ref(`games/${GAME_ID}`).set(game);
const readGame = async () => (await db.ref(`games/${GAME_ID}`).get()).val();
const advance = () => engine.advanceGamePhaseServer(GAME_ID, { force: true });

beforeEach(() => {
  db = new FakeRtdb();
  engine.setEngineDatabase(() => db as any);
});
afterEach(() => engine.setEngineDatabase(null));

describe('tideForDay', () => {
  const base = { day: 3, hiddenCount: 2, hiddenCaught: 0, uses: {} };

  it('turns for the Allies when the meter is high, stronger from 80%', () => {
    assert.equal(tideForDay({ ...base, danger: 59 }), null);
    assert.deepEqual(tideForDay({ ...base, danger: 60 }), { side: 'LOYAL', level: 1, reason: 'meter', secondWindFactor: 2 });
    assert.equal(tideForDay({ ...base, danger: 85 })?.secondWindFactor, 3);
  });

  it('turns for the Hidden when half are caught or the meter has gone cold', () => {
    assert.equal(tideForDay({ ...base, danger: 40, hiddenCaught: 1 })?.sabotageFactor, 1.25);
    assert.equal(tideForDay({ ...base, danger: 20 })?.reason, 'cold');
    const strong = tideForDay({ ...base, danger: 10, hiddenCaught: 1 });
    assert.equal(strong?.level, 2);
    assert.equal(strong?.sabotageFactor, 1.5);
  });

  it('a single Hidden gets the cold tide from Day 3 only', () => {
    assert.equal(tideForDay({ day: 2, danger: 10, hiddenCount: 1, hiddenCaught: 0 }), null);
    assert.equal(tideForDay({ day: 3, danger: 25, hiddenCount: 1, hiddenCaught: 0 })?.level, 1);
    assert.equal(tideForDay({ day: 3, danger: 31, hiddenCount: 1, hiddenCaught: 0 }), null);
  });

  it('a calm night when the Allies are one loss from being level on numbers', () => {
    // 5 still in, 2 Hidden not yet caught: 3 v 2, one more loss would be level
    const t = tideForDay({ day: 3, danger: 30, hiddenCount: 2, hiddenCaught: 0, alive: 5 });
    assert.equal(t?.side, 'LOYAL');
    assert.equal(t?.calmNight, true);
    assert.equal(t?.reason, 'numbers');
    assert.equal(tideForDay({ day: 3, danger: 30, hiddenCount: 2, hiddenCaught: 0, alive: 6 }), null);
  });

  it('the Hidden tide brings fog: results held until dawn', () => {
    const t = tideForDay({ ...base, danger: 40, hiddenCaught: 1 });
    assert.equal(t?.fog, true);
  });

  it('never on Day 1, at most twice per side, and a tie means no tide', () => {
    assert.equal(tideForDay({ ...base, day: 1, danger: 90 }), null);
    assert.equal(tideForDay({ ...base, danger: 90, uses: { LOYAL: 2 } }), null);
    // Meter at 65 (Allies, level 1) and half the Hidden caught (Hidden, level 1): no tide
    assert.equal(tideForDay({ ...base, danger: 65, hiddenCaught: 1 }), null);
    // Meter at 85 (level 2) beats half caught (level 1)
    assert.equal(tideForDay({ ...base, danger: 85, hiddenCaught: 1 })?.side, 'LOYAL');
  });
});

const nightBefore = (opts: { day: number; danger: number; rulesVersion: number; extra?: (g: any) => void }) =>
  makeGame({
    phase: 'NIGHT',
    day: opts.day,
    rulesVersion: opts.rulesVersion,
    extra: (g) => {
      g.public.dangerMeter = opts.danger;
      g.config.scaling.passiveNightDanger = 0;
      g.config.comebacks = true;
      opts.extra?.(g);
    },
  });

describe('The Tide in the engine', () => {
  it('announces the tide each morning and counts its uses', async () => {
    await seed(nightBefore({ day: 1, danger: 65, rulesVersion: 6 }));
    await advance();
    const g = await readGame();
    assert.equal(g.public.day, 2);
    const cb = g.public.history.days['2'].comeback;
    assert.equal(cb.tide, true);
    assert.equal(cb.secondWind, true);
    assert.equal(cb.secondWindFactor, 2);
    assert.equal(g.serverMeta.tideUses.LOYAL, 1);
  });

  it('stops after two tides for the same side', async () => {
    await seed(nightBefore({ day: 1, danger: 65, rulesVersion: 6, extra: (g) => (g.serverMeta.tideUses = { LOYAL: 2 }) }));
    await advance();
    const g = await readGame();
    assert.equal(g.public.history.days['2'].comeback ?? null, null);
  });

  it('older games keep the earlier catch-up help until the host switches it', async () => {
    // The night adds a little danger: 62 -> 67, under the earlier Second Wind's 70%
    await seed(nightBefore({ day: 1, danger: 62, rulesVersion: 4 }));
    await advance();
    assert.equal((await readGame()).public.history.days['2'].comeback ?? null, null, 'Second Wind needs 70%');

    await seed(nightBefore({ day: 1, danger: 62, rulesVersion: 4, extra: (g) => (g.config.tide = true) }));
    await advance();
    assert.equal((await readGame()).public.history.days['2'].comeback.tide, true);
  });

  it('a calm night stops the night strike', async () => {
    await seed(
      makeGame({
        phase: 'NIGHT',
        day: 3,
        rulesVersion: 6,
        submissions: { day_3: { night: { u1: { targetUid: 'u3' }, u2: { targetUid: 'u3' } } } },
        extra: (g) => {
          g.public.history.days['3'] = { day: 3, comeback: { tide: true, secondWind: true, lastStand: false, calmNight: true } };
        },
      })
    );
    await advance();
    const g = await readGame();
    assert.equal(g.public.players.u3.status, 'ACTIVE');
    assert.match(g.public.history.days['3'].nightSummary, /calm night/);
  });

  it('fog holds that day\'s mission results until dawn', async () => {
    await seed(
      makeGame({
        phase: 'MIDDAY',
        day: 3,
        rulesVersion: 6,
        submissions: { day_3: { mission: { u1: { choice: 'x', sabotage: true }, u3: { choice: 'x', sabotage: false } } } },
        extra: (g) => {
          g.public.history.days['3'] = { day: 3, comeback: { tide: true, secondWind: false, lastStand: true, fog: true, sabotageFactor: 1.25 } };
          g.public.currentSquads = [
            { squadId: 'sq_3_1', name: 'Crew A', memberUids: ['u1', 'u3'], leadUid: 'u1', missionId: 'the_laundry' },
          ];
        },
      })
    );
    await advance();
    const g = await readGame();
    assert.equal(g.public.history.days['3'].squadResults ?? null, null);
    assert.ok(g.serverMeta.dawnResults);
  });

  it('High Tide falls on the planned last day, and replaces the tide that day', async () => {
    await seed(nightBefore({ day: 4, danger: 65, rulesVersion: 6 }));
    await advance();
    const g = await readGame();
    assert.equal(g.public.day, 5);
    assert.equal(g.public.history.days['5'].highTide, true);
    assert.equal(g.public.history.days['5'].comeback ?? null, null);
  });

  it('High Tide is off in older games unless switched on', async () => {
    await seed(nightBefore({ day: 4, danger: 0, rulesVersion: 4 }));
    await advance();
    assert.equal((await readGame()).public.history.days['5'].highTide ?? null, null);
  });

  it('High Tide doubles sabotage', async () => {
    await seed(
      makeGame({
        phase: 'MIDDAY',
        day: 5,
        rulesVersion: 6,
        submissions: { day_5: { mission: { u1: { choice: 'x', sabotage: true }, u3: { choice: 'x', sabotage: false } } } },
        extra: (g) => {
          g.public.dangerMeter = 10;
          g.public.history.days['5'] = { day: 5, highTide: true };
          g.public.currentSquads = [
            { squadId: 'sq_5_1', name: 'Crew A', memberUids: ['u1', 'u3'], leadUid: 'u1', missionId: 'the_laundry' },
          ];
        },
      })
    );
    await advance();
    assert.equal((await readGame()).public.dangerMeter, 50, '10 + 20 x 2');
  });
});
