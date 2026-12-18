// The shared prize pot, the silent bid and night Ledger lines.
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { GAME_ID, makeGame } from './helpers/gameFixture.ts';
import { potDeltaForSquad, splitPrizePot } from '../server/src/moleTasks.ts';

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

describe('Silent bid with private task Gold', () => {
  const nightWithBids = (bids: Record<string, any>, extra: (g: any) => void = () => {}) =>
    makeGame({
      phase: 'NIGHT',
      day: 4,
      submissions: { day_4: { auction: bids } },
      extra: (g) => {
        g.config.featureProgression = false;
        g.config.signatureMechanicEnabled = true;
        extra(g);
      },
    });

  it('spends public Gold first, so a winner with enough public Gold looks like anyone else', async () => {
    await db.ref(`games/${GAME_ID}`).set(
      nightWithBids({ u1: { amount: 60, perk: 'alibi' } }, (g) => {
        g.public.players.u1.dirtyCash = 100;
        g.secrets.u1.bonusGold = 40;
      })
    );
    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    const g = await read();
    assert.equal(g.public.players.u1.dirtyCash, 40);
    assert.equal(g.secrets.u1.bonusGold, 40);
  });

  it('lets private Gold cover a bid bigger than the public balance', async () => {
    await db.ref(`games/${GAME_ID}`).set(
      nightWithBids(
        { u1: { amount: 120, perk: 'extra_ballot' }, u3: { amount: 110, perk: 'extra_ballot' } },
        (g) => {
          g.public.players.u1.dirtyCash = 100;
          g.secrets.u1.bonusGold = 40;
          g.public.players.u3.dirtyCash = 200;
        }
      )
    );
    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    const g = await read();
    assert.equal(g.public.players.u1.dirtyCash, 0);
    assert.equal(g.secrets.u1.bonusGold, 20);
    assert.equal(g.public.players.u3.dirtyCash, 200, 'losing bids cost nothing');
  });

  it('ignores a bid nobody can afford', async () => {
    await db.ref(`games/${GAME_ID}`).set(
      nightWithBids({ u3: { amount: 150, perk: 'alibi' } }, (g) => {
        g.public.players.u3.dirtyCash = 100;
      })
    );
    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    const g = await read();
    assert.equal(g.public.players.u3.dirtyCash, 100);
    assert.notEqual(g.secrets.u3.activePerks?.alibi, true);
  });
});

describe('Night Ledger lines for both sides', () => {
  it('a Hidden night pick leaves a Ledger line, like a Loyal suspect pick', async () => {
    await db.ref(`games/${GAME_ID}`).set(
      makeGame({
        phase: 'NIGHT',
        day: 2,
        submissions: {
          day_2: { night: { u1: { targetUid: 'u5' }, u3: { suspectPick: 'u4' } } },
        },
      })
    );
    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    const g = await read();
    const lines = (u: string) => Object.values(g.secrets[u].powerResults || {}) as any[];
    assert.ok(lines('u3').some((l) => l.summary.startsWith('Suspect Ledger')));
    assert.ok(lines('u1').some((l) => l.summary.startsWith('Night plan')));
  });
});
