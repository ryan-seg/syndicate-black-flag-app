// Being Compromised costs something (rules version 4+); night hits are private marks and a
// second strike eliminates (4–9 players).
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
  it('pays no mission Gold, and a clean mission no longer heals', async () => {
    await seed(cleanMission(4));
    await advance();
    const g = await readGame();
    // Clean-mission healing is retired: it forced the Hidden to sabotage the victim's squad
    assert.equal(g.public.players.u3.status, 'COMPROMISED');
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
    assert.equal(g.public.players.u3.status, 'COMPROMISED');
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

  it('marks a player privately: nobody else can see who', async () => {
    await seed(fivePlayerNight(1));
    await advance();
    const g = await readGame();
    assert.equal(g.secrets.u3.marked, true);
    assert.equal(g.public.players.u3.status, 'ACTIVE', 'the mark is not public');
    assert.ok(!JSON.stringify(g.public).includes('marked'));
  });

  it('needs a second strike on a marked player to take them out', async () => {
    await seed(fivePlayerNight(2));
    await advance();
    let g = await readGame();
    assert.equal(g.public.players.u3.status, 'ACTIVE', 'first strike only marks');
    assert.equal(g.secrets.u3.marked, true);

    const again = fivePlayerNight(3);
    again.secrets.u3 = { ...again.secrets.u3, marked: true };
    await seed(again);
    await advance();
    g = await readGame();
    assert.equal(g.public.players.u3.status, 'ELIMINATED');
  });
});

describe('Pop-up notices for the player affected', () => {
  const noticeTypes = (g: any, uid: string) =>
    Object.values<any>(g.secrets?.[uid]?.notices || {}).map((n) => n.type);

  it('tells a marked player, privately', async () => {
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
    const g = await readGame();
    assert.deepEqual(noticeTypes(g, 'u3'), ['injured']);
    const n: any = Object.values(g.secrets.u3.notices)[0];
    assert.equal(n.params.privateMark, true);
    assert.ok(!JSON.stringify(g.public).includes('notices'), 'notices stay private');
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

describe('Full Danger Meter: Red Alert evening vote', () => {
  const fullMeterVote = (target: string) =>
    makeGame({
      phase: 'EVENING',
      day: 2,
      playerCount: 5,
      submissions: {
        day_2: {
          vote: Object.fromEntries(
            ['u2', 'u3', 'u4', 'u5'].map((u) => [u, { targetUid: target, changesCount: 1 }]).concat([['u1', { targetUid: 'u2', changesCount: 1 }]])
          ),
        },
      },
      extra: (g) => {
        g.secrets.u2 = { ...g.secrets.u2, faction: 'LOYAL', roleId: 'soldier' };
        g.public.dangerMeter = 100;
      },
    });

  it('the Allies win if the vote removes the last Hidden player', async () => {
    await seed(fullMeterVote('u1'));
    await advance(); // vote -> reveal
    await advance(); // reveal -> result
    const g = await readGame();
    assert.equal(g.public.winner, 'LOYAL');
    // Red Alert: catching the last Hidden player wins it for the Allies
    assert.match(g.public.winReason, /Red Alert/);
  });

  it('the Hidden win if the vote misses', async () => {
    await seed(fullMeterVote('u3'));
    await advance();
    await advance();
    const g = await readGame();
    assert.equal(g.public.winner, 'HIDDEN');
    assert.match(g.public.winReason, /Red Alert/);
  });
});

describe('Full Danger Meter: nothing ends the game before the evening vote', () => {
  const missionGame = (danger: number, sabotage: boolean) =>
    makeGame({
      phase: 'MIDDAY',
      day: 2,
      playerCount: 5,
      submissions: {
        day_2: { mission: { u1: { choice: 'x', sabotage }, u3: { choice: 'x', sabotage: false } } },
      },
      extra: (g) => {
        g.secrets.u2 = { ...g.secrets.u2, faction: 'LOYAL', roleId: 'soldier' };
        g.public.dangerMeter = danger;
        g.public.currentSquads = [
          { squadId: 'sq_2_1', name: 'Crew A', memberUids: ['u1', 'u3'], leadUid: 'u1', missionId: 'the_laundry' },
        ];
      },
    });

  it('a sabotage that fills the meter goes to the vote, not straight to the end', async () => {
    await seed(missionGame(90, true));
    await advance();
    const g = await readGame();
    assert.equal(g.public.dangerMeter, 100);
    assert.equal(g.public.phase, 'EVENING');
    assert.equal(g.public.winner ?? null, null);
  });

  it('a clean mission cannot cool a meter that was already full', async () => {
    await seed(missionGame(100, false));
    await advance();
    const g = await readGame();
    assert.equal(g.public.dangerMeter, 100);
    assert.equal(g.public.phase, 'EVENING');
  });
});
