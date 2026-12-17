import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

// Minimal DOM & storage stubs for running LocalDemoEngine under Node
const memStorage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => memStorage.get(k) ?? null,
  setItem: (k: string, v: string) => memStorage.set(k, String(v)),
  removeItem: (k: string) => memStorage.delete(k),
};
(globalThis as any).document = {
  createElement: () => ({
    width: 0,
    height: 0,
    getContext: () => ({
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
      font: '',
      textAlign: '',
      textBaseline: '',
      fillRect: () => {},
      strokeRect: () => {},
      beginPath: () => {},
      arc: () => {},
      fill: () => {},
      stroke: () => {},
      fillText: () => {},
    }),
    toDataURL: () => 'data:image/png;base64,',
  }),
};

const { localDemoEngine } = await import('../src/services/localDemoEngine.ts');

describe('Bot Playtest Sandbox (localDemoEngine)', () => {
  it('forces HIDDEN role when requested, enables Simple Mode + Mission Squad for 5p, and skips to Day 1', () => {
    localDemoEngine.startBotSandbox({
      theme: 'traitors',
      playerCount: 5,
      simpleMode: true,
      forcedHumanFaction: 'HIDDEN',
      skipDay0: true,
      organiserName: 'Ryan',
    });

    const bundle = localDemoEngine.getBundle();
    assert.equal(bundle.public.phase, 'MORNING');
    assert.equal(bundle.public.day, 1);
    assert.equal(Object.keys(bundle.public.players).length, 5);
    assert.equal(bundle.public.players['demo_p_1']?.displayName, 'Ryan');
    assert.equal(bundle.secret?.faction, 'HIDDEN');
    assert.equal(bundle.config.specialistsEnabled, false);
    assert.equal(bundle.config.signatureMechanicEnabled, false);
    assert.equal(bundle.config.extras?.missionSquad, true);

    const roles = localDemoEngine.getDebugRoles();
    assert.equal(roles.length, 5);
    assert.equal(roles.filter((r) => r.faction === 'HIDDEN').length, 1);
    assert.equal(roles.find((r) => r.uid === 'demo_p_1')?.faction, 'HIDDEN');
  });

  it('forces LOYAL role when requested and can simulate a full 5-player game through to DEBRIEF', () => {
    localDemoEngine.startBotSandbox({
      theme: 'traitors',
      playerCount: 5,
      simpleMode: true,
      forcedHumanFaction: 'LOYAL',
      skipDay0: true,
      organiserName: 'Ryan',
    });

    const startBundle = localDemoEngine.getBundle();
    assert.equal(startBundle.secret?.faction, 'LOYAL');

    // Step through phases until DEBRIEF (bounded guard against infinite loops)
    let steps = 0;
    while (localDemoEngine.getBundle().public.phase !== 'DEBRIEF' && steps < 40) {
      localDemoEngine.advancePhase();
      steps++;
    }

    const endBundle = localDemoEngine.getBundle();
    assert.equal(endBundle.public.phase, 'DEBRIEF');
    assert.ok(endBundle.public.winner === 'LOYAL' || endBundle.public.winner === 'HIDDEN');
    assert.ok(endBundle.debrief);
    assert.equal(Object.keys(endBundle.debrief.trueRoles).length, 5);
    assert.ok(endBundle.debrief.awards.length > 0);
  });
});
