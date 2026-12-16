// Notable event popups ("What Just Happened") and EVENING / FINALE WhatsApp dispatches.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { THEMES } from '../src/config/themes.ts';
import { buildNotableEvent } from '../src/services/notableEvents.ts';
import { buildDispatchPayload } from '../src/services/dispatchPayload.ts';

const copy = THEMES.traitors.copy.pg;

function makePlayers() {
  return {
    u1: { uid: 'u1', displayName: 'Dad', status: 'ELIMINATED', revealedFaction: 'LOYAL' },
    u2: { uid: 'u2', displayName: 'Mum', status: 'COMPROMISED', revealedFaction: null },
    u3: { uid: 'u3', displayName: 'Ryan', status: 'ACTIVE', revealedFaction: null },
    u4: { uid: 'u4', displayName: 'Megan', status: 'ACTIVE', revealedFaction: null },
    u5: { uid: 'u5', displayName: 'Sam', status: 'ACTIVE', revealedFaction: null },
  };
}

const cfg = (extra: Record<string, any> = {}): any => ({
  theme: 'traitors',
  tone: 'pg',
  blindEliminations: false,
  firePitFinale: true,
  wildcardsEnabled: true,
  scaling: { hiddenCount: 1 },
  ...extra,
});

describe('Notable event popups', () => {
  it('pops up immediately when someone is banished or eliminated at the vote', () => {
    const pub: any = {
      gameId: 'g1',
      phase: 'NIGHT',
      day: 2,
      dangerMeter: 30,
      players: makePlayers(),
      history: {
        days: {
          2: {
            day: 2,
            eliminatedUid: 'u1',
            eliminatedReason: 'Dad received the most votes (3).',
            voteRevealOrder: [{ voterUid: 'u3', voterName: 'Ryan', targetUid: 'u1', targetName: 'Dad', weight: 1 }],
          },
        },
      },
    };
    const evt = buildNotableEvent(pub, cfg(), copy);
    assert.ok(evt);
    assert.equal(evt!.title, 'Dad was banished!');
    assert.equal(evt!.canWatchReveal, true);
    assert.equal(evt!.canShareDispatch, true);
    assert.ok(evt!.lines.some((l) => l.includes('Faithful')));

    const blind = buildNotableEvent(pub, cfg({ blindEliminations: true }), copy);
    assert.ok(blind!.lines.some((l) => l.includes('stays hidden')));
    assert.ok(!blind!.lines.some((l) => l.includes('Faithful')));
  });

  it('pops up overnight elimination or injury news on the next morning/midday', () => {
    const pub: any = {
      gameId: 'g1',
      phase: 'MIDDAY',
      day: 3,
      dangerMeter: 40,
      players: makePlayers(),
      history: {
        days: {
          2: { day: 2, nightSummary: 'Mum was injured overnight.' },
          3: { day: 3 },
        },
      },
    };
    const evt = buildNotableEvent(pub, cfg(), copy);
    assert.ok(evt);
    assert.equal(evt!.tone, 'danger');
    assert.equal(evt!.title, 'Mum was injured overnight!');
    assert.equal(evt!.canShareDispatch, true);
  });

  it('pops up mission sabotage and Observer clearance when Evening opens', () => {
    const pub: any = {
      gameId: 'g1',
      phase: 'EVENING',
      day: 2,
      dangerMeter: 50,
      players: makePlayers(),
      history: {
        days: {
          2: {
            day: 2,
            observers: ['u4', 'u5'],
            squads: [{ squadId: 's1', name: 'Team 1', memberUids: ['u1', 'u2', 'u3'] }],
            squadResults: {
              s1: { squadId: 's1', name: 'Team 1', outcome: 'SABOTAGED', summary: 'Team 1 was sabotaged (+20%).' },
            },
          },
        },
      },
    };
    const evt = buildNotableEvent(pub, cfg(), copy);
    assert.ok(evt);
    assert.equal(evt!.tone, 'danger');
    assert.equal(evt!.title, 'Team 1 was sabotaged!');
    assert.ok(evt!.lines.some((l) => l.includes('Observers (Megan and Sam)')));
  });

  it('pops up Fire-Pit Finale announcement including any overnight casualty', () => {
    const pub: any = {
      gameId: 'g1',
      phase: 'FINALE',
      day: 3,
      dangerMeter: 45,
      players: makePlayers(),
      history: {
        days: {
          3: { day: 3, nightSummary: 'Dad was eliminated in the night.' },
        },
      },
    };
    const evt = buildNotableEvent(pub, cfg({ firePitFinale: true }), copy);
    assert.ok(evt);
    assert.equal(evt!.title, 'The Fire-Pit Finale is live!');
    assert.equal(evt!.tone, 'danger');
    assert.ok(evt!.lines[0].includes('Dad was eliminated'));
  });
});

describe('EVENING & FINALE WhatsApp dispatches', () => {
  it('builds a shareable Evening dispatch with mission summary and Question of the Day', () => {
    const pub: any = {
      gameId: 'g1',
      phase: 'EVENING',
      day: 2,
      dangerMeter: 35,
      players: makePlayers(),
      history: {
        days: {
          2: {
            day: 2,
            squads: [{ squadId: 's1', name: 'Team 1', memberUids: ['u2', 'u3', 'u4'] }],
            squadResults: {
              s1: { squadId: 's1', name: 'Team 1', outcome: 'SABOTAGED', summary: 'Team 1 was sabotaged (+20%).' },
            },
          },
        },
      },
    };
    const d = buildDispatchPayload(pub, copy);
    assert.match(d.headline, /Day 2/);
    assert.equal(d.stampText, 'SABOTAGE');
    assert.ok(d.bodyLines.some((l) => l.startsWith('Question of the day:')));
  });

  it('builds a shareable Finale dispatch', () => {
    const pub: any = {
      gameId: 'g1',
      phase: 'FINALE',
      day: 3,
      dangerMeter: 40,
      players: makePlayers(),
      history: { days: { 3: { day: 3 } } },
    };
    const d = buildDispatchPayload(pub, copy);
    assert.match(d.headline, /Finale/);
    assert.equal(d.stampText, 'FINALE');
    assert.ok(d.bodyLines.some((l) => l.includes('4 players remain')));
  });
});
