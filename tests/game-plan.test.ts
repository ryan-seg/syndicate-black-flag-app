// The game plan timeline: public settings only, same for everyone, updated as the game goes.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildGamePlan } from '../src/services/gamePlan.ts';

const copy: any = {
  loyalFaction: 'Allies',
  hiddenFaction: 'Traitors',
  morningPhase: 'Morning',
  middayPhase: 'Mission',
  eveningPhase: 'Vote',
  nightPhase: 'Night',
  signatureMechanicName: 'The Auction',
};

const bundle = (phase: string, day: number, extra: (b: any) => void = () => {}) => {
  const players: Record<string, any> = {};
  for (const u of ['a', 'b', 'c', 'd', 'e']) players[u] = { uid: u, displayName: u, status: 'ACTIVE' };
  const b: any = {
    myUid: 'a',
    config: {
      theme: 'traitors',
      rulesVersion: 6,
      firePitFinale: false,
      blindEliminations: false,
      schedule: { morning: '07:30', midday: '08:00', evening: '13:30', night: '19:30' },
      scaling: { targetDays: 3, hiddenCount: 1, nightMode: 'STANDARD', day1Mercy: true },
    },
    public: { gameId: 'g', phase, day, players, history: { days: {} } },
  };
  extra(b);
  return b;
};

describe('Game plan', () => {
  it('lays out the whole game for a 5-player game', () => {
    const plan = buildGamePlan(bundle('EVENING', 2), copy);
    assert.match(plan.headline, /Day 2 of about 3 · 5 still in · 1 of 1 Traitors still hidden/);
    const labels = plan.days.map((d) => d.label);
    assert.deepEqual(labels, ['Day 0', 'Day 1', 'Day 2', 'Day 3', 'Final vote']);
    const text = (l: string) => plan.days.find((d) => d.label === l)!.notes.join(' ');
    assert.match(text('Day 1'), /First vote: the top suspect is out/);
    assert.match(text('Day 1'), /only injures/);
    assert.match(text('Day 2'), /takes a player out/);
    assert.doesNotMatch(text('Day 3'), /High Tide/);
    assert.match(text('Day 3'), /After tonight: the final vote/);
    assert.equal(plan.days.find((d) => d.label === 'Day 2')!.status, 'today');
    assert.equal(plan.days.find((d) => d.label === 'Day 1')!.status, 'done');
  });

  it('marks today’s steps as done, now and next', () => {
    const plan = buildGamePlan(bundle('EVENING', 2), copy);
    assert.deepEqual(
      plan.today.map((s) => s.status),
      ['done', 'done', 'now', 'next']
    );
  });

  it('counts the Hidden still hidden from public reveals only', () => {
    const plan = buildGamePlan(
      bundle('MORNING', 3, (b) => {
        b.config.scaling.hiddenCount = 2;
        b.public.players.b.status = 'ELIMINATED';
        b.public.players.b.revealedFaction = 'HIDDEN';
      }),
      copy
    );
    assert.match(plan.headline, /1 of 2 Traitors still hidden/);
    const blind = buildGamePlan(bundle('MORNING', 3, (b) => (b.config.blindEliminations = true)), copy);
    assert.doesNotMatch(blind.headline, /still hidden/);
  });

  it('reads the same whichever side you are on', () => {
    const asLoyal = buildGamePlan(bundle('MIDDAY', 2), copy);
    const asHidden = buildGamePlan(bundle('MIDDAY', 2, (b) => (b.mySecret = { faction: 'HIDDEN' })), copy);
    assert.deepEqual(asLoyal, asHidden);
    const who = asLoyal.options.map((o) => o.who);
    assert.deepEqual(who, ['Everyone', 'Allies', 'Traitors', 'Players who are out']);
  });
});
