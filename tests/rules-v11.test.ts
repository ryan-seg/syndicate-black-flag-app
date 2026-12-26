// Rules v11: no meter in small games, team leader, private meetings, tie revotes, sides revealed
// in the morning, fixed vote reveal, night guesses, one Split Clues a game and stand-ins.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/browserStubs.ts';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { buildNewGameRecord } from '../server/src/newGame.ts';
import { advanceGamePhaseServer, setEngineDatabase } from '../server/src/engine.ts';
import { answerMeeting, askToMeet, meetingCap } from '../server/src/game/meetings.ts';
import { nameTeamLeader, seatLeaderTeam, teamPickUpdates } from '../server/src/game/teamLeader.ts';
import { dawnSideReveals, nextShortlistSize, scoreNightGuesses } from '../server/src/game/rulesV11.ts';
import { cleanStandInName, seatReferenceUpdates, standInError, standInOverrides } from '../server/src/game/standIn.ts';
import { resolveDilemmaMission } from '../server/src/dilemmaMissions.ts';
import { applyToolGrantToUpdates } from '../server/src/game/tools.ts';
import { decideTick } from '../server/src/tick.ts';
import { botSubmissions } from '../src/services/demo/bots.ts';
import { setupStateForPreset, type GamePreset } from '../src/config/gameSetup.ts';

const inPlay = (p: any) => p.status === 'ACTIVE' || p.status === 'COMPROMISED';
const living = (g: any): string[] => Object.values<any>(g.public.players).filter(inPlay).map((p) => p.uid);

async function start(n: number, preset: GamePreset = 'classic') {
  const db = new FakeRtdb();
  setEngineDatabase(() => db as any);
  const setup = setupStateForPreset(preset, n);
  const uids = Array.from({ length: n }, (_, i) => `p${i + 1}`);
  const { record } = buildNewGameRecord(
    {
      theme: 'mafia', preset, ...setup, organiserName: 'p1', seatNames: ['p1'],
      extras: { missionSquad: setup.missionSquad, nightChoice: false, prizePot: false },
    } as any,
    { uid: 'p1', gameId: 'g', joinCode: 'x', startingCash: 100 }
  );
  for (const u of uids) (record as any).public.players[u] = { ...(record as any).public.players.p1, uid: u, displayName: u };
  db.root = { games: { g: record } };
  const game = () => structuredClone(db.peek('games/g'));
  const set = (u: Record<string, unknown>) => db.ref('games/g').update(u);
  const step = async () => {
    await set(botSubmissions(game(), uids) as any);
    await advanceGamePhaseServer('g', { force: true });
    return game();
  };
  return { game, set, step, uids };
}

async function play(n: number, preset: GamePreset, onStep: (g: any, before: any) => void) {
  const t = await start(n, preset);
  for (let i = 0; i < 90 && t.game().public.phase !== 'DEBRIEF'; i++) {
    const before = t.game();
    onStep(await t.step(), before);
  }
  assert.equal(t.game().public.phase, 'DEBRIEF');
  return t.game();
}

describe('Rules v11 — whole games', () => {
  it('never shows a side, or ends, between the vote and the morning', async () => {
    let caughtOvernight = 0;
    for (let i = 0; i < 30; i++) {
      await play(i % 2 ? 5 : 7, 'classic', (g, before) => {
        if (before.public.phase !== 'EVENING') return;
        assert.ok(['NIGHT', 'EVENING'].includes(g.public.phase), g.public.phase);
        const out = g.public.history.days[before.public.day].eliminatedUid;
        if (!out) return;
        assert.ok(!g.public.players[out].revealedFaction);
        if (living(g).every((u) => g.secrets[u].faction !== 'HIDDEN')) caughtOvernight++;
      });
    }
    assert.ok(caughtOvernight > 0);
  });

  it('shows the side at dawn', async () => {
    for (let i = 0; i < 8; i++) {
      await play(8, 'classic', (g, before) => {
        if (before.public.phase !== 'NIGHT') return;
        const out = before.public.history.days[before.public.day].eliminatedUid;
        if (out) assert.equal(g.public.players[out].revealedFaction, g.secrets[out].faction);
      });
    }
  });

  it('plays Split Clues exactly once: Day 1 with 4-7 players, Day 3 or later with 8-12', async () => {
    for (const n of [4, 5, 6, 7, 8, 12]) {
      for (let i = 0; i < 4; i++) {
        const g = await play(n, 'classic', () => {});
        const days = Object.values<any>(g.public.history.days).filter((d) => d.squads?.[0]?.missionId === 'split_clues');
        const reached = Object.keys(g.public.history.days).length;
        if (n <= 7) assert.deepEqual(days.map((d) => d.day), [1]);
        else if (reached >= 3) assert.deepEqual(days.map((d) => d.day), [3]);
      }
    }
  });

  it('has no Danger in small games and lengthens the Shortlist after a failed mission', async () => {
    let longer = 0;
    for (let i = 0; i < 60; i++) {
      await play(5, 'classic', (g, before) => {
        assert.equal(Number(g.public.dangerMeter || 0), 0);
        if (g.public.phase === 'DEBRIEF' || before.public.phase !== 'NIGHT' || !g.public.shortlistUids?.length) return;
        const failed = Object.values<any>(before.public.history.days[before.public.day].squadResults || {})
          .some((r) => r.outcome === 'SABOTAGED');
        const left = living(g).length;
        const base = left <= 5 ? 2 : 3;
        assert.ok(g.public.shortlistUids.length <= (failed ? Math.max(base, Math.min(base + 1, left - 1)) : base));
        if (g.public.shortlistUids.length > base) longer++;
      });
    }
    assert.ok(longer > 0);
  });

  it('puts the leader’s picks on the first team, and gives new leaders a turn first', async () => {
    let used = 0;
    for (const n of [5, 9, 14]) {
      for (let i = 0; i < 5; i++) {
        const led: string[] = [];
        await play(n, 'classic', (g, before) => {
          if (before.public.phase !== 'NIGHT' || g.public.phase !== 'MIDDAY') return;
          const lead = before.public.teamLeader;
          if (!lead?.uid) return;
          led.push(lead.uid);
          const alive = living(g);
          const picks = (lead.pick || []).filter((u: string) => alive.includes(u));
          const team = g.public.currentSquads[0].memberUids;
          for (const u of picks.slice(0, team.length)) assert.ok(team.includes(u));
          const seats = g.public.currentSquads.flatMap((s: any) => s.memberUids).concat(g.public.currentObservers || []);
          assert.deepEqual([...seats].sort(), [...alive].sort());
          if (picks.length) used++;
        });
        assert.equal(new Set(led).size, led.length);
      }
    }
    assert.ok(used > 10);
  });

  it('has no Gold or auction in Cutthroat', async () => {
    await play(8, 'cutthroat', (g) => {
      if (g.public.phase !== 'LOBBY' && g.public.phase !== 'DAY_0') assert.equal(g.config.signatureMechanicEnabled, false);
      for (const p of Object.values<any>(g.public.players)) assert.equal(p.dirtyCash, 100);
    });
  });

  it('settles a tie with one revote between the tied players, without a missed-vote strike', async () => {
    const t = await start(6);
    while (!(t.game().public.phase === 'EVENING' && t.game().public.day === 2)) {
      if (t.game().public.phase === 'EVENING') {
        // Nobody goes on Day 1
        await t.set({ 'submissions/day_1/vote': Object.fromEntries(t.uids.map((u) => [u, { targetUid: null }])) });
      }
      await t.step();
      assert.notEqual(t.game().public.phase, 'DEBRIEF');
    }
    const [a, b, c, d, ...rest] = living(t.game());
    // A double vote won earlier would break the tie
    await t.set(Object.fromEntries(t.uids.map((u) => [`secrets/${u}/activePerks/extraBallot`, null])));
    const vote = (m: Record<string, string>) =>
      Object.fromEntries([a, b, c, d, ...rest].map((u) => [u, { targetUid: m[u] ?? null }]));
    await t.set({ 'submissions/day_2/vote': vote({ a: '', [a]: b, [c]: b, [b]: a, [d]: a }) });
    await advanceGamePhaseServer('g', { force: true });
    let g = t.game();
    assert.equal(g.public.phase, 'EVENING');
    assert.deepEqual([...g.public.eveningRunoffUids].sort(), [a, b].sort());
    // Nobody returns for the revote: nobody goes, and nobody gets a strike
    await advanceGamePhaseServer('g', { force: true });
    g = t.game();
    assert.equal(g.public.phase, 'NIGHT');
    assert.equal(g.public.history.days['2'].eliminatedUid ?? null, null);
    for (const u of living(g)) assert.equal(g.public.players[u].afkMisses, 0);
  });
});

describe('Rules v11 — pieces', () => {
  const base = (over: any = {}) => ({
    config: { rulesVersion: 11, scaling: { targetDays: 5, baseSquads: 1, failShortlistExtra: 1 } },
    public: {
      phase: 'EVENING',
      day: 1,
      players: Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map((u) => [u, { uid: u, displayName: u.toUpperCase(), status: 'ACTIVE' }])) as any,
      ...over,
    } as any,
    secrets: {} as any,
  });
  const apply = (g: any, updates: Record<string, unknown>) => {
    for (const [path, v] of Object.entries(updates)) {
      const keys = path.split('/');
      let at = g;
      for (const k of keys.slice(0, -1)) at = at[k] ??= {};
      if (v === null) delete at[keys.at(-1)!];
      else at[keys.at(-1)!] = v;
    }
  };

  it('evening votes unlock on the clock, even when everyone is in', () => {
    const now = 1_000_000;
    const v: any = { phase: 'EVENING', paused: false, day: 2, phaseEndsAt: now + 60_000, earlyAutoAdvance: true, earlyAdvanceAt: now - 1, jitterScheduledForPhase: 'EVENING' };
    assert.equal(decideTick({ ...v, fixedReveal: true }, now).kind, 'none');
    assert.equal(decideTick({ ...v, fixedReveal: true }, now + 60_001).kind, 'advance');
  });

  it('only the named leader picks, and only the right number of living players', () => {
    const g = base({ teamLeader: { uid: 'a', forDay: 2, size: 3 } });
    assert.ok('error' in teamPickUpdates(g, 'b', ['a', 'b', 'c']));
    assert.ok('error' in teamPickUpdates(g, 'a', ['a', 'b']));
    assert.ok('error' in teamPickUpdates(g, 'a', ['a', 'b', 'b']));
    assert.deepEqual(teamPickUpdates(g, 'a', ['b', 'c', 'd']), { updates: { 'public/teamLeader/pick': ['b', 'c', 'd'] } });
    g.public.players.b.status = 'ELIMINATED';
    assert.ok('error' in teamPickUpdates(g, 'a', ['b', 'c', 'd']));
    const seats = seatLeaderTeam({ uid: 'a', forDay: 2, size: 3, pick: ['b', 'c', 'd'] }, 2, ['a', 'c', 'd', 'e'], 3);
    assert.ok(seats.team.includes('c') && seats.team.includes('d') && seats.team.length === 3 && seats.rest.length === 1);
  });

  it('names no leader before a whole-group day or the finale', () => {
    assert.equal(nameTeamLeader(base().config, { ...base().public, day: 3 })!.uid, null);
    assert.equal(nameTeamLeader(base().config, { ...base().public, day: 5 }), null);
    assert.ok(nameTeamLeader(base().config, base().public)!.uid);
  });

  it('keeps requests private until accepted, one meeting each, with a daily cap', () => {
    assert.deepEqual([4, 5, 7, 8, 11, 30].map(meetingCap), [1, 2, 2, 3, 4, 4]);
    const g = base({ phase: 'MIDDAY', day: 2 });
    const ask = askToMeet(g, 'a', 'b');
    assert.ok('updates' in ask && Object.keys(ask.updates).every((k) => k.startsWith('secrets/')));
    apply(g, (ask as any).updates);
    assert.ok('error' in answerMeeting(g, 'c', 'a', true));
    apply(g, (answerMeeting(g, 'b', 'a', true) as any).updates);
    assert.deepEqual(g.public.meetings.pairs, [['a', 'b']]);
    assert.ok('error' in askToMeet(g, 'c', 'a'));
    apply(g, (askToMeet(g, 'c', 'd') as any).updates);
    apply(g, (answerMeeting(g, 'd', 'c', false) as any).updates);
    assert.equal(g.public.meetings.pairs.length, 1);
    g.public.phase = 'NIGHT';
    assert.ok('error' in askToMeet(g, 'c', 'd'));
  });

  it('scores night guesses without giving away a blocked shot', () => {
    const subs = { a: { suspectPick: 'b' }, b: { suspectPick: null }, c: { suspectPick: 'd' } };
    const right = (day: number, hit: string[], list: string[]) =>
      scoreNightGuesses(day, subs, ['a', 'b', 'c', 'd'], hit, list).filter((r) => r.right).map((r) => r.uid);
    assert.deepEqual(right(1, [], ['d', 'e']), ['c']);
    assert.deepEqual(right(2, ['b'], []), ['a']);
    assert.deepEqual(right(2, [], []), ['b']);
  });

  it('leaves blind eliminations and older games out of the dawn reveal', () => {
    const g = base({ day: 4 });
    g.public.players.a = { uid: 'a', status: 'ELIMINATED', eliminatedBy: 'vote', eliminatedDay: 4 };
    g.secrets.a = { faction: 'HIDDEN' };
    assert.deepEqual(dawnSideReveals(g), { 'public/players/a/revealedFaction': 'HIDDEN' });
    assert.deepEqual(dawnSideReveals({ ...g, config: { ...g.config, blindEliminations: true } }), {});
    assert.deepEqual(dawnSideReveals({ ...g, config: { ...g.config, rulesVersion: 10 } }), {});
  });

  it('always leaves someone off the longer Shortlist', () => {
    const failed = { day: 2, history: { days: { 2: { squadResults: { s: { outcome: 'SABOTAGED' } } } } } };
    const cfg = base().config;
    assert.deepEqual([3, 4, 5, 6, 7].map((n) => nextShortlistSize(cfg, failed, n)), [2, 3, 3, 4, 4]);
    assert.equal(nextShortlistSize(cfg, { day: 2, history: { days: {} } }, 5), 2);
  });

  it('keeps Day-1 Night Shields active until Night 2', () => {
    const u1: Record<string, any> = {};
    applyToolGrantToUpdates(u1, 'a', 'night_shield', 'classic', 'direct_perks', {}, 1);
    assert.equal(u1['secrets/a/activePerks/alibi'], true);
    assert.equal(u1['secrets/a/activePerks/alibiExpiresDay'], 2);

    const u3: Record<string, any> = {};
    applyToolGrantToUpdates(u3, 'a', 'night_shield', 'classic', 'direct_perks', {}, 3);
    assert.equal(u3['secrets/a/activePerks/alibiExpiresDay'], 3);
  });
});

describe('Rules v11 — stand-ins', () => {
  const game = () => ({
    config: { rulesVersion: 11 },
    public: {
      phase: 'MIDDAY', day: 3, organiserUid: 'h',
      players: {
        h: { uid: 'h', displayName: 'Host', status: 'ACTIVE', afkMisses: 2 },
        old: { uid: 'old', displayName: 'Sam', status: 'ACTIVE', afkMisses: 2, hasPin: true },
        b: { uid: 'b', displayName: 'Bo', status: 'ACTIVE', afkMisses: 0 },
      },
      shortlistUids: ['old', 'b'],
      history: { days: { 2: { voteRevealOrder: [{ voterUid: 'old', voterName: 'Sam' }], reads: { old: { trust: 'b', suspect: 'h' } } } } },
    } as any,
    secrets: { b: { reads: { day_3: { trust: 'old', suspect: 'h' } } } } as any,
    submissions: { day_3: { mission: { b: { targetUid: 'old' } } } } as any,
  });

  it('needs two missed votes in a row and a free name, and never the host', () => {
    const g = game();
    assert.equal(standInError(g, 'old', 'Dana'), null);
    assert.ok(standInError(g, 'b', 'Dana'));
    assert.ok(standInError(g, 'h', 'Dana'));
    assert.ok(standInError(g, 'old', 'bo'));
    assert.ok(standInError(g, 'old', cleanStandInName('  <> ')));
    g.public.players.old.afkMisses = 0;
    assert.ok(standInError(g, 'old', 'Dana'), 'the missing player came back');
  });

  it('moves every mention of the seat and shuts out the old PIN', () => {
    const g = game();
    const u: any = { ...seatReferenceUpdates(g, 'old', 'new'), ...standInOverrides(g, 'old', 'new', 'Dana') };
    assert.deepEqual(u['public/shortlistUids'], ['new', 'b']);
    assert.equal(u['public/history'].days[2].voteRevealOrder[0].voterUid, 'new');
    assert.ok(u['public/history'].days[2].reads.new);
    assert.equal(u['secrets/b/reads'].day_3.trust, 'new');
    assert.equal(u['submissions/day_3/mission/b'].targetUid, 'new');
    assert.equal(u['public/players/new'].displayName, 'Dana');
    assert.equal(u['public/players/new'].standInFor, 'Sam');
    assert.equal(u['public/players/new'].hasPin, false);
    assert.equal(u['serverMeta/playerPins/new'], null);
  });
});

describe('Mission results never single out the saboteur', () => {
  const run = (missionId: string, choices: Record<string, string>, extra: any = {}) =>
    resolveDilemmaMission({
      missionId,
      squadUids: ['a', 'b', 't'],
      submissions: Object.fromEntries(Object.entries(choices).map(([u, choice]) => [u, { choice }])),
      factions: { a: 'LOYAL', b: 'LOYAL', t: 'HIDDEN' },
      playerNames: { a: 'A', b: 'B', t: 'T' },
      rewardMode: 'direct_perks',
      failDangerDelta: 0,
      livingUids: ['a', 'b', 't', 'd', 'e'],
      ...extra,
    } as any);
  const shown = (r: any, u: string) => r.publicReveals.find((x: any) => x.uid === u).display;

  it('Watch Duty shows a ghost shift doing a job that somebody else also did', () => {
    const r = run('watch_duty', { a: 'run_supplies', b: 'run_supplies', t: 'ghost_shift' });
    assert.equal(r.passed, false);
    assert.equal(shown(r, 't'), 'Run Supplies');
    const r2 = run('watch_duty', { a: 'keep_watch', b: 'keep_watch', t: 'ghost_shift' });
    assert.equal(shown(r2, 't'), 'Keep Watch');
  });

  it('Short Straw keeps the total private and Silent Veto hides a fake surrender when it fails', () => {
    const s = run('short_straw', { a: 'carry', b: 'steady', t: 'skim' });
    assert.equal(s.passed, false);
    assert.doesNotMatch(s.publicSummary, /total/);
    const v = run('silent_veto', { a: 'keep', b: 'keep', t: 'phantom_martyr' });
    assert.equal(v.passed, false);
    assert.equal(shown(v, 't'), 'Kept Vote');
  });

  it('retuned Short Straw: the choices shown always add up to the result', () => {
    const points: Record<string, number> = { 'Carry (+2)': 2, 'Steady (+1)': 1, 'Pocket a Ticket (0)': 0 };
    const uids = ['a', 'b', 't', 'd', 'e'];
    const picks = ['carry', 'steady', 'pocket_ticket'];
    for (const size of [3, 4, 5]) {
      const squadUids = uids.slice(0, size);
      for (let n = 0; n < 3 ** (size - 1); n++) {
        const choices: Record<string, string> = { t: 'skim' };
        squadUids.filter((u) => u !== 't').forEach((u, i) => (choices[u] = picks[Math.floor(n / 3 ** i) % 3]));
        const r = run('short_straw', choices, { squadUids, retunedMissions: true });
        const total = r.publicReveals.reduce((sum: number, x: any) => sum + points[x.display], 0);
        assert.equal(total >= size, r.passed, JSON.stringify(choices));
        if (!r.passed) assert.equal(r.nearMiss, size - total === 1);
        assert.doesNotMatch(r.publicSummary, /total/);
      }
    }
    assert.equal(run('short_straw', { a: 'carry', b: 'steady', t: 'skim' }, { retunedMissions: true }).passed, true);
    assert.equal(run('short_straw', { a: 'steady', b: 'steady', t: 'skim' }, { retunedMissions: true }).passed, false);
  });

  it('retuned Courier: a sunk delivery looks the same whoever sank it', () => {
    const play = (courier: string, retunedMissions: boolean) =>
      run('the_courier', {}, {
        retunedMissions,
        submissions: Object.fromEntries(
          ['a', 'b', 't'].map((u) => [
            u,
            { choice: u === 't' ? 'sink_delivery' : 'back_squad', targetUid: u === courier ? (courier === 'a' ? 'b' : 'a') : courier },
          ])
        ),
      });
    const elected = play('t', true);
    const backer = play('a', true);
    assert.equal(elected.passed, false);
    assert.equal(backer.passed, false);
    assert.equal(elected.publicSummary, backer.publicSummary);
    assert.equal(elected.nearMiss, backer.nearMiss);
    assert.match(shown(elected, 't'), /^Courier · voted/);
    assert.match(shown(backer, 't'), /^Sealed · voted/);
    // Games dealt earlier keep their rules
    assert.equal(play('a', false).passed, true);
  });

  it('retuned Courier (4p squad): non-Courier sinker fails only if Courier or an Ally takes a cut', () => {
    const squadUids = ['a', 'b', 'c', 't'];
    const run4 = (courier: string, choices: Record<string, string>) =>
      run('the_courier', {}, {
        squadUids,
        retunedMissions: true,
        submissions: Object.fromEntries(
          squadUids.map((u) => [
            u,
            { choice: choices[u], targetUid: u === courier ? (courier === 'a' ? 'b' : 'a') : courier },
          ])
        ),
      });
    assert.equal(run4('a', { a: 'back_squad', b: 'back_squad', c: 'back_squad', t: 'sink_delivery' }).passed, true);
    assert.equal(run4('a', { a: 'back_squad', b: 'take_cut', c: 'back_squad', t: 'sink_delivery' }).passed, false);
    assert.equal(run4('t', { a: 'back_squad', b: 'back_squad', c: 'back_squad', t: 'sink_delivery' }).passed, false);
  });
});
