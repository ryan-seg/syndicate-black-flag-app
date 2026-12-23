// A mission result must never prove sabotage: whatever a Traitor does, the published result has to
// be one that an all-honest team could also have produced.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolveDilemmaMission } from '../server/src/dilemmaMissions.ts';
import { peckingOrderPrompt, resolveV8Mission } from '../server/src/game/socialMissions.ts';
import { awaitingSideReveal } from '../src/config/unlocks.ts';
import { causeUnknown, failureHeadline } from '../src/services/missionResult.ts';

const LIVING = ['a', 'b', 'c', 'd', 'e'];
const names = Object.fromEntries(LIVING.map((u) => [u, u.toUpperCase()]));

type Play = { choice: string; targetUid?: string; spoofDisplay?: string };
const withTargets = (choices: string[], targets: string[]): Play[] =>
  choices.flatMap((choice) => targets.map((targetUid) => ({ choice, targetUid })));

function combos(perPlayer: Play[][]): Play[][] {
  return perPlayer.reduce<Play[][]>((acc, opts) => acc.flatMap((c) => opts.map((o) => [...c, o])), [[]]);
}

function published(missionId: string, team: string[], plays: Play[], hidden: string[]): string {
  const base = {
    missionId: missionId as never,
    squadUids: team,
    submissions: Object.fromEntries(team.map((u, i) => [u, plays[i]])),
    factions: Object.fromEntries(LIVING.map((u) => [u, hidden.includes(u) ? 'HIDDEN' : 'LOYAL'])) as never,
    playerNames: names,
    rewardMode: 'direct_perks' as const,
    failDangerDelta: 10,
    livingUids: LIVING,
    nominees: LIVING.filter((u) => !team.includes(u)),
    retunedMissions: true,
  };
  const social = ['pecking_order', 'the_stash', 'the_hot_seat'].includes(missionId);
  const r = social
    ? resolveV8Mission({ ...base, dailyMissionCap: 30, hotSeatAuthorUid: 'a', v10: true, buildBlurryIntel: () => '' })
    : resolveDilemmaMission(base);
  return JSON.stringify([r.passed, r.publicSummary, Boolean(r.nearMiss), r.publicReveals.map((p) => `${p.uid}:${p.display}`)]);
}

function check(missionId: string, team: string[], honest: Play[], decoys: Play[]) {
  const possible = new Set(combos(team.map(() => honest)).map((c) => published(missionId, team, c, [])));
  let failures = 0;
  team.forEach((traitor, t) => {
    for (const c of combos(team.map((_, i) => (i === t ? decoys : honest)))) {
      const out = published(missionId, team, c, [traitor]);
      if (out.startsWith('[false')) failures++;
      assert.ok(possible.has(out), `${missionId}: ${JSON.stringify(c)} published ${out}, which only a Traitor could cause`);
    }
  });
  assert.ok(failures > 0, `${missionId}: the decoy can still sink the mission`);
}

describe('a mission result never proves sabotage (5 players)', () => {
  const team = ['a', 'b', 'c'];
  const out = ['d', 'e'];
  it('The Alibi Lineup', () =>
    check('alibi_lineup', team, withTargets(['team_vote', 'dark_horse'], out), withTargets(['split_ballot'], out)));
  it('The Pecking Order', () =>
    check('pecking_order', team, withTargets(['lock_group', 'side_bet'], out), withTargets(['spoil_ballot'], out)));
  for (const size of [3, 4, 5]) {
    it(`Watch Duty with a team of ${size}`, () =>
      check(
        'watch_duty',
        LIVING.slice(0, size),
        ['keep_watch', 'run_supplies', 'barricade'].map((choice) => ({ choice })),
        ['keep_watch', 'run_supplies'].map((spoofDisplay) => ({ choice: 'ghost_shift', spoofDisplay }))
      ));
  }
  it('The Short Straw', () =>
    check('short_straw', team, ['carry', 'steady', 'pocket_ticket'].map((choice) => ({ choice })), [{ choice: 'skim' }]));
  it('The Stash', () =>
    check('the_stash', LIVING, ['hold_back', 'reach', 'guard'].map((choice) => ({ choice })), [{ choice: 'double_dip' }]));
  it('The Hot Seat', () =>
    check('the_hot_seat', LIVING, withTargets(['crowd', 'snipe'], ['a', 'b']), withTargets(['muddy'], ['a', 'b'])));
});

describe('wording around a failed mission', () => {
  it('names the mission and never says sabotage', () => {
    const r = { missionId: 'watch_duty', name: 'Team 1' };
    assert.equal(causeUnknown(r), true);
    assert.equal(failureHeadline([r], 'Team 1'), 'Team 1 failed Watch Duty');
    assert.equal(failureHeadline([r, r], 'Team 1 and Team 2'), 'Team 1 and Team 2 failed their missions');
  });
  it('asks everyone the same Pecking Order question, and a new one each day', () => {
    assert.equal(peckingOrderPrompt('g1', 3), peckingOrderPrompt('g1', 3));
    assert.equal(new Set([1, 2, 3, 4, 5, 6, 7, 8].map((d) => peckingOrderPrompt('g1', d))).size, 8);
  });
});

describe('the night after being voted out', () => {
  const pub = (over: object) =>
    ({ phase: 'NIGHT', day: 2, players: { a: { status: 'ELIMINATED', eliminatedBy: 'vote', eliminatedDay: 2, ...over } } }) as never;
  const v11 = { rulesVersion: 11 } as never;
  it('keeps the banished player out of the chat until the morning, whatever their side', () => {
    assert.equal(awaitingSideReveal(v11, pub({}), 'a'), true);
    assert.equal(awaitingSideReveal(v11, { ...(pub({}) as object), phase: 'MIDDAY', day: 3 } as never, 'a'), false);
  });
  it('does not hold anyone who went out earlier, was hit at night, or plays by older rules', () => {
    assert.equal(awaitingSideReveal(v11, pub({ eliminatedDay: 1 }), 'a'), false);
    assert.equal(awaitingSideReveal(v11, pub({ eliminatedBy: 'night' }), 'a'), false);
    assert.equal(awaitingSideReveal({ rulesVersion: 10 } as never, pub({}), 'a'), false);
  });
});
