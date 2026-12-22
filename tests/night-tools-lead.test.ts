// Rules v9: the auction's four Tools, mission Gold, the Mission Lead swap, and that what the night
// screen sends is what the engine acts on.
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { GAME_ID, makeGame } from './helpers/gameFixture.ts';
import {
  advanceGamePhaseServer,
  leadSwapCutoffMs,
  missionLeadSwapServer,
  pickMissionLead,
  setEngineDatabase,
} from '../server/src/engine.ts';
import { missionGold } from '../server/src/setupRules.ts';
import { resolveV8Mission } from '../server/src/game/socialMissions.ts';

let db: FakeRtdb;
const game = () => db.peek(`games/${GAME_ID}`);
const put = (g: any) => {
  db = new FakeRtdb();
  setEngineDatabase(() => db as any);
  db.root = { games: { [GAME_ID]: g } };
};

function night(over: { subs?: any; auction?: any; secrets?: Record<string, any>; version?: number }) {
  const g = makeGame({
    phase: 'NIGHT',
    day: 2,
    rulesVersion: over.version ?? 9,
    submissions: { day_2: { night: over.subs ?? {}, auction: over.auction ?? {} } },
  });
  g.config.preset = 'cutthroat';
  g.config.signatureMechanicEnabled = true;
  g.config.specialistsEnabled = false;
  g.config.progressiveUnlocks = false;
  g.public.shortlistUids = ['u3', 'u4', 'u5'];
  g.public.currentSquads = [
    { squadId: 's1', name: 'Crew A', memberUids: ['u1', 'u2', 'u3', 'u4'] },
    { squadId: 's2', name: 'Crew B', memberUids: ['u5', 'u6', 'u7', 'u8'] },
  ];
  g.serverMeta = { bullets: 1, piercingBullets: 0 };
  for (const [u, s] of Object.entries(over.secrets ?? {})) Object.assign(g.secrets[u], s);
  put(g);
}
const ledger = (u: string) => (game().secrets[u].powerResults || []).map((r: any) => r.summary).join(' | ');

describe('Night plan', () => {
  it('fires at a Shortlisted player and posts the names the Traitors chose', async () => {
    const plan = { targetUid: 'u4', fireBullet: true, shortlistUids: ['u1', 'u6', 'u7'] };
    night({ subs: { u1: plan, u2: plan } });
    await advanceGamePhaseServer(GAME_ID, { force: true });
    assert.equal(game().public.players.u4.status, 'ELIMINATED');
    assert.deepEqual([...game().public.shortlistUids].sort(), ['u1', 'u6', 'u7']);
    assert.equal(game().covert.bullets, 0);
    assert.deepEqual(Object.keys(game().covert.team).sort(), ['u1', 'u2']);
  });

  it('keeps the Bullet when they hold fire', async () => {
    const plan = { targetUid: null, fireBullet: false, shortlistUids: ['u6', 'u7', 'u8'] };
    night({ subs: { u1: plan, u2: plan } });
    await advanceGamePhaseServer(GAME_ID, { force: true });
    assert.equal(game().covert.bullets, 1);
  });
});

describe('Black Market auction', () => {
  it('sells The Audit and The Ledger, usable from the next night', async () => {
    night({
      auction: {
        u3: { perk: 'audit', amount: 60 },
        u4: { perk: 'audit', amount: 40 },
        u5: { perk: 'ledger', amount: 30 },
      },
    });
    await advanceGamePhaseServer(GAME_ID, { force: true });
    assert.equal(game().secrets.u3.activePerks.audit, true);
    assert.equal(game().public.players.u3.dirtyCash, 40);
    assert.ok(!game().secrets.u4.activePerks?.audit);
    assert.equal(game().public.players.u4.dirtyCash, 100, 'losing bids are not charged');
    assert.equal(game().secrets.u5.activePerks.ledger, true);
    assert.match(ledger('u3'), /you won The Audit for 60/);
  });

  it('ignores a bid for a second investigative Tool, even on the night the first is used', async () => {
    night({
      subs: { u3: { toolAction: { tool: 'audit', targetUid: 'u1', secondTargetUid: 'u4' } } },
      auction: { u3: { perk: 'ledger', amount: 90 }, u4: { perk: 'ledger', amount: 10 } },
      secrets: { u3: { activePerks: { audit: true } } },
    });
    await advanceGamePhaseServer(GAME_ID, { force: true });
    assert.equal(game().public.players.u3.dirtyCash, 100);
    assert.equal(game().secrets.u4.activePerks.ledger, true);
    assert.equal(game().secrets.u3.activePerks.audit, false);
    assert.match(ledger('u3'), /DIFFERENT SIDES/);
  });

  it('a v8 game keeps its old lots', async () => {
    night({ version: 8, auction: { u3: { perk: 'audit', amount: 60 }, u4: { perk: 'leaked_tally', amount: 20 } } });
    await advanceGamePhaseServer(GAME_ID, { force: true });
    assert.ok(!game().secrets.u3.activePerks?.audit);
    assert.match(ledger('u4'), /Blind Bid Leak/);
  });

  it('pays mission Gold worth bidding with', () => {
    assert.equal(missionGold(2, { rulesVersion: 9 }), 50);
    assert.equal(missionGold(2, { rulesVersion: 8 }), 2);
  });
});

describe('Mission Lead', () => {
  const day = (over: (g: any) => void = () => {}) => {
    const g = makeGame({
      phase: 'MIDDAY',
      day: 2,
      rulesVersion: 9,
      submissions: { day_2: { mission: Object.fromEntries(['u1', 'u3', 'u5', 'u8'].map((u) => [u, { choice: 'x' }])) } },
    });
    g.public.phaseEndsAt = Date.now() + 5 * 3600_000;
    g.public.missionLead = { uid: 'u6', day: 2 };
    g.public.currentSquads = [
      { squadId: 's1', name: 'A', missionId: 'safehouse_drop', memberUids: ['u1', 'u2', 'u3'], leadUid: 'u3' },
      { squadId: 's2', name: 'B', missionId: 'safehouse_drop', memberUids: ['u4', 'u5', 'u6'], leadUid: 'u4' },
      { squadId: 's3', name: 'C', missionId: 'safehouse_drop', memberUids: ['u7', 'u8'], leadUid: 'u7' },
    ];
    over(g);
    put(g);
  };
  const swap = (lead = 'u6', a = 'u3', b = 'u4') => missionLeadSwapServer(GAME_ID, lead, a, b);

  it('swaps two players, resets only those squads and tells their members', async () => {
    day();
    assert.deepEqual(await swap(), { ok: true });
    const g = game();
    assert.deepEqual(g.public.currentSquads.map((s: any) => s.memberUids), [['u1', 'u2', 'u4'], ['u3', 'u5', 'u6'], ['u7', 'u8']]);
    assert.deepEqual(g.public.history.days['2'].squads, g.public.currentSquads);
    assert.deepEqual(g.public.missionLead.swapped, ['u3', 'u4']);
    assert.deepEqual(Object.keys(g.submissions.day_2.mission), ['u8'], 'the third squad keeps its answers');
    for (const u of ['u1', 'u2', 'u3', 'u4', 'u5', 'u6']) {
      assert.equal(g.secrets[u].safehouseHint.day, 2);
      assert.ok(g.secrets[u].notices.d2_squad_changed);
    }
    assert.ok(!g.secrets.u7.notices);
    assert.ok(g.serverMeta.safehouseLayouts.day_2.s1 && g.serverMeta.safehouseLayouts.day_2.s2);
  });

  it('refuses anyone else, a second swap, the same squad, a late swap or the wrong phase', async () => {
    day();
    assert.equal((await swap('u1')).ok, false);
    assert.equal((await swap('u6', 'u1', 'u2')).ok, false);
    assert.equal((await swap('u6', 'u1', 'nobody')).ok, false);
    assert.equal((await swap()).ok, true);
    assert.equal((await swap('u6', 'u1', 'u5')).ok, false);
    day((g) => (g.public.phaseEndsAt = Date.now() + 30 * 60_000));
    assert.equal((await swap()).ok, false);
    day((g) => (g.public.phase = 'EVENING'));
    assert.equal((await swap()).ok, false);
    day((g) => (g.public.players.u6.status = 'ELIMINATED'));
    assert.equal((await swap()).ok, false);
  });

  it('leaves the lead some time on a short first day, and ignores the clock while paused', async () => {
    assert.equal(leadSwapCutoffMs(6 * 3600_000), 60 * 60_000);
    assert.equal(leadSwapCutoffMs(50 * 60_000), 25 * 60_000);
    const short = (paused: boolean, left: number) =>
      day((g) => {
        g.public.missionLead.cutoffMs = leadSwapCutoffMs(50 * 60_000);
        g.public.phaseEndsAt = Date.now() + left * 60_000;
        g.public.paused = paused;
      });
    short(false, 40);
    assert.equal((await swap()).ok, true);
    short(false, 10);
    assert.equal((await swap()).ok, false);
    short(true, 10);
    assert.equal((await swap()).ok, true);
  });

  it('is only picked in Tactical and Cutthroat, and goes round the table', async () => {
    assert.equal(pickMissionLead(['a', 'b', 'c'], ['a', 'c']), 'b');
    assert.ok(pickMissionLead(['a', 'b'], ['a', 'b']));
    for (const [preset, expected] of [['classic', false], ['tactical', true], ['cutthroat', true]] as const) {
      const g = makeGame({ phase: 'NIGHT', day: 1, rulesVersion: 9 });
      g.config.preset = preset;
      g.config.scaling.baseSquads = 2;
      g.config.scaling.dailySquads = 2;
      put(g);
      await advanceGamePhaseServer(GAME_ID, { force: true });
      assert.equal(game().public.day, 2);
      assert.equal(Boolean(game().public.missionLead), expected, preset);
    }
  });
});

describe('Safe Harbour results', () => {
  it('never give a count that reveals how many Allies are left', () => {
    const living = ['h1', 'a', 'b', 'h2', 'c', 'd', 'e', 'f'];
    for (const raid of ['house_1', 'house_2']) {
      const r = resolveV8Mission({
        missionId: 'the_safe_harbour',
        squadUids: living,
        livingUids: living,
        submissions: Object.fromEntries(living.map((u) => [u, { choice: 'house_1', targetUid: raid }])),
        factions: Object.fromEntries(living.map((u) => [u, u[0] === 'h' ? 'HIDDEN' : 'LOYAL'])) as any,
        playerNames: Object.fromEntries(living.map((u) => [u, u])),
        rewardMode: 'direct_perks',
        failDangerDelta: 15,
        dailyMissionCap: 30,
        buildBlurryIntel: () => '',
      });
      assert.doesNotMatch(`${r.publicSummary} ${r.failureReason ?? ''}`, /\d+\s*\/\s*\d+|needed \d/);
    }
  });
});

describe('Night screen', () => {
  it('sends every field the engine needs', () => {
    const today = readFileSync(new URL('../src/components/TodayTab.tsx', import.meta.url), 'utf8');
    for (const field of ['fireBullet:', 'shortlistUids:', 'toolAction:']) {
      assert.ok(today.includes(field), `${field} is missing from the night check-in`);
    }
  });
});
