import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const { memStorage } = await import('./helpers/browserStubs.ts');

const { getSavedProfileName, saveLocalProfileName } = await import('../src/services/profileStore.ts');
const { recommendSetup } = await import('../src/config/gameSetup.ts');
const { localDemoEngine } = await import('../src/services/demo/demoGame.ts');

describe('UID-linked profile name & local demo migration', () => {
  it('retains player name linked to uid and allows changing it', async () => {
    memStorage.clear();
    assert.equal(getSavedProfileName('uid_1'), null);

    saveLocalProfileName('Ryan', 'uid_1');
    assert.equal(getSavedProfileName('uid_1'), 'Ryan');
    assert.equal(getSavedProfileName(), 'Ryan');

    saveLocalProfileName('Ryan S', 'uid_1');
    assert.equal(getSavedProfileName('uid_1'), 'Ryan S');
  });

  it('updates local demo display name and persists to profileStore', async () => {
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
  it('changes recommended options when player count changes (5p -> 8p -> 17p)', async () => {
    const r5 = recommendSetup(5, 'new');
    const r8 = recommendSetup(8, 'new');
    const r17Settling = recommendSetup(17, 'settling');

    assert.equal(r5.missionSquad, true);
    assert.equal(r8.missionSquad, false);
    assert.equal(r17Settling.specialistsEnabled, true);
  });

  it('changes recommended options when experience stage changes', async () => {
    const first = recommendSetup(8, 'new');
    const veteran = recommendSetup(8, 'veteran');

    assert.equal(first.specialistsEnabled, false);
    assert.equal(veteran.specialistsEnabled, true);
    assert.equal(veteran.blindEliminations, true);
  });
});
