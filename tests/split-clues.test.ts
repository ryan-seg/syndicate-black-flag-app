// Split Clues: everyone holds one piece, the room compares them in WhatsApp, Traitors can lie.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/browserStubs.ts';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { advanceGamePhaseServer, setEngineDatabase } from '../server/src/engine.ts';
import { buildNewGameRecord } from '../server/src/newGame.ts';
import {
  SPLIT_CLUE_PACKS,
  dealSplitClues,
  getSplitCluePack,
  mayHaveBadTip,
  splitAnswerLabel,
  splitClueKinds,
  splitCluesNeeded,
} from '../server/src/game/splitClues.ts';
import { pickV8MissionForDay, resolveV8Mission } from '../server/src/game/socialMissions.ts';
import { computeServerScaling } from '../server/src/scaling.ts';
import { botSubmissions } from '../src/services/demo/bots.ts';
import { setupStateForPreset } from '../src/config/gameSetup.ts';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

describe('Split Clues — dealing', () => {
  it('can always be solved by honest players: the true value leads for every question', () => {
    for (let n = 4; n <= 12; n++) {
      let wrongDeals = 0;
      for (let i = 0; i < 300; i++) {
        const { answer, clues } = dealSplitClues(ids(n), { p1: 'HIDDEN' }, 2);
        assert.equal(Object.keys(clues).length, n);
        const truth = answer.split('_');
        let wrong = 0;
        splitClueKinds(n).forEach((k, idx) => {
          const held = Object.values(clues).filter((c) => c.kind === k.id);
          const right = held.filter((c) => c.value === truth[idx]).length;
          wrong += held.length - right;
          assert.ok(right > held.length - right, `${n} players: ${k.id} can't be settled`);
        });
        assert.ok(wrong <= (mayHaveBadTip(n) ? 1 : 0));
        if (wrong) wrongDeals++;
      }
      if (mayHaveBadTip(n)) assert.ok(wrongDeals > 90 && wrongDeals < 210, `${n}: ${wrongDeals}`);
    }
    assert.equal(mayHaveBadTip(4), false);
    assert.equal(mayHaveBadTip(5), true);
  });

  it('tells only Traitors the whole answer', () => {
    const { answer, clues } = dealSplitClues(ids(5), { p2: 'HIDDEN' }, 2);
    assert.equal(clues.p2.answer, answer);
    for (const u of ['p1', 'p3', 'p4', 'p5']) assert.deepEqual(Object.keys(clues[u]).sort(), ['day', 'kind', 'packId', 'value']);
  });

  it('gives Traitors a wrong piece as often as anyone else', () => {
    let traitor = 0;
    let all = 0;
    for (let i = 0; i < 6000; i++) {
      const { answer, clues } = dealSplitClues(ids(5), { p1: 'HIDDEN' }, 2);
      for (const [u, c] of Object.entries(clues)) {
        if (answer.split('_').includes(c.value)) continue;
        all++;
        if (u === 'p1') traitor++;
      }
    }
    assert.ok(Math.abs(traitor / all - 0.2) < 0.04, `${traitor}/${all}`);
  });
});

describe('Split Clues — result', () => {
  const answer = 'cellar_midnight';
  const play = (choices: Array<string | null>, hidden: string[] = []) => {
    const uids = ids(choices.length);
    return resolveV8Mission({
      missionId: 'split_clues',
      squadUids: uids,
      submissions: Object.fromEntries(uids.map((u, i) => [u, choices[i] ? { choice: choices[i] } : undefined])),
      factions: Object.fromEntries(uids.map((u) => [u, hidden.includes(u) ? 'HIDDEN' : 'LOYAL'])),
      playerNames: Object.fromEntries(uids.map((u) => [u, u])),
      rewardMode: 'direct_perks',
      failDangerDelta: 30,
      dailyMissionCap: 30,
      livingUids: uids,
      splitAnswer: answer,
      buildBlurryIntel: () => 'clue',
    });
  };

  it('passes when 60% of the answers given are right, whoever is missing', () => {
    assert.deepEqual([4, 5, 8, 10, 12].map(splitCluesNeeded), [3, 3, 5, 6, 8]);
    assert.equal(play([answer, answer, answer, 'docks_dawn', 'docks_dusk']).passed, true);
    assert.equal(play([answer, answer, 'docks_dawn', 'docks_dusk', 'docks_dusk']).passed, false);
    assert.equal(play([answer, answer, null, null, null]).passed, true);
    assert.equal(play([answer, null, null, null, null]).passed, false);
    assert.equal(play([null, null, null, null, null]).passed, false);
  });

  it('keeps the answer sealed on a failure and rewards someone who was right on a pass', () => {
    const lost = play(['docks_dawn', 'docks_dawn', 'docks_dawn', 'docks_dusk', 'cellar_dusk']);
    assert.doesNotMatch(JSON.stringify(lost), /Cellar, Midnight/);
    const won = play([answer, 'docks_dawn', answer, answer, null]);
    assert.match(won.publicSummary, /Cellar, Midnight/);
    assert.ok(['p1', 'p3', 'p4'].includes(won.rewards[0].uid));
  });

  it('says the same thing whichever side gave the wrong answer', () => {
    const c = [answer, answer, 'docks_dawn', 'docks_dusk', 'docks_dusk'];
    const { hiddenCausedFailure: a, ...x } = play(c);
    const { hiddenCausedFailure: b, ...y } = play(c, ['p3']);
    assert.deepEqual(x, y);
    assert.deepEqual([a, b], [false, true]);
  });

  it('ignores an answer that is not one of the options', () => {
    assert.equal(splitAnswerLabel('cellar', 5), null);
    assert.equal(splitAnswerLabel('cellar_noon', 5), null);
    assert.equal(play(['junk', answer, answer, null, null]).publicReveals[0].display, 'No answer');
  });
});

describe('Split Clues — how often', () => {
  const share = (day: number, living: number, recent: string[] = [], on = true) => {
    let hits = 0;
    for (let i = 0; i < 2000; i++) if (pickV8MissionForDay(day, 5, living, recent, on) === 'split_clues') hits++;
    return hits / 2000;
  };

  it('is occasional, at most once a game, and only in games dealt with it', () => {
    for (const day of [2, 3, 6]) assert.ok(Math.abs(share(day, 5) - 1 / 3) < 0.06);
    for (const day of [1, 4, 5, 7, 8]) assert.equal(share(day, 5), 0);
    assert.equal(share(3, 5, ['split_clues']), 0);
    assert.equal(share(3, 5, [], false), 0);
    assert.equal(share(3, 3), 0);
    assert.equal(share(3, 13), 0);
    assert.equal(computeServerScaling(5).splitClues, true);
  });

  it('runs in real 5-player games without leaking the answer or the pieces', async () => {
    let games = 0;
    const outcomes = new Set<string>();
    for (let i = 0; i < 250 && (games < 6 || outcomes.size < 2); i++) {
      const db = new FakeRtdb();
      setEngineDatabase(() => db as any);
      const setup = setupStateForPreset('classic', 5);
      const { record } = buildNewGameRecord(
        {
          theme: 'mafia', preset: 'classic', ...setup, organiserName: 'p1', seatNames: ['p1'],
          extras: { missionSquad: setup.missionSquad, nightChoice: false, prizePot: false },
        },
        { uid: 'p1', gameId: 'g', joinCode: 'x', startingCash: 100 }
      );
      for (const u of ids(5)) record.public.players[u] = { ...record.public.players.p1, uid: u, displayName: u };
      db.root = { games: { g: record } };
      const game = () => structuredClone(db.peek('games/g'));
      let seen = 0;
      for (let s = 0; s < 60 && game().public.phase !== 'DEBRIEF'; s++) {
        const g = game();
        const day = g.public.day;
        const sq = g.public.currentSquads?.[0];
        const playing = g.public.phase === 'MIDDAY' && sq?.missionId === 'split_clues';
        if (playing) {
          seen++;
          const inGame = ids(5).filter((u) => g.public.players[u].status === 'ACTIVE');
          assert.deepEqual([...sq.memberUids].sort(), inGame);
          assert.ok(inGame.every((u) => g.secrets[u].splitClue.day === day));
          assert.ok(!g.public.currentObservers);
          const answer = g.serverMeta.splitAnswer[`day_${day}`];
          assert.ok(!JSON.stringify(g.public).includes(answer));
          assert.doesNotMatch(JSON.stringify(g.public), /splitClue/);
        }
        await db.ref('games/g').update(botSubmissions(game(), ids(5)));
        await advanceGamePhaseServer('g', { force: true });
        if (playing) {
          const res: any = Object.values(game().public.history.days[day].squadResults)[0];
          outcomes.add(res.outcome);
          assert.equal(res.missionId, 'split_clues');
        }
      }
      assert.ok(seen <= 1);
      if (seen) games++;
    }
    assert.ok(games >= 6, `${games}`);
    assert.equal(outcomes.size, 2);
  });
});

describe('Split Clues — themed packs', () => {
  it('has 3 distinct themed packs per theme and decodes answers cleanly', () => {
    for (const theme of ['traitors', 'mafia', 'pirates'] as const) {
      const themed = SPLIT_CLUE_PACKS.filter((p) => p.theme === theme);
      assert.equal(themed.length, 3);
      const seenPackIds = new Set<string>();
      for (let i = 0; i < 40; i++) {
        const dealt = dealSplitClues(ids(9), { p1: 'HIDDEN' }, 1, Math.random, { theme });
        assert.ok(themed.some((p) => p.id === dealt.packId));
        seenPackIds.add(dealt.packId);
        const pack = getSplitCluePack(dealt.packId);
        assert.equal(pack.theme, theme);
        assert.ok(ids(9).every((u) => dealt.clues[u].packId === dealt.packId));
        assert.ok(splitAnswerLabel(dealt.answer, 9, dealt.packId)?.includes(', '));
      }
      assert.ok(seenPackIds.size >= 2, `Expected rotation across ${theme} packs`);
    }
  });
});

