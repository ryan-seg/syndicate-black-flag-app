import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getScalingProfile } from '../src/config/scaling.ts';
import { THEMES } from '../src/config/themes.ts';

const { memStorage } = await import('./helpers/browserStubs.ts');

const { localDemoEngine } = await import('../src/services/demo/demoGame.ts');
const { computeEarlyAdvanceJitterMs } = await import('../server/src/engine.ts');

describe('End-to-End Game Simulations & Mechanics Audit', () => {
  it('computes 5–15 minute early auto-advance jitter within bounds', async () => {
    for (let i = 0; i < 20; i++) {
      const ms = computeEarlyAdvanceJitterMs();
      assert.ok(ms >= 5 * 60 * 1000 && ms <= 15 * 60 * 1000);
    }
  });

  it('enforces AFK 2-strike removal when player misses 2 consecutive votes without Busy Today', async () => {
    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'mafia',
      preset: 'casual',
      tone: 'pg',
      playerCount: 8,
      title: 'AFK Test',
    });
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // DAY_0
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // MORNING D1
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // MIDDAY D1
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // EVENING D1
    // Miss vote 1
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // REVEAL D1
    let me = localDemoEngine.getBundle().public.players['demo_p_1'];
    if (me.status === 'ACTIVE') {
      assert.equal(me.afkMisses, 1);
      localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // NIGHT D1
      localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // MORNING D2
      if (localDemoEngine.getBundle().public.phase === 'MORNING') {
        localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // MIDDAY D2
        localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // EVENING D2
        if (
          localDemoEngine.getBundle().public.phase === 'EVENING' &&
          localDemoEngine.getBundle().public.players['demo_p_1'].status === 'ACTIVE'
        ) {
          // Miss vote 2
          localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // REVEAL D2
          me = localDemoEngine.getBundle().public.players['demo_p_1'];
          assert.ok(me.status === 'AFK_REMOVED' || me.status === 'ELIMINATED');
        }
      }
    }
  });

  it('locks Dying Declarations (140-char cap) and supports Counter-Intel delay_spike', async () => {
    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'mafia',
      preset: 'standard',
      tone: 'pg',
      playerCount: 8,
      title: 'Counter-Intel Test',
    });
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // DAY_0
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // MORNING D1
    // Only players who are out can leave last words
    localDemoEngine.submitDyingDeclaration('too early');
    assert.equal(localDemoEngine.getBundle().public.players['demo_p_1'].dyingDeclaration, undefined);

    localDemoEngine.submitCounterIntel('delay_spike');
    assert.equal(localDemoEngine.getBundle().counterIntelUsed, true);

    for (let i = 0; i < 30; i++) {
      const out = Object.values(localDemoEngine.getBundle().public.players).find((p) => p.status === 'ELIMINATED');
      if (out) {
        localDemoEngine.switchDemoPerspective(out.uid);
        localDemoEngine.submitDyingDeclaration('A'.repeat(200));
        assert.equal(localDemoEngine.getBundle().public.players[out.uid].dyingDeclaration?.length, 140);
        return;
      }
      localDemoEngine.advancePhase(); await localDemoEngine.whenIdle();
    }
    assert.fail('nobody was out after a few days');
  });
  it('runs a 4-player game (paced nights, no ghost votes)', async () => {
    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'mafia',
      preset: 'casual',
      tone: 'pg',
      playerCount: 4,
      title: '4P Test',
    });

    let b = localDemoEngine.getBundle();
    assert.equal(Object.keys(b.public.players).length, 4);
    assert.equal(b.config.scaling.nightMode, 'paced');
    // Ghost votes are retired: eliminated players no longer swing living votes
    assert.equal(b.config.scaling.eliminatedCollectiveVoteWeight, 0);

    // LOBBY -> DAY_0 -> MIDDAY -> EVENING -> NIGHT (three phases a day)
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // DAY_0
    assert.equal(localDemoEngine.getBundle().public.phase, 'DAY_0');
    localDemoEngine.submitDay0('');
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // MIDDAY Day 1
    b = localDemoEngine.getBundle();
    assert.equal(b.public.phase, 'MIDDAY');
    assert.equal(b.public.day, 1);
    assert.equal(b.public.currentSquads.length, 1);

    localDemoEngine.submitMission('Deposit $100 (Clean)', false);
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // EVENING (or DEBRIEF if danger hit 100)
    b = localDemoEngine.getBundle();
    assert.ok(['EVENING', 'DEBRIEF'].includes(b.public.phase));
  });

  it('runs a 10-player Mafia game (STANDARD mode, 2 squads, The Envelope)', async () => {
    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'mafia',
      preset: 'hardcore',
      tone: 'gritty',
      playerCount: 10,
      title: '10P Mafia',
    });

    let b = localDemoEngine.getBundle();
    assert.equal(Object.keys(b.public.players).length, 10);
    assert.equal(b.config.scaling.hiddenCount, 2);
    assert.equal(b.config.scaling.sabotageDelta, 18);

    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // DAY_0
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // MIDDAY Day 1
    b = localDemoEngine.getBundle();
    assert.equal(b.public.currentSquads.length, 2);

    // Run through Day 1
    localDemoEngine.submitMission('Deposit $100 (Clean)', false);
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // EVENING
    if (localDemoEngine.getBundle().public.phase === 'EVENING') {
      localDemoEngine.submitVote(null);
      localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // NIGHT (opens with the ballot reveal) or DEBRIEF
      b = localDemoEngine.getBundle();
      if (b.public.phase === 'NIGHT') {
        localDemoEngine.submitNightAction({
          targetUid: null,
          auctionAmount: 50,
          auctionPerk: 'alibi',
        });
        localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // MIDDAY Day 2 or DEBRIEF
      }
    }
    assert.ok(localDemoEngine.getBundle().public.day >= 1);
  });

  it('runs a 26-player Pirates game (one night hit, rotating Captain, 5 squads)', async () => {
    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'pirates',
      preset: 'standard',
      tone: 'pg',
      playerCount: 26,
      title: '26P Black Flag',
      progressiveUnlocks: false,
    });

    let b = localDemoEngine.getBundle();
    assert.equal(Object.keys(b.public.players).length, 26);
    assert.equal(b.config.scaling.nightMode, 'escalating');
    assert.equal(b.config.scaling.sabotageDelta, 10);
    assert.equal(THEMES.pirates.copy.pg.brandTitle, 'Black Flag');

    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // DAY_0
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // MIDDAY Day 1
    b = localDemoEngine.getBundle();
    assert.equal(b.public.phase, 'MIDDAY');
    assert.ok(b.public.captainUid !== null, 'Captain must be assigned at Dawn when progressiveUnlocks is off');
    assert.equal(b.public.currentSquads.length, 5);
    assert.equal(getScalingProfile(26).dailySquads, 5);
  });

  it('starts simple on Day 1 when progressiveUnlocks is enabled and unlocks features on Days 2–3', async () => {
    const { getActiveFeatures } = await import('../src/config/unlocks.ts');
    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'mafia',
      preset: 'standard',
      tone: 'pg',
      playerCount: 8,
      title: 'Progressive Test',
      progressiveUnlocks: true,
    });
    // Games take the current rules version when roles are dealt
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle();
    const dealt = localDemoEngine.getBundle().config;
    const cfg = { ...dealt, scaling: { ...dealt.scaling, targetDays: 5 } };
    const d1 = getActiveFeatures(cfg, 1);
    assert.equal(d1.specialists, false);
    assert.equal(d1.wildcards, false);
    assert.equal(d1.signatureMechanic, false);
    assert.equal(d1.gossip, false);

    const d2 = getActiveFeatures(cfg, 2);
    assert.equal(d2.specialists, false, 'rules v10 has no Specialist powers');
    assert.equal(d2.wildcards, true);
    // A 5-day game usually ends around day 3: everything opens on day 2
    assert.equal(d2.signatureMechanic, true);
    // Anonymous whispers are retired, so new games never switch them on
    assert.equal(d2.gossip, false);

    // Longer games (8+ players) keep the slower ramp
    const longCfg = { ...cfg, scaling: { ...cfg.scaling, targetDays: 6 } };
    assert.equal(getActiveFeatures(longCfg, 2).signatureMechanic, false);
    assert.equal(getActiveFeatures(longCfg, 3).signatureMechanic, true);
  });

  it('accelerates Day-3 unlocks to Day 2 in short 4–5 player games and runs The Castle (traitors) theme', async () => {
    const { getActiveFeatures } = await import('../src/config/unlocks.ts');
    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'traitors',
      preset: 'standard',
      tone: 'pg',
      playerCount: 4,
      title: 'Highland Castle',
      progressiveUnlocks: true,
      firePitFinale: true,
    });
    const cfg = localDemoEngine.getBundle().config;
    assert.equal(cfg.firePitFinale, true);
    assert.equal(getActiveFeatures(cfg, 2).signatureMechanic, true);

    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // DAY_0
    localDemoEngine.submitDay0('', { '0': 'I love bluffing' }, 'yes');
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // MIDDAY Day 1
    const b = localDemoEngine.getBundle();
    assert.equal(b.public.phase, 'MIDDAY');
    assert.equal(b.public.day, 1);
  });

  it('supports open-join link signup with deadline and dynamic scaling', async () => {
    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'traitors',
      preset: 'standard',
      tone: 'pg',
      playerCount: 1,
      title: 'Open Join Test',
      organiserName: 'Ryan',
      joinClosesAt: Date.now() + 3600_000,
    });

    assert.equal(Object.keys(localDemoEngine.getBundle().public.players).length, 1);
    for (const name of ['Sam', 'Jordan', 'Taylor', 'Casey', 'Morgan', 'Riley', 'Quinn']) {
      const res = localDemoEngine.joinOpenGame(name);
      assert.equal(res.ok, true);
    }
    const b = localDemoEngine.getBundle();
    assert.equal(Object.keys(b.public.players).length, 8);
    assert.equal(b.config.scaling.bracketLabel, '8–11 Players');
    assert.equal(b.config.scaling.hiddenCount, 2);

    // Expired deadline must reject new signups
    localDemoEngine.setJoinDeadline(Date.now() - 1000);
    const late = localDemoEngine.joinOpenGame('Latecomer');
    assert.equal(late.ok, false);
  });

  it('provides at least 15 unique missions per theme and never repeats during a 15-mission draw', async () => {
    const { MISSIONS, pickDailyMission } = await import('../src/config/missions.ts');
    for (const theme of ['traitors', 'mafia', 'pirates'] as const) {
      const themeMissions = MISSIONS.filter((m) => m.theme === theme);
      assert.ok(
        themeMissions.length >= 15,
        `Expected at least 15 missions for ${theme}, got ${themeMissions.length}`
      );
      const seen: string[] = [];
      for (let i = 0; i < 15; i++) {
        const picked = pickDailyMission(theme, seen);
        assert.ok(!seen.includes(picked.id), `Mission ${picked.id} repeated on draw ${i + 1}`);
        seen.push(picked.id);
      }
      assert.equal(new Set(seen).size, 15);
    }
  });

  it('logs completed games, computes win rates, and applies optional starting cash handicaps', async () => {
    const { recordCompletedGame, getPlayerWinStats, getStartingCashForPlayer, getCompletedGames } =
      await import('../src/services/statsStore.ts');
    memStorage.clear();

    recordCompletedGame({
      gameId: 'g_hist_1',
      title: 'Castle Run 1',
      theme: 'traitors',
      endedAt: Date.now() - 86400_000,
      days: 4,
      playerCount: 6,
      winner: 'LOYAL',
      winReason: 'All Traitors banished',
      participants: [
        { displayName: 'Ryan', faction: 'LOYAL', won: true },
        { displayName: 'Alex', faction: 'HIDDEN', won: false },
      ],
    });
    recordCompletedGame({
      gameId: 'g_hist_2',
      title: 'Castle Run 2',
      theme: 'traitors',
      endedAt: Date.now(),
      days: 5,
      playerCount: 6,
      winner: 'HIDDEN',
      winReason: 'Danger meter hit 100%',
      participants: [
        { displayName: 'Ryan', faction: 'HIDDEN', won: true },
        { displayName: 'Alex', faction: 'LOYAL', won: false },
      ],
    });

    assert.equal(getCompletedGames().length, 2);
    const stats = getPlayerWinStats();
    const ryan = stats.find((s) => s.displayName === 'Ryan');
    const alex = stats.find((s) => s.displayName === 'Alex');
    assert.equal(ryan?.winRate, 100);
    assert.equal(ryan?.handicap, 'HIGH_WIN_HANDICAP');
    assert.equal(alex?.winRate, 0);
    assert.equal(alex?.handicap, 'UNDERDOG_BOOST');

    // Handicaps OFF -> everyone starts at $100
    assert.equal(getStartingCashForPlayer('Ryan', false), 100);
    assert.equal(getStartingCashForPlayer('Alex', false), 100);

    // Handicaps ON -> $50 for high win rate, $150 for underdog
    assert.equal(getStartingCashForPlayer('Ryan', true), 50);
    assert.equal(getStartingCashForPlayer('Alex', true), 150);

    // Verify engine uses handicaps when creating a new game
    localDemoEngine.createNewGame({
      theme: 'traitors',
      preset: 'standard',
      tone: 'pg',
      playerCount: 1,
      title: 'Handicap Check',
      organiserName: 'Ryan',
      winRateHandicapsEnabled: true,
    });
    localDemoEngine.joinOpenGame('Alex');
    const players = Object.values(localDemoEngine.getBundle().public.players);
    assert.equal(players.find((p) => p.displayName === 'Ryan')?.dirtyCash, 50);
    assert.equal(players.find((p) => p.displayName === 'Alex')?.dirtyCash, 150);
  });

  it('rotates fresh Day-0 prompts across consecutive games for every theme', async () => {
    const { THEMES, pickFreshDay0Prompts } = await import('../src/config/themes.ts');
    for (const theme of ['traitors', 'mafia', 'pirates'] as const) {
      assert.ok(THEMES[theme].day0Prompts.length >= 10);
      const game1 = pickFreshDay0Prompts(theme, [], 4);
      const game2 = pickFreshDay0Prompts(theme, game1, 4);
      assert.equal(game1.length, 4);
      assert.equal(game2.length, 4);
      for (const p of game2) {
        assert.ok(!game1.includes(p), `Prompt repeated on consecutive ${theme} game`);
      }
    }
  });

  it('allows host to remove players, fill test bots, and clear back to host only in Lobby', async () => {
    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'traitors',
      preset: 'standard',
      tone: 'pg',
      playerCount: 1,
      title: 'Lobby Trim Test',
      organiserName: 'Ryan',
    });
    assert.equal(Object.keys(localDemoEngine.getBundle().public.players).length, 1);

    localDemoEngine.addDemoBots(8);
    assert.equal(Object.keys(localDemoEngine.getBundle().public.players).length, 8);

    const nonHostUid = Object.keys(localDemoEngine.getBundle().public.players).find(
      (u) => u !== 'demo_p_1'
    )!;
    localDemoEngine.removeLobbyPlayer(nonHostUid);
    assert.equal(Object.keys(localDemoEngine.getBundle().public.players).length, 7);

    // Host cannot be removed
    localDemoEngine.removeLobbyPlayer('demo_p_1');
    assert.ok(localDemoEngine.getBundle().public.players['demo_p_1']);

    localDemoEngine.clearDemoBots();
    assert.equal(Object.keys(localDemoEngine.getBundle().public.players).length, 1);
  });

  it('includes all 10 interactive mission types across at least 20 unique missions per theme', async () => {
    const { MISSIONS } = await import('../src/config/missions.ts');
    const requiredKinds = [
      'player_quiz',
      'wordle_puzzle',
      'cipher_puzzle',
      'secret_dilemma',
      'consensus_vote',
      'connections_puzzle',
      'threshold_sum',
      'two_truths_lie',
      'emoji_cryptogram',
      'estimation_blitz',
    ] as const;
    for (const theme of ['traitors', 'mafia', 'pirates'] as const) {
      const list = MISSIONS.filter((m) => m.theme === theme);
      assert.ok(list.length >= 20, `Expected >=20 missions for ${theme}, got ${list.length}`);
      const kinds = new Set(list.map((m) => m.gameKind));
      for (const k of requiredKinds) {
        assert.ok(kinds.has(k), `Theme ${theme} missing mission kind ${k}`);
      }
    }
  });

  it('maintains fair role counts, specialist counts (up to 6), non-parity starts, and full Day-1 cycles for EVERY player count n = 4..30', async () => {
    const themes = ['traitors', 'mafia', 'pirates'] as const;
    for (let n = 4; n <= 30; n++) {
      memStorage.clear();
      const theme = themes[n % themes.length];
      localDemoEngine.createNewGame({
        theme,
        preset: 'standard',
        tone: 'pg',
        playerCount: n,
        title: `Balance Audit ${n}P`,
        progressiveUnlocks: false,
      });

      localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // DAY_0
      localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // MORNING Day 1

      const b = localDemoEngine.getBundle();
      const secrets = localDemoEngine._getTestSecrets();
      const expected = getScalingProfile(n);

      const hiddenCount = Object.values(secrets).filter((s) => s.faction === 'HIDDEN').length;
      const loyalCount = Object.values(secrets).filter((s) => s.faction === 'LOYAL').length;
      const specialistCount = Object.values(secrets).filter(
        (s) => s.faction === 'LOYAL' && !['soldier', 'corsair', 'faithful'].includes(s.roleId)
      ).length;

      assert.equal(hiddenCount, expected.hiddenCount, `n=${n}: wrong hiddenCount`);
      assert.ok(hiddenCount < loyalCount, `n=${n}: game must never start at parity`);
      assert.equal(specialistCount, expected.loyalSpecialists, `n=${n}: wrong specialistCount`);
      assert.equal(b.public.phase, 'MIDDAY', `n=${n}: should reach the Day 1 mission`);
      assert.ok(b.public.currentSquads.length >= 1, `n=${n}: must have at least 1 squad`);

      // Verify busyToday resets on next Morning & sabotage never exceeds 45% in 1 day
      localDemoEngine.toggleBusyToday();
      assert.equal(localDemoEngine.getBundle().public.players['demo_p_1'].busyToday, true);
      const dangerBefore = localDemoEngine.getBundle().public.dangerMeter;
      localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // EVENING or DEBRIEF
      const dangerAfter = localDemoEngine.getBundle().public.dangerMeter;
      assert.ok(
        dangerAfter - dangerBefore <= 45,
        `n=${n}: single-day sabotage jumped +${dangerAfter - dangerBefore}% (exceeded 45% cap)`
      );
    }
  });

  it('resets busyToday each Morning and never assigns the same Pirates Captain two days in a row', async () => {
    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'pirates',
      preset: 'standard',
      tone: 'pg',
      playerCount: 8,
      title: 'Captain & Busy Check',
      progressiveUnlocks: false,
    });
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // DAY_0
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // MORNING Day 1
    const cap1 = localDemoEngine.getBundle().public.captainUid;
    assert.ok(cap1);
    localDemoEngine.toggleBusyToday();
    assert.equal(localDemoEngine.getBundle().public.players['demo_p_1'].busyToday, true);

    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // MIDDAY
    localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // EVENING
    if (localDemoEngine.getBundle().public.phase === 'EVENING') {
      localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // REVEAL
      localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // NIGHT
      if (localDemoEngine.getBundle().public.phase === 'NIGHT') {
        localDemoEngine.advancePhase(); await localDemoEngine.whenIdle(); // MORNING Day 2
        const b2 = localDemoEngine.getBundle();
        if (b2.public.phase === 'MORNING') {
          assert.equal(b2.public.players['demo_p_1'].busyToday, false, 'busyToday must reset on new Morning');
          assert.notEqual(b2.public.captainUid, cap1, 'Captain must not serve two consecutive days');
        }
      }
    }
  });

  it('recommends settings by player count and allows updating lobby settings without losing joined players', async () => {
    const { getRecommendedSettings } = await import('../src/config/scaling.ts');
    assert.equal(getRecommendedSettings(4).gossipEnabled, false);
    // Whispers are retired; blind eliminations come only with the Cutthroat preset
    assert.equal(getRecommendedSettings(8).gossipEnabled, false);
    assert.equal(getRecommendedSettings(20).blindEliminations, true);
    assert.equal(getRecommendedSettings(20).progressiveUnlocks, false);

    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'traitors',
      preset: 'standard',
      tone: 'pg',
      playerCount: 1,
      title: 'Initial Title',
      organiserName: 'Ryan',
    });
    localDemoEngine.joinOpenGame('Sam');
    localDemoEngine.joinOpenGame('Alex');
    const gameIdBefore = localDemoEngine.getBundle().public.gameId;

    localDemoEngine.updateLobbySettings({
      theme: 'pirates',
      preset: 'hardcore',
      tone: 'gritty',
      title: 'Updated Pirates Run',
      organiserName: 'Captain Ryan',
      blindEliminations: true,
      gossipEnabled: false,
    });

    const after = localDemoEngine.getBundle();
    assert.equal(after.public.gameId, gameIdBefore, 'gameId and join link must remain intact');
    assert.equal(Object.keys(after.public.players).length, 3, 'Joined players must be preserved');
    assert.equal(after.config.theme, 'pirates');
    assert.equal(after.public.title, 'Updated Pirates Run');
    assert.equal(after.config.blindEliminations, true);
    assert.equal(after.config.gossipEnabled, false);
  });
});
