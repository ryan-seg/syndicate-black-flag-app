// Being Compromised costs something (rules version 4+), and 4–5 player games kill from night 2.
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { GAME_ID, makeGame } from './helpers/gameFixture.ts';

const engine = await import('../server/src/engine.ts');
const { computeServerScaling } = await import('../server/src/scaling.ts');

let db: FakeRtdb;
const seed = (game: any) => db.ref(`games/${GAME_ID}`).set(game);
const readGame = async () => (await db.ref(`games/${GAME_ID}`).get()).val();
const advance = () => engine.advanceGamePhaseServer(GAME_ID, { force: true });

beforeEach(() => {
  db = new FakeRtdb();
  engine.setEngineDatabase(() => db as any);
});
afterEach(() => engine.setEngineDatabase(null));

const cleanMission = (rulesVersion: number) =>
  makeGame({
    phase: 'MIDDAY',
    day: 2,
    rulesVersion,
    statuses: { u3: 'COMPROMISED' },
    submissions: {
      day_2: { mission: { u3: { choice: 'x', sabotage: false }, u4: { choice: 'x', sabotage: false } } },
    },
    extra: (g) => {
      g.public.currentSquads = [
        { squadId: 'sq_2_1', name: 'Crew A', memberUids: ['u3', 'u4'], leadUid: 'u3', missionId: 'the_laundry' },
      ];
    },
  });

describe('Compromised penalty (new games)', () => {
  it('pays no mission Gold, but a clean mission still clears the status', async () => {
    await seed(cleanMission(4));
    await advance();
    const g = await readGame();
    assert.equal(g.public.players.u3.status, 'ACTIVE');
    assert.equal(g.public.players.u3.dirtyCash, 100, 'no pay while Compromised');
    assert.ok(g.public.players.u4.dirtyCash > 100, 'squadmate is paid as normal');
  });

  it('still pays Compromised players in games dealt before the update', async () => {
    await seed(cleanMission(3));
    await advance();
    const g = await readGame();
    assert.equal(g.public.players.u3.dirtyCash, g.public.players.u4.dirtyCash);
  });

  it('applies to an older game once the host switches it on', async () => {
    const g0 = cleanMission(3);
    g0.config.rulesVersion = undefined;
    g0.config.compromisedPenalty = true;
    await seed(g0);
    await advance();
    const g = await readGame();
    assert.equal(g.public.players.u3.dirtyCash, 100);
    assert.equal(g.public.players.u3.status, 'ACTIVE');
  });

  it('can be switched off by the host in a new game', async () => {
    const g0 = cleanMission(4);
    g0.config.compromisedPenalty = false;
    await seed(g0);
    await advance();
    const g = await readGame();
    assert.equal(g.public.players.u3.dirtyCash, g.public.players.u4.dirtyCash);
  });

  const bidNight = (rulesVersion: number) =>
    makeGame({
      phase: 'NIGHT',
      day: 4,
      rulesVersion,
      statuses: { u3: 'COMPROMISED' },
      submissions: { day_4: { auction: { u3: { amount: 80, perk: 'alibi' }, u4: { amount: 50, perk: 'alibi' } } } },
      extra: (g) => {
        g.config.featureProgression = false;
        g.config.signatureMechanicEnabled = true;
      },
    });

  it("ignores a Compromised player's bid and spends none of their Gold", async () => {
    await seed(bidNight(4));
    await advance();
    const g = await readGame();
    assert.equal(g.public.players.u3.dirtyCash, 100);
    assert.equal(g.secrets.u3.activePerks?.alibi ?? false, false);
    assert.equal(g.secrets.u4.activePerks?.alibi, true, 'next-highest bid wins');
    assert.equal(g.public.players.u4.dirtyCash, 50);
  });

  it('keeps old games bidding as before', async () => {
    await seed(bidNight(3));
    await advance();
    const g = await readGame();
    assert.equal(g.secrets.u3.activePerks?.alibi, true);
  });

  it("blocks a Compromised player's power without using it up", async () => {
    await seed(
      makeGame({
        phase: 'NIGHT',
        day: 2,
        rulesVersion: 4,
        statuses: { u5: 'COMPROMISED' },
        submissions: { day_2: { night: { u5: { targetUid: 'u6', inspectorMode: 'squad' } } } },
        extra: (g) => {
          g.config.preset = 'classic';
          g.config.progressiveUnlocks = false;
          g.config.wildcardsEnabled = false;
          g.config.signatureMechanicEnabled = false;
          g.config.gossipEnabled = false;
          g.secrets.u5.roleId = 'wiretap';
          g.public.currentSquads = [
            { squadId: 'sq_2_1', name: 'Crew A', memberUids: ['u6', 'u1'], missionId: 'the_laundry' },
          ];
        },
      })
    );
    await advance();
    const g = await readGame();
    assert.equal(g.secrets.u5.powerUsed, false, 'power kept for later');
    assert.ok(!JSON.stringify(g.secrets.u5.powerResults || []).includes('Squad Scan'));
  });
});

describe('4–5 player nights (new size table)', () => {
  const fivePlayerNight = (day: number) =>
    makeGame({
      phase: 'NIGHT',
      day,
      playerCount: 5,
      rulesVersion: 4,
      submissions: { [`day_${day}`]: { night: { u1: { targetUid: 'u3' } } } },
      extra: (g) => {
        g.config.scaling = { ...g.config.scaling, ...computeServerScaling(5) };
        g.secrets.u2 = { ...g.secrets.u2, faction: 'LOYAL', roleId: 'soldier' };
      },
    });

  it('only marks a player on night 1', async () => {
    await seed(fivePlayerNight(1));
    await advance();
    assert.equal((await readGame()).public.players.u3.status, 'COMPROMISED');
  });

  it('takes a player out with one hit from night 2', async () => {
    await seed(fivePlayerNight(2));
    await advance();
    assert.equal((await readGame()).public.players.u3.status, 'ELIMINATED');
  });
});

describe('Pop-up notices for the player affected', () => {
  const noticeTypes = (g: any, uid: string) =>
    Object.values<any>(g.secrets?.[uid]?.notices || {}).map((n) => n.type);

  it('tells an injured player, privately, and then that they are healed', async () => {
    await seed(
      makeGame({
        phase: 'NIGHT',
        day: 1,
        playerCount: 5,
        rulesVersion: 4,
        submissions: { day_1: { night: { u1: { targetUid: 'u3' } } } },
        extra: (g) => {
          g.config.scaling = { ...g.config.scaling, ...computeServerScaling(5) };
          g.secrets.u2 = { ...g.secrets.u2, faction: 'LOYAL', roleId: 'soldier' };
        },
      })
    );
    await advance();
    let g = await readGame();
    assert.deepEqual(noticeTypes(g, 'u3'), ['injured']);
    const n: any = Object.values(g.secrets.u3.notices)[0];
    assert.equal(n.params.canVote, true);
    assert.ok(!JSON.stringify(g.public).includes('notices'), 'notices stay private');

    await seed(cleanMission(4));
    await advance();
    g = await readGame();
    assert.deepEqual(noticeTypes(g, 'u3').sort(), ['healed', 'no_pay_injured']);
  });

  it('tells a player they were voted out, and warns before inactivity removal', async () => {
    await seed(
      makeGame({
        phase: 'EVENING',
        day: 2,
        submissions: {
          day_2: {
            vote: Object.fromEntries(
              ['u1', 'u2', 'u4', 'u5', 'u6', 'u7', 'u8'].map((u) => [u, { targetUid: 'u3', changesCount: 1 }])
            ),
          },
        },
        extra: (g) => {
          g.public.players.u8.afkMisses = 0;
          delete g.submissions.day_2.vote.u8;
        },
      })
    );
    await advance();
    const g = await readGame();
    assert.ok(noticeTypes(g, 'u3').includes('voted_out'));
    assert.ok(noticeTypes(g, 'u8').includes('afk_warning'), '8 players: 2 misses allowed, warned after 1');
  });
});
