import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateHardenedPin } from '../src/config/pinSecurity.ts';
import { getMissionBucket, pickDailyMission } from '../src/config/missions.ts';

const { memStorage } = await import('./helpers/browserStubs.ts');

const { localDemoEngine } = await import('../src/services/demo/demoGame.ts');

describe('Alibi v2.0.0 Refinements & Acceptance Tests', () => {
  it('rejects trivial PINs (1234, 0000, 2580) and accepts strong PINs (4829)', async () => {
    assert.equal(validateHardenedPin('1234').valid, false);
    assert.equal(validateHardenedPin('0000').valid, false);
    assert.equal(validateHardenedPin('7777').valid, false);
    assert.equal(validateHardenedPin('2580').valid, false);
    assert.equal(validateHardenedPin('4321').valid, false);
    assert.equal(validateHardenedPin('12').valid, false);

    assert.equal(validateHardenedPin('4829').valid, true);
    assert.equal(validateHardenedPin('9153').valid, true);
  });

  it('enforces mission bucket rotation: no consecutive PUZZLE days and supports SOCIAL on Day 1', async () => {
    for (const theme of ['traitors', 'mafia', 'pirates'] as const) {
      const day1 = pickDailyMission(theme, [], { forceBucket: 'SOCIAL' });
      assert.equal(getMissionBucket(day1), 'SOCIAL');

      for (let i = 0; i < 30; i++) {
        const nextAfterPuzzle = pickDailyMission(theme, [], {
          lastBucket: 'PUZZLE',
          allowStrategy: true,
        });
        assert.notEqual(
          getMissionBucket(nextAfterPuzzle),
          'PUZZLE',
          `Theme ${theme} returned PUZZLE right after PUZZLE`
        );
      }
    }
  });

  it('caps Busy Today at maxBusyUses (default 2 uses per game)', async () => {
    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'traitors',
      preset: 'standard',
      tone: 'pg',
      playerCount: 8,
      title: 'Busy Cap Test',
    });
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // DAY_0
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // MORNING D1

    // Use 1 on Day 1
    localDemoEngine.toggleBusyToday();
    let me = localDemoEngine.getBundle().public.players['demo_p_1'];
    assert.equal(me.busyToday, true);
    assert.equal(me.busyUsesCount, 1);

    // Advance to Day 2 Morning (resets busyToday, preserves busyUsesCount)
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // MIDDAY D1
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // EVENING D1
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // REVEAL D1
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // NIGHT D1
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // MORNING D2
    me = localDemoEngine.getBundle().public.players['demo_p_1'];
    if (me.status === 'ACTIVE') {
      assert.equal(me.busyToday, false);
      assert.equal(me.busyUsesCount, 1);

      // Use 2 on Day 2
      localDemoEngine.toggleBusyToday();
      me = localDemoEngine.getBundle().public.players['demo_p_1'];
      assert.equal(me.busyToday, true);
      assert.equal(me.busyUsesCount, 2);

      // Advance to Day 3 Morning
      localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // MIDDAY D2
      localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // EVENING D2
      localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // REVEAL D2
      localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // NIGHT D2
      localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // MORNING D3
      me = localDemoEngine.getBundle().public.players['demo_p_1'];
      if (me.status === 'ACTIVE' && localDemoEngine.getBundle().public.phase === 'MORNING') {
        // Attempt Use 3 -> blocked by 2-use cap
        localDemoEngine.toggleBusyToday();
        me = localDemoEngine.getBundle().public.players['demo_p_1'];
        assert.equal(me.busyToday, false);
        assert.equal(me.busyUsesCount, 2);
      }
    }
  });

  /** Moves the demo on until it reaches a phase on a day (or the game ends). */
  async function advanceTo(phase: string, day: number) {
    for (let i = 0; i < 40; i++) {
      const pub = localDemoEngine.getBundle().public;
      if ((pub.phase === phase && pub.day === day) || pub.phase === 'DEBRIEF') return;
      localDemoEngine.advancePhase();
      await localDemoEngine.whenIdle();
    }
  }
  async function finishGame() {
    for (let i = 0; i < 40 && localDemoEngine.getBundle().public.phase !== 'DEBRIEF'; i++) {
      localDemoEngine.advancePhase();
      await localDemoEngine.whenIdle();
    }
  }
  const secrets = () => localDemoEngine._getTestSecrets() as Record<string, { faction: string }>;

  it('logs non-game-ending Neutral Wildcard victory without terminating the main match', async () => {
    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'traitors',
      preset: 'hardcore',
      tone: 'pg',
      playerCount: 10,
      title: 'Neutral Continuation Test',
      neutralEnabled: true,
    } as any);
    await advanceTo('MIDDAY', 1);
    const neutralEntry = Object.entries(secrets()).find(([, s]) => s.faction === 'NEUTRAL');
    assert.ok(neutralEntry, '10-player hardcore game should have a NEUTRAL player');
    const [neutralUid] = neutralEntry!;
    // Keep the Neutral player in the game until Day 2's vote
    const keepAlive = () => localDemoEngine._testWrite({ [`public/players/${neutralUid}/status`]: 'ACTIVE', [`public/players/${neutralUid}/eliminatedDay`]: null });

    await advanceTo('EVENING', 2);
    keepAlive();
    const pub = localDemoEngine.getBundle().public;
    const votes: Record<string, unknown> = {};
    for (const p of Object.values(pub.players)) {
      if (p.status !== 'ELIMINATED' && p.uid !== neutralUid) {
        votes[`submissions/day_2/vote/${p.uid}`] = { targetUid: neutralUid, changesCount: 1, updatedAt: Date.now() };
      }
    }
    localDemoEngine._testWrite(votes);
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle();

    const after = localDemoEngine.getBundle();
    assert.equal(after.public.neutralWinnerUid, neutralUid);
    assert.ok(after.public.neutralWinnerReason);
    assert.notEqual(after.public.phase, 'DEBRIEF', 'Main game must continue after the Neutral Wildcard wins');
    assert.equal(after.public.winner, null);
  });

  it('supports Ghost Detective prediction for eliminated players and awards it at Debrief', async () => {
    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'mafia',
      preset: 'standard',
      tone: 'pg',
      playerCount: 8,
      title: 'Ghost Detective Test',
      forcedHumanFaction: 'LOYAL',
    });
    await advanceTo('MIDDAY', 1);
    const hiddenUids = Object.entries(secrets()).filter(([, s]) => s.faction === 'HIDDEN').map(([u]) => u);
    assert.ok(hiddenUids.length > 0);

    localDemoEngine._testWrite({ 'public/players/demo_p_1/status': 'ELIMINATED', 'public/players/demo_p_1/eliminatedDay': 1 });
    localDemoEngine.submitGhostPrediction(hiddenUids[0]);
    assert.equal(localDemoEngine.getBundle().public.players['demo_p_1'].ghostPredictionUid, hiddenUids[0]);

    // The Hidden team is caught: the game ends at the next win check
    const out: Record<string, unknown> = {};
    for (const uid of hiddenUids) {
      out[`public/players/${uid}/status`] = 'ELIMINATED';
      out[`public/players/${uid}/eliminatedDay`] = 1;
    }
    localDemoEngine._testWrite(out);
    await finishGame();
    const b = localDemoEngine.getBundle();
    const ghostAward = (b.debrief?.awards ?? []).find((a) => a.id === 'ghost');
    assert.ok(ghostAward, 'Debrief should include the Ghost Detective award when an eliminated player guesses right');
    assert.equal(ghostAward?.winnerName, b.public.players['demo_p_1'].displayName);
  });

  it('caps same-squad double-sabotage at 1 x sabotageDelta', async () => {
    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'pirates',
      preset: 'standard',
      tone: 'pg',
      playerCount: 8,
      title: 'Double Sabotage Cap Test',
    });
    await advanceTo('MIDDAY', 1);
    const hiddenUids = Object.entries(secrets()).filter(([, s]) => s.faction === 'HIDDEN').map(([u]) => u);
    assert.ok(hiddenUids.length >= 2);

    // Put both Hidden players in the first squad
    const b = localDemoEngine.getBundle();
    const squads = b.public.currentSquads.map((sq) => ({ ...sq, memberUids: sq.memberUids.filter((u) => !hiddenUids.includes(u)) }));
    squads[0].memberUids.push(...hiddenUids);
    const updates: Record<string, unknown> = { 'public/currentSquads': squads };
    for (const p of Object.values(b.public.players)) {
      if (p.status !== 'ELIMINATED') {
        updates[`submissions/day_1/mission/${p.uid}`] = { choice: 'Safe', sabotage: hiddenUids.includes(p.uid), updatedAt: Date.now() };
      }
    }
    localDemoEngine._testWrite(updates);
    const meterBefore = b.public.dangerMeter;
    const delta = b.config.scaling.sabotageDelta;
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // missions resolve

    // Two saboteurs in one squad still count as one failed squad
    const result = localDemoEngine.getBundle().public.history.days['1']?.squadResults?.[squads[0].squadId] as any;
    assert.ok(result, 'the sabotaged squad has a result');
    assert.ok(Number(result.dangerDelta || 0) <= delta, `squad added ${result.dangerDelta}, more than one sabotageDelta (${delta})`);
    assert.ok(localDemoEngine.getBundle().public.dangerMeter >= meterBefore);
  });

  it('provides 10 tagged Day-0 prompts per theme and defaults Day 0 prep window to 24 hours', async () => {
    const { THEMES } = await import('../src/config/themes.ts');
    for (const theme of ['traitors', 'mafia', 'pirates'] as const) {
      assert.equal(THEMES[theme].day0PromptDeck.length, 10);
      assert.equal(THEMES[theme].day0Prompts.length, 10);
      for (const item of THEMES[theme].day0PromptDeck) {
        assert.ok(item.category === 'quiz_fact' || item.category === 'confession_match');
        assert.ok(item.tone === 'pg' || item.tone === 'gritty');
      }
    }

    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'traitors',
      preset: 'standard',
      tone: 'pg',
      playerCount: 6,
      title: 'Day 0 24h Window Test',
    });
    const before = Date.now();
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // DAY_0
    const b = localDemoEngine.getBundle();
    assert.equal(b.public.phase, 'DAY_0');
    // A 24-hour Day 0 ends at the next scheduled morning at least 12 hours away
    assert.equal(b.config.schedule?.day0Hours, 24);
    assert.ok(b.public.phaseEndsAt - before >= 12 * 3600_000, 'Day 0 should last at least 12 hours');
  });

  it('enforces lock-screen stealth notifications, auto-suppression, and ghost cadence', async () => {
    const { getStealthPhaseNotification, getSmartDeadlineNudge } = await import(
      '../src/services/notifications.ts'
    );
    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'traitors',
      preset: 'standard',
      tone: 'pg',
      playerCount: 8,
      title: 'Stealth Alert Test',
    });
    await advanceTo('MIDDAY', 1);

    const b = localDemoEngine.getBundle();
    // Missions opening is announced (people were missing them), with the same text for every side
    const midday = getStealthPhaseNotification(b, 'all_key');
    assert.ok(midday, 'MIDDAY announces that missions are open');
    assert.doesNotMatch(midday!.body, /hidden|traitor|sabotage|loyal/i);
    assert.equal(getStealthPhaseNotification(b, 'deadlines_only'), null);

    // Smart deadline nudge when <60 mins left and not submitted
    const nearDeadlineBundle = {
      ...b,
      // Unpaused: at some times of day the new game auto-pauses for a ready check
      public: { ...b.public, paused: false, phaseEndsAt: Date.now() + 30 * 60_000 },
    };
    assert.ok(getSmartDeadlineNudge(nearDeadlineBundle, 'all_key'));
    assert.ok(getSmartDeadlineNudge(nearDeadlineBundle, 'deadlines_only'));
    assert.equal(getSmartDeadlineNudge(nearDeadlineBundle, 'off'), null);

    // Auto-suppress when submitted or Busy Today
    const submittedBundle = {
      ...nearDeadlineBundle,
      public: {
        ...nearDeadlineBundle.public,
        players: {
          ...nearDeadlineBundle.public.players,
          [b.myUid]: { ...nearDeadlineBundle.public.players[b.myUid], hasSubmittedPhase: true },
        },
      },
    };
    assert.equal(getSmartDeadlineNudge(submittedBundle, 'all_key'), null);

    // Identical Nightfall copy regardless of secret faction
    const nightLoyal = {
      ...b,
      public: { ...b.public, phase: 'NIGHT' as const },
      secret: { faction: 'LOYAL' as const, roleId: 'faithful', powerUsed: false, powerResults: [], isRecruited: false },
    };
    const nightHidden = {
      ...nightLoyal,
      secret: { faction: 'HIDDEN' as const, roleId: 'traitor', powerUsed: false, powerResults: [], isRecruited: false },
    };
    assert.deepEqual(
      getStealthPhaseNotification(nightLoyal, 'all_key'),
      getStealthPhaseNotification(nightHidden, 'all_key')
    );

    // Ghost cadence: eliminated players do not receive Nightfall push
    const nightEliminated = {
      ...nightLoyal,
      public: {
        ...nightLoyal.public,
        players: {
          ...nightLoyal.public.players,
          [b.myUid]: { ...nightLoyal.public.players[b.myUid], status: 'ELIMINATED' as const },
        },
      },
    };
    // In a three-phase day the night opens with the vote reveal, which players who are out still watch
    assert.ok(getStealthPhaseNotification(nightEliminated, 'all_key'));
    // Without it, players who are out get no Nightfall push
    const classic = { ...nightEliminated, config: { ...nightEliminated.config, threePhaseDay: false } };
    assert.equal(getStealthPhaseNotification(classic, 'all_key'), null);
  });

  it('starts Day 1 with a SOCIAL mission, filters allowedMissionBuckets, and supports swapTodaysMission', async () => {
    for (const theme of ['traitors', 'mafia', 'pirates'] as const) {
      for (let i = 0; i < 15; i++) {
        const d1 = pickDailyMission(theme, [], { day: 1 });
        assert.equal(getMissionBucket(d1), 'SOCIAL', `Day 1 on ${theme} should pick SOCIAL`);

        const filtered = pickDailyMission(theme, [], {
          allowedBuckets: ['SOCIAL'],
        });
        assert.equal(getMissionBucket(filtered), 'SOCIAL');
      }
    }

    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'traitors',
      preset: 'standard',
      tone: 'pg',
      playerCount: 6,
      title: 'Swap Mission Test',
    });
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // DAY_0
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // MORNING D1
    localDemoEngine.swapTodaysMission('SOCIAL', ['SOCIAL', 'PUZZLE']); await localDemoEngine.whenIdle();
    const b = localDemoEngine.getBundle();
    assert.deepEqual(b.config.allowedMissionBuckets, ['SOCIAL', 'PUZZLE']);
    assert.equal(b.public.lastMissionBucket, 'SOCIAL');
  });
});
