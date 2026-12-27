// Hot Spot: a chance card, open calls, and a result that says nothing about anyone's side.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/browserStubs.ts';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { buildNewGameRecord } from '../server/src/newGame.ts';
import { advanceGamePhaseServer, setEngineDatabase } from '../server/src/engine.ts';
import { HOT_SPOT_QUESTIONS, hotSpotNeeded, hotSpotQuestion } from '../server/src/game/hotSpot.ts';
import { dealtGroupDay, pickV11MissionForDay, resolveV8Mission } from '../server/src/game/socialMissions.ts';
import { botSubmissions } from '../src/services/demo/bots.ts';
import { setupStateForPreset } from '../src/config/gameSetup.ts';

const ids = ['a', 'b', 'c', 'd', 'e'];
const resolve = (choices: Array<string | null>, bluff: boolean, traitor: string | null = null) =>
  resolveV8Mission({
    missionId: 'hot_spot',
    squadUids: ids,
    submissions: Object.fromEntries(ids.map((u, i) => [u, choices[i] ? { choice: choices[i] } : undefined])),
    factions: Object.fromEntries(ids.map((u) => [u, u === traitor ? 'HIDDEN' : 'LOYAL'])) as never,
    playerNames: Object.fromEntries(ids.map((u) => [u, u.toUpperCase()])),
    rewardMode: 'direct_perks',
    failDangerDelta: 10,
    dailyMissionCap: 30,
    livingUids: ids,
    hotSpot: { uid: 'a', bluff },
    v10: true,
    buildBlurryIntel: () => '',
  });

describe('Hot Spot', () => {
  it('passes when at least half the calls are right, and rewards one right caller', () => {
    const r = resolve(['answered', 'doubt', 'doubt', 'believe', 'believe'], true);
    assert.equal(r.passed, true);
    assert.equal(r.rewards.length, 1);
    assert.ok(['b', 'c'].includes(r.rewards[0].uid));
    assert.equal(resolve(['answered', 'doubt', 'believe', 'believe', 'believe'], true).passed, false);
    assert.equal(resolve(['answered', 'doubt', 'believe', 'believe', 'believe'], false).passed, true);
    assert.deepEqual([0, 1, 2, 3, 4, 9].map(hotSpotNeeded), [1, 1, 1, 2, 2, 5]);
  });

  it('pays the player on the spot for fooling the room only if they answered', () => {
    const wrong = ['believe', 'believe', 'believe', 'believe'];
    const fooled = resolve(['answered', ...wrong], true);
    assert.deepEqual(fooled.rewards.map((r) => r.uid), ['a']);
    assert.match(fooled.publicSummary, /A secretly won a reward/);
    const silent = resolve([null, ...wrong], true);
    assert.equal(silent.rewards.length, 0);
    assert.doesNotMatch(silent.publicSummary, /reward/);
    const nobody = resolve(['answered', null, null, null, null], true);
    assert.equal(nobody.passed, false);
    assert.equal(nobody.rewards.length, 0);
    // The player on the spot can't call themselves
    assert.equal(resolve(['doubt', null, null, null, null], true).passed, false);
  });

  it('publishes exactly the same whoever the Traitor is, for every possible play', () => {
    const opts = ['believe', 'doubt', null];
    for (const bluff of [true, false])
      for (const first of ['answered', null])
        for (const b of opts) for (const c of opts) for (const d of opts) for (const e of opts) {
          const shown = [null, ...ids].map((t) => {
            const r = resolve([first, b, c, d, e], bluff, t);
            return JSON.stringify([r.passed, r.publicSummary, r.nearMiss ?? null, r.publicReveals]);
          });
          assert.equal(new Set(shown).size, 1);
        }
  });

  it('is only dealt to games that have it, with 4 or more left, and never twice while others are fresh', () => {
    const recent = ['split_clues'];
    for (let i = 0; i < 200; i++) {
      assert.equal(pickV11MissionForDay(3, 5, 5, recent, { hotSpot: true, hotSpotDay: 3 }), 'hot_spot');
      assert.notEqual(pickV11MissionForDay(3, 5, 3, recent, { hotSpot: true, hotSpotDay: 3 }), 'hot_spot');
      assert.notEqual(pickV11MissionForDay(4, 5, 5, recent), 'hot_spot');
      assert.notEqual(pickV11MissionForDay(6, 5, 5, [...recent, 'hot_spot'], { hotSpot: true, hotSpotDay: 3 }), 'hot_spot');
    }
    assert.equal(dealtGroupDay({ hotSpotDay: 3 }), 3);
    assert.equal(dealtGroupDay({}), null);
    assert.equal(new Set(HOT_SPOT_QUESTIONS).size, 20);
    assert.notEqual(hotSpotQuestion('g', 3), hotSpotQuestion('g', 4));
  });

  it('plays through the engine: one public spin, a card only that player holds, and Day 4 back to teams', async () => {
    let played = 0;
    let day4 = 0;
    const bluffs = new Set<boolean>();
    const groupDays = new Set<string>();
    for (let run = 0; run < 40; run++) {
      const db = new FakeRtdb();
      setEngineDatabase(() => db as any);
      const setup = setupStateForPreset('classic', 5);
      const { record } = buildNewGameRecord(
        { theme: 'mafia', preset: 'classic', ...setup, organiserName: 'a', seatNames: ['a'], extras: { missionSquad: setup.missionSquad } } as any,
        { uid: 'a', gameId: 'g', joinCode: 'x', startingCash: 100 }
      );
      for (const u of ids) (record as any).public.players[u] = { ...(record as any).public.players.a, uid: u, displayName: u };
      db.root = { games: { g: record } };
      const game = () => structuredClone(db.peek('games/g'));
      let forced = false;
      for (let i = 0; i < 40 && game().public.phase !== 'DEBRIEF'; i++) {
        const g = game();
        if (!forced && g.public.day >= 1) {
          forced = true;
          groupDays.add(g.config.scaling.chestDay ? 'chest' : g.config.scaling.hotSpotDay ? 'hot' : 'team');
          await db.ref('games/g').update({ 'config/scaling/chestDay': null, 'config/scaling/hotSpotDay': 3, 'config/scaling/targetDays': 4 });
        }
        await db.ref('games/g').update(botSubmissions(g, ids));
        await advanceGamePhaseServer('g', { force: true });
        const now = game();
        if (now.public.phase !== 'MIDDAY') continue;
        const sq = now.public.currentSquads[0];
        const holders = ids.filter((u) => now.secrets[u].hotSpotCard);
        if (sq.missionId !== 'hot_spot') {
          assert.equal(holders.length, 0);
          if (now.public.day === 4) {
            day4++;
            assert.notEqual(sq.name, 'Whole Lobby');
          }
          continue;
        }
        played++;
        assert.equal(now.public.day, 3);
        assert.deepEqual(holders, [sq.hotSpot.uid]);
        bluffs.add(now.secrets[holders[0]].hotSpotCard.bluff);
        const spin = now.public.history.days[3].spins.hotspot;
        assert.deepEqual(spin.winners, holders);
        assert.deepEqual([...spin.uids].sort(), [...sq.memberUids].sort());
        // Until the mission closes, nothing public says which card it was
        assert.ok(!/bluff/i.test(JSON.stringify(now.public)));
      }
    }
    assert.ok(played > 5 && day4 > 0, `${played} played, ${day4} Day 4s`);
    assert.equal(bluffs.size, 2);
    assert.equal(groupDays.size, 3);
  });
});
