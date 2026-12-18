// "What we know" clues, the question of the day, and the Simple mode switch.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildClues, dailyQuestion, parseNight } from '../src/services/clues.ts';
import { buildDispatchPayload } from '../src/services/dispatchPayload.ts';
import { THEMES } from '../src/config/themes.ts';
import { getActiveFeatures } from '../src/config/unlocks.ts';

const copy = THEMES.traitors.copy.pg;
const player = (uid: string, name: string, extra: Record<string, any> = {}) => ({
  uid,
  displayName: name,
  status: 'ACTIVE',
  ...extra,
});
const five = () => [
  player('a', 'Ana'),
  player('b', 'Ben'),
  player('c', 'Cat'),
  player('d', 'Dan'),
  player('m', 'Megan', { status: 'COMPROMISED' }),
];
const hist = (day: number, extra: Record<string, any> = {}) => ({
  day,
  squads: [
    { squadId: 's1', name: 'Team 1', memberUids: ['a', 'b'] },
    { squadId: 's2', name: 'Team 2', memberUids: ['c', 'd', 'm'] },
  ],
  squadResults: {},
  voteRevealOrder: [],
  eliminatedUid: null,
  eliminatedReason: null,
  nightSummary: null,
  ...extra,
});
const pubWith = (phase: string, day: number, days: Record<number, any>, players = five()): any => ({
  gameId: 'g1',
  phase,
  day,
  dangerMeter: 20,
  players: Object.fromEntries(players.map((p) => [p.uid, p])),
  history: { days },
  currentSquads: [],
});
const config = (extra: Record<string, any> = {}): any => ({ theme: 'traitors', tone: 'pg', scaling: { hiddenCount: 1 }, ...extra });

describe('What we know', () => {
  it('reads night news in old and new wording', () => {
    for (const word of ['injured', 'compromised', 'marked', 'pinched', 'marooned']) {
      assert.deepEqual(parseNight(`Megan was ${word} overnight.`), [{ kind: 'injured', name: 'Megan' }]);
    }
    assert.deepEqual(parseNight('Ben took a second hit and was eliminated!'), [{ kind: 'killed', name: 'Ben' }]);
    assert.deepEqual(parseNight('A tense, quiet night. Nobody was taken.'), [{ kind: 'quiet' }]);
  });

  it('says how many Traitors there are, and that an injured player is very likely innocent', () => {
    const pub = pubWith('MORNING', 2, { 1: hist(1, { nightSummary: 'Megan was compromised overnight.' }), 2: hist(2) });
    const pack = buildClues(pub, config(), copy);
    assert.match(pack.countLine, /^At the start, 1 of the 5 of you was made a Traitor\. None caught yet\. 5 still in the game\.$/);
    const night = pack.clues.find((c) => c.id.startsWith('night'));
    assert.ok(night);
    assert.match(night.fact, /Megan was attacked last night but survived/);
    assert.match(night.meaning, /very likely innocent/);
  });

  it('names who was on a sabotaged team, and says a clean team clears nobody', () => {
    const results = {
      s1: { squadId: 's1', name: 'Team 1', outcome: 'SABOTAGED', summary: '' },
      s2: { squadId: 's2', name: 'Team 2', outcome: 'CLEAN', summary: '' },
    };
    const pub = pubWith('EVENING', 2, { 1: hist(1), 2: hist(2, { squadResults: results }) });
    const pack = buildClues(pub, config(), copy);
    assert.equal(pack.clues[0].fact, 'Team 1 (Ana and Ben) was sabotaged today.');
    assert.match(pack.clues[0].meaning, /probably one of/);
    assert.match(pack.clues[1].meaning, /Clean doesn't clear anyone/);
    assert.match(pack.question, /^Ana and Ben: your mission was sabotaged/);
  });

  it('only says whether anyone sabotaged while results wait for dawn', () => {
    const pub = pubWith('EVENING', 2, { 2: hist(2, { resultsPending: { dangerChange: 35, teams: 2 } }) });
    const [clue] = buildClues(pub, config(), copy).clues;
    assert.match(clue.fact, /Someone sabotaged a mission today/);
    assert.ok(!/Ana|Ben|Cat|Dan/.test(clue.fact + clue.meaning), 'no names before dawn');
  });

  it('narrows things down only with Evidence helpers on', () => {
    const results = { s2: { squadId: 's2', name: 'Team 2', outcome: 'SABOTAGED', summary: '' } };
    const days = { 1: hist(1, { squadResults: results, nightSummary: 'Megan was injured overnight.' }), 2: hist(2) };
    const pub = pubWith('MORNING', 2, days);
    assert.deepEqual(buildClues(pub, config(), copy).narrowing, []);
    const helped = buildClues(pub, config({ evidenceAids: true }), copy).narrowing;
    assert.ok(helped.includes('Likely innocent (attacked at night): Megan.'));
    assert.ok(helped.includes('On the sabotaged team: Cat and Dan.'), helped.join(' | '));
  });

  it('never names voters from an anonymous ballot in the question', () => {
    const anon = [{ voterUid: 'anon_1', voterName: 'Ballot #1', targetUid: 'b', targetName: 'Ben', weight: 1 }];
    const pub = pubWith('MORNING', 3, { 2: hist(2, { voteRevealOrder: anon }), 3: hist(3) });
    assert.ok(!dailyQuestion(pub, copy).includes('Ballot'));
  });

  it('puts the question of the day in the morning dispatch', () => {
    const pub = pubWith('MORNING', 2, { 1: hist(1, { nightSummary: 'Megan was injured overnight.' }), 2: hist(2) });
    const d = buildDispatchPayload(pub, copy);
    assert.ok(d.bodyLines.some((l) => l.startsWith('Question of the day: Megan was attacked last night.')), d.bodyLines.join(' | '));
  });
});

