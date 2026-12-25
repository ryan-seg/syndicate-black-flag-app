// Rules v10: near misses, clean days, the secret Fire Pit, balanced twists, no Specialists and
// predictions for players who are out. Games dealt under v9 keep the rules they started with.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/browserStubs.ts';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { buildNewGameRecord } from '../server/src/newGame.ts';
import { CURRENT_RULES_VERSION, advanceGamePhaseServer, setEngineDatabase } from '../server/src/engine.ts';
import { ANONYMOUS_BALLOT_EVENTS, DOUBLE_STAKES_EVENT, RUNOFF_EVENT, RUNOFF_EVENTS } from '../server/src/game/missions.ts';
import { drawTwistPlan, missionFailDanger, runoffCandidates } from '../server/src/game/rulesV10.ts';
import { NOBODY, predictionUpdates, scorePredictions } from '../server/src/game/predictions.ts';
import { publishReads, readUpdates } from '../server/src/game/reads.ts';
import { resolveBulletShots } from '../server/src/game/shortlist.ts';
import { checkInStatus } from '../src/services/checkIns.ts';
import { expectedActors } from '../server/src/tick.ts';
import { dossierArrestCountV10, resolveFirePitStep2 } from '../server/src/game/hybridEndgame.ts';
import { computeServerScaling } from '../server/src/scaling.ts';
import { botSubmissions } from '../src/services/demo/bots.ts';
import { setupStateForPreset, type GamePreset } from '../src/config/gameSetup.ts';
import { buildGamePlan } from '../src/services/gamePlan.ts';
import { THEMES } from '../src/config/themes.ts';

const living = (g: any) =>
  Object.values<any>(g.public.players).filter((p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED');

/** Plays a game with bots; `beforeStep` may change what is submitted, `onStep` sees each result. */
async function playGame(
  n: number,
  preset: GamePreset,
  onStep: (game: any, before: any) => void,
  opts: { rulesVersion?: number; twoStepFinale?: boolean; beforeStep?: (db: FakeRtdb, game: any) => Promise<void> } = {}
): Promise<void> {
  const db = new FakeRtdb();
  setEngineDatabase(() => db as any);
  const setup = setupStateForPreset(preset, n);
  const uids = Array.from({ length: n }, (_, i) => `p${i + 1}`);
  const { record } = buildNewGameRecord(
    {
      theme: 'mafia',
      preset,
      ...setup,
      organiserName: 'p1',
      seatNames: ['p1'],
      extras: { missionSquad: setup.missionSquad, nightChoice: false, prizePot: false },
    },
    { uid: 'p1', gameId: 'g', joinCode: 'x', startingCash: 100 }
  );
  for (const u of uids) record.public.players[u] = { ...record.public.players.p1, uid: u, displayName: u };
  db.root = { games: { g: record } };
  const game = () => structuredClone(db.peek('games/g'));
  for (let i = 0; i < 90 && game().public.phase !== 'DEBRIEF'; i++) {
    await db.ref('games/g').update(botSubmissions(game(), uids));
    await opts.beforeStep?.(db, game());
    const before = game();
    await advanceGamePhaseServer('g', { force: true });
    if (opts.rulesVersion) await db.ref('games/g').update({ 'config/rulesVersion': opts.rulesVersion });
    // As in games dealt before the one-vote finale
    if (opts.twoStepFinale && game().config.scaling) await db.ref('games/g').update({ 'config/scaling/oneVoteFinale': null });
    onStep(game(), before);
  }
  assert.equal(game().public.phase, 'DEBRIEF');
}

describe('Rules v10 — deal', () => {
  it('stamps the newest version and gives nobody a Specialist power', async () => {
    let checked = false;
    await playGame(12, 'tactical', (g) => {
      if (!g.secrets || checked) return;
      checked = true;
      assert.equal(g.config.rulesVersion, CURRENT_RULES_VERSION);
      assert.equal(g.config.specialistsEnabled, false);
      const roles = new Set(Object.values<any>(g.secrets).map((s) => s.roleId));
      assert.deepEqual([...roles].sort(), ['soldier', 'undercover']);
    });
    assert.ok(checked);
  });
});

describe('Rules v10 — danger', () => {
  it('halves a near miss for v10 games only', () => {
    assert.equal(missionFailDanger(20, true, { rulesVersion: 10 }), 10);
    assert.equal(missionFailDanger(20, false, { rulesVersion: 10 }), 20);
    assert.equal(missionFailDanger(20, true, { rulesVersion: 9 }), 20);
  });

  it('stops the night rise after a clean day, and only then', async () => {
    let clean = 0;
    let dirty = 0;
    for (let i = 0; i < 12; i++) {
      await playGame(8, 'classic', (g, before) => {
        if (before.public.phase !== 'NIGHT' || g.public.phase === 'DEBRIEF') return;
        const day = before.public.history.days[before.public.day];
        const rise = g.public.dangerMeter - before.public.dangerMeter;
        if (day.cleanDay) {
          assert.equal(rise, 0);
          assert.ok(Object.values<any>(day.squadResults).every((r) => r.outcome === 'CLEAN'));
          clean++;
        } else if (rise > 0) dirty++;
      });
    }
    assert.ok(clean > 0 && dirty > 0, `clean ${clean}, dirty ${dirty}`);
  });

  it('leaves v9 games with a rise every night', async () => {
    for (let i = 0; i < 6; i++) {
      await playGame(5, 'classic', (g) => {
        for (const d of Object.values<any>(g.public.history?.days || {})) {
          if (Number(d.day) > 1) assert.ok(!d.cleanDay);
        }
      }, { rulesVersion: 9 });
    }
  });
});

describe('Rules v10 — secret Fire Pit', () => {
  const names = { a: 'A', b: 'B', c: 'C', t: 'T' };
  const step2 = (livingUids: string[], hiddenUids: string[], votes: Record<string, string | null | undefined>) =>
    resolveFirePitStep2({
      livingUids,
      hiddenUids,
      playerNames: names,
      secretStep1: true,
      voteSubs: Object.fromEntries(
        Object.entries(votes).map(([u, t]) => [u, t === undefined ? {} : { targetUid: t, trustTheRoom: t === null }])
      ),
    });

  it('rewards trusting only when every Traitor is gone', () => {
    const trust = { a: null, b: null, c: 'a' };
    assert.equal(step2(['a', 'b', 'c'], [], trust).winner, 'LOYAL');
    assert.equal(step2(['a', 'b', 't'], ['t'], { a: null, b: null, t: null }).winner, 'HIDDEN');
  });

  it('loses the game for banishing an Ally when they are all gone', () => {
    assert.equal(step2(['a', 'b', 'c'], [], { a: 'c', b: 'c', c: 'a' }).winner, 'HIDDEN');
    assert.equal(step2(['a', 'b', 't'], ['t'], { a: 't', b: 't', t: 'a' }).winner, 'LOYAL');
  });

  it('does not count a blank ballot as trust', () => {
    const r = step2(['a', 'b', 'c'], [], { a: undefined, b: undefined, c: null });
    assert.equal(r.trustCount, 1);
    assert.equal(r.trustedRoom, true, 'more than half of the votes cast');
  });

  it('looks the same to the room whether or not the last Traitor just went', async () => {
    const seen = { caught: 0, missed: 0 };
    for (let i = 0; i < 60 && (seen.caught < 3 || seen.missed < 3); i++) {
      await playGame(9, 'classic', (g, before) => {
        if (before.public.phase !== 'FINALE' || before.public.firePitStep === 2) return;
        const out = g.public.firePitSecretUid;
        if (!out || living(g).length < 3) return;
        assert.equal(g.public.phase, 'FINALE');
        assert.equal(g.public.firePitStep, 2);
        assert.equal(g.public.players[out].revealedFaction ?? null, null);
        assert.equal(g.public.winner ?? null, null);
        // No public text may name a side
        assert.doesNotMatch(JSON.stringify(g.public.players[out]), /HIDDEN|LOYAL/);
        const plan = buildGamePlan(
          { config: g.config, public: g.public, secret: g.secrets.p1, myUid: 'p1' } as any,
          THEMES.mafia.copy.gritty
        );
        assert.doesNotMatch(plan.headline, /still hidden/i);
        const left = living(g).some((p) => g.secrets[p.uid].faction === 'HIDDEN');
        seen[left ? 'missed' : 'caught']++;
      }, { twoStepFinale: true });
    }
    assert.ok(seen.caught > 0 && seen.missed > 0, JSON.stringify(seen));
  });

  it('shows the side at once in games dealt under v9', async () => {
    let shown = 0;
    for (let i = 0; i < 40 && shown < 3; i++) {
      await playGame(9, 'classic', (g, before) => {
        assert.ok(!g.public.firePitSecretUid);
        if (before.public.phase !== 'FINALE' || g.public.phase !== 'FINALE' || g.public.firePitStep !== 2) return;
        for (const p of Object.values<any>(g.public.players)) {
          if (p.status === 'ELIMINATED' && before.public.players[p.uid].status !== 'ELIMINATED') {
            assert.ok(p.revealedFaction);
            shown++;
          }
        }
      }, { rulesVersion: 9, twoStepFinale: true });
    }
    assert.ok(shown > 0);
  });
});

describe('Rules v10 — Final Dossier arrests', () => {
  it('adds the table size’s spare arrests, never past half the room', () => {
    assert.equal(dossierArrestCountV10(2, 8, 3), 4);
    assert.equal(dossierArrestCountV10(2, 14, 3), 5);
    assert.equal(dossierArrestCountV10(3, 5, 0), 3);
  });
});

describe('Rules v10 — twists', () => {
  it('draws one neutral twist for 5-day games and a balanced pair for longer ones', () => {
    for (const theme of ['mafia', 'pirates', 'traitors'] as const) {
      const firstDays = new Set<string>();
      for (let i = 0; i < 60; i++) {
        assert.deepEqual(Object.values(drawTwistPlan(theme, 5)), [DOUBLE_STAKES_EVENT[theme]]);
        const plan = drawTwistPlan(theme, 9);
        const events = Object.values(plan);
        assert.equal(events.length, 2);
        assert.ok(events.includes(RUNOFF_EVENT[theme]));
        assert.ok(events.some((e) => ANONYMOUS_BALLOT_EVENTS.has(e)));
        for (const k of Object.keys(plan)) {
          const d = Number(k.slice(4));
          assert.ok(d >= 2 && d <= 8);
        }
        firstDays.add(Object.keys(plan).sort().join());
      }
      assert.ok(firstDays.size > 5, 'days are random');
    }
  });

  it('sends the top two (and ties for second) to a runoff without a majority', () => {
    assert.equal(runoffCandidates({ a: 3, b: 2 }), null);
    assert.deepEqual(runoffCandidates({ a: 2, b: 2 }), ['a', 'b']);
    assert.deepEqual(runoffCandidates({ a: 3, b: 2, c: 2, d: 1 }), ['a', 'b', 'c']);
    assert.equal(runoffCandidates({}), null);
  });

  it('holds one second ballot, limited to the candidates', async () => {
    let runoffs = 0;
    for (let i = 0; i < 12 && runoffs < 3; i++) {
      await playGame(12, 'cutthroat', (g, before) => {
        if (before.public.phase !== 'EVENING') return;
        if (g.public.phase === 'EVENING') {
          if (!RUNOFF_EVENTS.has(g.public.activeEventId)) return; // rules v11: an ordinary tie
          assert.ok(g.public.eveningRunoffUids.length >= 2);
          assert.ok(!before.public.eveningRunoffUids, 'never a third ballot');
          runoffs++;
        } else if (before.public.eveningRunoffUids) {
          const out = g.public.history.days[before.public.day].eliminatedUid;
          assert.ok(!out || before.public.eveningRunoffUids.includes(out));
          assert.ok(!g.public.eveningRunoffUids);
        }
      }, {
        // Split the first ballot four ways so nobody has a majority
        beforeStep: async (db, g) => {
          if (g.public.phase !== 'EVENING' || g.public.eveningRunoffUids || !RUNOFF_EVENTS.has(g.public.activeEventId)) return;
          const l = living(g).map((p) => p.uid);
          const vote = Object.fromEntries(
            l.map((u, k) => [u, { targetUid: l[k % 4] === u ? l[(k + 1) % 4] : l[k % 4] }])
          );
          await db.ref(`games/g/submissions/day_${g.public.day}/vote`).set(vote);
        },
      });
    }
    assert.ok(runoffs > 0);
  });
});

describe('Rules v10 — predictions', () => {
  const base = () => ({
    config: { rulesVersion: 10 },
    public: {
      phase: 'MIDDAY',
      day: 3,
      players: {
        out: { uid: 'out', displayName: 'Out', status: 'ELIMINATED' },
        a: { uid: 'a', displayName: 'A', status: 'ACTIVE' },
      } as any,
    } as any,
    secrets: { out: {}, a: {} } as any,
  });

  it('is only for players who are out, in v10 games, before the result', () => {
    const g = base();
    assert.ok('updates' in predictionUpdates(g, 'out', { missions: 'CLEAN', vote: 'a' }));
    assert.ok('error' in predictionUpdates(g, 'a', { missions: 'CLEAN' }));
    assert.ok('error' in predictionUpdates(g, 'out', { vote: 'out' }));
    assert.ok('error' in predictionUpdates(g, 'out', { vote: 'x/y' }));
    g.public.phase = 'EVENING';
    assert.ok('error' in predictionUpdates(g, 'out', { missions: 'CLEAN' }));
    assert.ok('updates' in predictionUpdates(g, 'out', { vote: NOBODY }));
    g.public.eveningRunoffUids = ['a', 'b'];
    assert.ok('error' in predictionUpdates(g, 'out', { vote: NOBODY }));
    assert.ok('error' in predictionUpdates({ ...base(), config: { rulesVersion: 9 } }, 'out', { missions: 'CLEAN' }));
  });

  it('scores calls and keeps the standings where only players who are out can read them', () => {
    const g = base();
    g.secrets.out = { predictions: { day_3: { missions: 'DIRTY', vote: NOBODY } }, predictionScore: { points: 1, right: 1, calls: 1 } };
    const missions = scorePredictions(g, 'missions', 'CLEAN');
    assert.deepEqual(missions['secrets/out/predictionScore'], { points: 1, right: 1, calls: 2 });
    const vote = scorePredictions(g, 'vote', null);
    assert.deepEqual(vote['secrets/out/predictionScore'], { points: 3, right: 2, calls: 2 });
    for (const k of Object.keys({ ...missions, ...vote })) assert.match(k, /^(secrets\/out|eliminatedChat)\//);
  });

  it('scores a real game from start to finish', async () => {
    let calls = 0;
    await playGame(12, 'classic', (g) => {
      calls = Math.max(calls, ...Object.values<any>(g.secrets || {}).map((s) => Number(s.predictionScore?.calls || 0)));
    }, {
      beforeStep: async (db, g) => {
        for (const uid of Object.keys(g.secrets || {})) {
          const r = predictionUpdates(g, uid, g.public.phase === 'MIDDAY' ? { missions: 'DIRTY', vote: NOBODY } : {});
          if ('updates' in r) await db.ref('games/g').update(r.updates);
        }
      },
    });
    assert.ok(calls >= 2, `calls ${calls}`);
  });
});

describe('Rules v10 — size table', () => {
  it('starts 4 and 7 player games with a Bullet', () => {
    assert.equal(computeServerScaling(4).startingBullets, 1);
    assert.equal(computeServerScaling(7).startingBullets, 1);
  });
});

describe('Rules v10 — silencing (4–11 players)', () => {
  const shoot = (
    target: string,
    opts: { hit?: string[]; piercing?: number; bullets?: number; shield?: boolean; silencing?: boolean } = {}
  ) =>
    resolveBulletShots({
      day: 2,
      bullets: opts.bullets ?? 1,
      piercingBullets: opts.piercing ?? 0,
      maxShots: 1,
      shortlistUids: ['a', 't'],
      livingUids: ['a', 'b', 'c', 'd', 't'],
      hiddenUids: ['t'],
      shotVotes: [{ targetUid: target, fireBullet: true }],
      isShielded: () => Boolean(opts.shield),
      silencing: opts.silencing ?? true,
      wasHit: (u) => (opts.hit ?? []).includes(u),
    });
  const result = (...a: Parameters<typeof shoot>) => shoot(...a).outcomes[0]?.result ?? null;

  it('silences on the first hit and takes out on the second, or at once when piercing', () => {
    assert.equal(result('a'), 'silenced');
    assert.equal(result('a', { hit: ['a'] }), 'eliminated');
    assert.equal(result('a', { piercing: 1 }), 'eliminated');
    assert.equal(result('a', { shield: true }), 'blocked');
    assert.equal(result('a', { silencing: false }), 'eliminated');
  });

  it('lets Traitors silence one of their own, once, and only with a normal Bullet', () => {
    const bluff = shoot('t', { piercing: 1 });
    assert.equal(bluff.outcomes[0].result, 'silenced');
    assert.deepEqual([bluff.bulletsLeft, bluff.piercingLeft], [0, 1]);
    assert.equal(result('t', { hit: ['t'] }), null);
    assert.equal(result('t', { bullets: 0, piercing: 1 }), null);
    assert.equal(result('t', { silencing: false }), null);
  });

  it('does not wait for a silenced player in the evening, but does in the finale', () => {
    const players = { a: { status: 'ACTIVE', silenced: true }, b: { status: 'ACTIVE' } };
    assert.deepEqual(expectedActors('EVENING', players).map(([u]) => u), ['b']);
    assert.equal(expectedActors('FINALE', players).length, 2);
    const shown = checkInStatus({ phase: 'EVENING', players } as any);
    assert.equal(shown.kind === 'day' && shown.expected, 1);
  });

  it('takes away exactly one evening vote in real 5-player games, with no missed-vote strike', async () => {
    let silencedEvenings = 0;
    for (let i = 0; i < 25; i++) {
      await playGame(5, 'classic', (g, before) => {
        // A tie opens a revote (rules v11): only look at settled votes
        if (before.public.phase !== 'EVENING' || g.public.phase === 'EVENING') return;
        const day = before.public.day;
        const voters = (g.public.history.days[day].voteRevealOrder || []).map((v: any) => v.voterUid);
        for (const p of living(before)) {
          const silenced = p.hitDay === day - 1;
          assert.equal(Boolean(p.silenced), silenced);
          assert.equal(voters.includes(p.uid), !silenced);
          if (silenced) {
            silencedEvenings++;
            assert.equal(g.public.players[p.uid].afkMisses, p.afkMisses);
          }
        }
      }, {
        // A silenced player's stray ballot must be ignored
        beforeStep: async (db, g) => {
          if (g.public.phase !== 'EVENING') return;
          for (const p of living(g).filter((x) => x.silenced)) {
            const t = living(g).find((x) => x.uid !== p.uid)!;
            await db.ref(`games/g/submissions/day_${g.public.day}/vote/${p.uid}`).set({ targetUid: t.uid });
          }
        },
      });
    }
    assert.ok(silencedEvenings > 3, `${silencedEvenings}`);
  });
});

describe('Rules v10 — daily reads', () => {
  const game = () => ({
    config: { rulesVersion: 10 },
    public: {
      phase: 'MIDDAY',
      day: 2,
      players: Object.fromEntries(
        ['a', 'b', 'c', 'x'].map((u) => [u, { uid: u, status: u === 'x' ? 'ELIMINATED' : 'ACTIVE' }])
      ) as any,
    } as any,
    secrets: {} as any,
  });

  it('needs two different living players, before the vote opens', () => {
    const g = game();
    assert.ok('updates' in readUpdates(g, 'a', { trust: 'b', suspect: 'c' }));
    for (const bad of [{ trust: 'b', suspect: 'b' }, { trust: 'a', suspect: 'b' }, { trust: 'b', suspect: 'x' }, { trust: 'b' }])
      assert.ok('error' in readUpdates(g, 'a', bad));
    assert.ok('error' in readUpdates(g, 'x', { trust: 'a', suspect: 'b' }));
    g.public.phase = 'EVENING';
    assert.ok('error' in readUpdates(g, 'a', { trust: 'b', suspect: 'c' }));
  });

  it('stays private until the vote opens, then everyone’s appear together', async () => {
    assert.deepEqual(publishReads(game()), {});
    let shown = 0;
    for (let i = 0; i < 6; i++) await playGame(5, 'classic', (g, before) => {
      const reads = g.public.history?.days?.[g.public.day]?.reads;
      if (g.public.phase === 'MIDDAY') assert.ok(!reads);
      if (before.public.phase === 'MIDDAY' && g.public.phase === 'EVENING') {
        // Nobody picks on Day 1 in games dealt with a lighter start
        if (g.public.day === 1) return assert.ok(!reads);
        assert.equal(Object.keys(reads).length, living(before).length);
        shown++;
      }
    });
    assert.ok(shown > 0);
  });
});
