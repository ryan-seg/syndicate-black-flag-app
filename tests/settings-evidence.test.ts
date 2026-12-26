// Settings-aware Field Manual, Day 0 rules summary, Private Ledger hints,
// and active-setting Evidence Mode (ballot chips, Case File, Clues narrowing).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { THEMES } from '../src/config/themes.ts';
import {
  describeActiveGameSettings,
  getActiveRolesForGame,
  ledgerEmptyHint,
  squadFormatLabel,
} from '../src/services/activeSettingsSummary.ts';
import { playerEvidence } from '../src/services/evidence.ts';
import { buildCaseFile } from '../src/services/caseFile.ts';
import { buildClues, spotTips } from '../src/services/clues.ts';

const traitorsCopy = THEMES.traitors.copy.pg;
const mafiaCopy = THEMES.mafia.copy.pg;

function makePlayers(count: number) {
  const players: Record<string, any> = {};
  for (let i = 1; i <= count; i++) {
    players[`u${i}`] = {
      uid: `u${i}`,
      displayName: `Player ${i}`,
      status: 'ACTIVE',
      hasSubmittedPhase: false,
      busyToday: false,
    };
  }
  return players;
}

function makeConfig(overrides: Record<string, any> = {}): any {
  return {
    theme: 'traitors',
    preset: 'casual',
    tone: 'pg',
    rulesVersion: 6,
    progressiveUnlocks: false,
    specialistsEnabled: false,
    wildcardsEnabled: false,
    signatureMechanicEnabled: false,
    firePitFinale: false,
    winRateHandicapsEnabled: false,
    blindEliminations: false,
    gossipEnabled: false,
    dyingDeclarationsEnabled: false,
    neutralEnabled: false,
    tieBreakerMode: 'hung_or_captain',
    earlyAutoAdvance: true,
    simpleMode: true,
    moleTasks: false,
    prizePot: false,
    ghostHaunting: false,
    comebacks: false,
    highTide: false,
    nightChoice: false,
    evidenceAids: true,
    suspicionBoard: true,
    missionChoices: true,
    threePhaseDay: true,
    missionSquad: true,
    missionStakes: false,
    schedule: { morning: '07:30', midday: '08:00', evening: '13:30', night: '19:30' },
    scaling: {
      bracketLabel: '4–5 Players',
      minPlayers: 4,
      maxPlayers: 5,
      hiddenCount: 1,
      loyalSpecialists: 0,
      targetDays: 3,
      dailySquads: 1,
      nightMode: 'STANDARD',
      sabotageDelta: 20,
      sabotageCapPerDay: 20,
      eliminatedCollectiveVoteWeight: 0,
      passiveNightDanger: 5,
      day1Mercy: true,
      safetyNetNote: 'Small table.',
    },
    ...overrides,
  };
}

describe('Settings-aware summaries & active roles', () => {
  it('describes ONLY active settings for a 5p game with Mission Squad of 3', () => {
    const cfg = makeConfig();
    const pub: any = { phase: 'DAY_0', day: 0, players: makePlayers(5), history: { days: {} } };
    const summary = describeActiveGameSettings(cfg, pub, traitorsCopy);

    assert.ok(summary.rhythm.some((r) => r.key === 'threePhaseDay'));
    assert.ok(summary.rhythm.some((r) => r.key === 'earlyAutoAdvance'));

    const ruleKeys = summary.activeRules.map((r) => r.key);
    assert.ok(ruleKeys.includes('missionSquad'));
    assert.ok(ruleKeys.includes('suspicionBoard'));
    assert.ok(ruleKeys.includes('missionChoices'));

    // Disabled extras must NOT appear
    for (const off of [
      'specialistsEnabled',
      'signatureMechanicEnabled',
      'wildcardsEnabled',
      'gossipEnabled',
      'moleTasks',
      'nightChoice',
      'blindEliminations',
      'neutralEnabled',
      'handoff',
      'temptation',
      'highTide',
      'comebacks',
      'prizePot',
    ]) {
      assert.ok(!ruleKeys.includes(off), `disabled setting ${off} must not be listed`);
    }
  });

  it('includes Real Mission Stakes Night Shield only when Gold/Auction is off', () => {
    const cfgNoGold = makeConfig({ simpleMode: false, experience: 'new', missionStakes: true, signatureMechanicEnabled: false });
    const pub: any = { phase: 'DAY_0', day: 0, players: makePlayers(5), history: { days: {} } };
    const s1 = describeActiveGameSettings(cfgNoGold, pub, traitorsCopy);
    const stakes1 = s1.activeRules.find((r) => r.key === 'missionStakes');
    assert.ok(stakes1);
    assert.match(stakes1!.detail, /Night Shield/i);

    const cfgWithGold = makeConfig({
      simpleMode: false,
      experience: 'some',
      missionStakes: true,
      signatureMechanicEnabled: true,
    });
    const s2 = describeActiveGameSettings(cfgWithGold, pub, traitorsCopy);
    const stakes2 = s2.activeRules.find((r) => r.key === 'missionStakes');
    assert.ok(stakes2);
    assert.doesNotMatch(stakes2!.detail, /Night Shield/i);
  });

  it('omits retired missionStakes and suspicionBoard in rules v11 Field Manual and ledger hint', () => {
    const cfgV11 = makeConfig({
      rulesVersion: 11,
      missionStakes: true,
      suspicionBoard: true,
      signatureMechanicEnabled: false,
      scaling: { ...makeConfig().scaling, nameWheel: true, earnedMeetings: true },
    });
    const pub: any = { phase: 'DAY_0', day: 0, players: makePlayers(8), history: { days: {} } };
    const summary = describeActiveGameSettings(cfgV11, pub, traitorsCopy);
    const keys = summary.activeRules.map((r) => r.key);
    assert.ok(!keys.includes('missionStakes'), 'v11 should omit legacy missionStakes');
    assert.ok(!keys.includes('suspicionBoard'), 'v11 should omit disabled suspicionBoard');
    assert.ok(keys.includes('nightGuess'), 'v11 should include nightGuess');
    assert.ok(keys.includes('varietyMissions'), 'v11 should include varietyMissions');
    const hint = ledgerEmptyHint(cfgV11, traitorsCopy);
    assert.doesNotMatch(hint, /Night Shield draws/i);
    assert.match(hint, /night guesses/i);
  });

  it('includes all enabled Veteran extras for a 12-player game', () => {
    const cfg = makeConfig({
      simpleMode: false,
      experience: 'veteran',
      threePhaseDay: false,
      missionSquad: false,
      specialistsEnabled: true,
      wildcardsEnabled: true,
      signatureMechanicEnabled: true,
      gossipEnabled: true,
      moleTasks: true,
      nightChoice: true,
      blindEliminations: true,
      neutralEnabled: true,
      handoff: true,
      temptation: true,
      firePitFinale: true,
      prizePot: true,
      ghostHaunting: true,
      comebacks: true,
      highTide: true,
      dyingDeclarationsEnabled: true,
      progressiveUnlocks: true,
      scaling: {
        ...makeConfig().scaling,
        hiddenCount: 3,
        loyalSpecialists: 3,
        targetDays: 5,
        dailySquads: 3,
      },
    });
    const pub: any = { phase: 'DAY_0', day: 0, players: makePlayers(12), history: { days: {} } };
    const summary = describeActiveGameSettings(cfg, pub, traitorsCopy);
    assert.equal(summary.modeLabel, 'Veteran');
    assert.ok(summary.rhythm.some((r) => r.key === 'standardDay'));
    const keys = summary.activeRules.map((r) => r.key);
    for (const k of [
      'specialistsEnabled',
      'signatureMechanicEnabled',
      'wildcardsEnabled',
      'nightChoice',
      'blindEliminations',
      'neutralEnabled',
      'firePitFinale',
      'prizePot',
      'progressiveUnlocks',
    ]) {
      assert.ok(keys.includes(k), `expected veteran setting ${k}`);
    }
  });

  it('filters Role Manifest to ONLY roles active in this game', () => {
    const simpleCfg = makeConfig({ specialistsEnabled: false, neutralEnabled: false });
    const simpleRoles = getActiveRolesForGame(simpleCfg, 5);
    assert.deepEqual(
      simpleRoles.map((r) => r.id).sort(),
      ['blackmail', 'faithful', 'traitor']
    );
    const blackmail = simpleRoles.find((r) => r.id === 'blackmail')!;
    assert.doesNotMatch(blackmail.abilityText, /scan/i, 'should not mention specialist scans when specialists are off');

    const fullCfg = makeConfig({
      specialistsEnabled: true,
      neutralEnabled: true,
      scaling: { ...makeConfig().scaling, loyalSpecialists: 2 },
    });
    assert.ok(!getActiveRolesForGame(fullCfg, 8).some((r) => r.archetype === 'neutral'), 'no neutral under 10p');
    const tenRoles = getActiveRolesForGame(fullCfg, 10);
    assert.ok(tenRoles.some((r) => r.id === 'seer'));
    assert.ok(tenRoles.some((r) => r.id === 'double_agent'));
    assert.ok(tenRoles.some((r) => r.archetype === 'counter_intel'), 'pre-v10 keeps counter_intel role');
    const v10Roles = getActiveRolesForGame({ ...fullCfg, rulesVersion: 10 }, 10);
    assert.ok(!v10Roles.some((r) => r.archetype === 'counter_intel'), 'v10+ omits counter_intel role');
  });

  it('tailors Private Ledger empty hint and squad format to active settings', () => {
    const simpleCfg = makeConfig({
      specialistsEnabled: false,
      signatureMechanicEnabled: false,
      missionStakes: false,
      missionSquad: true,
    });
    const hint = ledgerEmptyHint(simpleCfg, traitorsCopy);
    assert.match(hint, /night suspect picks/);
    assert.match(hint, /prediction results \(Watchtower\)/);
    assert.doesNotMatch(hint, /specialist intel/i);
    assert.doesNotMatch(hint, /Gold/i);

    const shieldCfg = makeConfig({ missionStakes: true, missionSquad: false, signatureMechanicEnabled: false });
    assert.match(ledgerEmptyHint(shieldCfg, traitorsCopy), /Night Shield draws/);

    const fullMafiaCfg = makeConfig({
      theme: 'mafia',
      specialistsEnabled: true,
      signatureMechanicEnabled: true,
      scaling: { ...makeConfig().scaling, loyalSpecialists: 2 },
    });
    assert.match(ledgerEmptyHint(fullMafiaCfg, mafiaCopy), /specialist intel/);
    assert.match(ledgerEmptyHint(fullMafiaCfg, mafiaCopy), /Dirty Cash receipts/);

    assert.equal(squadFormatLabel(makeConfig({ missionSquad: true }), 5), '1×3 + Observers');
    assert.equal(squadFormatLabel(makeConfig({ missionSquad: true }), 6), '2×3');
    assert.equal(squadFormatLabel(makeConfig({ missionSquad: true }), 7), '2×3 + Observer');
    assert.equal(squadFormatLabel(makeConfig({ missionSquad: false, smallTeams: false, missionStakes: true }), 5), '1 table squad');
  });
});

describe('Evidence mode includes active game-setting evidence', () => {
  it('shows Observer clearance, Watchtower calls, Captain, Spotlight, and Suspicion counts in playerEvidence', () => {
    const pub: any = {
      phase: 'EVENING',
      day: 2,
      recruitSpotlightUid: 'u4',
      players: makePlayers(5),
      history: {
        days: {
          1: {
            day: 1,
            captainUid: 'u5',
            observers: ['u4', 'u5'],
            squads: [{ squadId: 's1', name: 'Team 1', memberUids: ['u1', 'u2', 'u3'] }],
            squadResults: {
              s1: {
                squadId: 's1',
                name: 'Team 1',
                outcome: 'CLEAN',
                watch: [{ name: 'Player 4', call: 'CLEAN', right: true }],
              },
            },
            voteRevealOrder: [],
            suspicionBoard: [{ uid: 'u2', name: 'Player 2', count: 3 }],
          },
          2: {
            day: 2,
            observers: ['u4', 'u5'],
            squads: [{ squadId: 's2', name: 'Team 1', memberUids: ['u1', 'u2', 'u3'] }],
            squadResults: {
              s2: { squadId: 's2', name: 'Team 1', outcome: 'SABOTAGED' },
            },
            voteRevealOrder: [],
          },
        },
      },
    };

    const u4 = playerEvidence(pub, 'u4', 5);
    assert.ok(u4.some((c) => c.text.includes("Under spotlight (can't be recruited)")));
    assert.ok(u4.some((c) => c.text === 'Day 2: Observer (cleared of sabotage)' && c.tone === 'good'));
    assert.ok(u4.some((c) => c.text === 'Day 1: Watchtower called clean ✓'));

    const u5 = playerEvidence(pub, 'u5', 5);
    assert.ok(u5.some((c) => c.text === 'Day 1: Captain'));

    const u2 = playerEvidence(pub, 'u2', 5);
    assert.ok(u2.some((c) => c.text === 'Night 1: suspected by 3'));
  });

  it('includes Observers, Watchtower, Handoff, Shield draw, Wildcards, Tide, Secret tasks, Suspicion, Haunts, and Gossip in Case File', () => {
    const pub: any = {
      players: makePlayers(5),
      history: {
        days: {
          1: {
            day: 1,
            eventId: 'truce_at_the_turret',
            captainUid: 'u1',
            highTide: true,
            comeback: { secondWind: true, lastStand: false, calmNight: true },
            observers: ['u4', 'u5'],
            squads: [{ squadId: 's1', name: 'Team 1', memberUids: ['u1', 'u2', 'u3'] }],
            squadResults: {
              s1: {
                squadId: 's1',
                name: 'Team 1',
                outcome: 'SABOTAGED',
                summary: 'Dirty card played.',
                shieldAwarded: false,
                handoff: { courierUid: 'u1', receiverUid: 'u2', card: 'dirty' },
                choices: [{ name: 'Player 1', answer: 'Yes' }],
                watch: [{ name: 'Player 4', call: 'DIRTY', right: true }],
                observerAnswers: [{ name: 'Player 5', answer: 'No' }],
              },
            },
            moleTaskReport: { done: 1, foiled: 1 },
            voteRevealOrder: [],
            eliminatedReason: 'Tied vote.',
            nightSummary: 'A quiet night.',
            suspicionBoard: [{ uid: 'u2', name: 'Player 2', count: 3 }],
            haunts: ['Watch Player 2!'],
            gossipPrinted: ['Someone lied about the card.'],
          },
          2: {
            day: 2,
            squads: [{ squadId: 's2', name: 'Team 1', memberUids: ['u1', 'u2', 'u3'] }],
            squadResults: {
              s2: {
                squadId: 's2',
                name: 'Team 1',
                outcome: 'CLEAN',
                shieldAwarded: true,
                summary: 'Clean.',
              },
            },
            voteRevealOrder: [],
            eliminatedReason: null,
            nightSummary: null,
          },
        },
      },
    };

    const days = buildCaseFile(pub);
    assert.equal(days.length, 2);
    assert.equal(days[0].eventTitle, 'Truce at the Turret');
    assert.equal(days[0].captain, 'Player 1');
    assert.match(days[0].tideNote!, /High Tide/);
    assert.match(days[0].tideNote!, /Allies Tide/);
    assert.deepEqual(days[0].observers, ['Player 4', 'Player 5']);
    assert.deepEqual(days[0].watch, [{ name: 'Player 4', call: 'DIRTY', right: true }]);
    assert.deepEqual(days[0].observerAnswers, ['Player 5: No']);
    assert.deepEqual(days[0].squads[0].handoff, {
      courier: 'Player 1',
      receiver: 'Player 2',
      card: 'dirty',
    });
    assert.deepEqual(days[0].squads[0].choices, ['Player 1: Yes']);
    assert.equal(days[0].moleTasks, '1 completed, 1 foiled');
    assert.deepEqual(days[0].suspicion, ['Player 2 (3)']);
    assert.deepEqual(days[0].haunts, ['Watch Player 2!']);
    assert.deepEqual(days[0].gossip, ['Someone lied about the card.']);
    assert.equal(days[1].squads[0].shieldAwarded, true);
  });

  it('adds setting-derived narrowing in buildClues when evidenceAids is on and tailors spotTips', () => {
    const pub: any = {
      gameId: 'g1',
      phase: 'EVENING',
      day: 1,
      dangerMeter: 20,
      recruitSpotlightUid: 'u3',
      players: makePlayers(5),
      currentSquads: [],
      history: {
        days: {
          1: {
            day: 1,
            observers: ['u4', 'u5'],
            squads: [{ squadId: 's1', name: 'Team 1', memberUids: ['u1', 'u2', 'u3'] }],
            squadResults: {
              s1: { squadId: 's1', name: 'Team 1', outcome: 'SABOTAGED', summary: 'Sabotaged' },
            },
            voteRevealOrder: [],
            suspicionBoard: [{ uid: 'u2', name: 'Player 2', count: 3 }],
            moleTaskReport: { done: 1, foiled: 0 },
          },
        },
      },
    };
    const cfg = makeConfig({ evidenceAids: true, moleTasks: true, suspicionBoard: true, missionSquad: true, handoff: true });
    const pack = buildClues(pub, cfg, traitorsCopy);

    assert.ok(pack.narrowing.some((l) => l.includes('Cleared of that sabotage (Observer): Player 4 and Player 5')));
    assert.ok(pack.narrowing.some((l) => l.includes('Under spotlight (cannot be recruited tonight): Player 3')));
    assert.ok(pack.narrowing.some((l) => l.includes('Most suspected overnight: Player 2 (3 picks)')));
    assert.ok(pack.narrowing.some((l) => l.includes('Secret tasks recently: 1 completed')));

    const tipsOn = spotTips(traitorsCopy, cfg);
    assert.ok(tipsOn.some((t) => t.includes('Mission squad of 3')));
    assert.ok(!tipsOn.some((t) => t.includes('The Handoff')));
    assert.ok(!tipsOn.some((t) => t.includes('Ally temptation')));

    const tipsPlain = spotTips(traitorsCopy, makeConfig({ missionSquad: false, missionStakes: false, handoff: false, temptation: false, blindEliminations: false }));
    assert.equal(tipsPlain.length, 5);
  });
});
