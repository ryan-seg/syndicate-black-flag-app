import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDangerReload,
  maxShotsTonightFor,
  resolveBulletShots,
  resolveShortlistRefresh,
  shortlistSizeFor,
} from '../server/src/game/shortlist.ts';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { advanceGamePhaseServer, setEngineDatabase } from '../server/src/engine.ts';

function makeV8Game(opts: {
  day: number;
  phase: 'MIDDAY' | 'EVENING' | 'NIGHT' | 'FINALE';
  playerCount: number;
  dangerMeter?: number;
  bullets?: number;
  piercingBullets?: number;
  shortlistUids?: string[];
  targetDays?: number;
  finalDayTraitorEdge?: boolean;
}) {
  const players: Record<string, any> = {};
  const secrets: Record<string, any> = {};
  for (let i = 1; i <= opts.playerCount; i++) {
    const uid = `u${i}`;
    players[uid] = { uid, displayName: `P${i}`, status: 'ACTIVE', dirtyCash: 0, afkMisses: 0 };
    secrets[uid] = { faction: i === 1 ? 'HIDDEN' : 'LOYAL', roleId: i === 1 ? 'traitor' : 'faithful' };
  }
  return {
    config: {
      theme: 'traitors',
      preset: 'classic',
      rulesVersion: 8,
      threePhaseDay: true,
      schedule: { timezone: 'UTC', morning: '07:30', midday: '08:00', evening: '13:30', night: '19:30' },
      scaling: {
        hiddenCount: 1,
        targetDays: opts.targetDays ?? 5,
        startingBullets: opts.bullets ?? 1,
        maxBulletsPerNight: 1,
        doubleBulletFromNight: 4,
        failDangerDelta: 18,
        dailyMissionDangerCap: 32,
        passiveNightDanger: 10,
        tieVoteDangerDelta: 5,
        redAlertResetTo: 40,
      },
    },
    public: {
      gameId: 'v8test',
      title: 'v8 Test',
      phase: opts.phase,
      day: opts.day,
      phaseEndsAt: Date.now() + 3600_000,
      paused: false,
      dangerMeter: opts.dangerMeter ?? 0,
      shortlistUids: opts.shortlistUids ?? null,
      piercingBulletReady: (opts.piercingBullets ?? 0) > 0,
      finalDayTraitorEdge: Boolean(opts.finalDayTraitorEdge),
      players,
      history: { days: {} },
    },
    secrets,
    serverMeta: {
      bullets: opts.bullets ?? 1,
      piercingBullets: opts.piercingBullets ?? 0,
    },
    submissions: {},
  };
}

describe('Rules v8 Phase 3: Shortlist, Bullets, Danger Reload, Day 1 Majority & AFK Forgiveness', () => {
  it('handles Danger=100% Reload & Reset to 40% (Shield-Piercing Bullet or Final Day edge)', () => {
    const r0 = applyDangerReload(50, 30, false);
    assert.deepEqual(r0, { danger: 80, reloads: 0, piercingEarned: 0, finalDayTraitorEdge: false });

    const r1 = applyDangerReload(85, 20, false);
    assert.deepEqual(r1, { danger: 40, reloads: 1, piercingEarned: 1, finalDayTraitorEdge: false });

    const rFinal = applyDangerReload(90, 15, true);
    assert.deepEqual(rFinal, { danger: 40, reloads: 1, piercingEarned: 0, finalDayTraitorEdge: true });
  });

  it('caps Shortlist size at 3 (>5 living) or 2 (<=5 living) and allows at most 1 Traitor as cover', () => {
    assert.equal(shortlistSizeFor(8), 3);
    assert.equal(shortlistSizeFor(5), 2);

    const list = resolveShortlistRefresh({
      livingUids: ['h1', 'h2', 'l1', 'l2', 'l3', 'l4'],
      hiddenUids: ['h1', 'h2'],
      submittedLists: [['h1', 'h2', 'l1']],
    });
    assert.equal(list.length, 3);
    const hiddenInList = list.filter((u) => u === 'h1' || u === 'h2');
    assert.equal(hiddenInList.length, 1, 'at most 1 Traitor allowed on Shortlist as cover');
  });

  it('enforces Shortlist-only shots, Night 1 zero shots, Hold Fire, Shield block, and Piercing bypass', () => {
    assert.equal(maxShotsTonightFor(1, { maxBulletsPerNight: 2, doubleBulletFromNight: 4 }), 0);
    assert.equal(maxShotsTonightFor(3, { maxBulletsPerNight: 2, doubleBulletFromNight: 4 }), 1);
    assert.equal(maxShotsTonightFor(4, { maxBulletsPerNight: 2, doubleBulletFromNight: 4 }), 2);

    // Non-shortlisted target cannot be shot
    const bad = resolveBulletShots({
      day: 2,
      bullets: 2,
      piercingBullets: 0,
      maxShots: 1,
      shortlistUids: ['l1', 'l2'],
      livingUids: ['h1', 'l1', 'l2', 'l3'],
      hiddenUids: ['h1'],
      shotVotes: [{ targetUid: 'l3' }],
      isShielded: () => false,
    });
    assert.equal(bad.outcomes.length, 0);
    assert.equal(bad.bulletsLeft, 2);

    // Hold Fire saves the Bullet
    const hold = resolveBulletShots({
      day: 2,
      bullets: 2,
      piercingBullets: 0,
      maxShots: 1,
      shortlistUids: ['l1', 'l2'],
      livingUids: ['h1', 'l1', 'l2', 'l3'],
      hiddenUids: ['h1'],
      shotVotes: [{ targetUid: 'l1', fireBullet: false }],
      isShielded: () => false,
    });
    assert.equal(hold.outcomes.length, 0);
    assert.equal(hold.bulletsLeft, 2);

    // Shield blocks standard Bullet (Bullet still spent!)
    const blocked = resolveBulletShots({
      day: 2,
      bullets: 2,
      piercingBullets: 0,
      maxShots: 1,
      shortlistUids: ['l1', 'l2'],
      livingUids: ['h1', 'l1', 'l2', 'l3'],
      hiddenUids: ['h1'],
      shotVotes: [{ targetUid: 'l1', fireBullet: true }],
      isShielded: (u) => u === 'l1',
    });
    assert.equal(blocked.bulletsLeft, 1);
    assert.deepEqual(blocked.outcomes, [{ targetUid: 'l1', ammoKind: 'standard', result: 'blocked' }]);

    // Piercing Bullet bypasses Shield
    const pierced = resolveBulletShots({
      day: 2,
      bullets: 1,
      piercingBullets: 1,
      maxShots: 1,
      shortlistUids: ['l1', 'l2'],
      livingUids: ['h1', 'l1', 'l2', 'l3'],
      hiddenUids: ['h1'],
      shotVotes: [{ targetUid: 'l1', fireBullet: true }],
      isShielded: () => true,
    });
    assert.equal(pierced.piercingLeft, 0);
    assert.equal(pierced.bulletsLeft, 1);
    assert.deepEqual(pierced.outcomes, [{ targetUid: 'l1', ammoKind: 'piercing', result: 'eliminated' }]);
  });

  it('enforces Day 1 strict >50% majority (0% Danger on miss) and 3-miss AFK forgiveness at 8+p', async () => {
    const db = new FakeRtdb();
    setEngineDatabase(() => db as any);

    // 8 players, Day 1 plurality (3 votes for u2, not >4) -> NO banishment, 0% Danger!
    const g = makeV8Game({ day: 1, phase: 'EVENING', playerCount: 8, dangerMeter: 20 });
    g.submissions = {
      day_1: {
        vote: {
          u1: { targetUid: 'u2', changesCount: 1 },
          u3: { targetUid: 'u2', changesCount: 1 },
          u4: { targetUid: 'u2', changesCount: 1 },
          u5: { targetUid: 'u6', changesCount: 1 },
          u6: { targetUid: 'u7', changesCount: 1 },
          u7: { targetUid: 'u8', changesCount: 1 },
          // u2 and u8 missed vote #1
        },
      },
    };
    await db.ref('games/v8test').set(g);
    await advanceGamePhaseServer('v8test', { force: true });
    let cur = (await db.ref('games/v8test').get()).val();
    assert.equal(cur.public.history.days['1'].eliminatedUid ?? null, null);
    assert.equal(cur.public.dangerMeter, 20, 'no Danger added on Day 1 majority miss');
    assert.equal(cur.public.players.u2.status, 'ACTIVE');
    assert.equal(cur.public.players.u2.afkMisses, 1);

    // Day 2: u2 already has 1 miss -> missing again (miss #2) keeps u2 ACTIVE under v8 (3-miss forgiveness!)
    const g2 = makeV8Game({ day: 2, phase: 'EVENING', playerCount: 8, dangerMeter: 20 });
    g2.public.players.u2.afkMisses = 1;
    g2.submissions = {
      day_2: {
        vote: {
          u1: { targetUid: 'u3', changesCount: 1 },
          u3: { targetUid: 'u4', changesCount: 1 },
        },
      },
    };
    await db.ref('games/v8test').set(g2);
    await advanceGamePhaseServer('v8test', { force: true });
    cur = (await db.ref('games/v8test').get()).val();
    assert.equal(cur.public.players.u2.afkMisses, 2);
    assert.equal(cur.public.players.u2.status, 'ACTIVE', 'v8 allows 3 misses even at 8+p');
  });

  it('runs Day 1 NIGHT (Shortlist only, 0 shots) then Day 2 NIGHT (Bullet + Reload) end-to-end', async () => {
    const db = new FakeRtdb();
    setEngineDatabase(() => db as any);

    const g1 = makeV8Game({ day: 1, phase: 'NIGHT', playerCount: 6, dangerMeter: 25, bullets: 2 });
    g1.submissions = {
      day_1: {
        night: {
          u1: { targetUid: 'u2', fireBullet: true, shortlistUids: ['u2', 'u3', 'u4'] },
        },
      },
    };
    await db.ref('games/v8test').set(g1);
    await advanceGamePhaseServer('v8test', { force: true });
    const afterN1 = (await db.ref('games/v8test').get()).val();
    assert.equal(afterN1.public.players.u2.status, 'ACTIVE', 'Night 1 never fires a Bullet');
    assert.equal(afterN1.serverMeta.bullets, 2);
    assert.deepEqual([...afterN1.public.shortlistUids].sort(), ['u2', 'u3', 'u4']);

    // Night 2: passive +10% Danger pushes 95 -> 105 -> Reload to 40% + piercing bullet earned, then shot kills shielded u2!
    const g2 = makeV8Game({
      day: 2,
      phase: 'NIGHT',
      playerCount: 6,
      dangerMeter: 95,
      bullets: 1,
      piercingBullets: 0,
      shortlistUids: ['u2', 'u3', 'u4'],
    });
    g2.secrets.u2.activePerks = { alibi: true, alibiExpiresDay: 2 };
    g2.submissions = {
      day_2: {
        night: {
          u1: { targetUid: 'u2', fireBullet: true, shortlistUids: ['u3', 'u4', 'u5'] },
        },
      },
    };
    await db.ref('games/v8test').set(g2);
    await advanceGamePhaseServer('v8test', { force: true });
    const afterN2 = (await db.ref('games/v8test').get()).val();
    assert.equal(afterN2.public.dangerMeter, 40, 'Reload resets Danger to 40%');
    assert.equal(afterN2.public.players.u2.status, 'ELIMINATED', 'Reloaded Piercing Bullet bypasses Shield');
    assert.equal(afterN2.serverMeta.bullets, 1, 'Standard Bullet preserved when Piercing Bullet fires');
    assert.equal(afterN2.serverMeta.piercingBullets, 0);
    assert.equal(afterN2.public.piercingBulletReady, false);
  });
});
