// The one-vote finale: counting, revote, pleas, the host's live time and the reveal in step.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/browserStubs.ts';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { buildNewGameRecord } from '../server/src/newGame.ts';
import { advanceGamePhaseServer, setEngineDatabase } from '../server/src/engine.ts';
import {
  countFinalVote, finalPleaUpdates, finalVoteOuts, finaleClosesAt, finaleTimeUpdates, pleasDue, publishPleas,
} from '../server/src/game/finalVote.ts';
import { seatReferenceUpdates } from '../server/src/game/standIn.ts';
import { computeServerScaling } from '../server/src/scaling.ts';
import { decideTick } from '../server/src/tick.ts';
import { botSubmissions } from '../src/services/demo/bots.ts';
import { setupStateForPreset } from '../src/config/gameSetup.ts';
import { LIVE_INTRO_MS, buildFinaleRevealOrder, liveRevealStep } from '../src/services/finaleReveal.ts';

const inPlay = (p: any) => p.status === 'ACTIVE' || p.status === 'COMPROMISED';
const H = 3600_000;
const uidsOf = (s: string) => s.split('');
const vote = (m: Record<string, string>) =>
  Object.fromEntries(Object.entries(m).map(([v, t]) => [v, { targetUids: uidsOf(t), targetUid: t[0] ?? null }]));

async function start(n: number) {
  const db = new FakeRtdb();
  setEngineDatabase(() => db as any);
  const setup = setupStateForPreset('classic', n);
  const uids = Array.from({ length: n }, (_, i) => `p${i + 1}`);
  const { record } = buildNewGameRecord(
    { theme: 'mafia', preset: 'classic', ...setup, organiserName: 'p1', seatNames: ['p1'], extras: { missionSquad: setup.missionSquad } } as any,
    { uid: 'p1', gameId: 'g', joinCode: 'x', startingCash: 100 }
  );
  for (const u of uids) (record as any).public.players[u] = { ...(record as any).public.players.p1, uid: u, displayName: u };
  db.root = { games: { g: record } };
  const game = () => structuredClone(db.peek('games/g'));
  const set = (u: Record<string, unknown>) => db.ref('games/g').update(u);
  const advance = async () => { await advanceGamePhaseServer('g', { force: true }); return game(); };
  return { game, set, uids, advance, step: async () => { await set(botSubmissions(game(), uids) as any); return advance(); } };
}

/** A game that has just opened its finale. */
async function finale(n: number, minAlive = 3) {
  for (let i = 0; i < 400; i++) {
    const t = await start(n);
    for (let k = 0; k < 90 && !['FINALE', 'DEBRIEF'].includes(t.game().public.phase); k++) await t.step();
    const g = t.game();
    if (g.public.phase !== 'FINALE') continue;
    const alive = Object.values<any>(g.public.players).filter(inPlay).map((p) => p.uid as string);
    if (alive.length < minAlive) continue;
    const hidden = alive.filter((u) => g.secrets[u].faction === 'HIDDEN');
    return { ...t, alive, hidden, loyal: alive.filter((u) => !hidden.includes(u)) };
  }
  throw new Error('no game reached the finale');
}

describe('Final vote — counting', () => {
  const livingUids = uidsOf('abcde');
  it('sends out the most-named, ignoring self-votes, repeats, extra names and players who are out', () => {
    const r = countFinalVote({
      livingUids, names: 1, outs: 1,
      voteSubs: vote({ a: 'bc', b: 'b', c: 'zb', d: 'e', e: 'd', z: 'd' }),
    });
    assert.deepEqual(r, { kind: 'done', tallies: { b: 2, d: 1, e: 1 }, outUids: ['b'] });
  });
  it('counts one ballot per player', () => {
    const r = countFinalVote({ livingUids, names: 1, outs: 1, voteSubs: vote({ a: 'b', c: 'b', d: 'e' }) });
    assert.deepEqual(r, { kind: 'done', tallies: { b: 2, e: 1 }, outUids: ['b'] });
  });
  it('holds a revote only for the places that tie, then draws', () => {
    const r = countFinalVote({ livingUids, names: 2, outs: 2, voteSubs: vote({ a: 'bc', c: 'bd', d: 'be' }) });
    assert.equal(r.kind, 'runoff');
    assert.deepEqual((r as any).runoff, { tiedUids: ['c', 'd', 'e'], certainUids: ['b'], slots: 1 });
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const again = countFinalVote({ livingUids, names: 1, outs: 2, runoff: (r as any).runoff, voteSubs: vote({ a: 'c', b: 'd' }) });
      assert.equal(again.kind, 'done');
      assert.equal((again as any).outUids[0], 'b');
      seen.add((again as any).outUids[1]);
    }
    assert.deepEqual([...seen].sort(), ['c', 'd']);
  });
  it('someone tied still goes if nobody votes in the revote', () => {
    const r: any = countFinalVote({ livingUids, names: 1, outs: 1, runoff: { tiedUids: ['a', 'b'], slots: 1 }, voteSubs: {} });
    assert.equal(r.outUids.length, 1);
  });
  it('sends nobody out when nobody votes', () => {
    assert.deepEqual(countFinalVote({ livingUids, names: 1, outs: 1, voteSubs: {} }), { kind: 'done', tallies: {}, outUids: [] });
  });
  it('has no spare places below 12 players', () => {
    for (let n = 4; n < 12; n++) assert.equal(computeServerScaling(n, 'classic' as any).dossierSpareArrests, 0);
    assert.equal(finalVoteOuts(2, 6, 0), 2);
    assert.equal(finalVoteOuts(3, 9, 2), 4);
  });
});

describe('Final vote — whole finales', () => {
  it('Allies win by naming the last Traitor, and Extra Ballots do not count', async () => {
    const f = await finale(5);
    const [a, b] = f.loyal;
    const h = f.hidden[0];
    assert.equal(f.game().public.dossierTargetCount, 1);
    assert.equal(f.game().public.dossierArrestCount, 1);
    await f.set({
      [`secrets/${h}/activePerks/extraBallot`]: true,
      [`submissions/day_${f.game().public.day}/vote`]: { [a]: { targetUid: h, targetUids: [h] }, [b]: { targetUid: h, targetUids: [h] }, [h]: { targetUid: a, targetUids: [a] } },
    });
    const g = await f.advance();
    assert.equal(g.public.phase, 'DEBRIEF');
    assert.equal(g.public.winner, 'LOYAL');
    assert.deepEqual(g.public.dossierResult.arrestedUids, [h]);
  });
  it('a tie opens a one-hour revote that gives no side away, then ends the game', async () => {
    const f = await finale(5);
    const [a, b] = f.loyal;
    const h = f.hidden[0];
    const day = f.game().public.day;
    await f.set({
      [`secrets/${a}/finalPlea`]: 'Trust me',
      [`submissions/day_${day}/vote`]: { [a]: { targetUid: h, targetUids: [h] }, [h]: { targetUid: a, targetUids: [a] } },
    });
    let g = await f.advance();
    assert.equal(g.public.phase, 'FINALE');
    assert.deepEqual(g.public.finaleRunoff.tiedUids, [a, h].sort());
    assert.ok(Math.abs(g.public.phaseEndsAt - Date.now() - H) < 5000);
    assert.equal(g.submissions[`day_${day}`]?.vote ?? null, null);
    assert.equal(g.public.finalPleas[a], 'Trust me');
    assert.ok(f.alive.every((u) => !g.public.players[u].revealedFaction && !g.public.players[u].hasSubmittedPhase));
    await f.set({ [`submissions/day_${day}/vote`]: { [b]: { targetUid: a, targetUids: [a] } } });
    g = await f.advance();
    assert.equal(g.public.phase, 'DEBRIEF');
    assert.equal(g.public.winner, 'HIDDEN');
  });
  it('always finishes with bots at every size', async () => {
    for (const n of [4, 5, 7, 10, 12, 20]) {
      const t = await start(n);
      for (let k = 0; k < 120 && t.game().public.phase !== 'DEBRIEF'; k++) await t.step();
      assert.equal(t.game().public.phase, 'DEBRIEF', `${n} players`);
    }
  });
  it('closes at the time the host set, without waiting for a ready check', async () => {
    for (let i = 0; i < 300; i++) {
      const u = await start(5);
      for (let k = 0; k < 60 && !['FINALE', 'DEBRIEF'].includes(u.game().public.phase); k++) {
        await u.set({ 'public/finaleAt': Date.now() + 45 * 60_000 });
        await u.step();
      }
      const g = u.game();
      if (g.public.phase !== 'FINALE') continue;
      assert.equal(g.public.phaseEndsAt, g.public.finaleAt);
      assert.ok(!g.public.paused);
      return;
    }
    assert.fail('no finale');
  });
});

describe('Final vote — pleas and live time', () => {
  const now = Date.UTC(2026, 0, 5, 12);
  const game = (pub: any = {}) => ({
    config: { rulesVersion: 11, scaling: { oneVoteFinale: true, targetDays: 3 }, schedule: { timezone: 'UTC' } },
    public: {
      phase: 'FINALE', day: 3, phaseEndsAt: now + 9 * H,
      players: { a: { status: 'ACTIVE' }, b: { status: 'ACTIVE' }, c: { status: 'ELIMINATED' } }, ...pub,
    },
    secrets: { a: { finalPlea: 'I was right about Sam' }, c: { finalPlea: 'x' } },
  });
  it('keeps pleas private until an hour before, then shows them together', () => {
    assert.deepEqual(finalPleaUpdates(game(), 'b', '  hello\nthere '), { updates: { 'secrets/b/finalPlea': 'hello there' } });
    assert.ok('error' in finalPleaUpdates(game(), 'c', 'x'));
    assert.ok('error' in finalPleaUpdates(game({ finalPleasOutAt: 1 }), 'b', 'x'));
    assert.ok('error' in finalPleaUpdates(game({ phase: 'EVENING' }), 'b', 'x'));
    assert.equal(pleasDue('FINALE', now + 2 * H, null, now), false);
    assert.equal(pleasDue('FINALE', now + H, null, now), true);
    assert.deepEqual(publishPleas(game(), now), { 'public/finalPleas': { a: 'I was right about Sam' }, 'public/finalPleasOutAt': now });
    const v: any = { phase: 'FINALE', day: 3, phaseEndsAt: now + H, oneVoteFinale: true, earlyAutoAdvance: true, players: { a: { status: 'ACTIVE', hasSubmittedPhase: true } } };
    assert.equal(decideTick(v, now, 1000).kind, 'publishPleas');
    assert.equal(decideTick({ ...v, finalPleasOutAt: 1 }, now, 1000).kind, 'none');
    assert.equal(decideTick({ ...v, finalPleasOutAt: 1 }, now + H, 1000).kind, 'advance');
  });
  it('checks the time the host picks', () => {
    assert.deepEqual(finaleTimeUpdates(game(), now + 5 * H, now), { updates: { 'public/finaleAt': now + 5 * H, 'public/phaseEndsAt': now + 5 * H } });
    assert.equal((finaleTimeUpdates(game({ paused: true }), now + 5 * H, now) as any).updates['public/paused'], false);
    assert.ok('error' in finaleTimeUpdates(game(), now + 60_000, now));
    assert.ok('error' in finaleTimeUpdates(game(), now + 200 * H, now));
    assert.ok('error' in finaleTimeUpdates(game(), 'soon', now));
    assert.ok('error' in finaleTimeUpdates(game({ finaleRunoff: { tiedUids: ['a', 'b'], slots: 1 } }), now + 5 * H, now));
    assert.ok('error' in finaleTimeUpdates(game({ phase: 'MIDDAY', day: 2 }), now + 40 * H, now));
    assert.ok('error' in finaleTimeUpdates(game({ phase: 'EVENING' }), now + 5 * H, now)); // before the finale opens
    assert.deepEqual(finaleTimeUpdates(game({ phase: 'EVENING' }), now + 32 * H, now), { updates: { 'public/finaleAt': now + 32 * H } });
    assert.equal(finaleClosesAt(game().config, { finaleAt: now + 60_000 }, 7, now), 7);
    assert.equal(finaleClosesAt(game().config, { finaleAt: now + H }, 7, now), now + H);
  });
  it('moves with a seat that gets a stand-in', () => {
    const g = game({ finalPleas: { a: 'hi' }, finaleRunoff: { tiedUids: ['a', 'b'], slots: 1 } });
    const u = seatReferenceUpdates(g, 'a', 'z');
    assert.deepEqual(u['public/finalPleas'], { z: 'hi' });
    assert.deepEqual((u['public/finaleRunoff'] as any).tiedUids, ['z', 'b']);
  });
});

describe('Final vote — reveal in step', () => {
  const order = (hidden: string) => {
    const players = Object.fromEntries(uidsOf('abcx').map((u) => [u, { uid: u, displayName: u, status: u === 'b' || u === 'x' ? 'ELIMINATED' : 'ACTIVE', eliminatedDay: 3, eliminatedBy: 'vote' }]));
    return buildFinaleRevealOrder(
      { day: 3, players, dossierResult: { oneVote: true, arrestedUids: ['b'], arrestCount: 1, requiredHiddenCount: 1, tallies: { b: 2, a: 1 } } } as any,
      { trueRoles: Object.fromEntries(uidsOf('abcx').map((u) => [u, { displayName: u, faction: u === hidden ? 'HIDDEN' : 'LOYAL' }])) } as any
    );
  };
  it('orders by votes, never by side, and leaves out the same day’s evening banishment', () => {
    for (const h of uidsOf('abc')) assert.deepEqual(order(h).map((e) => e.uid), ['c', 'a', 'b']);
  });
  it('moves from the intro through each player to the winner', () => {
    const o = order('a');
    const steps: string[] = [];
    for (let t = 0; t < 60_000; t += 500) {
      const s = liveRevealStep(o, t);
      const k = `${s.phase}${s.count}`;
      if (steps[steps.length - 1] !== k) steps.push(k);
    }
    assert.deepEqual(steps, ['intro0', 'revealing1', 'suspense1', 'revealing2', 'revealing3', 'verdict3', 'done3']);
    assert.equal(liveRevealStep(o, LIVE_INTRO_MS - 1).phase, 'intro');
  });
});
