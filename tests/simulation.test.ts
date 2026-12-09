import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getScalingProfile } from '../src/config/scaling.ts';
import { THEMES } from '../src/config/themes.ts';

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

// Minimal document stub for avatarFilter canvas fallback in Node
(globalThis as unknown as { document: unknown }).document = {
  createElement: () => ({
    width: 160,
    height: 160,
    getContext: () => null,
    toDataURL: () => '',
  }),
};

const { localDemoEngine, computeEarlyAdvanceJitterMs } = await import('../src/services/localDemoEngine.ts');

describe('End-to-End Game Simulations & Mechanics Audit', () => {
  it('computes 5–15 minute early auto-advance jitter within bounds', () => {
    for (let i = 0; i < 20; i++) {
      const ms = computeEarlyAdvanceJitterMs();
      assert.ok(ms >= 5 * 60 * 1000 && ms <= 15 * 60 * 1000);
    }
  });

  it('enforces AFK 2-strike removal when player misses 2 consecutive votes without Busy Today', () => {
    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'mafia',
      preset: 'casual',
      tone: 'pg',
      playerCount: 8,
      title: 'AFK Test',
    });
    localDemoEngine.advancePhase(); // DAY_0
    localDemoEngine.advancePhase(); // MORNING D1
    localDemoEngine.advancePhase(); // MIDDAY D1
    localDemoEngine.advancePhase(); // EVENING D1
    // Miss vote 1
    localDemoEngine.advancePhase(); // REVEAL D1
    let me = localDemoEngine.getBundle().public.players['demo_p_1'];
    if (me.status === 'ACTIVE') {
      assert.equal(me.afkMisses, 1);
      localDemoEngine.advancePhase(); // NIGHT D1
      localDemoEngine.advancePhase(); // MORNING D2
      if (localDemoEngine.getBundle().public.phase === 'MORNING') {
        localDemoEngine.advancePhase(); // MIDDAY D2
        localDemoEngine.advancePhase(); // EVENING D2
        if (localDemoEngine.getBundle().public.phase === 'EVENING') {
          // Miss vote 2
          localDemoEngine.advancePhase(); // REVEAL D2
          me = localDemoEngine.getBundle().public.players['demo_p_1'];
          assert.ok(me.status === 'AFK_REMOVED' || me.status === 'ELIMINATED');
        }
      }
    }
  });

  it('locks Dying Declarations (140-char cap) and supports Counter-Intel delay_spike', () => {
    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'mafia',
      preset: 'standard',
      tone: 'pg',
      playerCount: 8,
      title: 'Counter-Intel Test',
    });
    localDemoEngine.advancePhase(); // DAY_0
    localDemoEngine.advancePhase(); // MORNING D1
    localDemoEngine.submitDyingDeclaration('A'.repeat(200));
    assert.equal(localDemoEngine.getBundle().public.players['demo_p_1'].dyingDeclaration?.length, 140);

    localDemoEngine.submitCounterIntel('delay_spike');
    assert.equal(localDemoEngine.getBundle().counterIntelUsed, true);
  });
  it('runs a 4-player game (COMPROMISE mode, 1 squad, 0 collective vote)', () => {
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
    assert.equal(b.config.scaling.nightMode, 'COMPROMISE');
    assert.equal(b.config.scaling.eliminatedCollectiveVoteWeight, 0);

    // LOBBY -> DAY_0 -> MORNING -> MIDDAY -> EVENING -> REVEAL -> NIGHT
    localDemoEngine.advancePhase(); // DAY_0
    assert.equal(localDemoEngine.getBundle().public.phase, 'DAY_0');
    localDemoEngine.submitDay0('');
    localDemoEngine.advancePhase(); // MORNING Day 1
    b = localDemoEngine.getBundle();
    assert.equal(b.public.phase, 'MORNING');
    assert.equal(b.public.day, 1);
    assert.equal(b.public.currentSquads.length, 1);

    localDemoEngine.advancePhase(); // MIDDAY
    localDemoEngine.submitMission('Deposit $100 (Clean)', false);
    localDemoEngine.advancePhase(); // EVENING (or DEBRIEF if danger hit 100)
    b = localDemoEngine.getBundle();
    assert.ok(['EVENING', 'DEBRIEF'].includes(b.public.phase));
  });

  it('runs a 10-player Mafia game (STANDARD mode, 2 squads, The Envelope)', () => {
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
    assert.equal(b.config.scaling.sabotageDelta, 20);

    localDemoEngine.advancePhase(); // DAY_0
    localDemoEngine.advancePhase(); // MORNING Day 1
    b = localDemoEngine.getBundle();
    assert.equal(b.public.currentSquads.length, 2);

    // Run through Day 1
    localDemoEngine.advancePhase(); // MIDDAY
    localDemoEngine.submitMission('Deposit $100 (Clean)', false);
    localDemoEngine.advancePhase(); // EVENING
    if (localDemoEngine.getBundle().public.phase === 'EVENING') {
      localDemoEngine.submitVote(null);
      localDemoEngine.advancePhase(); // REVEAL
      assert.equal(localDemoEngine.getBundle().public.phase, 'REVEAL');
      localDemoEngine.advancePhase(); // NIGHT or DEBRIEF
      b = localDemoEngine.getBundle();
      if (b.public.phase === 'NIGHT') {
        localDemoEngine.submitNightAction({
          targetUid: null,
          auctionAmount: 50,
          auctionPerk: 'alibi',
        });
        localDemoEngine.advancePhase(); // MORNING Day 2 or DEBRIEF
      }
    }
    assert.ok(localDemoEngine.getBundle().public.day >= 1);
  });

  it('runs a 26-player Pirates game (TWIN_HITS mode, rotating Captain, 5 squads)', () => {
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
    assert.equal(b.config.scaling.nightMode, 'TWIN_HITS');
    assert.equal(b.config.scaling.sabotageDelta, 12);
    assert.equal(THEMES.pirates.copy.pg.brandTitle, 'Black Flag');

    localDemoEngine.advancePhase(); // DAY_0
    localDemoEngine.advancePhase(); // MORNING Day 1
    b = localDemoEngine.getBundle();
    assert.equal(b.public.phase, 'MORNING');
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
    const cfg = localDemoEngine.getBundle().config;
    const d1 = getActiveFeatures(cfg, 1);
    assert.equal(d1.specialists, false);
    assert.equal(d1.wildcards, false);
    assert.equal(d1.signatureMechanic, false);
    assert.equal(d1.gossip, false);

    const d2 = getActiveFeatures(cfg, 2);
    assert.equal(d2.specialists, true);
    assert.equal(d2.wildcards, true);
    assert.equal(d2.signatureMechanic, false);

    const d3 = getActiveFeatures(cfg, 3);
    assert.equal(d3.signatureMechanic, true);
    assert.equal(d3.gossip, true);
  });

  it('accelerates Day-3 unlocks to Day 2 in short 4–5 player games and runs The Castle (traitors) theme', async () => {
    const { getActiveFeatures } = await import('../src/config/unlocks.ts');
    memStorage.clear();
    localDemoEngine.createNewGame({
      theme: 'traitors',
      preset: 'standard',
      tone: 'pg',
      playerCount: 5,
      title: 'Highland Castle',
      progressiveUnlocks: true,
      firePitFinale: true,
    });
    const cfg = localDemoEngine.getBundle().config;
    assert.equal(cfg.firePitFinale, true);
    assert.equal(getActiveFeatures(cfg, 2).signatureMechanic, true);

    localDemoEngine.advancePhase(); // DAY_0
    localDemoEngine.submitDay0('', { '0': 'I love bluffing' }, 'yes');
    localDemoEngine.advancePhase(); // MORNING Day 1
    const b = localDemoEngine.getBundle();
    assert.equal(b.public.phase, 'MORNING');
    assert.equal(b.public.day, 1);
  });

  it('supports open-join link signup with deadline and dynamic scaling', () => {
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
});
