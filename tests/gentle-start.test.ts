// A lighter Day 1, and the messages that get people talking in WhatsApp.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/browserStubs.ts';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { buildNewGameRecord } from '../server/src/newGame.ts';
import { advanceGamePhaseServer, setEngineDatabase } from '../server/src/engine.ts';
import { computeServerScaling } from '../server/src/scaling.ts';
import { answerMeeting, askToMeet, meetingCap, meetingsOpen } from '../server/src/game/meetings.ts';
import { publishReads, readUpdates } from '../server/src/game/reads.ts';
import { botSubmissions } from '../src/services/demo/bots.ts';
import { setupStateForPreset } from '../src/config/gameSetup.ts';
import { eveningStarter, eveningSummary } from '../src/services/talkStarters.ts';

const ids = ['a', 'b', 'c', 'd', 'e'];
const game = (day: number, gentleStart = true) => ({
  config: { rulesVersion: 11, scaling: { gentleStart } },
  public: { phase: 'MIDDAY', day, players: Object.fromEntries(ids.map((u) => [u, { uid: u, displayName: u.toUpperCase(), status: 'ACTIVE' }])) } as any,
  secrets: { a: { reads: { [`day_${day}`]: { trust: 'b', suspect: 'c' } } } } as any,
});

describe('A lighter Day 1', () => {
  it('opens trust picks and meetings on Day 2, but not for games dealt before', () => {
    assert.equal(computeServerScaling(5).gentleStart, true);
    for (const [g, open] of [[game(1), false], [game(2), true], [game(1, false), true]] as const) {
      assert.equal('updates' in readUpdates(g, 'a', { trust: 'b', suspect: 'c' }), open);
      assert.equal(Object.keys(publishReads(g)).length > 0, open);
      assert.equal(meetingsOpen(g.config, g.public), open);
      assert.equal('updates' in askToMeet(g, 'a', 'b'), open);
    }
  });

  it('allows one meeting a day with 5 or fewer left', () => {
    assert.deepEqual([4, 5, 6, 8, 11].map((n) => meetingCap(n, game(2).config)), [1, 1, 2, 3, 4]);
    assert.equal(meetingCap(5, game(2, false).config), 2);
  });

  it('caps free meetings strictly in earnedMeetings games and spends a Meeting Pass past cap', () => {
    const cfg = { rulesVersion: 11, scaling: { gentleStart: true, earnedMeetings: true } };
    assert.equal(computeServerScaling(5).earnedMeetings, true);
    assert.deepEqual([4, 5, 7, 8, 11, 12].map((n) => meetingCap(n, cfg)), [0, 0, 0, 1, 1, 2]);
    const g = { ...game(2), config: cfg, secrets: { a: { activePerks: { meetingPass: false } }, b: {} } };
    assert.ok('error' in askToMeet(g, 'a', 'b'));
    g.secrets.a.activePerks.meetingPass = true;
    const asked = askToMeet(g, 'a', 'b');
    assert.ok('updates' in asked);
    g.secrets.b = { meetingRequests: { a: 2 } };
    const accepted = answerMeeting(g, 'b', 'a', true);
    assert.ok('updates' in accepted);
    assert.equal((accepted as any).updates['secrets/a/activePerks/meetingPass'], false);
    assert.deepEqual((accepted as any).updates['public/meetings'].pairs, [['a', 'b']]);
  });

  for (const gentle of [true, false]) {
    it(gentle ? 'saves an Extra Ballot won on Day 1 for Day 2' : 'still counts it on Day 1 in games dealt before', async () => {
      const db = new FakeRtdb();
      setEngineDatabase(() => db as any);
      const setup = setupStateForPreset('classic', 5);
      const { record } = buildNewGameRecord(
        { theme: 'mafia', preset: 'classic', ...setup, organiserName: 'a', seatNames: ['a'], extras: { missionSquad: setup.missionSquad } } as any,
        { uid: 'a', gameId: 'g', joinCode: 'x', startingCash: 100 }
      );
      for (const u of ids) (record as any).public.players[u] = { ...(record as any).public.players.a, uid: u, displayName: u };
      db.root = { games: { g: record } };
      const g = () => structuredClone(db.peek('games/g'));
      for (let i = 0; i < 10 && !(g().public.phase === 'EVENING' && g().public.day === 1); i++) {
        await db.ref('games/g').update(botSubmissions(g(), ids));
        await advanceGamePhaseServer('g', { force: true });
      }
      assert.equal(g().public.phase, 'EVENING');
      assert.ok(!g().public.history.days[1].reads);
      // Two people want c out, and one of them holds the only Extra Ballot
      const targets: Record<string, string> = { a: 'c', b: 'c', c: 'd', d: 'e', e: 'a' };
      const u: Record<string, unknown> = { 'config/scaling/gentleStart': gentle };
      for (const id of ids) {
        u[`secrets/${id}/activePerks/extraBallot`] = id === 'a';
        u[`submissions/day_1/vote/${id}`] = { targetUid: targets[id], changesCount: 1, updatedAt: 1 };
      }
      await db.ref('games/g').update(u);
      await advanceGamePhaseServer('g', { force: true });
      assert.equal(g().public.history.days[1].eliminatedUid ?? null, gentle ? null : 'c');
      assert.equal(Boolean(g().secrets.a.activePerks.extraBallot), gentle);
    });
  }

  it('awards a Meeting Pass when passing a v8 social/whole-lobby mission in earnedMeetings games', async () => {
    const db = new FakeRtdb();
    setEngineDatabase(() => db as any);
    const setup = setupStateForPreset('classic', 5);
    const { record } = buildNewGameRecord(
      { theme: 'mafia', preset: 'classic', ...setup, organiserName: 'a', seatNames: ['a'], extras: { missionSquad: setup.missionSquad } } as any,
      { uid: 'a', gameId: 'g', joinCode: 'x', startingCash: 100 }
    );
    for (const u of ids) (record as any).public.players[u] = { ...(record as any).public.players.a, uid: u, displayName: u };
    db.root = { games: { g: record } };
    const g = () => structuredClone(db.peek('games/g'));
    for (let i = 0; i < 6 && !(g().public.phase === 'MIDDAY' && g().public.day === 1); i++) {
      await db.ref('games/g').update(botSubmissions(g(), ids));
      await advanceGamePhaseServer('g', { force: true });
    }
    assert.equal(g().public.phase, 'MIDDAY');
    assert.equal(g().public.currentSquads[0].missionId, 'split_clues');
    const answer = g().serverMeta.splitAnswer.day_1;
    await db.ref('games/g').update({
      'config/scaling/earnedMeetings': true,
      ...Object.fromEntries(ids.map((id) => [`submissions/day_1/mission/${id}`, { choice: answer, updatedAt: 1 }])),
    });
    await advanceGamePhaseServer('g', { force: true });
    const after = g();
    const holders = ids.filter((id) => after.secrets[id]?.activePerks?.meetingPass === true);
    assert.equal(after.public.history.days[1].squadResults[after.public.history.days[1].squads[0].squadId].outcome, 'CLEAN');
    assert.equal(holders.length, 1, 'passing split_clues should grant exactly one Meeting Pass');
  });
});

describe('Conversation starters', () => {
  const evening = (day: any) => ({ ...game(2).public, phase: 'EVENING', history: { days: { 2: day } } }) as any;
  const reads = { a: { trust: 'b', suspect: 'c' }, b: { trust: 'a', suspect: 'c' }, d: { trust: 'b', suspect: 'e' } };
  const squads = [{ squadId: 's', memberUids: ['a', 'b', 'c'] }];
  const result = (outcome: string) => ({
    s: { squadId: 's', name: 'Team 1', missionId: 'watch_duty', outcome, summary: '', choices: [{ name: 'A', answer: 'Keep Watch' }] },
  });

  it('asks named people about what just happened', () => {
    assert.equal(eveningStarter(evening({ squads, squadResults: result('SABOTAGED'), reads })), 'A, B and C failed Watch Duty. Who’s explaining themselves first?');
    assert.equal(eveningStarter(evening({ squads, squadResults: result('CLEAN'), reads })), 'A and B suspect C. C, any defence?');
    assert.equal(eveningStarter(evening({ squads, squadResults: result('CLEAN') })), null);
  });

  it('sums up the results in a few lines, and only once the vote is open', () => {
    const pub = evening({ squads, squadResults: result('CLEAN'), reads });
    pub.teamLeader = { uid: 'd' };
    assert.deepEqual(eveningSummary(pub)!.split('\n'), [
      'Day 2 results',
      'Watch Duty: passed',
      'A: Keep Watch',
      'Most suspected: C (2) · Most trusted: B (2)',
      'Tomorrow’s leader: D',
      'A and B suspect C. C, any defence?',
      'Vote in the app before it closes.',
    ]);
    assert.equal(eveningSummary({ ...pub, phase: 'MIDDAY' }), null);
  });
});
