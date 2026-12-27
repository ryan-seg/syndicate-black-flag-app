import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const { memStorage } = await import('./helpers/browserStubs.ts');

const { localDemoEngine } = await import('../src/services/demo/demoGame.ts');

describe('Bot Playtest Sandbox (localDemoEngine)', () => {
  it('forces HIDDEN role when requested, enables Mission Squad for 5p, and skips to Day 1', async () => {
    localDemoEngine.startBotSandbox({
      theme: 'traitors',
      playerCount: 5,
      forcedHumanFaction: 'HIDDEN',
      skipDay0: true,
      organiserName: 'Ryan',
    }); await localDemoEngine.whenIdle();

    const bundle = localDemoEngine.getBundle();
    assert.equal(bundle.public.phase, 'MIDDAY');
    assert.equal(bundle.public.day, 1);
    assert.equal(Object.keys(bundle.public.players).length, 5);
    assert.equal(bundle.public.players['demo_p_1']?.displayName, 'Ryan');
    assert.equal(bundle.secret?.faction, 'HIDDEN');
    assert.equal(bundle.config.missionSquad, true);

    const roles = localDemoEngine.getDebugRoles();
    assert.equal(roles.length, 5);
    assert.equal(roles.filter((r) => r.faction === 'HIDDEN').length, 1);
    assert.equal(roles.find((r) => r.uid === 'demo_p_1')?.faction, 'HIDDEN');
  });

  it('forces LOYAL role when requested and can simulate a full 5-player game through to DEBRIEF', async () => {
    localDemoEngine.startBotSandbox({
      theme: 'traitors',
      playerCount: 5,
      simpleMode: true,
      forcedHumanFaction: 'LOYAL',
      skipDay0: true,
      organiserName: 'Ryan',
    }); await localDemoEngine.whenIdle();

    const startBundle = localDemoEngine.getBundle();
    assert.equal(startBundle.secret?.faction, 'LOYAL');

    // Step through phases until DEBRIEF (bounded guard against infinite loops)
    let steps = 0;
    while (localDemoEngine.getBundle().public.phase !== 'DEBRIEF' && steps < 40) {
      localDemoEngine.advancePhase(); await localDemoEngine.whenIdle();
      steps++;
    }

    const endBundle = localDemoEngine.getBundle();
    assert.equal(endBundle.public.phase, 'DEBRIEF');
    assert.ok(endBundle.public.winner === 'LOYAL' || endBundle.public.winner === 'HIDDEN');
    assert.ok(endBundle.debrief);
    assert.equal(Object.keys(endBundle.debrief.trueRoles).length, 5);
    assert.ok(Array.isArray(endBundle.debrief.awards));
  });
});
