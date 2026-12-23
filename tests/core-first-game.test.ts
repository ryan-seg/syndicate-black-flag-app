// 3-Phase Fast Day, Real Mission Stakes (answers decide pass/fail + Night Shield draw), and unified 5-player squads.
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { GAME_ID, makeGame } from './helpers/gameFixture.ts';

let engine: typeof import('../server/src/engine.ts');
let db: FakeRtdb;

beforeEach(async () => {
  engine ??= await import('../server/src/engine.ts');
  db = new FakeRtdb();
  engine.setEngineDatabase(() => db as any);
});
afterEach(() => engine.setEngineDatabase(null));

describe('3-Phase Fast Day & Real Mission Stakes', () => {
  it('skips passive MORNING and 30m REVEAL when threePhaseDay is enabled (DAY_0 -> MIDDAY -> EVENING -> NIGHT -> MIDDAY)', async () => {
    const g = makeGame({ phase: 'DAY_0', day: 0, playerCount: 5 });
    g.config.threePhaseDay = true;
    g.config.missionStakes = true;
    g.config.signatureMechanicEnabled = false;
    await db.ref(`games/${GAME_ID}`).set(g);

    // DAY_0 -> Day 1 MIDDAY directly (no passive MORNING)
    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    let cur = (await db.ref(`games/${GAME_ID}`).get()).val();
    assert.equal(cur.public.phase, 'MIDDAY');
    assert.equal(cur.public.day, 1);

    // Rules v11: Day 1 is Split Clues, for the whole group
    assert.equal(cur.public.currentSquads.length, 1);
    assert.equal(cur.public.currentSquads[0].missionId, 'split_clues');
    assert.equal(cur.public.currentSquads[0].memberUids.length, 5);
    assert.equal(engine.resultsAtDawn(cur.config, 5), false);

    // MIDDAY -> EVENING
    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    cur = (await db.ref(`games/${GAME_ID}`).get()).val();
    assert.equal(cur.public.phase, 'EVENING');

    // EVENING -> NIGHT directly (skips 30m REVEAL, preserves voteRevealOrder & reason for instant Watch Reveal)
    // Day 1 banishment is live, so vote out a Loyal player (roles were dealt at random) and the
    // game carries on into the night
    const loyal = ['u1', 'u2', 'u3', 'u4', 'u5'].filter((u) => cur.secrets[u]?.faction !== 'HIDDEN');
    const target = loyal[0];
    const votes: Record<string, { targetUid: string }> = {};
    for (const u of ['u1', 'u2', 'u3', 'u4', 'u5']) votes[u] = { targetUid: u === target ? loyal[1] : target };
    await db.ref(`games/${GAME_ID}/submissions/day_1/vote`).set(votes);
    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    cur = (await db.ref(`games/${GAME_ID}`).get()).val();
    assert.equal(cur.public.phase, 'NIGHT');
    assert.ok(Array.isArray(cur.public.history.days['1'].voteRevealOrder));
    assert.equal(cur.public.history.days['1'].voteRevealOrder.length, 5);
    assert.ok(cur.public.history.days['1'].eliminatedReason);

    // NIGHT -> Day 2 MIDDAY directly
    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    cur = (await db.ref(`games/${GAME_ID}`).get()).val();
    assert.equal(cur.public.phase, 'MIDDAY');
    assert.equal(cur.public.day, 2);
    // 4 left: one squad of 3 and an Observer (no 2-player instant-expose squad!)
    assert.equal(cur.public.currentSquads.length, 1);
    assert.equal(cur.public.currentSquads[0].memberUids.length, 3);
    assert.equal(cur.public.currentObservers.length, 1);
  });

  it('fails a mission organically when majority answers wrong under missionStakes (plausible deniability)', async () => {
    const g = makeGame({ phase: 'MIDDAY', day: 2, playerCount: 5 });
    g.config.missionStakes = true;
    g.config.signatureMechanicEnabled = false;
    g.public.dangerMeter = 20;
    g.public.currentSquads = [
      {
        squadId: 'sq_2_1',
        name: 'Team 1',
        memberUids: ['u1', 'u2', 'u3', 'u4', 'u5'],
        leadUid: 'u1',
        missionId: 'breakfast_alibis',
        triviaClue: { prompt: 'Fav food?', answer: 'Pizza', candidateNames: ['Player 1', 'Player 2', 'Player 3'] },
      },
    ];
    g.serverMeta = { ...(g.serverMeta || {}), missionAnswers: { sq_2_1: 'Player 2' } };
    // Only 1 of 5 guesses right (needed 3); nobody ticked sabotage!
    g.submissions = {
      day_2: {
        mission: {
          u1: { choice: 'Player 1', sabotage: false },
          u2: { choice: 'Player 1', sabotage: false },
          u3: { choice: 'Player 2', sabotage: false },
          u4: { choice: 'Player 3', sabotage: false },
          u5: { choice: 'Player 3', sabotage: false },
        },
      },
    };
    await db.ref(`games/${GAME_ID}`).set(g);

    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    const cur = (await db.ref(`games/${GAME_ID}`).get()).val();
    const res = cur.public.history.days['2'].squadResults.sq_2_1;
    // Every failure reads and costs the same, whether sabotage or an honest miss: a separate
    // "missed goal" label or amount would tell everyone no Hidden player was involved
    assert.equal(res.outcome, 'SABOTAGED');
    assert.equal(res.missedGoal, undefined);
    assert.equal(res.dangerDelta, g.config.scaling.sabotageDelta);
    assert.equal(cur.public.dangerMeter, 20 + g.config.scaling.sabotageDelta);
    assert.ok(!/missed the mission goal|sabotag/i.test(res.summary), res.summary);
  });

  it('cools Danger by -10% and awards a secret Night Shield on a clean mission when Gold/Auction is off', async () => {
    const g = makeGame({ phase: 'MIDDAY', day: 2, playerCount: 5 });
    g.config.missionStakes = true;
    g.config.signatureMechanicEnabled = false;
    g.public.dangerMeter = 30;
    g.public.currentSquads = [
      {
        squadId: 'sq_2_1',
        name: 'Team 1',
        memberUids: ['u1', 'u2', 'u3', 'u4', 'u5'],
        leadUid: 'u1',
        missionId: 'the_armoury_run', // tactical_choice: majority must agree
      },
    ];
    g.submissions = {
      day_2: {
        mission: {
          u1: { choice: 'Carry Heavy Gold Chest', sabotage: false },
          u2: { choice: 'Carry Heavy Gold Chest', sabotage: false },
          u3: { choice: 'Carry Heavy Gold Chest', sabotage: false },
          u4: { choice: 'Carry Light Satchel', sabotage: false },
          u5: { choice: 'Carry Light Satchel', sabotage: false },
        },
      },
    };
    await db.ref(`games/${GAME_ID}`).set(g);

    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    const cur = (await db.ref(`games/${GAME_ID}`).get()).val();
    const res = cur.public.history.days['2'].squadResults.sq_2_1;
    assert.equal(res.outcome, 'CLEAN');
    assert.equal(res.dangerDelta, -10);
    assert.equal(res.shieldAwarded, true);
    assert.equal(cur.public.dangerMeter, 20);

    // Exactly 1 of the 3 agreeing players (u1, u2, u3) secretly received the Night Shield
    const shieldedUids = ['u1', 'u2', 'u3', 'u4', 'u5'].filter(
      (u) => cur.secrets?.[u]?.activePerks?.alibi === true
    );
    assert.equal(shieldedUids.length, 1);
    assert.ok(['u1', 'u2', 'u3'].includes(shieldedUids[0]));
    const winnerNotices = Object.values<any>(cur.secrets[shieldedUids[0]].notices || {});
    assert.ok(winnerNotices.some((n) => n.type === 'mission_shield'));
  });

  it('caps Night Shields at 1 per night table-wide and caps clean cooling at -20% in a 25-player 5-squad game', async () => {
    const g = makeGame({ phase: 'MIDDAY', day: 2, playerCount: 25 });
    g.config.missionStakes = true;
    g.config.signatureMechanicEnabled = false;
    g.public.dangerMeter = 50;
    const squads = Array.from({ length: 5 }, (_, i) => ({
      squadId: `sq_2_${i + 1}`,
      name: `Team ${i + 1}`,
      memberUids: Array.from({ length: 5 }, (__, j) => `u${i * 5 + j + 1}`),
      leadUid: `u${i * 5 + 1}`,
      missionId: 'the_armoury_run',
    }));
    g.public.currentSquads = squads;
    const missionSubs: Record<string, any> = {};
    for (let i = 1; i <= 25; i++) {
      missionSubs[`u${i}`] = { choice: 'Carry Heavy Gold Chest', sabotage: false };
    }
    g.submissions = { day_2: { mission: missionSubs } };
    await db.ref(`games/${GAME_ID}`).set(g);

    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    const cur = (await db.ref(`games/${GAME_ID}`).get()).val();

    // All 5 squads won cleanly, yet ONLY 1 player across the entire 25-player table gets tonight's Shield
    const shieldedUids = Object.keys(cur.secrets || {}).filter(
      (u) => cur.secrets?.[u]?.activePerks?.alibi === true
    );
    assert.equal(shieldedUids.length, 1, 'Night Shields must be capped at 1 per night table-wide');
    const awardedSquads = Object.values<any>(cur.public.history.days['2'].squadResults || {}).filter(
      (r) => r.shieldAwarded === true
    );
    assert.equal(awardedSquads.length, 1);

    // 5 clean squads at -5% each would be -25%, capped at -20% total (50 -> 30)
    assert.equal(cur.public.dangerMeter, 30, 'clean mission cooling should cap at -20% per day');
  });
});
