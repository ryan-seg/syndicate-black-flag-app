// The name wheel: public draws only, the same landing on every phone, and one Mystery Prize a game.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/browserStubs.ts';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { buildNewGameRecord } from '../server/src/newGame.ts';
import { advanceGamePhaseServer, setEngineDatabase } from '../server/src/engine.ts';
import { countFinalVote } from '../server/src/game/finalVote.ts';
import { seatLeaderTeam, teamLeaderUpdates } from '../server/src/game/teamLeader.ts';
import { wheelSpin } from '../server/src/game/wheel.ts';
import { seatReferenceUpdates } from '../server/src/game/standIn.ts';
import { botSubmissions } from '../src/services/demo/bots.ts';
import { setupStateForPreset } from '../src/config/gameSetup.ts';
import { landingAngle, spinLength, spinTurns, todaysSpins } from '../src/services/wheel.ts';
import { LIVE_INTRO_MS, liveRevealStep } from '../src/services/finaleReveal.ts';

const inPlay = (p: any) => p.status === 'ACTIVE' || p.status === 'COMPROMISED';
const living = (g: any): string[] => Object.values<any>(g.public.players).filter(inPlay).map((p) => p.uid).sort();

async function play(
  n: number,
  onStep: (g: any, before: any) => void,
  opts: { tweak?: (subs: any, g: any) => void; wheel?: boolean } = {}
) {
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
  for (let i = 0; i < 90 && game().public.phase !== 'DEBRIEF'; i++) {
    const before = game();
    const subs: any = botSubmissions(before, uids);
    opts.tweak?.(subs, before);
    await db.ref('games/g').update(subs);
    if (opts.wheel === false && before.config.scaling) await db.ref('games/g').update({ 'config/scaling/nameWheel': false, 'config/scaling/hotSpot': false, 'config/scaling/hotSpotDay': null });
    await advanceGamePhaseServer('g', { force: true });
    onStep(game(), before);
  }
  assert.equal(game().public.phase, 'DEBRIEF');
  return game();
}
const noPick = (subs: any) => delete subs['public/teamLeader/pick'];

describe('Name wheel — whole games', () => {
  it('records each day’s mission draw, from missions that could be played, landing on the one that is', async () => {
    let spins = 0;
    for (const n of [5, 7, 9, 12]) {
      for (let i = 0; i < 4; i++) {
        await play(n, (g, before) => {
          if (g.public.phase !== 'MIDDAY' || before.public.phase === 'MIDDAY') return;
          const spin = g.public.history.days[g.public.day].spins?.mission;
          if (n <= 7 && g.public.day === 1) return assert.ok(!spin);
          if (!spin) return;
          spins++;
          assert.ok(spin.uids.length > 1);
          assert.ok(spin.uids.includes(spin.winners[0]));
          for (const sq of g.public.currentSquads) assert.equal(sq.missionId, spin.winners[0]);
          // Teams of three can't play it
          if (n < 8) assert.ok(!spin.uids.includes('the_hand_off'));
          // Players' own draws never pick it up
          assert.ok(todaysSpins(g.public).every((s) => (s.kind as string) !== 'mission'));
        });
      }
    }
    assert.ok(spins > 16);
  });

  it('spins for the leader from the players who could be drawn, landing on the one named', async () => {
    let spins = 0;
    for (const n of [5, 7, 9]) {
      for (let i = 0; i < 8; i++) {
        await play(n, (g, before) => {
          const lead = g.public.teamLeader;
          const spin = g.public.history?.days?.[g.public.day]?.spins?.leader;
          if (before.public.phase === 'EVENING' && lead?.uid && lead.uid !== before.public.teamLeader?.uid) {
            // Replaced after the vote: the old spin never lingers
            if (spin) assert.deepEqual(spin.winners, [lead.uid]);
          }
          if (before.public.phase !== 'MIDDAY' || g.public.phase !== 'EVENING' || !lead?.uid) return;
          const led = Object.values<any>(g.public.history.days).map((d) => d.leaderUid);
          const fresh = living(g).filter((u) => !led.includes(u));
          if (!spin) return assert.equal(fresh.length, 1);
          spins++;
          assert.deepEqual(spin.uids, fresh);
          assert.deepEqual(spin.winners, [lead.uid]);
          assert.deepEqual(todaysSpins(g.public).at(-1), spin);
        });
      }
    }
    assert.ok(spins > 20);
  });

  it('spins for the team only when the leader did not choose', async () => {
    for (const choose of [true, false]) {
      let teams = 0;
      for (let i = 0; i < 10; i++) {
        await play(5, (g, before) => {
          if (before.public.phase !== 'NIGHT' || g.public.phase !== 'MIDDAY' || !before.public.teamLeader?.uid) return;
          const spin = g.public.history.days[g.public.day].spins?.team;
          const team = g.public.currentSquads[0].memberUids;
          const picked = (before.public.teamLeader.pick || []).filter((u: string) => living(g).includes(u));
          if (!spin) return;
          teams++;
          assert.deepEqual([...picked, ...spin.winners].sort(), [...team].sort());
          assert.ok(spin.winners.every((u: string) => spin.uids.includes(u) && !picked.includes(u)));
        }, choose ? {} : { tweak: noPick });
      }
      if (!choose) assert.ok(teams > 0);
    }
  });

  it('gives one Mystery Prize when Split Clues is solved: the winner is public, the prize is not', async () => {
    const prizes = new Set<string>();
    let traitorWon = 0;
    for (let i = 0; i < 60; i++) {
      let won = 0;
      await play(5, (g, before) => {
        if (before.public.phase !== 'MIDDAY' || g.public.phase !== 'EVENING') return;
        const day = g.public.history.days[g.public.day];
        const split = day.squads[0].missionId === 'split_clues';
        const solved = split && Object.values<any>(day.squadResults)[0].outcome === 'CLEAN';
        assert.equal(Boolean(day.spins?.prize), solved);
        if (!solved) return;
        won++;
        const [winner] = day.spins.prize.winners;
        assert.deepEqual(day.spins.prize.uids, living(g));
        if (g.secrets[winner].faction === 'HIDDEN') traitorWon++;
        // Exactly one player gained something, and it is the winner
        const holders = living(g).filter((u) => g.secrets[u].activePerks?.alibi || g.secrets[u].activePerks?.extraBallot);
        assert.deepEqual(holders, [winner]);
        const perk = g.secrets[winner].activePerks.alibi ? 'Shield' : 'Extra Ballot';
        prizes.add(perk);
        // Won on Day 1, so it still works on Night 2, the first night anyone can be shot
        if (perk === 'Shield') assert.equal(g.secrets[winner].activePerks.alibiExpiresDay, 2);
        assert.doesNotMatch(JSON.stringify(g.public), /night.shield|extra.ballot|Mystery Prize: earned/i);
      });
      assert.ok(won <= 1);
    }
    assert.deepEqual([...prizes].sort(), ['Extra Ballot', 'Shield']);
    assert.ok(traitorWon > 0);
  });

  it('keeps a Day 1 Shield through Night 1', async () => {
    let kept = 0;
    for (let i = 0; i < 20; i++) {
      await play(5, (g, before) => {
        if (before.public.phase !== 'NIGHT' || before.public.day !== 1 || g.public.phase !== 'MIDDAY') return;
        for (const u of living(g)) {
          if (!before.secrets[u].activePerks?.alibi) continue;
          kept++;
          assert.ok(g.secrets[u].activePerks.alibi);
        }
      });
    }
    assert.ok(kept > 0);
  });

  it('leaves games dealt before the wheel alone', async () => {
    const g = await play(5, () => {}, { wheel: false });
    assert.ok(Object.values<any>(g.public.history.days).every((d) => !d.spins));
  });
});

describe('Name wheel — draws', () => {
  it('records nothing when there was nothing to draw', () => {
    assert.equal(wheelSpin('leader', ['a'], ['a'], 1), null);
    assert.equal(wheelSpin('team', ['a', 'b'], ['b', 'a'], 1), null);
    assert.equal(wheelSpin('team', ['a', 'b'], [], 1), null);
    assert.deepEqual(wheelSpin('team', ['b', 'a', 'c'], ['b'], 1), { kind: 'team', uids: ['a', 'b', 'c'], winners: ['b'], at: 1 });
  });

  it('clears an old leader spin when there is no leader to draw', () => {
    const players = Object.fromEntries('abcde'.split('').map((u) => [u, { uid: u, status: 'ACTIVE' }]));
    const config = { rulesVersion: 11, scaling: { targetDays: 4, nameWheel: true } };
    const u = teamLeaderUpdates(config, { day: 3, players }, 9);
    assert.equal(u['public/history/days/3/spins/leader'], null);
  });

  it('draws only the places the leader left empty', () => {
    const r = seatLeaderTeam({ uid: 'a', forDay: 2, size: 3, pick: ['a', 'gone', 'b'] }, 2, ['a', 'b', 'c', 'd'], 3);
    assert.equal(r.drawn.length, 1);
    assert.deepEqual([...r.pool].sort(), ['c', 'd']);
  });

  it('spins in the finale only when the revote ties too, and never when the draw is uneven', () => {
    const livingUids = 'abcd'.split('');
    const v = (m: Record<string, string>) => Object.fromEntries(Object.entries(m).map(([k, t]) => [k, { targetUids: [t] }]));
    const runoff = { tiedUids: ['a', 'b'], certainUids: [], slots: 1 };
    const tie = { livingUids, voteSubs: v({ a: 'b', b: 'a' }), names: 1, outs: 1, runoff };
    const r = countFinalVote(tie);
    assert.ok(r.kind === 'done' && r.draw);
    assert.deepEqual([...r.draw.uids].sort(), ['a', 'b']);
    assert.deepEqual(r.draw.winners, r.outUids);
    const clear = countFinalVote({ ...tie, voteSubs: v({ a: 'b', c: 'b', b: 'a' }) });
    assert.ok(clear.kind === 'done' && !clear.draw);
    const uneven = countFinalVote({ ...tie, sparedOnTie: ['a'] });
    assert.ok(uneven.kind === 'done' && !uneven.draw);
  });

  it('moves with a seat handed to a stand-in', () => {
    const spin = wheelSpin('leader', ['a', 'b'], ['a'], 1);
    const u: any = seatReferenceUpdates({ public: { day: 1, history: { days: { 1: { spins: { leader: spin } } } } } }, 'a', 'z');
    assert.deepEqual(u['public/history'].days[1].spins.leader.winners, ['z']);
    assert.deepEqual(u['public/history'].days[1].spins.leader.uids, ['z', 'b']);
  });
});

describe('Name wheel — on the phone', () => {
  it('stops with the winner under the pointer, for any size of wheel', () => {
    for (let n = 2; n <= 30; n++) {
      const uids = Array.from({ length: n }, (_, i) => `u${i}`);
      for (const w of uids) {
        for (const seed of [0, 17, 60, 1766500000123]) {
          const under = (((-landingAngle(uids, w, seed)) % 360) + 360) % 360;
          assert.equal(uids[Math.floor(under / (360 / n))], w);
        }
      }
    }
  });

  it('takes each winner off before the next turn', () => {
    assert.deepEqual(spinTurns({ uids: ['a', 'b', 'c'], winners: ['b', 'a'] }), [
      { uids: ['a', 'b', 'c'], winner: 'b' },
      { uids: ['a', 'c'], winner: 'a' },
    ]);
  });

  it('fits between the live countdown and the first side', () => {
    const order = [{ dramaticPauseBefore: false }];
    const ms = spinLength({ winners: ['a'] });
    assert.equal(liveRevealStep(order, LIVE_INTRO_MS - 1, ms).phase, 'intro');
    assert.equal(liveRevealStep(order, LIVE_INTRO_MS, ms).phase, 'wheel');
    assert.equal(liveRevealStep(order, LIVE_INTRO_MS + ms, ms).phase, 'revealing');
    assert.equal(liveRevealStep(order, LIVE_INTRO_MS, 0).phase, 'revealing');
  });
});
