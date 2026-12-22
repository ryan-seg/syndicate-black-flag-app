import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeServerScaling } from '../server/src/scaling.ts';
import { resolveGameRules } from '../server/src/setupRules.ts';
import {
  pickDilemmaMissionId,
  resolveDilemmaMission,
  type SafehouseLayout,
} from '../server/src/dilemmaMissions.ts';
import { decideTick, expectedActors, readTickView } from '../server/src/tick.ts';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { advanceGamePhaseServer, setEngineDatabase } from '../server/src/engine.ts';

describe('Polish pass: Mark payoff, balance scaling, Wildcard, dilemmas & tick.ts', () => {
  it('applies 4p 3-day/40-danger scaling and 6p default 1-Squad Watchtower with host override', () => {
    const p4 = computeServerScaling(4);
    assert.equal(p4.targetDays, 3);
    assert.equal(p4.failDangerDelta, 40);
    assert.equal(p4.dailyMissionDangerCap, 40);
    assert.equal(p4.passiveNightDanger, 15);

    const p6Default = computeServerScaling(6);
    assert.equal(p6Default.dailySquads, 1);
    assert.equal(p6Default.baseSquads, 1);
    assert.equal(p6Default.failDangerDelta, 35);
    assert.equal(resolveGameRules('classic', 6).singleSquadWatchtower, true);

    const p6TwoSquad = computeServerScaling(6, { singleSquadWatchtower: false });
    assert.equal(p6TwoSquad.dailySquads, 2);
    assert.equal(p6TwoSquad.failDangerDelta, 18);
    assert.equal(resolveGameRules('classic', 6, { singleSquadWatchtower: false }).singleSquadWatchtower, false);

    const p7Default = computeServerScaling(7);
    assert.equal(p7Default.dailySquads, 2);
    assert.equal(p7Default.failDangerDelta, 18);
    assert.equal(resolveGameRules('tactical', 7).singleSquadWatchtower, false);

    const p7Override = computeServerScaling(7, { singleSquadWatchtower: true });
    assert.equal(p7Override.dailySquads, 1);
    assert.equal(p7Override.failDangerDelta, 35);
  });

  it('scales Loyal Specialists to 4 at 17–23p and 5 at 24–30p', () => {
    assert.equal(computeServerScaling(17).loyalSpecialists, 4);
    assert.equal(computeServerScaling(23).loyalSpecialists, 4);
    assert.equal(computeServerScaling(24).loyalSpecialists, 5);
    assert.equal(computeServerScaling(30).loyalSpecialists, 5);
  });

  it('gives Private Mark Shield-Piercing on Kill Nights and Tactical Role Recon in covert state', async () => {
    const db = new FakeRtdb();
    setEngineDatabase(() => db as any);
    const gid = 'g_mark_recon';
    const players: Record<string, any> = {};
    const secrets: Record<string, any> = {};
    for (let i = 1; i <= 8; i++) {
      const uid = `p${i}`;
      players[uid] = { uid, displayName: `Player ${i}`, status: 'ACTIVE', dirtyCash: 0, hasSubmittedPhase: true };
      secrets[uid] = {
        faction: i <= 2 ? 'HIDDEN' : 'LOYAL',
        roleId: i <= 2 ? 'undercover' : i === 3 ? 'wiretap' : 'soldier',
        powerUsed: false,
        powerResults: [],
      };
    }

    await db.ref(`games/${gid}`).set({
      config: {
        theme: 'mafia',
        preset: 'standard',
        rulesVersion: 7,
        specialistsEnabled: true,
        wildcardsEnabled: false,
        threePhaseDay: true,
        scaling: computeServerScaling(8),
      },
      public: {
        gameId: gid,
        phase: 'NIGHT',
        day: 1,
        dangerMeter: 10,
        players,
        history: { days: { '1': { day: 1, squadResults: {}, voteRevealOrder: [] } } },
      },
      secrets,
      submissions: {
        day_1: {
          night: {
            p1: { targetUid: 'p3' },
            p2: { targetUid: 'p3' },
          },
        },
      },
      serverMeta: { rolesFinal: true },
    });

    // Night 1 (Mark Night): p3 is a Specialist (wiretap)
    await advanceGamePhaseServer(gid);
    const afterN1 = (await db.ref(`games/${gid}`).get()).val();
    assert.equal(afterN1.secrets.p3.marked, true);
    assert.match(afterN1.public.history.days['1'].nightSummary, /Someone was Marked in the night/);
    assert.doesNotMatch(afterN1.public.history.days['1'].nightSummary, /Player 3/);
    assert.equal(afterN1.covert?.markRecon?.day_1?.targetUid, 'p3');
    assert.equal(afterN1.covert?.markRecon?.day_1?.isSpecialist, true);
    assert.ok(
      Object.values<any>(afterN1.covert?.messages || {}).some((m) =>
        String(m.text).includes('Player 3 holds a Specialist role (Yes)')
      )
    );

    // Night 2 (Kill Night): give Marked p3 a Night Shield -> Shield-Piercing eliminates p3
    await db.ref(`games/${gid}/public/phase`).set('NIGHT');
    await db.ref(`games/${gid}/public/day`).set(2);
    await db.ref(`games/${gid}/secrets/p3/activePerks`).set({ alibi: true, alibiExpiresDay: 2 });
    await db.ref(`games/${gid}/submissions/day_2/night`).set({
      p1: { targetUid: 'p3' },
      p2: { targetUid: 'p3' },
    });

    await advanceGamePhaseServer(gid);
    const afterN2 = (await db.ref(`games/${gid}`).get()).val();
    assert.equal(afterN2.public.players.p3.status, 'ELIMINATED');
    assert.equal(afterN2.public.players.p3.eliminatedBy, 'night');
  });

  it('awards non-game-ending Solo Wildcard Trophy when Neutral is voted out on Days 2–4', async () => {
    const db = new FakeRtdb();
    setEngineDatabase(() => db as any);
    const gid = 'g_neutral_trophy';
    const players: Record<string, any> = {};
    const secrets: Record<string, any> = {};
    const votes: Record<string, any> = {};
    for (let i = 1; i <= 10; i++) {
      const uid = `p${i}`;
      players[uid] = { uid, displayName: `P${i}`, status: 'ACTIVE', dirtyCash: 0, hasSubmittedPhase: true };
      secrets[uid] = {
        faction: i <= 2 ? 'HIDDEN' : i === 3 ? 'NEUTRAL' : 'LOYAL',
        roleId: i <= 2 ? 'undercover' : i === 3 ? 'freelancer' : 'soldier',
        powerUsed: false,
        powerResults: [],
      };
      votes[uid] = { targetUid: i === 3 ? 'p4' : 'p3' };
    }

    await db.ref(`games/${gid}`).set({
      config: {
        theme: 'mafia',
        preset: 'hardcore',
        rulesVersion: 7,
        neutralEnabled: true,
        threePhaseDay: true,
        scaling: computeServerScaling(10),
      },
      public: {
        gameId: gid,
        phase: 'EVENING',
        day: 2,
        dangerMeter: 20,
        players,
        history: { days: { '2': { day: 2, squadResults: {}, voteRevealOrder: [] } } },
      },
      secrets,
      submissions: { day_2: { vote: votes } },
      serverMeta: { rolesFinal: true },
    });

    await advanceGamePhaseServer(gid);
    const after = (await db.ref(`games/${gid}`).get()).val();
    assert.equal(after.public.players.p3.status, 'ELIMINATED');
    assert.equal(after.public.neutralWinnerUid, 'p3');
    assert.match(after.public.neutralWinnerReason, /Bonus Trophy/i);
    // Match must continue into NIGHT, NOT end in DEBRIEF
    assert.equal(after.public.phase, 'NIGHT');
    assert.equal(after.public.winner ?? null, null);
  });

  it('enforces Short Straw 4/5/7 quotas, Courier squadSize-2, Alibi Split Ballot -1, and AFK defaults', () => {
    const names = { a: 'Alice', b: 'Bob', c: 'Cara', d: 'Dan', e: 'Eve', f: 'Fay' };
    const factions: Record<string, 'LOYAL' | 'HIDDEN' | 'NEUTRAL'> = {
      a: 'LOYAL',
      b: 'LOYAL',
      c: 'HIDDEN',
      d: 'LOYAL',
      e: 'LOYAL',
      f: 'LOYAL',
    };

    // Short Straw 3p: quota 4 -> Carry(+2) + Carry(+2) + Ticket(0) = 4 -> PASS
    const ss3 = resolveDilemmaMission({
      missionId: 'short_straw',
      squadUids: ['a', 'b', 'c'],
      submissions: { a: { choice: 'carry' }, b: { choice: 'carry' }, c: { choice: 'pocket_ticket' } },
      factions,
      playerNames: names,
      rewardMode: 'direct_perks',
      failDangerDelta: 30,
      livingUids: ['a', 'b', 'c', 'd', 'e', 'f'],
    });
    assert.equal(ss3.passed, true);

    // Short Straw 4p: quota 5 -> Carry(+2) + Carry(+2) + Steady(+1) + Ticket(0) = 5 -> PASS
    const ss4 = resolveDilemmaMission({
      missionId: 'short_straw',
      squadUids: ['a', 'b', 'c', 'd'],
      submissions: {
        a: { choice: 'carry' },
        b: { choice: 'carry' },
        c: { choice: 'steady' },
        d: { choice: 'ticket' },
      },
      factions,
      playerNames: names,
      rewardMode: 'direct_perks',
      failDangerDelta: 16,
      livingUids: ['a', 'b', 'c', 'd', 'e', 'f'],
    });
    assert.equal(ss4.passed, true);

    // Short Straw 5p: quota 7 -> 3x Carry(+6) + 1x Steady(+1) + 1x Ticket(0) = 7 -> PASS
    const ss5 = resolveDilemmaMission({
      missionId: 'short_straw',
      squadUids: ['a', 'b', 'c', 'd', 'e'],
      submissions: {
        a: { choice: 'carry' },
        b: { choice: 'carry' },
        c: { choice: 'carry' },
        d: { choice: 'steady' },
        e: { choice: 'ticket' },
      },
      factions,
      playerNames: names,
      rewardMode: 'direct_perks',
      failDangerDelta: 12,
      livingUids: ['a', 'b', 'c', 'd', 'e', 'f'],
    });
    assert.equal(ss5.passed, true);

    // Short Straw skips vote-based Blurry Intel after an anonymous ballot day
    const ssAnon = resolveDilemmaMission({
      missionId: 'short_straw',
      squadUids: ['a', 'b', 'd'],
      submissions: { a: { choice: 'carry' }, b: { choice: 'carry' }, d: { choice: 'steady' } },
      factions,
      playerNames: names,
      rewardMode: 'direct_perks',
      failDangerDelta: 12,
      livingUids: ['a', 'b', 'c', 'd', 'e', 'f'],
      yesterdayTopVoteUid: 'e',
      yesterdayVotersForTop: ['a'],
      yesterdayWasAnonymousBallot: true,
    });
    assert.equal(ssAnon.passed, true);
    assert.doesNotMatch(ssAnon.privateIntelByUid.a?.[0] || '', /did NOT vote for/);

    // The Courier (4p): Courier takes a cut AND 1 non-Courier takes a cut, 2 non-Couriers Back -> neededBack = 4-2 = 2 -> PASS
    const courier = resolveDilemmaMission({
      missionId: 'the_courier',
      squadUids: ['a', 'b', 'd', 'e'],
      submissions: {
        a: { choice: 'cut', targetUid: 'b' }, // elected Courier (3 votes)
        b: { choice: 'cut', targetUid: 'a' },
        d: { choice: 'back', targetUid: 'a' },
        e: { choice: 'back', targetUid: 'a' },
      },
      factions,
      playerNames: names,
      rewardMode: 'direct_perks',
      failDangerDelta: 12,
      livingUids: ['a', 'b', 'c', 'd', 'e', 'f'],
    });
    assert.equal(courier.passed, true);

    // Alibi Lineup (3p): 2 Loyals on Dan, 1 Hidden Split Ballot -> -1 penalty drops Dan to 1 < 2 -> FAIL
    const alibi = resolveDilemmaMission({
      missionId: 'alibi_lineup',
      squadUids: ['a', 'b', 'c'],
      submissions: {
        a: { choice: 'team_vote', targetUid: 'd' },
        b: { choice: 'team_vote', targetUid: 'd' },
        c: { choice: 'split_ballot', targetUid: 'd' },
      },
      factions,
      playerNames: names,
      rewardMode: 'direct_perks',
      failDangerDelta: 30,
      livingUids: ['a', 'b', 'c', 'd', 'e', 'f'],
    });
    assert.equal(alibi.passed, false);
    assert.equal(alibi.hiddenCausedFailure, true);

    // AFK default for Watch Duty fills the needed Watch/Supplies shift
    const wdAfk = resolveDilemmaMission({
      missionId: 'watch_duty',
      squadUids: ['a', 'b', 'd'],
      submissions: {
        a: { choice: 'keep_watch' },
        b: undefined, // AFK -> should auto-pick Run Supplies!
        d: { choice: 'barricade' },
      },
      factions,
      playerNames: names,
      rewardMode: 'direct_perks',
      failDangerDelta: 30,
      livingUids: ['a', 'b', 'c', 'd', 'e', 'f'],
    });
    assert.equal(wdAfk.passed, true);
    assert.equal(wdAfk.publicReveals.find((r) => r.uid === 'b')?.display, 'Run Supplies');

    // AFK default for Safehouse Drop picks a Safe room with no greedy reward
    const layout: SafehouseLayout = { trap: 'docks', stash: 'clocktower', safe: ['cellar', 'greenhouse'] };
    const shAfk = resolveDilemmaMission({
      missionId: 'safehouse_drop',
      squadUids: ['a', 'b', 'd'],
      submissions: { a: undefined, b: undefined, d: undefined },
      factions,
      playerNames: names,
      rewardMode: 'direct_perks',
      failDangerDelta: 30,
      livingUids: ['a', 'b', 'c', 'd', 'e', 'f'],
      safehouseLayout: layout,
    });
    assert.equal(shAfk.passed, true);
    assert.equal(shAfk.rewards.length, 0);

    // 4p excludes blackmail_file from pickDilemmaMissionId
    for (let i = 0; i < 30; i++) {
      assert.notEqual(pickDilemmaMissionId(5, [], 4), 'blackmail_file');
      assert.notEqual(pickDilemmaMissionId(7, [], 4), 'blackmail_file');
    }
  });

  it('excludes serverMeta/surrenderedVotes from Evening Move On Early in tick.ts', async () => {
    const players = {
      p1: { uid: 'p1', status: 'ACTIVE', hasSubmittedPhase: true },
      p2: { uid: 'p2', status: 'ACTIVE', hasSubmittedPhase: false },
      p3: { uid: 'p3', status: 'ACTIVE', hasSubmittedPhase: true },
      p4: { uid: 'p4', status: 'ACTIVE', hasSubmittedPhase: true },
    };

    const actors = expectedActors('EVENING', players, ['p2']);
    assert.deepEqual(
      actors.map(([uid]) => uid),
      ['p1', 'p3', 'p4']
    );

    const now = 1_700_000_000_000;
    const action = decideTick(
      {
        phase: 'EVENING',
        paused: false,
        day: 2,
        phaseEndsAt: now + 3600_000,
        joinClosesAt: null,
        earlyAutoAdvance: true,
        earlyAdvanceAt: null,
        jitterScheduledForPhase: null,
        surrenderedVotes: ['p2'],
        players,
      },
      now,
      60_000
    );
    assert.equal(action.kind, 'scheduleEarly');

    // readTickView loads surrenderedVotes during normal EVENING, but clears them on Red Alert
    const db = new FakeRtdb();
    await db.ref('games/g_tick').set({
      config: { earlyAutoAdvance: true },
      public: { phase: 'EVENING', paused: false, day: 2, phaseEndsAt: now + 3600_000, redAlert: false, dangerMeter: 50 },
      serverMeta: { surrenderedVotes: { day_2: ['p2'] } },
    });
    const normalView = await readTickView(db as any, 'g_tick');
    assert.deepEqual(normalView?.surrenderedVotes, ['p2']);

    await db.ref('games/g_tick/public/redAlert').set(true);
    const redAlertView = await readTickView(db as any, 'g_tick');
    assert.deepEqual(redAlertView?.surrenderedVotes, []);
  });
});
