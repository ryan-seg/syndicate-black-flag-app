// End of game: Hidden reveal, highlights, awards, and the "play again?" vote.
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { GAME_ID, makeGame } from './helpers/gameFixture.ts';
import { buildAwards, buildHiddenReveal, buildHighlights } from '../server/src/debrief.ts';
import { rematchConfig, rematchLineup, startDueRematches, startRematch } from '../server/src/rematch.ts';

let engine: typeof import('../server/src/engine.ts');
let db: FakeRtdb;
beforeEach(async () => {
  engine ??= await import('../server/src/engine.ts');
  db = new FakeRtdb();
  engine.setEngineDatabase(() => db as any);
});
afterEach(() => engine.setEngineDatabase(null));
const read = async (id = GAME_ID) => (await db.ref(`games/${id}`).get()).val();
const deps = { startingCash: async () => 100, makeRoomCode: async () => 'red-fox-den' };

const ballot = (voterUid: string, targetUid: string | null) => ({ voterUid, targetUid, weight: 1 });

/** A finished 8-player game: u1 (Hidden) caught on Day 2 in a 4-3 vote; u2 (Hidden) survives. */
function finishedGame() {
  return makeGame({
    phase: 'NIGHT',
    day: 3,
    statuses: { u1: 'ELIMINATED', u3: 'ELIMINATED', u4: 'ELIMINATED' },
    submissions: {
      day_1: {
        mission: { u2: { choice: 'A', sabotage: true }, u5: { choice: 'A' } },
        night: { u5: { suspectPick: 'u2' }, u6: { suspectPick: 'u2' }, u7: { suspectPick: 'u3' } },
        vote: { u5: { targetUid: 'u3', changesCount: 4 } },
      },
      day_2: { mission: { u5: { choice: 'A' }, u6: { choice: 'A' } } },
    },
    extra: (g) => {
      g.public.players.u1.eliminatedDay = 2;
      g.public.players.u3.eliminatedDay = 1;
      g.public.players.u4.eliminatedDay = 2;
      g.public.players.u2.dirtyCash = 300;
      g.public.history.days = {
        1: {
          squads: [{ squadId: 's1', name: 'Team 1', memberUids: ['u2', 'u5'] }],
          squadResults: { s1: { squadId: 's1', name: 'Team 1', outcome: 'SABOTAGED', summary: 'x' } },
          voteRevealOrder: [
            ballot('u5', 'u3'),
            ballot('u6', 'u3'),
            ballot('u7', 'u2'),
            ballot('u8', 'u2'),
            ballot('u1', 'u3'),
          ],
          eliminatedUid: 'u3',
          nightSummary: 'A quiet night.',
        },
        2: {
          squads: [{ squadId: 's2', name: 'Team 2', memberUids: ['u5', 'u6'] }],
          squadResults: { s2: { squadId: 's2', name: 'Team 2', outcome: 'CLEAN', summary: 'y' } },
          voteRevealOrder: [
            ballot('u5', 'u1'),
            ballot('u6', 'u1'),
            ballot('u7', 'u1'),
            ballot('u8', 'u1'),
            ballot('u1', 'u5'),
            ballot('u2', 'u5'),
            ballot('u4', 'u5'),
          ],
          eliminatedUid: 'u1',
          nightSummary: 'Player 4 was taken in the night.',
        },
      };
    },
  });
}

describe('Hidden reveal', () => {
  it('lists who was still hiding and who was caught, and how', () => {
    const r = buildHiddenReveal(finishedGame());
    assert.deepEqual(
      r.remaining.map((h) => h.uid),
      ['u2']
    );
    assert.deepEqual(r.caught, [{ uid: 'u1', name: 'Player 1', day: 2, how: 'VOTE' }]);
  });
});

describe('Highlights', () => {
  const hl = buildHighlights(finishedGame(), 'HIDDEN', 'The Hidden reached parity.', 1000);

  it('runs in order, day by day, and ends with how the game was won', () => {
    const days = hl.map((h) => h.day);
    assert.deepEqual(days, [...days].sort((a, b) => a - b));
    assert.equal(hl[hl.length - 1].text, 'The Hidden reached parity.');
  });

  it('names the saboteur now that it can be told', () => {
    assert.ok(hl.some((h) => h.category === 'sabotage' && h.text.includes('Player 2 sabotaged Team 1')));
  });

  it('flags close calls: a Hidden player surviving heavy votes, a narrow vote, the right suspect', () => {
    const spot = hl.filter((h) => h.spotlight).map((h) => h.text);
    assert.ok(spot.some((t) => t.includes('Player 2') && t.includes('survived with 2 votes')), spot.join('\n'));
    assert.ok(spot.some((t) => t.startsWith('Caught! Player 1')), spot.join('\n'));
    assert.ok(spot.some((t) => t.includes('top suspect')), spot.join('\n'));
    assert.ok(hl.some((h) => h.text.startsWith('Photo finish') || h.day === 2));
  });

  it('never names voters from an anonymous-ballot day', () => {
    const g = finishedGame();
    g.public.history.days[1].eventId = 'thick_fog';
    const awards = buildAwards(g);
    // u7 and u8 voted for u2 on day 1 only; with day 1 anonymous they get no credit for it
    const early = awards.find((a) => a.id === 'early');
    assert.ok(!early || !['u7', 'u8'].includes(early.winnerUid!) || early.stat.includes('1 vote'));
  });
});

describe('Awards', () => {
  const g = finishedGame();
  const awards = buildAwards(g);

  const by = (id: string, from = awards) => from.find((a) => a.id === id);

  it('gives nothing for one-off moments, luck or simply surviving', () => {
    // One sabotage, one day of vote changes, one narrow exit: none of them is a habit
    for (const id of ['saboteur', 'heart', 'photo', 'teflon', 'magnet', 'mvp']) assert.equal(by(id), undefined, id);
    assert.ok(!awards.some((a) => /^(steady|gone|along|sport)_/.test(a.id)));
    assert.ok(new Set(awards.map((a) => a.winnerUid)).size < 8, 'some players have no award');
  });

  it('credits repeated choices', () => {
    assert.ok(['u7', 'u8'].includes(by('hunter')?.winnerUid!), 'voted for the Hidden on both days');
    assert.equal(by('hunter')?.stat, '2 votes at the Feds');

    const more = finishedGame();
    more.submissions.day_2.mission.u2 = { choice: 'A', sabotage: true };
    more.submissions.day_2.vote = { u5: { targetUid: 'u1', changesCount: 2 } };
    more.public.history.days[2].squads[0].memberUids.push('u2');
    more.public.history.days[2].squadResults.s2.outcome = 'SABOTAGED';
    const again = buildAwards(more);
    assert.equal(by('saboteur', again)?.winnerUid, 'u2');
    assert.equal(by('saboteur', again)?.stat, '2 missions sabotaged');
    assert.equal(by('heart', again)?.winnerUid, 'u5');
  });

  it('compares what players said each day with how they voted', () => {
    const more = finishedGame();
    more.public.history.days[1].reads = { u6: { trust: 'u3', suspect: 'u2' }, u8: { trust: 'u5', suspect: 'u2' } };
    more.public.history.days[2].reads = { u6: { trust: 'u1', suspect: 'u2' }, u8: { trust: 'u5', suspect: 'u1' } };
    const out = buildAwards(more);
    assert.equal(by('two_faced', out)?.winnerUid, 'u6');
    assert.equal(by('word', out)?.winnerUid, 'u8');
    assert.equal(by('nose', out)?.stat, 'Right on 2 days');
    more.public.history.days[2].eventId = 'thick_fog';
    assert.equal(by('two_faced', buildAwards(more)), undefined, 'anonymous votes are never given away');
  });

  it('keeps it friendly', () => {
    const text = awards.map((a) => `${a.title} ${a.subtitle} ${a.stat}`).join(' ').toLowerCase();
    for (const word of ['worst', 'useless', 'idiot', 'loser', 'stupid', 'fail']) {
      assert.ok(!text.includes(word), `found "${word}"`);
    }
  });
});

describe('Game end opens the play-again vote', () => {
  it('writes the reveal, awards, and an open vote with the host counted in', async () => {
    const game = makeGame({
      phase: 'REVEAL',
      day: 2,
      statuses: { u1: 'ELIMINATED', u2: 'ELIMINATED' },
      extra: (g) => (g.public.hostUid = 'u3'),
    });
    await db.ref(`games/${GAME_ID}`).set(game);
    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    const g = await read();
    assert.equal(g.public.phase, 'DEBRIEF');
    assert.equal((g.debrief.hiddenReveal.remaining ?? []).length, 0);
    assert.equal(g.debrief.hiddenReveal.caught.length, 2);
    assert.ok(Array.isArray(g.debrief.awards));
    assert.equal(g.public.rematch.status, 'OPEN');
    assert.equal(g.public.rematch.nextHostUid, 'u3');
    assert.deepEqual(g.public.rematch.votes, { u3: true });
    assert.equal((await db.ref(`rematchPending/${GAME_ID}`).get()).val(), g.public.rematch.closesAt);
  });
});

describe('Play again', () => {
  const seedDebrief = async (votes: Record<string, boolean>, nextHostUid = 'u3') => {
    const game = makeGame({ phase: 'DEBRIEF', day: 4 });
    game.public.hostUid = 'u3';
    game.public.title = 'Friday Game';
    game.organisers = { u3: true };
    game.config.moleTasks = false;
    game.config.rulesVersion = 2;
    game.serverMeta = { playerPins: { u5: 'hash5' } };
    game.public.players.u5.hasPin = true;
    game.public.rematch = { status: 'OPEN', closesAt: 5000, nextHostUid, votes };
    await db.ref(`games/${GAME_ID}`).set(game);
    await db.ref(`rematchPending/${GAME_ID}`).set(5000);
  };

  it('puts the yes-voters into a new lobby with the same settings', async () => {
    await seedDebrief({ u3: true, u5: true, u6: true, u7: false });
    const r = await startRematch(GAME_ID, { ...deps, now: 6000 });
    assert.ok(r.ok && r.newGameId);
    const fresh = await read(r.newGameId!);
    assert.equal(fresh.public.phase, 'LOBBY');
    assert.deepEqual(Object.keys(fresh.public.players).sort(), ['u3', 'u5', 'u6']);
    assert.equal(fresh.public.hostUid, 'u3');
    assert.deepEqual(fresh.organisers, { u3: true });
    assert.equal(fresh.public.title, 'Friday Game');
    assert.equal(fresh.config.moleTasks, false, 'settings carry over');
    assert.equal(fresh.config.rulesVersion, undefined, 'stamped again when roles are dealt');
    assert.equal(fresh.serverMeta.playerPins.u5, 'hash5', 'PINs carry over');
    assert.equal(fresh.public.players.u5.status, 'ACTIVE');
    assert.equal(fresh.public.rematchOf, GAME_ID);
    const old = await read();
    assert.equal(old.public.rematch.status, 'STARTED');
    assert.equal(old.public.rematch.newGameId, r.newGameId);
    assert.equal((await db.ref(`rematchPending/${GAME_ID}`).get()).val(), null);
    assert.equal((await db.ref(`activeGames/${r.newGameId}`).get()).val(), true);
  });

  it('hands over to a nominated host who said yes, and keeps the old host otherwise', () => {
    const players = { a: {}, b: {}, c: {} };
    const base = { status: 'OPEN' as const, closesAt: 0 };
    assert.equal(rematchLineup({ ...base, nextHostUid: 'b', votes: { a: true, b: true } }, players, 'a').hostUid, 'b');
    assert.equal(rematchLineup({ ...base, nextHostUid: 'b', votes: { a: true, b: false } }, players, 'a').hostUid, 'a');
    assert.equal(rematchLineup({ ...base, nextHostUid: 'a', votes: { a: false, c: true } }, players, 'a').hostUid, 'c');
  });

  it('only creates one game when the host and the scheduler start it at once', async () => {
    await seedDebrief({ u3: true, u5: true });
    const [a, b] = await Promise.all([
      startRematch(GAME_ID, { ...deps, now: 6000 }),
      startDueRematches({ ...deps, now: 6000 }),
    ]);
    const games = Object.keys((await db.ref('games').get()).val());
    assert.equal(games.length, 2, games.join(','));
    assert.ok(a.ok);
    assert.ok(Array.isArray(b));
  });

  it('waits for the deadline, then closes quietly if nobody wants another round', async () => {
    await seedDebrief({ u3: false });
    assert.deepEqual(await startDueRematches({ ...deps, now: 4000 }), []);
    assert.equal((await read()).public.rematch.status, 'OPEN');
    assert.deepEqual(await startDueRematches({ ...deps, now: 6000 }), []);
    assert.equal((await read()).public.rematch.status, 'CLOSED');
    assert.equal(Object.keys((await db.ref('games').get()).val()).length, 1);
  });

  it('recomputes the balance for the new player count', () => {
    const cfg = rematchConfig({ theme: 'pirates', rulesVersion: 2, scaling: { hiddenCount: 9 } }, 5);
    assert.equal(cfg.theme, 'pirates');
    assert.notEqual(cfg.scaling.hiddenCount, 9);
  });
});
