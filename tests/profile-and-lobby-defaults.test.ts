import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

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

const { getSavedProfileName, saveLocalProfileName } = await import('../src/services/profileStore.ts');
const { recommendSetup } = await import('../src/config/gameSetup.ts');
const { localDemoEngine } = await import('../src/services/localDemoEngine.ts');

describe('UID-linked profile name & local demo migration', () => {
  it('retains player name linked to uid and allows changing it', () => {
    memStorage.clear();
    assert.equal(getSavedProfileName('uid_1'), null);

    saveLocalProfileName('Ryan', 'uid_1');
    assert.equal(getSavedProfileName('uid_1'), 'Ryan');
    assert.equal(getSavedProfileName(), 'Ryan');

    saveLocalProfileName('Ryan S', 'uid_1');
    assert.equal(getSavedProfileName('uid_1'), 'Ryan S');
  });

  it('updates local demo display name and persists to profileStore', () => {
    localDemoEngine.createNewGame({
      theme: 'traitors',
      preset: 'casual',
      tone: 'pg',
      playerCount: 5,
      title: 'Test Castle',
      organiserName: 'Host',
    });
    assert.ok(localDemoEngine.getBundle().public.gameId.startsWith('demo_'));

    localDemoEngine.updateMyDisplayName('Ryan');
    assert.equal(localDemoEngine.getBundle().public.players['demo_p_1']?.displayName, 'Ryan');
    assert.equal(getSavedProfileName('demo_p_1'), 'Ryan');
  });
});

describe('recommended setup defaults across player counts and experience stages', () => {
  it('changes recommended options when player count changes (5p -> 8p -> 17p)', () => {
    const r5 = recommendSetup(5, 'new');
    const r8 = recommendSetup(8, 'new');
    const r17Settling = recommendSetup(17, 'settling');

    assert.equal(r5.missionSquad, true);
    assert.equal(r8.missionSquad, false);
    assert.equal(r17Settling.specialistsEnabled, true);
  });

  it('changes recommended options when experience stage changes', () => {
    const first = recommendSetup(8, 'new');
    const veteran = recommendSetup(8, 'veteran');

    assert.equal(first.specialistsEnabled, false);
    assert.equal(veteran.specialistsEnabled, true);
    assert.equal(veteran.blindEliminations, true);
  });
});
