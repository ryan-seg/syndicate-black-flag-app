import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyToolGrantToUpdates,
  buildAlternatingBlurryIntel,
  listHeldToolLabels,
  normalizeToolGrant,
  resolveOvernightToolAction,
} from '../server/src/game/tools.ts';
import {
  V8_MISSION_META,
  WHOLE_LOBBY_MISSIONS,
  dragnetNetSize,
  pickV8MissionForDay,
  resolveV8Mission,
  safeHarbourConfig,
  stashConfig,
} from '../server/src/game/socialMissions.ts';
import {
  PROMPT_BY_ID,
  ZERO_RECALL_PROMPTS,
  pickDay0PromptPair,
  pickHotSeatCard,
  shouldEnableTwoTruths,
  swapDay0Prompt,
} from '../server/src/day0Prompts.ts';
import { resolveDilemmaMission } from '../server/src/dilemmaMissions.ts';

function makeFixture(count: number, hiddenIdx: number[] = [count - 1]) {
  const uids = Array.from({ length: count }, (_, i) => `p${i + 1}`);
  const hiddenSet = new Set(hiddenIdx.map((i) => uids[i]));
  const factions: Record<string, 'LOYAL' | 'HIDDEN' | 'NEUTRAL'> = {};
  const playerNames: Record<string, string> = {};
  const players: Record<string, any> = {};
  for (const u of uids) {
    factions[u] = hiddenSet.has(u) ? 'HIDDEN' : 'LOYAL';
    playerNames[u] = u.toUpperCase();
    players[u] = { uid: u, displayName: u.toUpperCase(), status: 'ACTIVE' };
  }
  return { uids, factions, playerNames, players };
}

describe('Rules v8 Phase 4 — 4-Tool Kit & Alternating Blurry Intel', () => {
  it('enforces Classic preset cap and duplicate investigative tool auto-downgrade', () => {
    assert.equal(normalizeToolGrant('audit', 'classic', {}), 'extra_ballot');
    assert.equal(normalizeToolGrant('ledger', 'classic', { extraBallot: true }), 'night_shield');
    assert.equal(normalizeToolGrant('audit', 'tactical', {}), 'audit');
    assert.equal(normalizeToolGrant('ledger', 'tactical', { audit: true }), 'extra_ballot');
    assert.equal(
      normalizeToolGrant('audit', 'tactical', { ledger: true, extraBallot: true }),
      'night_shield'
    );

    const updates: Record<string, any> = {};
    const granted = applyToolGrantToUpdates(
      updates,
      'p1',
      'audit',
      'tactical',
      'gold_for_auction',
      { bonusGold: 3 },
      2
    );
    assert.equal(granted, 'bonus_gold');
    assert.equal(updates['secrets/p1/bonusGold'], 4);
  });

  it('resolves overnight Audit and Ledger actions accurately', () => {
    const f = makeFixture(6, [5]);
    const secrets: Record<string, any> = Object.fromEntries(
      f.uids.map((u) => [u, { faction: f.factions[u], activePerks: { audit: true, ledger: true } }])
    );

    const auditSame = resolveOvernightToolAction({
      uid: 'p1',
      secret: secrets.p1,
      toolAction: { tool: 'audit', targetUid: 'p2', secondTargetUid: 'p3' },
      secrets,
      players: f.players,
      currentSquads: [],
      privateBallots: [],
    });
    assert.equal(auditSame.consumed, true);
    assert.equal(auditSame.perkKey, 'audit');
    assert.match(auditSame.ledgerLine || '', /SAME SIDE/);

    const auditDiff = resolveOvernightToolAction({
      uid: 'p1',
      secret: secrets.p1,
      toolAction: { tool: 'audit', targetUid: 'p2', secondTargetUid: 'p6' },
      secrets,
      players: f.players,
      currentSquads: [],
      privateBallots: [],
    });
    assert.equal(auditDiff.consumed, true);
    assert.match(auditDiff.ledgerLine || '', /DIFFERENT SIDES/);

    const ledgerBallot = resolveOvernightToolAction({
      uid: 'p1',
      secret: secrets.p1,
      toolAction: { tool: 'ledger', ledgerMode: 'ballot', targetUid: 'p2' },
      secrets,
      players: f.players,
      currentSquads: [],
      privateBallots: [{ voterUid: 'p2', targetName: 'P6' }],
    });
    assert.equal(ledgerBallot.consumed, true);
    assert.equal(ledgerBallot.perkKey, 'ledger');
    assert.match(ledgerBallot.ledgerLine || '', /voted for P6/);

    const ledgerSquad = resolveOvernightToolAction({
      uid: 'p1',
      secret: secrets.p1,
      toolAction: { tool: 'ledger', ledgerMode: 'squad', targetUid: 'p4' },
      secrets: {
        ...secrets,
        p5: { faction: 'HIDDEN' },
      },
      players: f.players,
      currentSquads: [{ name: 'Squad 2', memberUids: ['p4', 'p5', 'p6'] }],
      privateBallots: [],
    });
    assert.equal(ledgerSquad.consumed, true);
    assert.match(ledgerSquad.ledgerLine || '', /2\+ of the Hidden team/);

    assert.deepEqual(listHeldToolLabels({ activePerks: { alibi: true, audit: true } }), [
      'Night Shield',
      'The Audit',
    ]);
  });

  it('alternates Blurry Intel polarity when only 1 living Hidden remains', () => {
    const f = makeFixture(7, [6]);
    const first = buildAlternatingBlurryIntel(
      ['p1', 'p2', 'p3'],
      f.uids,
      f.factions,
      f.playerNames,
      null
    );
    assert.equal(first.polarity, 'hidden_in_pool');
    assert.match(first.text, /is Hidden/);

    const second = buildAlternatingBlurryIntel(
      ['p1', 'p2', 'p3'],
      f.uids,
      f.factions,
      f.playerNames,
      first.polarity
    );
    assert.equal(second.polarity, 'loyal_in_pair');
    assert.match(second.text, /at least one is Loyal/);
  });
});

describe('Rules v8 Phase 4 — Missions M9–M14 & Math Guardrails', () => {
  it('registers all 6 new missions and whole-lobby set correctly', () => {
    assert.equal(V8_MISSION_META.length, 18);
    assert.deepEqual(
      [...WHOLE_LOBBY_MISSIONS].sort(),
      [
        'blind_sketch',
        'blind_stop',
        'evidence_locker',
        'fake_artist',
        'hot_spot',
        'macro_crop',
        'reversed_tape',
        'split_clues',
        'the_chest',
        'the_dragnet',
        'the_hot_seat',
        'the_safe_harbour',
        'the_stash',
        'the_wiretap',
        'wavelength',
      ]
    );
  });

  it('fixes M1 alibi_lineup 3p split_ballot unanimity spoof paradox', () => {
    const f = makeFixture(6, [2]);
    const res = resolveDilemmaMission({
      missionId: 'alibi_lineup',
      squadUids: ['p1', 'p2', 'p3'],
      submissions: {
        p1: { choice: 'team_vote', targetUid: 'p4' },
        p2: { choice: 'team_vote', targetUid: 'p4' },
        p3: { choice: 'split_ballot', targetUid: 'p5' },
      },
      factions: f.factions,
      playerNames: f.playerNames,
      rewardMode: 'direct_perks',
      failDangerDelta: 16,
      livingUids: f.uids,
    });
    assert.equal(res.passed, false);
    const spoof = res.publicReveals.find((r) => r.uid === 'p3');
    // Names only after a failure: who bet stays unsaid, or two shown votes would prove sabotage
    assert.equal(spoof?.display, 'P5');
  });

  it('M9 The Pecking Order awards Side Bet draw on pass and spoofs 3p spoiler', () => {
    const f = makeFixture(6, [2]);
    const passRes = resolveV8Mission({
      missionId: 'pecking_order',
      squadUids: ['p1', 'p2', 'p3'],
      submissions: {
        p1: { choice: 'lock_group', targetUid: 'p4' },
        p2: { choice: 'lock_group', targetUid: 'p4' },
        p3: { choice: 'side_bet', targetUid: 'p5' },
      },
      factions: f.factions,
      playerNames: f.playerNames,
      rewardMode: 'direct_perks',
      failDangerDelta: 16,
      dailyMissionCap: 30,
      livingUids: f.uids,
      buildBlurryIntel: () => 'INTEL',
    });
    assert.equal(passRes.passed, true);
    assert.equal(passRes.rewards.length, 1);
    assert.equal(passRes.rewards[0].uid, 'p3');
    assert.equal(passRes.rewards[0].perk, 'audit');

    const failRes = resolveV8Mission({
      missionId: 'pecking_order',
      squadUids: ['p1', 'p2', 'p3'],
      submissions: {
        p1: { choice: 'lock_group', targetUid: 'p4' },
        p2: { choice: 'lock_group', targetUid: 'p4' },
        p3: { choice: 'spoil_ballot', targetUid: 'p5' },
      },
      factions: f.factions,
      playerNames: f.playerNames,
      rewardMode: 'direct_perks',
      failDangerDelta: 16,
      dailyMissionCap: 30,
      livingUids: f.uids,
      buildBlurryIntel: () => 'INTEL',
    });
    assert.equal(failRes.passed, false);
    assert.equal(failRes.hiddenCausedFailure, true);
    assert.equal(failRes.publicReveals.find((r) => r.uid === 'p3')?.display, 'P5');
  });

  it('M10 The Hand-Off grants Crate Tool and Skim Extra Ballot on 4p pass', () => {
    const f = makeFixture(8, [7]);
    const res = resolveV8Mission({
      missionId: 'the_hand_off',
      squadUids: ['p1', 'p2', 'p3', 'p4'],
      submissions: {
        p1: { choice: 'back_teammate', targetUid: 'p2' },
        p2: { choice: 'back_teammate', targetUid: 'p1' },
        p3: { choice: 'back_teammate', targetUid: 'p2' },
        p4: { choice: 'skim_crate' },
      },
      factions: f.factions,
      playerNames: f.playerNames,
      rewardMode: 'direct_perks',
      failDangerDelta: 12,
      dailyMissionCap: 24,
      livingUids: f.uids,
      buildBlurryIntel: () => 'INTEL',
    });
    assert.equal(res.passed, true);
    assert.ok(res.rewards.some((r) => r.uid === 'p2'));
    assert.ok(res.rewards.some((r) => r.uid === 'p4' && r.perk === 'extra_ballot'));
  });

  it('M11 The Stash caps Double-Dip to +1 per Traitor and boosts limit via Guard', () => {
    const f = makeFixture(8, [6, 7]);
    assert.deepEqual(stashConfig(8), { toolCount: 2, baseLimit: 2 });
    const res = resolveV8Mission({
      missionId: 'the_stash',
      squadUids: f.uids,
      submissions: {
        p1: { choice: 'reach' },
        p2: { choice: 'hold_back' },
        p3: { choice: 'guard' }, // raises limit 2 -> 3
        p4: { choice: 'hold_back' },
        p5: { choice: 'hold_back' },
        p6: { choice: 'hold_back' },
        p7: { choice: 'double_dip' }, // +1
        p8: { choice: 'double_dip' }, // +1 => total greed 3 <= 3
      },
      factions: f.factions,
      playerNames: f.playerNames,
      rewardMode: 'direct_perks',
      failDangerDelta: 12,
      dailyMissionCap: 24,
      livingUids: f.uids,
      buildBlurryIntel: () => 'GUARD_INTEL',
    });
    assert.equal(res.passed, true);
    assert.equal(res.rewards.length, 1);
    assert.equal(res.rewards[0].uid, 'p1');
    assert.deepEqual(res.privateIntelByUid.p3, ['GUARD_INTEL']);
  });

  it('M12 The Hot Seat uses 40% pass, caps Muddy to -1, and gives max 1 consolation Sniper on fail', () => {
    const f = makeFixture(10, [8, 9]);
    const passRes = resolveV8Mission({
      missionId: 'the_hot_seat',
      squadUids: f.uids,
      submissions: {
        p1: { choice: 'crowd', targetUid: 'p1' },
        p2: { choice: 'crowd', targetUid: 'p1' },
        p3: { choice: 'crowd', targetUid: 'p1' },
        p4: { choice: 'crowd', targetUid: 'p1' },
        p5: { choice: 'crowd', targetUid: 'p1' }, // 5 - 1 muddy = 4 >= ceil(0.4*10)=4
        p6: { choice: 'crowd', targetUid: 'p2' },
        p7: { choice: 'snipe', targetUid: 'p3' },
        p8: { choice: 'snipe', targetUid: 'p3' },
        p9: { choice: 'muddy', targetUid: 'p1' },
        p10: { choice: 'muddy', targetUid: 'p1' }, // still only -1 room-wide
      },
      factions: f.factions,
      playerNames: f.playerNames,
      rewardMode: 'direct_perks',
      failDangerDelta: 12,
      dailyMissionCap: 24,
      livingUids: f.uids,
      hotSeatAuthorUid: 'p3',
      buildBlurryIntel: () => 'INTEL',
    });
    assert.equal(passRes.passed, true);
    assert.equal(passRes.rewards.length, 2);

    const failRes = resolveV8Mission({
      missionId: 'the_hot_seat',
      squadUids: f.uids,
      submissions: {
        p1: { choice: 'snipe', targetUid: 'p3' },
        p2: { choice: 'snipe', targetUid: 'p3' },
        p3: { choice: 'snipe', targetUid: 'p3' },
      },
      factions: f.factions,
      playerNames: f.playerNames,
      rewardMode: 'direct_perks',
      failDangerDelta: 12,
      dailyMissionCap: 24,
      livingUids: f.uids,
      hotSeatAuthorUid: 'p3',
      buildBlurryIntel: () => 'INTEL',
    });
    assert.equal(failRes.passed, false);
    assert.equal(failRes.dangerDelta, 24);
    assert.equal(failRes.rewards.length, 1);
  });

  it('M13 The Dragnet seals tags on miss and omits freeze at <=5p with 1 Traitor', () => {
    assert.equal(dragnetNetSize(4), 2);
    assert.equal(dragnetNetSize(8), 2);
    assert.equal(dragnetNetSize(14), 3);
    assert.equal(dragnetNetSize(24), 4);

    const f5 = makeFixture(5, [4]);
    const hit5 = resolveV8Mission({
      missionId: 'the_dragnet',
      squadUids: f5.uids,
      submissions: {
        p1: { choice: 'tag', targetUid: 'p5' },
        p2: { choice: 'tag', targetUid: 'p5' },
        p3: { choice: 'tag', targetUid: 'p1' },
      },
      factions: f5.factions,
      playerNames: f5.playerNames,
      rewardMode: 'direct_perks',
      failDangerDelta: 40,
      dailyMissionCap: 40,
      livingUids: f5.uids,
      buildBlurryIntel: () => 'INTEL',
    });
    assert.equal(hit5.passed, true);
    assert.equal(hit5.freezeTonightDanger, false);
    assert.ok(hit5.publicRoomClue?.includes('P5'));

    const miss5 = resolveV8Mission({
      missionId: 'the_dragnet',
      squadUids: f5.uids,
      submissions: {
        p1: { choice: 'tag', targetUid: 'p2' },
        p2: { choice: 'tag', targetUid: 'p3' },
        p3: { choice: 'tag', targetUid: 'p2' },
        p4: { choice: 'tag', targetUid: 'p3' },
      },
      factions: f5.factions,
      playerNames: f5.playerNames,
      rewardMode: 'direct_perks',
      failDangerDelta: 40,
      dailyMissionCap: 40,
      livingUids: f5.uids,
      buildBlurryIntel: () => 'INTEL',
    });
    assert.equal(miss5.passed, false);
    assert.equal(miss5.publicReveals.length, 0);
    assert.equal(miss5.dangerDelta, 40);
  });

  it('M14 The Safe Harbour swaps Shortlist shrink for Danger freeze when shortlist is already 2', () => {
    assert.deepEqual(safeHarbourConfig(5), { houses: 3, raids: 1, threshold: 0.6 });
    assert.deepEqual(safeHarbourConfig(9), { houses: 4, raids: 1, threshold: 0.7 });
    assert.deepEqual(safeHarbourConfig(10), { houses: 4, raids: 2, threshold: 0.65 });
    assert.deepEqual(safeHarbourConfig(12), { houses: 5, raids: 2, threshold: 0.65 });

    const f = makeFixture(6, [5]);
    const passShrink = resolveV8Mission({
      missionId: 'the_safe_harbour',
      squadUids: f.uids,
      submissions: {
        p1: { choice: 'house_2' },
        p2: { choice: 'house_3' },
        p3: { choice: 'house_4' },
        p4: { choice: 'house_2' },
        p5: { choice: 'house_1' },
        p6: { choice: 'house_2', targetUid: 'house_1' },
      },
      factions: f.factions,
      playerNames: f.playerNames,
      rewardMode: 'direct_perks',
      failDangerDelta: 30,
      dailyMissionCap: 30,
      livingUids: f.uids,
      currentShortlistSize: 3,
      buildBlurryIntel: () => 'INTEL',
    });
    assert.equal(passShrink.passed, true);
    assert.equal(passShrink.shrinkNextShortlist, true);
    assert.equal(passShrink.freezeTonightDanger, false);

    const passFreeze = resolveV8Mission({
      missionId: 'the_safe_harbour',
      squadUids: f.uids,
      submissions: {
        p1: { choice: 'house_2' },
        p2: { choice: 'house_3' },
        p3: { choice: 'house_4' },
        p4: { choice: 'house_2' },
        p5: { choice: 'house_1' },
        p6: { choice: 'house_2', targetUid: 'house_1' },
      },
      factions: f.factions,
      playerNames: f.playerNames,
      rewardMode: 'direct_perks',
      failDangerDelta: 30,
      dailyMissionCap: 30,
      livingUids: f.uids,
      currentShortlistSize: 2,
      buildBlurryIntel: () => 'INTEL',
    });
    assert.equal(passFreeze.passed, true);
    assert.equal(passFreeze.shrinkNextShortlist, false);
    assert.equal(passFreeze.freezeTonightDanger, true);
  });

  it('sequences missions across multi-day v8 arcs cleanly', () => {
    assert.ok(['alibi_lineup', 'pecking_order'].includes(pickV8MissionForDay(1, 5, 8)));
    assert.ok(['short_straw', 'watch_duty', 'the_courier'].includes(pickV8MissionForDay(2, 5, 8)));
    assert.ok(['the_stash', 'the_hot_seat'].includes(pickV8MissionForDay(3, 5, 8)));
    assert.ok(['the_dragnet', 'the_safe_harbour'].includes(pickV8MissionForDay(4, 5, 8)));
    assert.ok(['silent_veto', 'scapegoat_pact', 'blackmail_file'].includes(pickV8MissionForDay(5, 5, 8)));
    assert.ok(['the_hand_off', 'the_courier', 'safehouse_drop'].includes(pickV8MissionForDay(5, 7, 12)));
    assert.ok(['the_stash', 'the_hot_seat'].includes(pickV8MissionForDay(6, 7, 12)));
    assert.ok(['the_dragnet', 'the_safe_harbour'].includes(pickV8MissionForDay(8, 8, 24)));
  });
});

describe('Rules v8 Phase 4 — 30-Prompt Zero-Recall Day 0 Deck', () => {
  it('has 30 unique prompts across 4 buckets and swaps within the same bucket', () => {
    assert.equal(ZERO_RECALL_PROMPTS.length, 30);
    assert.equal(Object.keys(PROMPT_BY_ID).length, 30);

    const [slot1, slot2] = pickDay0PromptPair();
    assert.ok(['right_now', 'habits'].includes(slot1.bucket));
    assert.ok(['tastes', 'hypotheticals'].includes(slot2.bucket));

    const swapped = swapDay0Prompt(slot1.id, [slot2.id]);
    assert.equal(swapped.bucket, slot1.bucket);
    assert.notEqual(swapped.id, slot1.id);
  });

  it('auto-rotates Two Truths & a Lie ~1 in 4 games and prefers multi-word Hot Seat answers', () => {
    assert.equal(shouldEnableTwoTruths(0.1), true);
    assert.equal(shouldEnableTwoTruths(0.24), true);
    assert.equal(shouldEnableTwoTruths(0.25), false);
    assert.equal(shouldEnableTwoTruths(0.9), false);

    const card = pickHotSeatCard(
      {
        p1: { answers: { rn_01: 'Mug' } },
        p2: { answers: { tas_02: 'Slow Horses on Apple TV' } },
      },
      ['p1', 'p2']
    );
    assert.equal(card?.authorUid, 'p2');
    assert.equal(card?.promptId, 'tas_02');
    assert.equal(card?.question, PROMPT_BY_ID.tas_02.question);
  });
});
