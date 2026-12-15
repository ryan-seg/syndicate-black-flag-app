// "Two small teams" for 4–5 player games, switchable in games dealt before rules v2, and the
// old night wording shown as "Injured".
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { GAME_ID, makeGame } from './helpers/gameFixture.ts';
import { modernNightText } from '../src/services/wording.ts';

const engine = await import('../server/src/engine.ts');

let db: FakeRtdb;
beforeEach(() => {
  db = new FakeRtdb();
  engine.setEngineDatabase(() => db as any);
});
afterEach(() => engine.setEngineDatabase(null));

async function teamsOnDay2(extra: (g: any) => void, rulesVersion: number | null) {
  await db.ref(`games/${GAME_ID}`).set(
    makeGame({ phase: 'NIGHT', day: 1, playerCount: 5, rulesVersion, extra: (g) => { g.config.scaling = { ...(g.config.scaling || {}), dailySquads: 1 }; extra(g); } })
  );
  await engine.advanceGamePhaseServer(GAME_ID);
  const pub = (await db.ref(`games/${GAME_ID}/public`).get()).val();
  assert.equal(pub.day, 2);
  return pub.currentSquads as Array<{ memberUids: string[] }>;
}

describe('Two small teams (4–5 players)', () => {
  it('an older game plays one team of everyone by default', async () => {
    const squads = await teamsOnDay2(() => {}, null);
    assert.equal(squads.length, 1);
    assert.equal(squads[0].memberUids.length, 5);
  });

  it('switched on mid-game, the next day has two teams of 2 and 3', async () => {
    const squads = await teamsOnDay2((g) => (g.config.smallTeams = true), null);
    assert.equal(squads.length, 2);
    assert.deepEqual(squads.map((s) => s.memberUids.length).sort(), [2, 3]);
    assert.equal(new Set(squads.flatMap((s) => s.memberUids)).size, 5, 'everyone is on exactly one team');
  });

  it('switched off, a newer game goes back to one team', async () => {
    const squads = await teamsOnDay2((g) => (g.config.smallTeams = false), 6);
    assert.equal(squads.length, 1);
  });
});

describe('Old night wording', () => {
  it('shows every old name for an injury as INJURED', () => {
    assert.equal(modernNightText('Megan was COMPROMISED overnight.'), 'Megan was INJURED overnight.');
    assert.equal(modernNightText('Sam was MAROONED.'), 'Sam was INJURED.');
    assert.equal(modernNightText(null), '');
  });
});

describe('How a player went out', () => {
  it('says voted out or out at night, working it out for older games', async () => {
    const { outLabel } = await import('../src/services/wording.ts');
    const pub: any = { history: { days: { 1: { eliminatedUid: 'u3' }, 2: { eliminatedUid: null } } } };
    assert.equal(outLabel(pub, 'u3'), 'VOTED OUT');
    assert.equal(outLabel(pub, 'u4'), 'OUT AT NIGHT');
    assert.equal(outLabel(pub, 'u4', 'vote'), 'VOTED OUT');
  });
});
