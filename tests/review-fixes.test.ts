// Regression tests for gameplay, fairness, notification, and host-action fixes.
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { GAME_ID, makeGame } from './helpers/gameFixture.ts';
import { buildClues } from '../src/services/clues.ts';
import { playerEvidence } from '../src/services/evidence.ts';
import { buildCaseFile } from '../src/services/caseFile.ts';
import { buildDispatchPayload } from '../src/services/dispatchPayload.ts';
import { getStealthPhaseNotification } from '../src/services/notifications.ts';
import { THEMES } from '../src/config/themes.ts';

let engine: typeof import('../server/src/engine.ts');
let db: FakeRtdb;

const copy = THEMES.traitors.copy.pg;

beforeEach(async () => {
  engine ??= await import('../server/src/engine.ts');
  db = new FakeRtdb();
  engine.setEngineDatabase(() => db as any);
});
afterEach(() => engine.setEngineDatabase(null));

describe('Danger Meter last-chance vote at dawn', () => {
  it('does not end the game at dawn when passive night danger pushes the meter to 100%', async () => {
    const g = makeGame({ phase: 'NIGHT', day: 2, playerCount: 5 });
    g.public.dangerMeter = 95;
    g.config.scaling.passiveNightDanger = 10;
    g.config.threePhaseDay = true;
    await db.ref(`games/${GAME_ID}`).set(g);

    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    let cur = (await db.ref(`games/${GAME_ID}`).get()).val();
    assert.equal(cur.public.dangerMeter, 100);
    assert.equal(cur.public.phase, 'MIDDAY', 'game must continue so Allies get their last-chance evening vote');
    assert.equal(cur.public.winner ?? null, null);

    // Move MIDDAY -> EVENING -> miss the Hidden player -> NOW Hidden wins
    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    await db.ref(`games/${GAME_ID}/submissions/day_3/vote`).set({
      u1: { targetUid: 'u3' },
      u2: { targetUid: 'u3' },
      u3: { targetUid: 'u2' },
      u4: { targetUid: 'u3' },
      u5: { targetUid: 'u3' },
    });
    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    cur = (await db.ref(`games/${GAME_ID}`).get()).val();
    assert.equal(cur.public.phase, 'DEBRIEF');
    assert.equal(cur.public.winner, 'HIDDEN');
  });
});

describe('One-night Shield expiry vs paid Armoury alibi', () => {
  it('expires an unused mission Night Shield at dawn after that night', async () => {
    const g = makeGame({ phase: 'MIDDAY', day: 2, playerCount: 5 });
    g.config.missionStakes = true;
    g.config.signatureMechanicEnabled = false;
    g.config.threePhaseDay = true;
    g.public.currentSquads = [
      {
        squadId: 'sq_2_1',
        name: 'Team 1',
        memberUids: ['u1', 'u2', 'u3', 'u4', 'u5'],
        leadUid: 'u1',
        missionId: 'the_armoury_run',
      },
    ];
    g.submissions = {
      day_2: {
        mission: {
          u1: { choice: 'Carry Heavy Gold Chest', sabotage: false },
          u2: { choice: 'Carry Heavy Gold Chest', sabotage: false },
          u3: { choice: 'Carry Heavy Gold Chest', sabotage: false },
          u4: { choice: 'Carry Heavy Gold Chest', sabotage: false },
          u5: { choice: 'Carry Heavy Gold Chest', sabotage: false },
        },
      },
    };
    await db.ref(`games/${GAME_ID}`).set(g);

    // MIDDAY -> EVENING: someone wins tonight's Shield with alibiExpiresDay = 2
    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    let cur = (await db.ref(`games/${GAME_ID}`).get()).val();
    const winner = ['u1', 'u2', 'u3', 'u4', 'u5'].find((u) => cur.secrets?.[u]?.activePerks?.alibi === true);
    assert.ok(winner, 'a mission shield winner should be drawn');
    assert.equal(cur.secrets[winner!].activePerks.alibiExpiresDay, 2);

    // EVENING -> NIGHT (no elimination via tie)
    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    // NIGHT -> Day 3 (no night hit submitted, so the shield went unused)
    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    cur = (await db.ref(`games/${GAME_ID}`).get()).val();
    assert.equal(cur.secrets[winner!].activePerks?.alibi, false, 'unused mission Shield must expire at dawn');
    assert.equal(cur.secrets[winner!].activePerks?.alibiExpiresDay ?? null, null);
  });

  it('expires an unused Guardian one-night shield at dawn', async () => {
    const g = makeGame({ phase: 'NIGHT', day: 2, playerCount: 5 });
    g.config.specialistsEnabled = true;
    g.config.progressiveUnlocks = false;
    g.config.signatureMechanicEnabled = false;
    g.secrets.u3.roleId = 'guardian';
    g.submissions = {
      day_2: {
        night: {
          u3: { targetUid: 'u4' }, // Guardian shields u4; u1 attacks nobody
        },
      },
    };
    await db.ref(`games/${GAME_ID}`).set(g);

    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    const cur = (await db.ref(`games/${GAME_ID}`).get()).val();
    assert.equal(cur.secrets.u4.activePerks?.alibi, false, 'unused Guardian shield must expire at dawn');
  });
});

describe('Answer key privacy in public history', () => {
  it('strips __answer from both currentSquads and public/history/days/N/squads', async () => {
    const g = makeGame({ phase: 'DAY_0', day: 0, playerCount: 5 });
    g.config.theme = 'traitors';
    g.config.threePhaseDay = true;
    g.config.missionStakes = true;
    g.config.allowedMissionBuckets = ['SOCIAL'];
    g.submissions = {
      day_0: {
        intake: {
          u1: { answers: { '0': 'Secret Answer 1' }, twoTruths: { truths: ['T1', 'T2'], lie: 'L1' } },
          u2: { answers: { '0': 'Secret Answer 2' }, twoTruths: { truths: ['T3', 'T4'], lie: 'L2' } },
          u3: { answers: { '0': 'Secret Answer 3' }, twoTruths: { truths: ['T5', 'T6'], lie: 'L3' } },
        },
      },
    };
    await db.ref(`games/${GAME_ID}`).set(g);

    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    const cur = (await db.ref(`games/${GAME_ID}`).get()).val();
    const checkNoAnswerKey = (squads: any[]) => {
      for (const sq of squads || []) {
        assert.equal(sq?.triviaClue?.__answer, undefined, 'triviaClue.__answer must never be public');
        assert.equal(sq?.twoTruthsClue?.__answer, undefined, 'twoTruthsClue.__answer must never be public');
      }
    };
    checkNoAnswerKey(cur.public.currentSquads);
    checkNoAnswerKey(cur.public.history.days['1'].squads);
  });
});

describe('3-Phase Fast Day night-entry hooks (recruit & mole tasks)', () => {
  it('settles mole tasks and opens nightChoice recruit when EVENING jumps straight to NIGHT', async () => {
    const g = makeGame({ phase: 'EVENING', day: 2, playerCount: 8 });
    g.config.threePhaseDay = true;
    g.config.nightChoice = true;
    g.config.moleTasks = true;
    g.secrets.u1.moleTask = { day: 2, text: 'Say apples', status: 'DONE', settled: false };
    // Vote out u2 (the second Hidden player) so recruit opens for u1 tonight
    g.submissions = {
      day_2: {
        vote: {
          u1: { targetUid: 'u3' },
          u2: { targetUid: 'u3' },
          u3: { targetUid: 'u2' },
          u4: { targetUid: 'u2' },
          u5: { targetUid: 'u2' },
          u6: { targetUid: 'u2' },
          u7: { targetUid: 'u2' },
          u8: { targetUid: 'u2' },
        },
      },
    };
    await db.ref(`games/${GAME_ID}`).set(g);

    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    const cur = (await db.ref(`games/${GAME_ID}`).get()).val();
    assert.equal(cur.public.phase, 'NIGHT');
    assert.equal(cur.public.recruitOpen, true, 'nightChoice recruit must open on fastNight');
    assert.equal(cur.secrets.u1.moleTask.settled, true, 'mole task must settle on fastNight');
    assert.ok((cur.secrets.u1.bonusGold || 0) > 0, 'completed mole task must pay bonusGold on fastNight');
    assert.equal(cur.public.history.days['2'].moleTaskReport?.done, 1);
  });
});

describe('Honest mission misses (missedGoal) wording across clues, evidence, case file, and dispatch', () => {
  it('does not accuse players of sabotage when missedGoal is true', () => {
    const g = makeGame({ phase: 'EVENING', day: 2, playerCount: 5 });
    g.public.history.days['2'] = {
      day: 2,
      eventId: null,
      captainUid: null,
      squads: [{ squadId: 'sq_2_1', name: 'Team 1', memberUids: ['u1', 'u2', 'u3', 'u4', 'u5'], leadUid: 'u1', missionId: 'breakfast_alibis' }],
      squadResults: {
        sq_2_1: {
          squadId: 'sq_2_1',
          name: 'Team 1',
          missionId: 'breakfast_alibis',
          outcome: 'SABOTAGED',
          missedGoal: true,
          dangerDelta: 15,
          summary: 'Team 1 missed the mission goal (+15% Danger). 1 of 5 guessed right (needed 3).',
        },
      },
      voteRevealOrder: [],
      eliminatedUid: null,
      eliminatedReason: null,
      nightSummary: null,
      gossipPrinted: [],
      dispatchHeadline: 'Day 2',
    };

    const cluePack = buildClues(g.public as any, g.config as any, copy);
    const missionClue = cluePack.clues.find((c) => c.id === 'sab_2_sq_2_1');
    assert.ok(missionClue, 'missed goal should appear as a clue');
    assert.match(missionClue!.fact, /missed the mission goal/i);
    assert.doesNotMatch(missionClue!.fact, /was sabotaged/i);
    assert.match(missionClue!.meaning, /honest mistake/i);

    const chips = playerEvidence(g.public as any, 'u3');
    assert.ok(chips.some((c) => /missed goal/i.test(c.text) && c.tone === 'neutral'));
    assert.ok(!chips.some((c) => /sabotaged/i.test(c.text)));

    const cf = buildCaseFile(g.public as any);
    assert.equal(cf[0].squads[0].missedGoal, true);
  });

  it('builds a Reveal dispatch card during NIGHT under 3-phase fast day', () => {
    const g = makeGame({ phase: 'NIGHT', day: 2, playerCount: 5 });
    g.config.threePhaseDay = true;
    g.public.players.u2.status = 'ELIMINATED';
    g.public.players.u2.revealedFaction = 'HIDDEN';
    g.public.history.days['2'] = {
      day: 2,
      eventId: null,
      captainUid: null,
      squads: [],
      squadResults: {},
      voteRevealOrder: [
        { voterUid: 'u1', voterName: 'Player 1', targetUid: 'u2', targetName: 'Player 2', weight: 1 },
      ],
      eliminatedUid: 'u2',
      eliminatedReason: 'Player 2 received the most votes (4).',
      nightSummary: null,
      gossipPrinted: [],
      dispatchHeadline: 'Day 2',
    };

    const d = buildDispatchPayload(g.public as any, copy);
    assert.match(d.headline, /Player 2/);
    assert.ok(d.bodyLines.some((l) => /received the most votes/i.test(l)));
  });
});

describe('Mission swap sync & threshold_sum consistency', () => {
  it('syncs history squads and clears stale mission submissions when host swaps today mission', async () => {
    const g = makeGame({ phase: 'MIDDAY', day: 1, playerCount: 5 });
    g.config.theme = 'traitors';
    g.public.currentSquads = [
      { squadId: 'sq_1_1', name: 'Team 1', memberUids: ['u1', 'u2', 'u3', 'u4', 'u5'], leadUid: 'u1', missionId: 'clocktower_gears' },
    ];
    g.public.history.days['1'] = {
      day: 1,
      eventId: null,
      captainUid: null,
      squads: g.public.currentSquads,
      squadResults: {},
      voteRevealOrder: [],
      eliminatedUid: null,
      eliminatedReason: null,
      nightSummary: null,
      gossipPrinted: [],
      dispatchHeadline: 'Day 1',
    };
    g.public.players.u1.hasSubmittedPhase = true;
    g.submissions = { day_1: { mission: { u1: { choice: 'OLD_ANSWER', sabotage: false } } } };
    await db.ref(`games/${GAME_ID}`).set(g);

    await engine.swapTodaysMissionServer(db.ref(`games/${GAME_ID}`) as any, 'SOCIAL');
    const cur = (await db.ref(`games/${GAME_ID}`).get()).val();
    const newId = cur.public.currentSquads[0].missionId;
    assert.equal(cur.public.history.days['1'].squads[0].missionId, newId, 'history squads must match swapped mission');
    assert.equal(cur.submissions?.day_1?.mission ?? null, null, 'stale mission answers must be cleared');
    assert.equal(cur.public.players.u1.hasSubmittedPhase, false, 'hasSubmittedPhase must reset on MIDDAY swap');
  });

  it('agrees on threshold_sum pass and cools Danger by -10% when a player misses the mission under missionStakes', async () => {
    const g = makeGame({ phase: 'MIDDAY', day: 2, playerCount: 5 });
    g.config.theme = 'traitors';
    g.config.missionStakes = true;
    g.config.signatureMechanicEnabled = false;
    g.public.dangerMeter = 40;
    // Traitors threshold_sum mission: minPerPlayer 4, maxPerPlayer 6
    g.public.currentSquads = [
      { squadId: 'sq_2_1', name: 'Team 1', memberUids: ['u1', 'u2', 'u3', 'u4', 'u5'], leadUid: 'u1', missionId: 'banquet_poison_pot' },
    ];
    // 4 of 5 submit totaling 16 (4*4 = 16, inside 16..24 for 4 submitters; u5 didn't submit)
    g.submissions = {
      day_2: {
        mission: {
          u1: { choice: 'NUM:4', sabotage: false },
          u2: { choice: 'NUM:4', sabotage: false },
          u3: { choice: 'NUM:4', sabotage: false },
          u4: { choice: 'NUM:4', sabotage: false },
        },
      },
    };
    await db.ref(`games/${GAME_ID}`).set(g);

    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    const cur = (await db.ref(`games/${GAME_ID}`).get()).val();
    const res = cur.public.history.days['2'].squadResults.sq_2_1;
    assert.equal(res.outcome, 'CLEAN');
    assert.equal(res.dangerDelta, -10);
    assert.equal(cur.public.dangerMeter, 30);
  });
});

describe('3-Phase Fast Day client stealth notifications & Ghost Cadence', () => {
  it('notifies both active and eliminated players on MIDDAY (dawn) and NIGHT (reveal) when threePhaseDay is on', () => {
    const g = makeGame({ phase: 'MIDDAY', day: 2, playerCount: 5, statuses: { u4: 'ELIMINATED' } });
    g.config.threePhaseDay = true;
    const bundleAlive = { config: g.config, public: g.public, myUid: 'u3' } as any;
    const bundleGhost = { config: g.config, public: g.public, myUid: 'u4' } as any;

    const aliveMsg = getStealthPhaseNotification(bundleAlive, 'all_key');
    const ghostMsg = getStealthPhaseNotification(bundleGhost, 'all_key');
    assert.ok(aliveMsg && /mission/i.test(aliveMsg.body));
    assert.ok(ghostMsg && /is out/i.test(ghostMsg.body));

    g.public.phase = 'NIGHT';
    const aliveNight = getStealthPhaseNotification(bundleAlive, 'all_key');
    const hiddenNight = getStealthPhaseNotification({ ...bundleAlive, myUid: 'u1' }, 'all_key');
    const ghostNight = getStealthPhaseNotification(bundleGhost, 'all_key');
    assert.equal(aliveNight?.body, hiddenNight?.body, 'Night lock-screen copy must be identical across roles');
    assert.ok(ghostNight && /reveal/i.test(ghostNight.body));
  });
});
