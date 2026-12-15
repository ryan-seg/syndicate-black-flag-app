// Ghost hauntings, catch-up help (Second Wind / Last Stand) and the kill-or-recruit choice.
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { GAME_ID, makeGame } from './helpers/gameFixture.ts';
import {
  checkHaunt,
  comebackForDay,
  newGameOptionOn,
  publishHaunts,
  recruitCap,
  recruitOpen,
  spotlightUid,
} from '../server/src/extras.ts';

let engine: typeof import('../server/src/engine.ts');
let db: FakeRtdb;
beforeEach(async () => {
  engine ??= await import('../server/src/engine.ts');
  db = new FakeRtdb();
  engine.setEngineDatabase(() => db as any);
});
afterEach(() => engine.setEngineDatabase(null));
const read = async () => (await db.ref(`games/${GAME_ID}`).get()).val();
const seed = (g: any) => db.ref(`games/${GAME_ID}`).set(g);
const advance = () => engine.advanceGamePhaseServer(GAME_ID, { force: true });

describe('New options only change games dealt under the new rules', () => {
  it('is off for a running v2 game, on for v3, and the host can override either way', () => {
    assert.equal(newGameOptionOn({ rulesVersion: 2 }, 'nightChoice'), false);
    assert.equal(newGameOptionOn({ rulesVersion: 3 }, 'nightChoice'), true);
    assert.equal(newGameOptionOn({ rulesVersion: 2, nightChoice: true }, 'nightChoice'), true);
    assert.equal(newGameOptionOn({ rulesVersion: 3, comebacks: false }, 'comebacks'), false);
  });
});

describe('Ghost hauntings', () => {
  it('only players who are out, once, during the game, 60 characters max', () => {
    assert.deepEqual(checkHaunt('MIDDAY', 'ELIMINATED', false, '  watch  Sam '), { ok: true, text: 'watch Sam' });
    assert.equal(checkHaunt('MIDDAY', 'ACTIVE', false, 'hi').ok, false);
    assert.equal(checkHaunt('MIDDAY', 'ELIMINATED', true, 'hi').ok, false);
    assert.equal(checkHaunt('DEBRIEF', 'ELIMINATED', false, 'hi').ok, false);
    assert.equal(checkHaunt('NIGHT', 'ELIMINATED', false, 'x'.repeat(61)).ok, false);
    assert.equal(checkHaunt('NIGHT', 'ELIMINATED', false, '   ').ok, false);
  });

  it('shuffles them into the news with no names', () => {
    const u = publishHaunts({ a: 'one', b: 'two' }, 3, () => 0);
    assert.deepEqual([...u['public/history/days/3/haunts']].sort(), ['one', 'two']);
    assert.equal(u['serverMeta/pendingHaunts'], null);
    assert.deepEqual(publishHaunts(null, 3), {});
  });

  it('appear in the next morning news, in a live v2 game too', async () => {
    const g = makeGame({ phase: 'NIGHT', day: 2, statuses: { u5: 'ELIMINATED' } });
    g.serverMeta.pendingHaunts = { u5: 'It was never Player 3.' };
    await seed(g);
    await advance();
    const after = await read();
    assert.equal(after.public.phase, 'MORNING');
    assert.deepEqual(after.public.history.days['3'].haunts, ['It was never Player 3.']);
    assert.equal(after.serverMeta.pendingHaunts ?? null, null);
    assert.ok(!JSON.stringify(after.public.history.days['3'].haunts).includes('u5'));
  });
});

describe('Catch-up help', () => {
  const base = { danger: 0, hiddenTotal: 2, hiddenAlive: 2, secondWindUsed: false, lastStandUsed: false };
  it('Second Wind at 70% danger, once', () => {
    assert.equal(comebackForDay({ ...base, danger: 69 }).secondWind, false);
    assert.equal(comebackForDay({ ...base, danger: 70 }).secondWind, true);
    assert.equal(comebackForDay({ ...base, danger: 90, secondWindUsed: true }).secondWind, false);
  });
  it('Last Stand once half the Hidden are caught and some remain, once', () => {
    assert.equal(comebackForDay({ ...base, hiddenAlive: 2 }).lastStand, false);
    assert.equal(comebackForDay({ ...base, hiddenAlive: 1 }).lastStand, true);
    assert.equal(comebackForDay({ ...base, hiddenAlive: 0 }).lastStand, false);
    assert.equal(comebackForDay({ ...base, hiddenTotal: 4, hiddenAlive: 3 }).lastStand, false);
    assert.equal(comebackForDay({ ...base, hiddenAlive: 1, lastStandUsed: true }).lastStand, false);
  });

  it('small games: Second Wind cools three times as much', () => {
    assert.equal(comebackForDay({ ...base, danger: 75, totalPlayers: 5 }).secondWindFactor, 3);
    assert.equal(comebackForDay({ ...base, danger: 75, totalPlayers: 8 }).secondWindFactor, 2);
  });

  it('small games: a lone Hidden gets a Last Stand when the danger meter has gone cold', () => {
    const lone = { ...base, hiddenTotal: 1, hiddenAlive: 1, totalPlayers: 5 };
    const cb = comebackForDay({ ...lone, danger: 25, day: 3 });
    assert.equal(cb.lastStand, true);
    assert.equal(cb.reason, 'cold');
    assert.equal(comebackForDay({ ...lone, danger: 25, day: 2 }).lastStand, false, 'not on day 2: skipping day 1 must not earn it');
    assert.equal(comebackForDay({ ...lone, danger: 45, day: 3 }).lastStand, false, 'meter not cold');
    assert.equal(comebackForDay({ ...lone, danger: 25, day: 3, totalPlayers: 8 }).lastStand, false);
    assert.equal(comebackForDay({ ...lone, danger: 25, day: 3, lastStandUsed: true }).lastStand, false);
  });

  it('Second Wind is announced at dawn and doubles the cooling of clean missions that day', async () => {
    const g = makeGame({ phase: 'NIGHT', day: 2, rulesVersion: 3 });
    g.public.dangerMeter = 75;
    await seed(g);
    await advance(); // -> MORNING day 3
    let s = await read();
    assert.deepEqual(s.public.history.days['3'].comeback, { secondWind: true, lastStand: false, secondWindFactor: 2 });
    // Run a clean mission
    s.public.phase = 'MIDDAY';
    s.public.currentSquads = [{ squadId: 'sq', name: 'Team 1', memberUids: ['u3', 'u4'], missionId: 'two_truths' }];
    s.submissions = { day_3: { mission: { u3: { choice: 'A' }, u4: { choice: 'A' } } } };
    await seed(s);
    const before = s.public.dangerMeter;
    await advance();
    s = await read();
    assert.equal(before - s.public.dangerMeter, 10, 'cooled by 10 instead of 5');
  });

  it("stays off in a running v2 game unless the host turns it on", async () => {
    const g = makeGame({ phase: 'NIGHT', day: 2, rulesVersion: 2 });
    g.public.dangerMeter = 75;
    await seed(g);
    await advance();
    assert.equal((await read()).public.history.days['3'].comeback ?? null, null);
  });
});

describe('Kill or recruit', () => {
  const open = { danger: 20, day: 2, totalPlayers: 8, hiddenTotal: 2, hiddenAlive: 1, recruitsUsed: 0 };
  it('opens only once the Hidden are behind, from night 2, within the allowance', () => {
    assert.equal(recruitOpen(open), true);
    assert.equal(recruitOpen({ ...open, hiddenAlive: 2 }), false, 'nobody caught yet');
    assert.equal(recruitOpen({ ...open, day: 1 }), false);
    assert.equal(recruitOpen({ ...open, danger: 60 }), false, 'not behind any more');
    assert.equal(recruitOpen({ ...open, recruitsUsed: 1 }), false);
    assert.equal(recruitOpen({ ...open, totalPlayers: 14, recruitsUsed: 1 }), true);
    assert.equal(recruitCap(12), 1);
    assert.equal(recruitCap(13), 2);
  });

  it("puts the day's most-voted remaining player under the spotlight (no clear leader, nobody)", () => {
    const b = (t: string) => ({ targetUid: t, weight: 1 });
    assert.equal(spotlightUid([b('a'), b('a'), b('c')], () => true), 'a');
    assert.equal(spotlightUid([b('a'), b('a'), b('c')], (u) => u !== 'a'), 'c');
    assert.equal(spotlightUid([b('a'), b('c')], () => true), null);
  });

  const nightGame = (subs: Record<string, any>, recruitSpotlightUid: string | null = null) => {
    const g = makeGame({
      phase: 'NIGHT',
      day: 3,
      rulesVersion: 3,
      statuses: { u2: 'ELIMINATED' },
      submissions: { day_3: { night: subs } },
    });
    g.public.recruitOpen = true;
    g.public.recruitSpotlightUid = recruitSpotlightUid;
    return g;
  };

  it('a recruit turns the target and costs no life tonight', async () => {
    await seed(nightGame({ u1: { targetUid: 'u5', useFlip: true } }));
    await advance();
    const g = await read();
    assert.equal(g.secrets.u5.faction, 'HIDDEN');
    assert.equal(g.secrets.u5.isRecruited, true);
    assert.equal(g.public.players.u5.status, 'ACTIVE');
    assert.equal(g.serverMeta.recruitsUsed, 1);
    assert.equal(g.serverMeta.flipUid, 'u5');
  });

  it('fails on the spotlighted player: no recruit and no hit, and only the Hidden are told', async () => {
    await seed(nightGame({ u1: { targetUid: 'u5', useFlip: true } }, 'u5'));
    await advance();
    const g = await read();
    assert.equal(g.secrets.u5.faction, 'LOYAL');
    assert.equal(g.public.players.u5.status, 'ACTIVE');
    const lines = Object.values(g.secrets.u1.powerResults || {}) as any[];
    assert.ok(lines.some((l) => l.summary.startsWith('Recruit failed')));
  });

  it('is ignored when recruiting is not open tonight: the night is a normal hit', async () => {
    const g = nightGame({ u1: { targetUid: 'u5', useFlip: true } });
    g.public.recruitOpen = null;
    await seed(g);
    await advance();
    const after = await read();
    assert.equal(after.secrets.u5.faction, 'LOYAL');
  });

  it('opens at nightfall once a Hidden player has been voted out', async () => {
    const g = makeGame({ phase: 'REVEAL', day: 2, rulesVersion: 3, statuses: { u2: 'ELIMINATED' } });
    g.public.history.days['2'] = { eliminatedUid: 'u2' };
    g.serverMeta.ballots = {
      day_2: [
        { voterUid: 'u3', targetUid: 'u2', weight: 1 },
        { voterUid: 'u4', targetUid: 'u6', weight: 1 },
        { voterUid: 'u5', targetUid: 'u6', weight: 1 },
        { voterUid: 'u7', targetUid: 'u2', weight: 1 },
        { voterUid: 'u8', targetUid: 'u2', weight: 1 },
      ],
    };
    await seed(g);
    await advance(); // -> NIGHT
    const after = await read();
    assert.equal(after.public.phase, 'NIGHT');
    assert.equal(after.public.recruitOpen, true);
    assert.equal(after.public.recruitSpotlightUid, 'u6', 'most-voted player still in the game');
    assert.equal(after.public.recruitsLeft, 1);
  });
});
