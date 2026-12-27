// The Chest and the Spyglass: the result, the claims and the cards never prove a side.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/browserStubs.ts';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { buildNewGameRecord } from '../server/src/newGame.ts';
import { advanceGamePhaseServer, setEngineDatabase } from '../server/src/engine.ts';
import { chestChoice, chestTarget, dealChestHands, spyglassView, type ChestCard } from '../server/src/game/chest.ts';
import { isWholeGroupDay, pickV11MissionForDay, resolveV8Mission } from '../server/src/game/socialMissions.ts';
import { botSubmissions } from '../src/services/demo/bots.ts';
import { setupStateForPreset } from '../src/config/gameSetup.ts';

const CARDS: ChestCard[] = ['treasure', 'dud', 'curse'];
const uids = ['a', 'b', 'c', 'd'];

function resolve(choices: Array<string | null>, traitor: string | null, hands?: Record<string, ChestCard[]>) {
  return resolveV8Mission({
    missionId: 'the_chest',
    squadUids: uids,
    submissions: Object.fromEntries(uids.map((u, i) => [u, choices[i] ? { choice: choices[i] } : undefined])),
    factions: Object.fromEntries(uids.map((u) => [u, u === traitor ? 'HIDDEN' : 'LOYAL'])) as never,
    playerNames: Object.fromEntries(uids.map((u) => [u, u.toUpperCase()])),
    rewardMode: 'direct_perks',
    failDangerDelta: 10,
    dailyMissionCap: 30,
    livingUids: uids,
    chestHands: hands ?? Object.fromEntries(uids.map((u) => [u, CARDS])),
    v10: true,
    buildBlurryIntel: () => '',
  });
}

describe('The Chest', () => {
  it('publishes nothing an all-honest group could not have caused, for every possible play', () => {
    const plays = CARDS.flatMap((card) => CARDS.map((claim) => chestChoice(card, claim)));
    const all = plays.flatMap((a) => plays.flatMap((b) => plays.flatMap((c) => plays.map((d) => [a, b, c, d]))));
    const shown = (choices: string[], traitor: string | null) => {
      const r = resolve(choices, traitor);
      return JSON.stringify([r.passed, r.publicSummary, r.nearMiss ?? null, r.publicReveals]);
    };
    const honest = new Set(all.map((c) => shown(c, null)));
    for (const c of all) assert.ok(honest.has(shown(c, 'a')));
  });

  it('deals Allies every hand a Traitor can hold, and sometimes only bad cards', () => {
    const allies = new Set<string>();
    const traitors = new Set<string>();
    for (let i = 0; i < 3000; i++) {
      const h = dealChestHands(['t', 'x'], { t: 'HIDDEN', x: 'LOYAL' }, 3);
      traitors.add([...h.t.cards].sort().join());
      allies.add([...h.x.cards].sort().join());
    }
    for (const hand of traitors) {
      assert.ok(allies.has(hand), hand);
      assert.ok(hand.includes('treasure') && hand.includes('curse'));
    }
    assert.ok(allies.has('curse,curse,curse'));
  });

  it('counts only cards that were really dealt, and a missing player adds nothing', () => {
    const t = chestChoice('treasure', 'treasure');
    assert.equal(resolve([t, t, t, t], null).passed, true);
    const r = resolve([t, null, 'treasure', t], null, { a: ['dud', 'dud', 'dud'], b: CARDS, c: CARDS, d: CARDS });
    assert.deepEqual(r.publicReveals.map((p) => p.display), ['Added no card', 'Added no card', 'Added no card', 'Says Treasure (+1)']);
    assert.equal(resolve([null, null, null, null], null).passed, false);
  });

  it('gives the Spyglass to one random player who added a card, showing some of the others without names', () => {
    const t = chestChoice('treasure', 'curse');
    const winners = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const r = resolve([t, t, t, chestChoice('dud', 'treasure')], 'a');
      const got = Object.entries(r.privateIntelByUid);
      assert.equal(got.length, 1);
      winners.add(got[0][0]);
      assert.match(got[0][1][0], /^Spyglass: you peeked at 2 of the other cards/);
      for (const n of ['A', 'B', 'C', 'D']) assert.ok(!r.publicSummary.includes(`${n} `));
    }
    assert.equal(winners.size, 4);
    const played = (n: number) => Array.from({ length: n }, (_, i) => ({ uid: `p${i}`, card: 'dud' as ChestCard }));
    assert.deepEqual([1, 2, 3, 5, 12].map((n) => spyglassView('p0', played(n)).length), [0, 0, 1, 3, 3]);
  });

  it('asks for about 60% of the group in points', () => {
    assert.deepEqual([1, 3, 4, 5, 6, 7, 10, 30].map(chestTarget), [1, 1, 1, 2, 3, 3, 5, 17]);
  });

  it('swaps with the Day 4 group mission, and is never dealt to games without it', () => {
    assert.deepEqual([1, 2, 3, 4, 5, 6].map((d) => isWholeGroupDay(d, 5, 3)), [true, false, true, false, false, true]);
    assert.deepEqual([1, 2, 3, 4, 5, 6].map((d) => isWholeGroupDay(d, 5)), [true, false, false, true, false, true]);
    const recent = ['split_clues'];
    for (let i = 0; i < 200; i++) {
      for (const [day, n] of [[3, 5], [4, 5], [5, 10]]) assert.notEqual(pickV11MissionForDay(day, n, n, recent), 'the_chest');
      assert.equal(pickV11MissionForDay(3, 5, 5, recent, { chest: true, chestDay: 3 }), 'the_chest');
      assert.notEqual(pickV11MissionForDay(3, 5, 3, recent, { chest: true, chestDay: 3 }), 'the_chest');
      assert.notEqual(pickV11MissionForDay(6, 5, 3, recent, { chest: true }), 'the_chest');
      assert.notEqual(pickV11MissionForDay(6, 5, 5, [...recent, 'the_chest'], { chest: true, chestDay: 3 }), 'the_chest');
    }
  });

  it('plays through the engine: private hands, public claims, one secret winner and a leader for Day 4', async () => {
    let chests = 0;
    let passes = 0;
    let day4 = 0;
    for (let run = 0; run < 40; run++) {
      const db = new FakeRtdb();
      setEngineDatabase(() => db as any);
      const ids = ['p1', 'p2', 'p3', 'p4', 'p5'];
      const setup = setupStateForPreset('classic', 5);
      const { record } = buildNewGameRecord(
        { theme: 'mafia', preset: 'classic', ...setup, organiserName: 'p1', seatNames: ['p1'], extras: { missionSquad: setup.missionSquad } } as any,
        { uid: 'p1', gameId: 'g', joinCode: 'x', startingCash: 100 }
      );
      for (const u of ids) (record as any).public.players[u] = { ...(record as any).public.players.p1, uid: u, displayName: u };
      db.root = { games: { g: record } };
      const game = () => structuredClone(db.peek('games/g'));
      for (let i = 0; i < 40 && game().public.phase !== 'DEBRIEF'; i++) {
        const g = game();
        if (g.config.scaling) await db.ref('games/g').update({ 'config/scaling/chestDay': 3, 'config/scaling/hotSpotDay': null, 'config/scaling/targetDays': 4 });
        await db.ref('games/g').update(botSubmissions(g, ids));
        await advanceGamePhaseServer('g', { force: true });
        const now = game();
        const chest = now.public.currentSquads?.[0]?.missionId === 'the_chest';
        if (now.public.phase === 'MIDDAY') {
          for (const u of ids) assert.equal(Boolean(now.secrets[u].chestHand), chest && now.public.currentSquads[0].memberUids.includes(u));
          if (chest) assert.equal(now.public.day, 3);
          if (now.public.day === 4) day4++;
          if (now.public.day === 4) assert.notEqual(now.public.currentSquads[0].name, 'Whole Lobby');
        }
        if (g.public.phase === 'MIDDAY' && g.public.currentSquads[0].missionId === 'the_chest') {
          chests++;
          assert.ok(!JSON.stringify(now.public).includes('chestHand'));
          const result: any = Object.values(now.public.history.days[3].squadResults)[0];
          const won = ids.filter((u) => (now.secrets[u].blurryIntel || []).some((b: any) => b.text.startsWith('Spyglass:')));
          assert.equal(won.length, result.outcome === 'CLEAN' ? 1 : 0);
          assert.ok(!result.summary.includes('..'), result.summary);
          if (won.length) passes++;
        }
      }
    }
    assert.ok(chests > 5 && passes > 0 && day4 > 0, `${chests} chests, ${passes} passes, ${day4} Day 4s`);
  });
});
