import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateHardenedPin } from '../src/config/pinSecurity.ts';
import { getMissionBucket, pickDailyMission } from '../src/config/missions.ts';

// Minimal localStorage polyfill for Node test environment
const memStorage = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => memStorage.get(k) ?? null,
  setItem: (k: string, v: string) => {
    memStorage.set(k, v);
  },
  removeItem: (k: string) => {
    memStorage.delete(k);
  },
  clear: () => memStorage.clear(),
  key: (i: number) => Array.from(memStorage.keys())[i] ?? null,
  get length() {
    return memStorage.size;
  },
};

(globalThis as unknown as { document: unknown }).document = {
  createElement: () => ({
    width: 160,
    height: 160,
    getContext: () => null,
    toDataURL: () => '',
  }),
};

const { localDemoEngine } = await import('../src/services/localDemoEngine.ts');

describe('Alibi v2.0.0 Refinements & Acceptance Tests', () => {
  it('rejects trivial PINs (1234, 0000, 2580) and accepts strong PINs (4829)', () => {
    assert.equal(validateHardenedPin('1234').valid, false);
    assert.equal(validateHardenedPin('0000').valid, false);
    assert.equal(validateHardenedPin('7777').valid, false);
    assert.equal(validateHardenedPin('2580').valid, false);
    assert.equal(validateHardenedPin('4321').valid, false);
    assert.equal(validateHardenedPin('12').valid, false);

    assert.equal(validateHardenedPin('4829').valid, true);
    assert.equal(validateHardenedPin('9153').valid, true);
  });

  it('enforces mission bucket rotation: no consecutive PUZZLE days and supports SOCIAL on Day 1', () => {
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

  it('caps Busy Today at maxBusyUses (default 2 uses per game)', () => {
    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'traitors',
      preset: 'standard',
      tone: 'pg',
      playerCount: 8,
      title: 'Busy Cap Test',
    });
    localDemoEngine.advancePhase(); // DAY_0
    localDemoEngine.advancePhase(); // MORNING D1

    // Use 1 on Day 1
    localDemoEngine.toggleBusyToday();
    let me = localDemoEngine.getBundle().public.players['demo_p_1'];
    assert.equal(me.busyToday, true);
    assert.equal(me.busyUsesCount, 1);

    // Advance to Day 2 Morning (resets busyToday, preserves busyUsesCount)
    localDemoEngine.advancePhase(); // MIDDAY D1
    localDemoEngine.advancePhase(); // EVENING D1
    localDemoEngine.advancePhase(); // REVEAL D1
    localDemoEngine.advancePhase(); // NIGHT D1
    localDemoEngine.advancePhase(); // MORNING D2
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
      localDemoEngine.advancePhase(); // MIDDAY D2
      localDemoEngine.advancePhase(); // EVENING D2
      localDemoEngine.advancePhase(); // REVEAL D2
      localDemoEngine.advancePhase(); // NIGHT D2
      localDemoEngine.advancePhase(); // MORNING D3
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

  it('logs non-game-ending Neutral Wildcard victory without terminating the main match', () => {
    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'traitors',
      preset: 'hardcore',
      tone: 'pg',
      playerCount: 10,
      title: 'Neutral Continuation Test',
      neutralEnabled: true,
    });
    localDemoEngine.advancePhase(); // DAY_0
    localDemoEngine.advancePhase(); // MORNING D1
    localDemoEngine.advancePhase(); // MIDDAY D1
    localDemoEngine.advancePhase(); // EVENING D1
    localDemoEngine.advancePhase(); // REVEAL D1
    localDemoEngine.advancePhase(); // NIGHT D1
    localDemoEngine.advancePhase(); // MORNING D2

    const store = (localDemoEngine as unknown as {
      store: {
        allSecrets: Record<string, { faction: string }>;
        voteSubmissions: Record<string, { targetUid: string | null; changesCount: number }>;
      };
    }).store;

    const neutralEntry = Object.entries(store.allSecrets).find(
      ([, s]) => s.faction === 'NEUTRAL'
    );
    assert.ok(neutralEntry, '10-player hardcore game should have a NEUTRAL player');
    const [neutralUid] = neutralEntry!;

    // Vote out the Neutral player on Day 2
    localDemoEngine.advancePhase(); // MIDDAY D2
    localDemoEngine.advancePhase(); // EVENING D2
    const bundleBefore = localDemoEngine.getBundle();
    for (const p of Object.values(bundleBefore.public.players)) {
      if (p.status === 'ACTIVE' && p.uid !== neutralUid) {
        store.voteSubmissions[p.uid] = { targetUid: neutralUid, changesCount: 1 };
      }
    }
    localDemoEngine.advancePhase(); // REVEAL D2

    const bundleAfter = localDemoEngine.getBundle();
    assert.equal(bundleAfter.public.neutralWinnerUid, neutralUid);
    assert.ok(bundleAfter.public.neutralWinnerReason);
    assert.notEqual(
      bundleAfter.public.phase,
      'DEBRIEF',
      'Main game must continue after Neutral Wildcard hits objective on Day 2'
    );
    assert.equal(bundleAfter.public.winner, null);
  });

  it('supports Ghost Detective prediction for eliminated players and awards it at Debrief', () => {
    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'mafia',
      preset: 'standard',
      tone: 'pg',
      playerCount: 8,
      title: 'Ghost Detective Test',
    });
    localDemoEngine.advancePhase(); // DAY_0
    localDemoEngine.advancePhase(); // MORNING D1

    const store = (localDemoEngine as unknown as {
      store: {
        allSecrets: Record<string, { faction: string }>;
      };
    }).store;
    const b = localDemoEngine.getBundle();
    const hiddenEntry = Object.entries(store.allSecrets).find(([, s]) => s.faction === 'HIDDEN');
    assert.ok(hiddenEntry);
    const [hiddenUid] = hiddenEntry!;

    // Eliminate demo_p_1
    b.public.players['demo_p_1'].status = 'ELIMINATED';
    b.public.players['demo_p_1'].eliminatedDay = 1;
    localDemoEngine.submitGhostPrediction(hiddenUid);

    assert.equal(
      localDemoEngine.getBundle().public.players['demo_p_1'].ghostPredictionUid,
      hiddenUid
    );

    // Finish game by eliminating remaining hidden players
    for (const [uid, sec] of Object.entries(store.allSecrets)) {
      if (sec.faction === 'HIDDEN') {
        localDemoEngine.getBundle().public.players[uid].status = 'ELIMINATED';
      }
    }
    // Advance through REVEAL to trigger win check -> DEBRIEF
    localDemoEngine.advancePhase(); // MIDDAY
    localDemoEngine.advancePhase(); // EVENING
    localDemoEngine.advancePhase(); // REVEAL -> DEBRIEF
    if (localDemoEngine.getBundle().public.phase === 'REVEAL') {
      localDemoEngine.advancePhase();
    }
    if (localDemoEngine.getBundle().public.phase === 'FINALE') {
      localDemoEngine.advancePhase();
    }
    const awards = localDemoEngine.getBundle().debrief?.awards ?? [];
    const ghostAward = awards.find((a) => a.id === 'ghost_detective');
    assert.ok(
      ghostAward,
      'Debrief should include Ghost Detective award when an eliminated player guesses right'
    );
    assert.equal(ghostAward?.winnerName, b.public.players['demo_p_1'].displayName);
  });

  it('caps same-squad double-sabotage at 1 x sabotageDelta', () => {
    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'pirates',
      preset: 'standard',
      tone: 'pg',
      playerCount: 8,
      title: 'Double Sabotage Cap Test',
    });
    localDemoEngine.advancePhase(); // DAY_0
    localDemoEngine.advancePhase(); // MORNING D1
    localDemoEngine.advancePhase(); // MIDDAY D1

    const store = (localDemoEngine as unknown as {
      store: {
        allSecrets: Record<string, { faction: string }>;
        missionSubmissions: Record<string, { choice: string; sabotage: boolean }>;
      };
    }).store;
    const b = localDemoEngine.getBundle();
    const hiddenUids = Object.entries(store.allSecrets)
      .filter(([, s]) => s.faction === 'HIDDEN')
      .map(([uid]) => uid);
    assert.ok(hiddenUids.length >= 2);

    // Put both hidden players in squad 1 for this test
    const sq1 = b.public.currentSquads[0];
    for (const sq of b.public.currentSquads) {
      sq.memberUids = sq.memberUids.filter((u) => !hiddenUids.includes(u));
    }
    sq1.memberUids.push(...hiddenUids);

    const meterBefore = b.public.dangerMeter;
    const delta = b.config.scaling.sabotageDelta;
    for (const p of Object.values(b.public.players)) {
      if (p.status === 'ACTIVE') {
        store.missionSubmissions[p.uid] = {
          choice: 'Safe',
          sabotage: hiddenUids.includes(p.uid),
        };
      }
    }
    localDemoEngine.advancePhase(); // EVENING D1 (resolves mission)

    const after = localDemoEngine.getBundle();
    assert.ok(
      after.public.dangerMeter <= meterBefore + delta,
      `Danger meter (${after.public.dangerMeter}) exceeded single sabotageDelta (${meterBefore} + ${delta})`
    );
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
    localDemoEngine.advancePhase(); // DAY_0
    const b = localDemoEngine.getBundle();
    assert.equal(b.public.phase, 'DAY_0');
    assert.ok(b.public.phaseEndsAt - before >= 23.9 * 3600_000, 'Day 0 should default to 24 hours');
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
    localDemoEngine.advancePhase(); // DAY_0
    localDemoEngine.advancePhase(); // MORNING D1
    localDemoEngine.advancePhase(); // MIDDAY D1

    const b = localDemoEngine.getBundle();
    // Missions opening is announced (people were missing them), with the same text for every side
    const midday = getStealthPhaseNotification(b, 'all_key');
    assert.ok(midday, 'MIDDAY announces that missions are open');
    assert.doesNotMatch(midday!.body, /hidden|traitor|sabotage|loyal/i);
    assert.equal(getStealthPhaseNotification(b, 'deadlines_only'), null);

    // Smart deadline nudge when <60 mins left and not submitted
    const nearDeadlineBundle = {
      ...b,
      public: { ...b.public, phaseEndsAt: Date.now() + 30 * 60_000 },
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
    assert.equal(getStealthPhaseNotification(nightEliminated, 'all_key'), null);
  });

  it('starts Day 1 with a SOCIAL mission, filters allowedMissionBuckets, and supports swapTodaysMission', () => {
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
    localDemoEngine.advancePhase(); // DAY_0
    localDemoEngine.advancePhase(); // MORNING D1
    localDemoEngine.swapTodaysMission('SOCIAL', ['SOCIAL', 'PUZZLE']);
    const b = localDemoEngine.getBundle();
    assert.deepEqual(b.config.allowedMissionBuckets, ['SOCIAL', 'PUZZLE']);
    assert.equal(b.public.lastMissionBucket, 'SOCIAL');
  });
});
