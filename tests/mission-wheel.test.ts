import './helpers/browserStubs.ts';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeServerScaling } from '../server/src/scaling.ts';
import { V8_MISSION_META, pickV11MissionForDay, v11MissionOptions } from '../server/src/game/socialMissions.ts';
import { DILEMMA_MISSIONS } from '../server/src/dilemmaMissions.ts';
import { buildNewGameRecord } from '../server/src/newGame.ts';
import { missionSlices, missionSpinOf } from '../src/services/wheel.ts';
import { missionGuide } from '../src/services/missionGuide.ts';
import { plainReceipt, wordList } from '../src/services/plainWords.ts';

describe('Mission wheel', () => {
  it('only ever lands on a mission it shows', () => {
    for (const n of [4, 5, 7, 10, 16]) {
      for (const extras of [
        {},
        { chest: true, hotSpot: true },
        { chest: true, hotSpot: true, chestDay: 3 },
        { chest: true, hotSpot: true, hotSpotDay: 3 },
        { chest: true, chestDay: 3 },
      ]) {
        for (let game = 0; game < 40; game++) {
          const recent: string[] = [];
          for (let day = 1; day <= 8; day++) {
            const living = Math.max(3, n - Math.floor(day / 2));
            const options = v11MissionOptions(day, n, living, recent, extras);
            const pick = pickV11MissionForDay(day, n, living, recent, extras);
            assert.ok(options.includes(pick), `${n}p day ${day}: ${pick} not in ${options}`);
            assert.equal(new Set(options).size, options.length);
            recent.push(pick);
          }
        }
      }
    }
  });

  it('has no choice to spin for on Day 1 of a small game', () => {
    assert.deepEqual(v11MissionOptions(1, 5, 5, []), ['split_clues']);
  });

  const bundle = (missionWheel?: boolean, missionId = 'watch_duty') =>
    ({
      config: { missionWheel },
      public: {
        day: 2,
        currentSquads: [{ missionId }],
        history: { days: { 2: { spins: { mission: { kind: 'mission', uids: ['short_straw', 'watch_duty'], winners: ['watch_duty'], at: 7 } } } } },
      },
    }) as any;

  it('shows unless the host turned it off, or the mission has changed since', () => {
    assert.ok(missionSpinOf(bundle()));
    assert.ok(missionSpinOf(bundle(true)));
    assert.equal(missionSpinOf(bundle(false)), null);
    assert.equal(missionSpinOf(bundle(true, 'the_courier')), null);
  });

  it('repeats a short list round the wheel and still lands on the right mission', () => {
    const slices = missionSlices(missionSpinOf(bundle())!);
    assert.equal(slices.uids.length, 6);
    assert.equal(new Set(slices.uids).size, 6);
    assert.ok(slices.uids.includes(slices.winners[0]));
    assert.match(slices.winners[0], /^watch_duty#/);
  });

  it('keeps the host’s choice from the lobby', () => {
    const make = (extras: any) =>
      buildNewGameRecord({ theme: 'mafia', extras }, { uid: 'a', gameId: 'g', joinCode: 'X', startingCash: 0 } as any).record.config;
    assert.equal(make({ missionWheel: false }).missionWheel, false);
    assert.notEqual(make({}).missionWheel, false);
  });
});

describe('Explanations', () => {
  const players = Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map((u) => [u, { uid: u, status: 'ACTIVE' }]));
  const config = (preset: string, theme: string) =>
    ({ theme, tone: 'pg', preset, rulesVersion: 11, scaling: computeServerScaling(5) }) as any;

  it('covers every mission in every theme, naming each special word in brackets', () => {
    for (const { id } of [...DILEMMA_MISSIONS, ...V8_MISSION_META]) {
      for (const theme of ['mafia', 'traitors', 'pirates']) {
        for (const preset of ['classic', 'cutthroat']) {
          const g = missionGuide(id, 3, { config: config(preset, theme), public: { players } as any });
          assert.ok(g, id);
          const text = Object.values(g!).join(' ');
          assert.doesNotMatch(text, /undefined|NaN|a The |the The /, `${id}: ${text}`);
          const bare = text.replace(/\([^)]*\)/g, '');
          assert.doesNotMatch(bare, /Blurry Intel|Night Shield|Extra Ballot|\bTools?\b|Shortlist|Spyglass|Bullet/, `${id}: ${bare}`);
        }
      }
    }
    assert.equal(missionGuide('mafia_wordle', 3, { config: config('classic', 'mafia'), public: { players } as any }), null);
  });

  it('says what a private result is before its name', () => {
    assert.equal(plainReceipt('Blurry Intel: x'), 'Private clue (Blurry Intel): x');
    assert.equal(plainReceipt('Something else'), 'Something else');
  });

  it('lists only the words this game uses', () => {
    const names = (preset: string) => wordList(config(preset, 'mafia'), 5).map((w) => w.name);
    assert.ok(names('classic').includes('Blurry Intel'));
    assert.ok(!names('classic').includes('The Audit'));
    assert.ok(!names('classic').includes('Danger meter'));
    assert.ok(names('cutthroat').includes('The Audit'));
  });
});
