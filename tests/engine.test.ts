// Tests for the authoritative server engine (server/src/engine.ts), run against an in-memory
// RTDB fake. The engine imports firebase-admin, so the server's dependencies must be
// installed first: `npm --prefix server install`.
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeRtdb } from './helpers/fakeRtdb.ts';

let engine: typeof import('../server/src/engine.ts');
let scaling: typeof import('../server/src/scaling.ts');
try {
  engine = await import('../server/src/engine.ts');
  scaling = await import('../server/src/scaling.ts');
} catch (err) {
  throw new Error(
    `Could not load server/src/engine.ts (${(err as Error).message}). ` +
      'Install the server dependencies first: npm --prefix server install'
  );
}

const GAME_ID = 'game_test_0001';
const UIDS = ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8'];
const HIDDEN = new Set(['u1', 'u2']);

type Status = 'ACTIVE' | 'COMPROMISED' | 'ELIMINATED' | 'AFK_REMOVED';

function makeGame(opts: {
  phase: string;
  day: number;
  statuses?: Partial<Record<string, Status>>;
  submissions?: Record<string, any>;
  extra?: (game: any) => void;
}): any {
  const players: Record<string, any> = {};
  const secrets: Record<string, any> = {};
  UIDS.forEach((uid, i) => {
    players[uid] = {
      uid,
      displayName: `Player ${i + 1}`,
      status: opts.statuses?.[uid] ?? 'ACTIVE',
      dirtyCash: 100,
      hasSubmittedPhase: false,
    };
    secrets[uid] = {
      faction: HIDDEN.has(uid) ? 'HIDDEN' : 'LOYAL',
      roleId: HIDDEN.has(uid) ? 'undercover' : 'soldier',
      powerUsed: false,
      powerResults: [],
      isRecruited: false,
    };
  });
  const game: any = {
    config: {
      theme: 'mafia',
      // casual: no specialists / wildcards / auctions, so outcomes are deterministic
      preset: 'casual',
      scaling: {
        hiddenCount: 2,
        targetDays: 5,
        dailySquads: 1,
        sabotageDelta: 20,
        sabotageCapPerDay: 2,
        day1Mercy: false,
        nightMode: 'STANDARD',
        passiveNightDanger: 5,
        eliminatedCollectiveVoteWeight: 1,
      },
      schedule: { timezone: 'UTC' },
    },
    public: {
      gameId: GAME_ID,
      phase: opts.phase,
      day: opts.day,
      phaseEndsAt: Date.now() - 1000,
      dangerMeter: 20,
      players,
      currentSquads: [],
      history: { days: { [String(opts.day)]: { day: opts.day } } },
    },
    secrets,
    serverMeta: {},
    submissions: opts.submissions ?? {},
  };
  opts.extra?.(game);
  return game;
}

let db: FakeRtdb;

async function seed(game: any): Promise<void> {
  await db.ref(`games/${GAME_ID}`).set(game);
}

async function readGame(): Promise<any> {
  return (await db.ref(`games/${GAME_ID}`).get()).val();
}

beforeEach(() => {
  db = new FakeRtdb();
  engine.setEngineDatabase(() => db as any);
});

afterEach(() => {
  engine.setEngineDatabase(null);
});

describe('Server engine: phase locking & idempotency', () => {
  it('resolves a night exactly once when several advances race', async () => {
    await seed(
      makeGame({
        phase: 'NIGHT',
        day: 2,
        submissions: {
          day_2: { night: { u1: { targetUid: 'u3' }, u2: { targetUid: 'u3' } } },
        },
      })
    );

    // Scheduler tick, a second overlapping tick and an organiser click, all at once
    const results = await Promise.all([
      engine.advanceGamePhaseServer(GAME_ID),
      engine.advanceGamePhaseServer(GAME_ID),
      engine.advanceGamePhaseServer(GAME_ID, { force: true }),
    ]);

    assert.equal(results.filter((r) => r.advanced).length, 1, JSON.stringify(results));
    const game = await readGame();
    assert.equal(game.public.phase, 'MORNING');
    assert.equal(game.public.day, 3, 'day must advance exactly once');
    assert.equal(game.public.players.u3.status, 'ELIMINATED');
    const eliminated = Object.values<any>(game.public.players).filter(
      (p) => p.status === 'ELIMINATED'
    );
    assert.equal(eliminated.length, 1, 'only one night kill');
    assert.equal(game.public.dangerMeter, 25, 'passive night danger applied once');
    assert.equal(game.serverMeta?.phaseLock ?? null, null, 'lease released afterwards');
  });

  it('ignores a repeated advance for a phase that has already moved on', async () => {
    await seed(makeGame({ phase: 'MORNING', day: 2 }));

    const first = await engine.advanceGamePhaseServer(GAME_ID, {
      force: true,
      expectedPhase: 'MORNING',
      expectedDay: 2,
    });
    const second = await engine.advanceGamePhaseServer(GAME_ID, {
      force: true,
      expectedPhase: 'MORNING',
      expectedDay: 2,
    });

    assert.deepEqual(first, { advanced: true });
    assert.deepEqual(second, { advanced: false, reason: 'stale' });
    assert.equal((await readGame()).public.phase, 'MIDDAY');
  });

  it('backs off while another server holds a fresh lease, but takes over a stale one', async () => {
    await seed(
      makeGame({
        phase: 'MORNING',
        day: 2,
        extra: (g) => {
          g.serverMeta.phaseLock = { token: 'other', at: Date.now() };
        },
      })
    );
    assert.deepEqual(await engine.advanceGamePhaseServer(GAME_ID), {
      advanced: false,
      reason: 'busy',
    });
    assert.equal((await readGame()).public.phase, 'MORNING');

    await db
      .ref(`games/${GAME_ID}/serverMeta/phaseLock`)
      .set({ token: 'crashed', at: Date.now() - 10 * 60_000 });
    assert.deepEqual(await engine.advanceGamePhaseServer(GAME_ID), { advanced: true });
    const game = await readGame();
    assert.equal(game.public.phase, 'MIDDAY');
    assert.equal(game.serverMeta?.phaseLock ?? null, null);
  });

  it('leaves paused games alone unless the organiser forces the advance', async () => {
    await seed(makeGame({ phase: 'MORNING', day: 2, extra: (g) => (g.public.paused = true) }));

    assert.deepEqual(await engine.advanceGamePhaseServer(GAME_ID), {
      advanced: false,
      reason: 'paused',
    });
    assert.equal((await readGame()).public.phase, 'MORNING');

    assert.deepEqual(await engine.advanceGamePhaseServer(GAME_ID, { force: true }), {
      advanced: true,
    });
    assert.equal((await readGame()).public.phase, 'MIDDAY');
  });

  it('serialises rewind against advance', async () => {
    await seed(makeGame({ phase: 'EVENING', day: 2 }));
    const [adv, rew] = await Promise.allSettled([
      engine.advanceGamePhaseServer(GAME_ID, { force: true }),
      engine.rewindGamePhaseServer(GAME_ID),
    ]);
    // Exactly one of the two may run; the other must back off instead of interleaving
    const advanced = adv.status === 'fulfilled' && adv.value.advanced;
    const rewound = rew.status === 'fulfilled';
    assert.ok(advanced !== rewound, `advance=${advanced} rewind=${rewound}`);
    const phase = (await readGame()).public.phase;
    assert.equal(phase, advanced ? 'REVEAL' : 'MIDDAY');
  });
});

describe('Server engine: finale ballots', () => {
  // Day 5 of 5. Everyone voted for u5 at the day-5 evening vote. Hidden kill u3 overnight.
  const eveningVotes = {
    u2: { targetUid: 'u5', changesCount: 1 },
    u4: { targetUid: 'u5', changesCount: 1 },
    u5: { targetUid: 'u4', changesCount: 1 },
    u6: { targetUid: 'u5', changesCount: 1 },
    u7: { targetUid: 'u5', changesCount: 1 },
    u8: { targetUid: 'u5', changesCount: 1 },
  };

  it('starts the finale with an empty ballot box and archives the evening ballots', async () => {
    await seed(
      makeGame({
        phase: 'NIGHT',
        day: 5,
        submissions: {
          day_5: {
            vote: eveningVotes,
            night: { u1: { targetUid: 'u3' }, u2: { targetUid: 'u3' } },
          },
        },
      })
    );

    await engine.advanceGamePhaseServer(GAME_ID);
    const game = await readGame();
    assert.equal(game.public.phase, 'FINALE');
    assert.equal(game.public.day, 5);
    assert.equal(game.submissions.day_5.vote ?? null, null, 'no stale ballots at the finale');
    assert.deepEqual(game.submissions.day_5.eveningVote, eveningVotes);
  });

  it('counts only ballots cast during the finale', async () => {
    await seed(
      makeGame({
        phase: 'NIGHT',
        day: 5,
        submissions: {
          day_5: {
            vote: eveningVotes,
            night: { u1: { targetUid: 'u3' }, u2: { targetUid: 'u3' } },
          },
        },
      })
    );
    await engine.advanceGamePhaseServer(GAME_ID); // NIGHT -> FINALE

    // Only two players vote at the finale, both for Hidden u1. Had the stale evening
    // ballots been counted, u5 would have been eliminated instead.
    // Clients write their own ballot path, exactly like gameService does
    await db.ref(`games/${GAME_ID}/submissions/day_5/vote/u4`).set({ targetUid: 'u1', changesCount: 1 });
    await db.ref(`games/${GAME_ID}/submissions/day_5/vote/u6`).set({ targetUid: 'u1', changesCount: 1 });
    await engine.advanceGamePhaseServer(GAME_ID); // resolve FINALE

    const game = await readGame();
    assert.equal(game.public.history.days['5'].eliminatedUid, 'u1');
    assert.equal(game.public.players.u1.status, 'ELIMINATED');
    assert.equal(game.public.players.u5.status, 'ACTIVE');
    // u2 (Hidden) is still alive, so the Hidden side wins the final tribunal
    assert.equal(game.public.phase, 'DEBRIEF');
    assert.equal(game.public.winner, 'HIDDEN');

    // Awards still see the archived evening ballots (Loyal players voting for Loyal u5)
    const friendly = game.debrief.awards.find((a: any) => a.id === 'friendly');
    assert.notEqual(friendly.winnerName, 'None');
  });
});

describe('Server engine: eliminated players’ collective ballot', () => {
  const dayVotes = {
    // u4 and u5 tie on 2 votes each
    u1: { targetUid: 'u4' },
    u2: { targetUid: 'u4' },
    u4: { targetUid: 'u5' },
    u5: { targetUid: 'u6' },
    u6: { targetUid: 'u5' },
  };
  const statuses: Partial<Record<string, Status>> = {
    u3: 'ELIMINATED',
    u7: 'ELIMINATED',
    u8: 'ELIMINATED',
  };

  it('adds a valid ghost ballot to today’s tally and then clears all ghost ballots', async () => {
    await seed(
      makeGame({
        phase: 'EVENING',
        day: 2,
        statuses,
        submissions: { day_2: { vote: dayVotes } },
        extra: (g) => {
          g.eliminatedChat = { collectiveBallots: { u8: 'u5' } };
        },
      })
    );
    await engine.advanceGamePhaseServer(GAME_ID);

    const game = await readGame();
    assert.equal(game.public.history.days['2'].eliminatedUid, 'u5', 'ghost ballot broke the tie');
    assert.equal(game.eliminatedChat?.collectiveBallots ?? null, null, 'ballots reset for tomorrow');
  });

  it('ignores ghost ballots from living players and ballots for players already out', async () => {
    await seed(
      makeGame({
        phase: 'EVENING',
        day: 2,
        statuses,
        submissions: { day_2: { vote: dayVotes } },
        extra: (g) => {
          g.eliminatedChat = {
            collectiveBallots: {
              u4: 'u5', // u4 is alive: not a ghost
              u7: 'u3', // u3 is already eliminated
            },
          };
        },
      })
    );
    await engine.advanceGamePhaseServer(GAME_ID);

    const game = await readGame();
    assert.equal(game.public.history.days['2'].eliminatedUid ?? null, null, 'tie stands');
    assert.equal(game.public.dangerMeter, 30, 'no-majority danger penalty applied');
    assert.equal(game.eliminatedChat?.collectiveBallots ?? null, null);
  });

  it('does not carry a ghost ballot into the next day', async () => {
    await seed(
      makeGame({
        phase: 'EVENING',
        day: 2,
        statuses,
        submissions: { day_2: { vote: dayVotes } },
        extra: (g) => {
          g.eliminatedChat = { collectiveBallots: { u8: 'u5' } };
        },
      })
    );
    await engine.advanceGamePhaseServer(GAME_ID); // EVENING day 2 -> REVEAL (u5 out)

    // Jump to the next evening with a fresh tie between u4 and u6 and no new ghost ballots
    await db.ref(`games/${GAME_ID}`).update({
      'public/phase': 'EVENING',
      'public/day': 3,
      'submissions/day_3/vote': {
        u1: { targetUid: 'u4' },
        u2: { targetUid: 'u6' },
        u4: { targetUid: 'u6' },
        u6: { targetUid: 'u4' },
      },
    });
    await engine.advanceGamePhaseServer(GAME_ID);

    assert.equal((await readGame()).public.history.days['3'].eliminatedUid ?? null, null);
  });
});

describe('Server engine: game start', () => {
  it('deals roles in the lobby and builds Day 1 squads covering every player', async () => {
    const lobby = makeGame({ phase: 'LOBBY', day: 0 });
    delete lobby.secrets;
    lobby.config.scaling = undefined;
    await seed(lobby);

    await engine.advanceGamePhaseServer(GAME_ID); // LOBBY -> DAY_0
    let game = await readGame();
    assert.equal(game.public.phase, 'DAY_0');
    const expectedHidden = scaling.computeServerScaling(UIDS.length).hiddenCount;
    const hidden = Object.values<any>(game.secrets).filter((s) => s.faction === 'HIDDEN');
    assert.equal(hidden.length, expectedHidden);

    await engine.advanceGamePhaseServer(GAME_ID); // DAY_0 -> MORNING (Day 1)
    game = await readGame();
    assert.equal(game.public.phase, 'MORNING');
    assert.equal(game.public.day, 1);
    const assigned = game.public.currentSquads.flatMap((s: any) => s.memberUids).sort();
    assert.deepEqual(assigned, [...UIDS].sort());
  });
});
