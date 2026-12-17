// Mission squad of 3: squads of 3 for 4–7 players, Observers, the draft and the Watchtower call.
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { GAME_ID, makeGame } from './helpers/gameFixture.ts';
import { missionSquadPlan, pickOnMission } from '../server/src/missionSquad.ts';

const engine = await import('../server/src/engine.ts');

let db: FakeRtdb;
beforeEach(() => {
  db = new FakeRtdb();
  engine.setEngineDatabase(() => db as any);
});
afterEach(() => engine.setEngineDatabase(null));
const readGame = async () => (await db.ref(`games/${GAME_ID}`).get()).val();

describe('Squad plan', () => {
  it('keeps nearly everyone playing at 6–7 players', () => {
    assert.deepEqual(missionSquadPlan(4), { squads: 1, observers: 1 });
    assert.deepEqual(missionSquadPlan(5), { squads: 1, observers: 2 });
    assert.deepEqual(missionSquadPlan(6), { squads: 2, observers: 0 });
    assert.deepEqual(missionSquadPlan(7), { squads: 2, observers: 1 });
    assert.equal(missionSquadPlan(8), null);
    assert.equal(missionSquadPlan(3), null);
  });

  it('puts the most-drafted players on the mission, leaving one place to chance', () => {
    const uids = ['a', 'b', 'c', 'd', 'e'];
    const drafts = { a: 'e', b: 'e', c: 'd', d: 'c', e: 'd' };
    for (let i = 0; i < 20; i++) {
      const { onMission, observers } = pickOnMission(uids, drafts, 3);
      assert.equal(onMission.length, 3);
      assert.equal(observers.length, 2);
      assert.ok(onMission.includes('d') && onMission.includes('e'), 'the two most drafted go');
    }
  });

  it('ignores drafts of yourself or of players who are out', () => {
    const { onMission } = pickOnMission(['a', 'b', 'c', 'd'], { a: 'a', b: 'zz' }, 3, () => 0.5);
    assert.equal(onMission.length, 3);
  });
});

async function dawnOfDay2(playerCount: number, extra?: (g: any) => void) {
  await db.ref(`games/${GAME_ID}`).set(
    makeGame({ phase: 'NIGHT', day: 1, playerCount, extra: (g) => { g.config.missionSquad = true; extra?.(g); } })
  );
  await engine.advanceGamePhaseServer(GAME_ID);
  return (await readGame()).public;
}

describe('Mission squad of 3 in a game', () => {
  it('5 players: one squad of 3 and two Observers, recorded for the clues', async () => {
    const pub = await dawnOfDay2(5);
    assert.equal(pub.day, 2);
    assert.equal(pub.currentSquads.length, 1);
    assert.equal(pub.currentSquads[0].memberUids.length, 3);
    assert.equal(pub.currentObservers.length, 2);
    assert.deepEqual(pub.history.days['2'].observers, pub.currentObservers);
    const all = [...pub.currentSquads[0].memberUids, ...pub.currentObservers].sort();
    assert.deepEqual(all, ['u1', 'u2', 'u3', 'u4', 'u5']);
  });

  it('6 players: two squads of 3 and nobody watching; 7 players: one Observer', async () => {
    let pub = await dawnOfDay2(6);
    assert.deepEqual(pub.currentSquads.map((s: any) => s.memberUids.length), [3, 3]);
    assert.equal(pub.currentObservers ?? null, null);
    db = new FakeRtdb();
    engine.setEngineDatabase(() => db as any);
    pub = await dawnOfDay2(7);
    assert.deepEqual(pub.currentSquads.map((s: any) => s.memberUids.length), [3, 3]);
    assert.equal(pub.currentObservers.length, 1);
  });

  it("yesterday's draft decides who gets tested", async () => {
    const pub = await dawnOfDay2(5, (g) => {
      g.submissions = { day_1: { draft: { u1: { targetUid: 'u5' }, u2: { targetUid: 'u5' }, u3: { targetUid: 'u4' }, u4: { targetUid: 'u5' } } } };
    });
    const members = pub.currentSquads[0].memberUids;
    assert.ok(members.includes('u5') && members.includes('u4'));
  });

  it('pays Observers who call it right and shows every call with the result', async () => {
    await db.ref(`games/${GAME_ID}`).set(
      makeGame({
        phase: 'MIDDAY',
        day: 2,
        playerCount: 5,
        submissions: {
          day_2: {
            mission: {
              u1: { choice: 'Carry Light Satchel', sabotage: true },
              u3: { choice: 'Carry Light Satchel', sabotage: false },
              u4: { choice: 'WATCH:DIRTY', sabotage: false, aside: 'Satchel, obviously' },
              u5: { choice: 'WATCH:CLEAN', sabotage: false },
            },
          },
        },
        extra: (g) => {
          g.config.missionSquad = true;
          g.public.currentSquads = [{ squadId: 'sq_2_1', name: 'Crew A', memberUids: ['u1', 'u2', 'u3'], leadUid: 'u1', missionId: 'the_armoury_run' }];
          g.public.currentObservers = ['u4', 'u5'];
        },
      })
    );
    await engine.advanceGamePhaseServer(GAME_ID);
    const g = await readGame();
    const r = g.public.history.days['2'].squadResults.sq_2_1;
    assert.equal(r.outcome, 'SABOTAGED');
    assert.deepEqual(r.watch, [
      { name: 'Player 4', call: 'DIRTY', right: true },
      { name: 'Player 5', call: 'CLEAN', right: false },
    ]);
    assert.deepEqual(r.observerAnswers, [{ name: 'Player 4', answer: 'Satchel, obviously' }]);
    assert.equal(g.public.players.u4.dirtyCash, 150);
    assert.equal(g.public.players.u5.dirtyCash, 100);
  });
});

describe('Honest missed goal (Mission stakes)', () => {
  async function missWith(missedGoalDanger: number | undefined) {
    db = new FakeRtdb();
    engine.setEngineDatabase(() => db as any);
    const members = ['u3', 'u4', 'u5'];
    const submissions: any = {};
    // Everyone picks 10: far over the 4–6 per player target, and nobody sabotages
    for (const u of members) submissions[u] = { choice: 'NUM:10', sabotage: false };
    await db.ref(`games/${GAME_ID}`).set(
      makeGame({
        phase: 'MIDDAY',
        day: 1,
        playerCount: 5,
        submissions: { day_1: { mission: submissions } },
        extra: (g) => {
          g.config.missionStakes = true;
          g.config.missionSquad = false;
          g.config.resultsAtDawn = false;
          if (missedGoalDanger === undefined) delete g.config.scaling?.missedGoalDanger;
          else g.config.scaling = { ...(g.config.scaling || {}), missedGoalDanger };
          g.public.dangerMeter = 20;
          g.public.currentSquads = [
            { squadId: 's1', name: 'Team 1', missionId: 'hot_potato_cauldron', memberUids: members },
          ];
        },
      })
    );
    await engine.advanceGamePhaseServer(GAME_ID);
    return (await readGame()).public.dangerMeter;
  }

  it('adds the size table\'s amount for new games', async () => {
    assert.equal(await missWith(5), 25);
  });

  it('keeps the old +15 for games dealt before the setting existed', async () => {
    assert.equal(await missWith(undefined), 35);
  });
});
