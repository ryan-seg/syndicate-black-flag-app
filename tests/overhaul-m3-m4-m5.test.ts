import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const { memStorage } = await import('./helpers/browserStubs.ts');

const { resolveGameRules } = await import('../server/src/setupRules.ts');
const { getThemeSpecialists } = await import('../src/config/roles.ts');
const {
  DILEMMA_MISSIONS,
  buildFallbackBlurryIntel,
  generateSafehouseHints,
  pickDilemmaMissionId,
  resolveDilemmaMission,
} = await import('../server/src/dilemmaMissions.ts');
const { localDemoEngine } = await import('../src/services/demo/demoGame.ts');

describe('Milestone 3: Presets, Guardrails & Standardized Role Subtitles', () => {
  it('enforces player-count downgrade guardrails for Tactical (7+) and Cutthroat (8+)', async () => {
    assert.equal(resolveGameRules('cutthroat', 5).preset, 'classic');
    assert.equal(resolveGameRules('cutthroat', 7).preset, 'tactical');
    assert.equal(resolveGameRules('cutthroat', 8).preset, 'cutthroat');
    assert.equal(resolveGameRules('tactical', 6).preset, 'classic');
    assert.equal(resolveGameRules('tactical', 7).preset, 'tactical');

    const cut8 = resolveGameRules('cutthroat', 8);
    assert.equal(cut8.missionRewardMode, 'direct_perks');
    // Games dealt before rules v11 keep Gold and the auction
    assert.equal(resolveGameRules('cutthroat', 8, { rulesVersion: 10 }).missionRewardMode, 'gold_for_auction');
    assert.equal(cut8.blindEliminationsLastTwoDays, true);
    assert.equal(cut8.neutralWildcard, false);

    const cut10 = resolveGameRules('cutthroat', 10);
    assert.equal(cut10.neutralWildcard, false);
    assert.equal(cut10.lastStandRecruit, false);
    assert.equal(cut10.ghostVotesEnabled, false);
    assert.equal(cut10.autoSuspectSolver, false);
  });

  it('retires Protector and appends functional subtitles across all 3 themes', async () => {
    for (const theme of ['traitors', 'mafia', 'pirates'] as const) {
      const specs = getThemeSpecialists(theme);
      assert.equal(specs.length, 3);
      assert.deepEqual(
        specs.map((r) => r.archetype).sort(),
        ['comparator', 'inspector', 'suppressor']
      );
      for (const r of specs) {
        assert.ok(r.name.includes('—'), `${r.name} should include standardized functional subtitle`);
      }
    }
  });
});

describe('Milestone 4: All 8 Async Dilemma Missions, Spoofing & Economy Swap', () => {
  const makeBaseCtx = (size: number, rewardMode: 'direct_perks' | 'gold_for_auction' = 'direct_perks') => {
    const squadUids = Array.from({ length: size }, (_, i) => `p${i + 1}`);
    const livingUids = [...squadUids, 'o1', 'o2', 'o3', 'o4'];
    const factions: Record<string, 'LOYAL' | 'HIDDEN' | 'NEUTRAL'> = {
      o1: 'HIDDEN',
      o2: 'LOYAL',
      o3: 'LOYAL',
      o4: 'LOYAL',
    };
    const playerNames: Record<string, string> = {
      o1: 'Oscar',
      o2: 'Maya',
      o3: 'Liam',
      o4: 'Nora',
    };
    squadUids.forEach((u, i) => {
      factions[u] = 'LOYAL';
      playerNames[u] = `Player${i + 1}`;
    });
    return { squadUids, livingUids, factions, playerNames, rewardMode, failDangerDelta: 16 };
  };

  it('always draws alibi_lineup on Day 1 and covers all 8 missions', async () => {
    assert.equal(DILEMMA_MISSIONS.length, 8);
    assert.equal(pickDilemmaMissionId(1, []), 'alibi_lineup');
  });

  it('resolves all 8 missions cleanly at 3, 4, and 5 squadmates (all-Loyal pass + private Blurry Intel)', async () => {
    for (const size of [3, 4, 5]) {
      const base = makeBaseCtx(size, 'direct_perks');
      const layout = { trap: 'docks' as const, stash: 'clocktower' as const, safe: ['cellar', 'greenhouse'] as ['cellar', 'greenhouse'] };

      const passSubmissions: Record<string, Record<string, any>> = {
        alibi_lineup: Object.fromEntries(base.squadUids.map((u) => [u, { choice: 'team_vote', targetUid: 'o2' }])),
        short_straw: Object.fromEntries(base.squadUids.map((u) => [u, { choice: 'carry' }])),
        watch_duty: Object.fromEntries(
          base.squadUids.map((u, i) => [u, { choice: i === 0 ? 'keep_watch' : 'run_supplies' }])
        ),
        safehouse_drop: Object.fromEntries(base.squadUids.map((u) => [u, { choice: 'cellar' }])),
        the_courier: Object.fromEntries(
          base.squadUids.map((u, i) => [
            u,
            { choice: 'back', targetUid: base.squadUids[(i + 1) % size] },
          ])
        ),
        silent_veto: Object.fromEntries(base.squadUids.map((u) => [u, { choice: 'surrender' }])),
        blackmail_file: Object.fromEntries(base.squadUids.map((u) => [u, { choice: 'expose_both' }])),
        scapegoat_pact: Object.fromEntries(base.squadUids.map((u) => [u, { choice: 'clean' }])),
      };

      for (const m of DILEMMA_MISSIONS) {
        const res = resolveDilemmaMission({
          ...base,
          missionId: m.id,
          submissions: passSubmissions[m.id],
          safehouseLayout: layout,
          spotlightPair: ['o1', 'o2'],
        });
        assert.equal(res.passed, true, `${m.id} at ${size}p should pass`);
        assert.equal(res.dangerDelta, 0);
        // Blurry Intel delivered privately to squadmates only (never to outsiders)
        for (const u of base.squadUids) {
          assert.ok((res.privateIntelByUid[u] || []).length >= 1, `${m.id} missing private intel for ${u}`);
        }
        assert.equal(res.privateIntelByUid['o1'], undefined);
      }
    }
  });

  it('enforces uniform failDangerDelta on greedy all-Loyal failures and Hidden decoy spoofing', async () => {
    // Watch Duty: Hidden Ghost Shift displays as a job somebody else did while secretly counting as 2nd Barricade
    const base = makeBaseCtx(3, 'direct_perks');
    base.factions.p3 = 'HIDDEN';
    const watchRes = resolveDilemmaMission({
      ...base,
      missionId: 'watch_duty',
      submissions: {
        p1: { choice: 'run_supplies' },
        p2: { choice: 'barricade' },
        p3: { choice: 'ghost_shift', spoofDisplay: 'keep_watch' },
      },
    });
    assert.equal(watchRes.passed, false);
    assert.equal(watchRes.dangerDelta, 16);
    assert.equal(watchRes.hiddenCausedFailure, true);
    assert.equal(watchRes.publicReveals.find((r) => r.uid === 'p3')?.display, 'Run Supplies'); // nobody else kept watch, so that would name them

    // Short Straw: Hidden Skim displays as Steady (+1) while secretly contributing -1
    const strawRes = resolveDilemmaMission({
      ...base,
      missionId: 'short_straw',
      submissions: {
        p1: { choice: 'carry' }, // +2
        p2: { choice: 'carry' }, // +2
        p3: { choice: 'skim' }, // -1 (total 3 < 5)
      },
    });
    assert.equal(strawRes.passed, false);
    assert.equal(strawRes.dangerDelta, 16);
    assert.equal(strawRes.publicReveals.find((r) => r.uid === 'p3')?.display, 'Steady (+1)');

    // Silent Veto: Phantom Martyr contributes 0 to quota and keeps vote
    const vetoRes = resolveDilemmaMission({
      ...base,
      missionId: 'silent_veto',
      submissions: {
        p1: { choice: 'keep' },
        p2: { choice: 'keep' },
        p3: { choice: 'phantom_martyr' },
      },
    });
    assert.equal(vetoRes.passed, false);
    assert.equal(vetoRes.publicReveals.find((r) => r.uid === 'p3')?.display, 'Kept Vote'); // on a failure, a fake surrender would name them
    assert.equal(vetoRes.surrenderedVoteUids.includes('p3'), false);
  });

  it('Economy Swap: gold_for_auction awards ZERO direct shields/ballots/spyglasses from missions', async () => {
    const base = makeBaseCtx(3, 'gold_for_auction');
    const res = resolveDilemmaMission({
      ...base,
      missionId: 'watch_duty',
      submissions: {
        p1: { choice: 'keep_watch' },
        p2: { choice: 'run_supplies' },
        p3: { choice: 'barricade' },
      },
    });
    assert.equal(res.passed, true);
    assert.equal(res.rewards.length, 1);
    assert.equal(res.rewards[0].perk, undefined);
    assert.equal(res.rewards[0].bonusGold, 2);
  });

  it('Safehouse Drop gives asymmetric private hints and never reveals Trap/Stash publicly', async () => {
    const layout = { trap: 'docks' as const, stash: 'clocktower' as const, safe: ['cellar', 'greenhouse'] as ['cellar', 'greenhouse'] };
    const hints = generateSafehouseHints(
      ['p1', 'p2', 'p3'],
      { p1: 'LOYAL', p2: 'LOYAL', p3: 'HIDDEN' },
      layout
    );
    const loyalHints = [hints.p1, hints.p2];
    assert.equal(loyalHints.filter((h) => h.includes('TRAP')).length, 1);
    assert.equal(loyalHints.filter((h) => h.includes('STASH')).length, 1);
    assert.ok(hints.p3.includes('STASH') && !hints.p3.includes('TRAP'));
  });
});

describe('Milestone 5: Full Bot Sandbox Simulations across 4p, 7p, 12p, 20p, and 30p', () => {
  for (const [count, simple] of [
    [4, true],
    [7, true],
    [12, false],
    [20, false],
    [30, false],
  ] as const) {
    it(`simulates a complete ${count}-player game cleanly from Day 1 to Debrief`, async () => {
      localDemoEngine.startBotSandbox({
        theme: 'traitors',
        playerCount: count,
        simpleMode: simple,
        forcedHumanFaction: 'LOYAL',
        skipDay0: true,
        organiserName: 'Tester',
      }); await localDemoEngine.whenIdle();

      let steps = 0;
      while (localDemoEngine.getBundle().public.phase !== 'DEBRIEF' && steps < 80) {
        localDemoEngine.advancePhase(); await localDemoEngine.whenIdle();
        steps++;
      }

      const end = localDemoEngine.getBundle();
      assert.equal(end.public.phase, 'DEBRIEF', `${count}p game did not reach DEBRIEF within 80 steps`);
      assert.ok(end.public.winner === 'LOYAL' || end.public.winner === 'HIDDEN');
      assert.ok(end.debrief);
      assert.equal(Object.keys(end.debrief.trueRoles).length, count);
    });
  }

  it('wires the Day 1 team vote end-to-end with dilemmaReveals and private Blurry Intel', async () => {
    localDemoEngine.startBotSandbox({
      theme: 'traitors',
      playerCount: 9,
      simpleMode: true,
      forcedHumanFaction: 'LOYAL',
      skipDay0: true,
      organiserName: 'Tester',
    }); await localDemoEngine.whenIdle();

    const day1 = localDemoEngine.getBundle();
    assert.equal(day1.public.day, 1);
    assert.equal(day1.public.phase, 'MIDDAY');
    assert.ok(day1.public.currentSquads.length >= 1);
    const day1MissionId = day1.public.currentSquads[0].missionId;
    assert.ok(
      day1MissionId === 'alibi_lineup' || day1MissionId === 'pecking_order',
      `Expected Day 1 social mission, got ${day1MissionId}`
    );
    assert.ok(Array.isArray(day1.public.currentSquads[0].dilemmaNominees));

    // Submit a real dilemma choice with targetUid and advance to EVENING
    const nominee = day1.public.currentSquads[0].dilemmaNominees![0];
    localDemoEngine.submitMission(
      day1MissionId === 'pecking_order' ? 'lock_group' : 'team_vote',
      false,
      false,
      { targetUid: nominee }
    );
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle();

    const evening = localDemoEngine.getBundle();
    assert.equal(evening.public.phase, 'EVENING');
    const results = Object.values(evening.public.history.days['1'].squadResults);
    assert.ok(results.length >= 1);
    assert.ok(Array.isArray(results[0].dilemmaReveals) && results[0].dilemmaReveals.length > 0);
    // Public state must never leak blurryIntel or safehouseHint
    const pubJson = JSON.stringify(evening.public);
    assert.equal(pubJson.includes('blurryIntel'), false);
    assert.equal(pubJson.includes('safehouseHint'), false);
  });

  it('Phase 1 regressions: swaps spyglass to extra_ballot, defers blackmail_file payout, and shuffles fallback Blurry Intel', async () => {
    const base = {
      squadUids: ['p1', 'p2', 'p3', 'p4'],
      livingUids: ['p1', 'p2', 'p3', 'p4', 'o1', 'o2', 'o3'],
      factions: {
        p1: 'LOYAL' as const,
        p2: 'LOYAL' as const,
        p3: 'LOYAL' as const,
        p4: 'LOYAL' as const,
        o1: 'LOYAL' as const,
        o2: 'HIDDEN' as const,
        o3: 'LOYAL' as const,
      },
      playerNames: { p1: 'P1', p2: 'P2', p3: 'P3', p4: 'P4', o1: 'O1', o2: 'O2', o3: 'O3' },
      rewardMode: 'direct_perks' as const,
      failDangerDelta: 12,
    };
    const alibiRes = resolveDilemmaMission({
      ...base,
      missionId: 'alibi_lineup',
      submissions: {
        p1: { choice: 'team_vote', targetUid: 'o2' },
        p2: { choice: 'team_vote', targetUid: 'o2' },
        p3: { choice: 'team_vote', targetUid: 'o2' },
        p4: { choice: 'dark_horse', targetUid: 'o3' },
      },
    });
    assert.equal(alibiRes.passed, true);
    assert.equal(alibiRes.rewards.length, 1);
    assert.equal(alibiRes.rewards[0].perk, 'extra_ballot');

    const bmRes = resolveDilemmaMission({
      ...base,
      missionId: 'blackmail_file',
      spotlightPair: ['o1', 'o2'],
      submissions: {
        p1: { choice: 'expose_both' },
        p2: { choice: 'expose_both' },
        p3: { choice: 'expose_both' },
        p4: { choice: 'shield_a' },
      },
    });
    assert.equal(bmRes.passed, true);
    assert.equal(bmRes.rewards.length, 1);
    assert.equal(bmRes.rewards[0].deferredUntilDawn, true);
    assert.equal(bmRes.rewards[0].requireAliveUid, 'o1');

    // Shuffled fallback Blurry Intel should not return the exact same 3 names every call
    const living = ['s1', 's2', 's3', 'o1', 'o2', 'o3', 'o4', 'o5', 'o6'];
    const factions: Record<string, 'LOYAL' | 'HIDDEN' | 'NEUTRAL'> = Object.fromEntries(
      living.map((u) => [u, u === 'o4' || u === 'o6' ? 'HIDDEN' : 'LOYAL'])
    );
    const names = Object.fromEntries(living.map((u) => [u, u]));
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      seen.add(buildFallbackBlurryIntel(['s1', 's2', 's3'], living, factions, names));
    }
    assert.ok(seen.size > 1, 'fallback Blurry Intel must shuffle candidate pools');
  });
});

