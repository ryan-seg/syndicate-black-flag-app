// The mission buttons and the server must agree on choice ids, and spoofed reveals must never
// show a Hidden player doing something nobody could really have picked.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DILEMMA_MISSIONS, resolveDilemmaMission } from '../server/src/dilemmaMissions.ts';
import { V8_MISSION_META, resolveV8Mission } from '../server/src/game/socialMissions.ts';
import { resolveGameRules, setupStateForPreset } from '../src/config/gameSetup.ts';

const runner = readFileSync(
  new URL('../src/components/DilemmaMissionRunner.tsx', import.meta.url),
  'utf8'
);
const lobby = readFileSync(new URL('../src/components/LobbyView.tsx', import.meta.url), 'utf8');

const V8_IDS = new Set<string>(V8_MISSION_META.map((m) => m.id));
const HIDDEN_CHOICES = new Set([
  'split_ballot', 'skim', 'ghost_shift', 'phantom_martyr', 'spoil_ballot', 'rig_crate', 'double_dip', 'muddy', 'sink_delivery', 'smudge',
]);
const LAYOUT = { safe: ['docks', 'cellar'], trap: 'clocktower', stash: 'greenhouse' };
const OUTSIDERS = ['x', 'y', 'z'];

/** Choice ids the buttons send for one mission, read from its block in the mission screen. */
function buttonsFor(missionId: string): string[] {
  const start = runner.search(new RegExp(`\\{missionId === '${missionId}' && \\(`));
  assert.ok(start >= 0, `no buttons found for ${missionId}`);
  const next = runner.indexOf('\n      {/* ', start);
  const block = runner.slice(start, next < 0 ? undefined : next);
  const ids = [
    ...[...block.matchAll(/setChoice\('([a-z_]+)'\)/g)].map((m) => m[1]),
    ...[...block.matchAll(/\bid: '([a-z_]+)'/g)].map((m) => m[1]),
  ];
  return [...new Set(ids)];
}

function resolve(
  missionId: string,
  submissions: Record<string, any>,
  opts: { squad?: string[]; hidden?: string[]; nominees?: string[]; living?: string[] } = {}
) {
  const squadUids = opts.squad ?? ['a', 'b', 'c', 'd'];
  const livingUids = opts.living ?? [...squadUids, ...OUTSIDERS];
  const hidden = new Set(opts.hidden ?? []);
  const ctx: any = {
    missionId,
    squadUids,
    submissions,
    factions: Object.fromEntries(livingUids.map((u) => [u, hidden.has(u) ? 'HIDDEN' : 'LOYAL'])),
    playerNames: Object.fromEntries(livingUids.map((u) => [u, u])),
    rewardMode: 'direct_perks',
    failDangerDelta: 15,
    dailyMissionCap: 30,
    livingUids,
    nominees: opts.nominees ?? OUTSIDERS,
    spotlightPair: ['x', 'y'],
    safehouseLayout: LAYOUT,
    hotSeatAuthorUid: 'x',
    evidenceAuthorUid: 'x',
    wiretapAuthorUid: 'x',
    buildBlurryIntel: () => 'clue',
  };
  return V8_IDS.has(missionId) ? resolveV8Mission(ctx) : resolveDilemmaMission(ctx);
}

const shownFor = (r: any, uid: string): string =>
  r.publicReveals.find((x: any) => x.uid === uid)?.display ?? '';

describe('Mission buttons match the server', () => {
  const missions = [...DILEMMA_MISSIONS.map((m) => m.id), ...V8_MISSION_META.map((m) => m.id)];

  for (const id of missions) {
    // Dragnet & Fake Artist have one kind of button; houses, locations, cards, calls, typing & tactile pads are built from data
    if (
      [
        'the_dragnet',
        'fake_artist',
        'the_safe_harbour',
        'safehouse_drop',
        'split_clues',
        'the_chest',
        'hot_spot',
        'wavelength',
        'blind_stop',
        'dead_mans_switch',
      ].includes(id)
    )
      continue;
    it(`${id}: every Ally button is recognised as its own choice`, () => {
      const ids = buttonsFor(id).filter((c) => id === 'scapegoat_pact' || !HIDDEN_CHOICES.has(c));
      assert.ok(ids.length >= 2, `expected at least 2 buttons, found ${ids.join(', ')}`);
      const target = ['the_courier', 'the_hand_off', 'scapegoat_pact'].includes(id) ? 'b' : 'x';
      const seen = new Map<string, string>();
      for (const choice of ids) {
        const others = Object.fromEntries(['b', 'c', 'd'].map((u) => [u, { targetUid: 'b' }]));
        const shown = shownFor(resolve(id, { ...others, a: { choice, targetUid: target } }), 'a');
        assert.ok(shown, `${choice} has no reveal line`);
        assert.ok(!seen.has(shown), `${choice} and ${seen.get(shown)} both show as "${shown}"`);
        seen.set(shown, choice);
      }
    });
  }

  it('The Courier passes when everyone presses Back the Squad, at every squad size', () => {
    assert.deepEqual(buttonsFor('the_courier').sort(), ['back_squad', 'sink_delivery', 'take_cut']);
    for (const squad of [['a', 'b', 'c'], ['a', 'b', 'c', 'd'], ['a', 'b', 'c', 'd', 'e']]) {
      const play = (choice: string) =>
        resolve(
          'the_courier',
          Object.fromEntries(squad.map((u) => [u, { choice, targetUid: u === 'a' ? 'b' : 'a' }])),
          { squad }
        );
      assert.equal(play('back_squad').passed, true);
      assert.equal(play('take_cut').passed, false);
    }
  });

  it('The Scapegoat Pact fails when two players press Skim Protection', () => {
    const r = resolve('scapegoat_pact', {
      a: { choice: 'skim_protection', targetUid: 'b' },
      b: { choice: 'skim_protection', targetUid: 'a' },
      c: { choice: 'play_clean', targetUid: 'a' },
      d: { choice: 'play_clean', targetUid: 'a' },
    });
    assert.equal(r.passed, false);
    assert.match(shownFor(r, 'a'), /^Skim Protection/);
  });
});

describe('Mission reveals never give a Hidden player away', () => {
  it('lists Safe Harbour shelters in lobby order, not by side', () => {
    const living = ['h1', 'a', 'b', 'h2', 'c', 'd', 'e', 'f'];
    const r = resolve(
      'the_safe_harbour',
      Object.fromEntries(living.map((u) => [u, { choice: 'house_1', targetUid: 'house_2' }])),
      { squad: living, living, hidden: ['h1', 'h2'] }
    );
    assert.deepEqual(r.publicReveals.map((x) => x.uid), living);
  });

  it('never shows a Hand-Off rigger backing themselves', () => {
    for (const targetUid of ['b', 'a', undefined]) {
      const r = resolve(
        'the_hand_off',
        {
          a: { choice: 'rig_crate', targetUid },
          b: { choice: 'back_teammate', targetUid: 'a' },
          c: { choice: 'back_teammate', targetUid: 'a' },
          d: { choice: 'back_teammate', targetUid: 'a' },
        },
        { hidden: ['a'] }
      );
      assert.equal(r.passed, true);
      assert.equal(shownFor(r, 'a'), 'Backed b');
    }
  });

  it('seals every Hand-Off vote after a failure, so the count never proves it was rigged', () => {
    const r = resolve(
      'the_hand_off',
      {
        a: { choice: 'rig_crate', targetUid: 'b' },
        b: { choice: 'back_teammate', targetUid: 'a' },
        c: { choice: 'back_teammate', targetUid: 'a' },
        d: { choice: 'back_teammate', targetUid: 'b' },
      },
      { hidden: ['a'] }
    );
    assert.equal(r.passed, false);
    assert.deepEqual(r.publicReveals.map((x) => x.display), ['Sealed', 'Sealed', 'Sealed', 'Sealed']);
    assert.doesNotMatch(r.publicSummary, /got|top/);
  });

  it('only shows a spoiled ballot on another real nominee', () => {
    for (const [id, choice, clean] of [
      ['pecking_order', 'spoil_ballot', 'lock_group'],
      ['alibi_lineup', 'split_ballot', 'team_vote'],
    ]) {
      for (const squad of [['a', 'b', 'c'], ['a', 'b', 'c', 'd']]) {
        // Second case: a small table where the spoiler is a nominee too, and leads the vote
        for (const [nominees, pick] of [[OUTSIDERS, 'y'], [['a', 'x', 'y'], 'a']] as const) {
          for (let i = 0; i < 30; i++) {
            const subs = Object.fromEntries(
              squad.map((u) => [u, { choice: u === 'a' ? choice : clean, targetUid: pick }])
            );
            const r = resolve(id, subs, { squad, hidden: ['a'], nominees: [...nominees] });
            const name = shownFor(r, 'a').split(' ')[0];
            assert.ok(nominees.includes(name as never), `${id}: ${name} was not a nominee`);
            assert.notEqual(name, 'a', `${id}: spoiler shown picking themselves`);
          }
        }
      }
    }
  });
});

describe('Lobby presets survive players joining', () => {
  it('keeps each preset’s own extras at every size it allows', () => {
    for (let n = 8; n <= 30; n++) {
      const tactical = setupStateForPreset('tactical', n);
      assert.equal(tactical.signatureMechanicEnabled, false);
      assert.equal(tactical.wildcardsEnabled, false);
      const cutthroat = setupStateForPreset('cutthroat', n);
      assert.equal(cutthroat.neutralEnabled, false);
      assert.equal(cutthroat.nightChoice, false);
      assert.equal(cutthroat.signatureMechanicEnabled, false); // rules v11 dropped the auction
      assert.equal(cutthroat.blindEliminations, true);
      assert.equal(cutthroat.wildcardsEnabled, true);
    }
  });

  it('passes the Watchtower choice through at 7 players', () => {
    for (const on of [true, false]) {
      const opts = { singleSquadWatchtower: on };
      assert.equal(resolveGameRules('classic', 7, opts).singleSquadWatchtower, on);
      assert.equal(setupStateForPreset('classic', 7, opts).missionSquad, true);
    }
  });

  it('the lobby never falls back to the old experience-stage recommendations', () => {
    assert.ok(!lobby.includes('recommendSetup'));
  });
});
