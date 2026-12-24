import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateSafehouseHints,
  generateSafehouseLayout,
  pickDilemmaMissionId,
  resolveDilemmaMission,
} from '../server/src/dilemmaMissions.ts';
import {
  pickV11MissionForDay,
  resolveV8Mission,
  safeHarbourConfig,
} from '../server/src/game/socialMissions.ts';

function makeFixture(count: number, hiddenIdx: number[] = [count - 1]) {
  const uids = Array.from({ length: count }, (_, i) => `p${i + 1}`);
  const hiddenSet = new Set(hiddenIdx.map((i) => uids[i]));
  const factions: Record<string, 'LOYAL' | 'HIDDEN' | 'NEUTRAL'> = {};
  const playerNames: Record<string, string> = {};
  for (const u of uids) {
    factions[u] = hiddenSet.has(u) ? 'HIDDEN' : 'LOYAL';
    playerNames[u] = u.toUpperCase();
  }
  return { uids, factions, playerNames };
}

describe('Mission bug fixes & balance tweaks', () => {
  it('excludes blackmail_file at <=5p in both legacy and v11 mission pickers', () => {
    for (let i = 0; i < 60; i++) {
      assert.notEqual(pickDilemmaMissionId(5, [], 5), 'blackmail_file');
      assert.notEqual(pickV11MissionForDay(5, 5, 5, ['split_clues', 'short_straw']), 'blackmail_file');
    }
  });

  it('gives real Blurry Intel instead of a dud clue on 1-squad Courier and Silent Veto passes', () => {
    const f = makeFixture(5, [4]);
    const courierRes = resolveDilemmaMission({
      missionId: 'the_courier',
      squadUids: ['p1', 'p2', 'p3'],
      submissions: {
        p1: { choice: 'back_squad', targetUid: 'p2' },
        p2: { choice: 'back_squad', targetUid: 'p3' },
        p3: { choice: 'back_squad', targetUid: 'p1' },
      },
      factions: f.factions,
      playerNames: f.playerNames,
      rewardMode: 'direct_perks',
      failDangerDelta: 0,
      livingUids: f.uids,
      otherSquadsHiddenFailed: undefined,
    });
    assert.equal(courierRes.passed, true);
    assert.equal(courierRes.privateIntelByUid.p1[0].includes('No other squad'), false);

    const vetoRes = resolveDilemmaMission({
      missionId: 'silent_veto',
      squadUids: ['p1', 'p2', 'p3'],
      submissions: {
        p1: { choice: 'surrender' },
        p2: { choice: 'keep' },
        p3: { choice: 'keep' },
      },
      factions: f.factions,
      playerNames: f.playerNames,
      rewardMode: 'direct_perks',
      failDangerDelta: 0,
      livingUids: f.uids,
      otherSquadsHiddenFailed: undefined,
      keptVoteUidsAllSquads: ['p2', 'p3'],
    });
    assert.equal(vetoRes.passed, true);
    assert.equal(vetoRes.privateIntelByUid.p1[0].includes('kept their vote across all squads'), false);
  });

  it('caps Hot Seat Sniper payouts at max 2 winners on Room Pass', () => {
    const f = makeFixture(10, [9]);
    const res = resolveV8Mission({
      missionId: 'the_hot_seat',
      squadUids: f.uids,
      submissions: {
        p1: { choice: 'crowd', targetUid: 'p1' },
        p2: { choice: 'crowd', targetUid: 'p1' },
        p3: { choice: 'crowd', targetUid: 'p1' },
        p4: { choice: 'crowd', targetUid: 'p1' },
        p5: { choice: 'snipe', targetUid: 'p2' },
        p6: { choice: 'snipe', targetUid: 'p2' },
        p7: { choice: 'snipe', targetUid: 'p2' },
        p8: { choice: 'snipe', targetUid: 'p2' },
      },
      factions: f.factions,
      playerNames: f.playerNames,
      rewardMode: 'direct_perks',
      failDangerDelta: 14,
      dailyMissionCap: 28,
      livingUids: f.uids,
      hotSeatAuthorUid: 'p2',
      buildBlurryIntel: () => 'INTEL',
    });
    assert.equal(res.passed, true);
    assert.equal(res.rewards.length, 2);
  });

  it('randomizes Short Straw Ticket Shield winner and Safehouse Drop loyal hint assignment', () => {
    const f = makeFixture(6, [5]);
    const winners = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const res = resolveDilemmaMission({
        missionId: 'short_straw',
        squadUids: ['p1', 'p2', 'p3', 'p4'],
        submissions: {
          p1: { choice: 'ticket' },
          p2: { choice: 'ticket' },
          p3: { choice: 'carry' },
          p4: { choice: 'carry' },
        },
        factions: f.factions,
        playerNames: f.playerNames,
        rewardMode: 'direct_perks',
        failDangerDelta: 0,
        livingUids: f.uids,
        retunedMissions: true,
      });
      if (res.rewards[0]?.uid) winners.add(res.rewards[0].uid);
    }
    assert.ok(winners.size >= 2, 'Ticket Shield winner should not always be seat 0');

    const trapHolders = new Set<string>();
    const layout = generateSafehouseLayout();
    for (let i = 0; i < 40; i++) {
      const hints = generateSafehouseHints(['p1', 'p2', 'p3'], f.factions, layout);
      for (const [u, txt] of Object.entries(hints)) {
        if (txt.includes('TRAP')) trapHolders.add(u);
      }
    }
    assert.ok(trapHolders.size >= 2, 'Safehouse Trap hint should be shuffled across loyals');
  });

  it('tightens Safe Harbour thresholds at 8+ players', () => {
    assert.equal(safeHarbourConfig(8).threshold, 0.7);
    assert.equal(safeHarbourConfig(10).raids, 2);
    assert.equal(safeHarbourConfig(14).threshold, 0.65);
  });
});
