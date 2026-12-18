// The kill-or-recruit choice (Last-Stand Recruit).
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { GAME_ID, makeGame } from './helpers/gameFixture.ts';
import {
  newGameOptionOn,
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
