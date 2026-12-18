// Check-in progress (fair at night), the scheduler's use of it, and the shareable dispatch text.
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { GAME_ID, makeGame } from './helpers/gameFixture.ts';
import { checkInStatus } from '../src/services/checkIns.ts';
import { buildDispatchPayload } from '../src/services/dispatchPayload.ts';
import { THEMES } from '../src/config/themes.ts';
import { decideTick, type TickView } from '../server/src/tick.ts';

let engine: typeof import('../server/src/engine.ts');
let db: FakeRtdb;
beforeEach(async () => {
  engine ??= await import('../server/src/engine.ts');
  db = new FakeRtdb();
  engine.setEngineDatabase(() => db as any);
});
afterEach(() => engine.setEngineDatabase(null));

const player = (uid: string, name: string, extra: Record<string, any> = {}) => ({
  uid,
  displayName: name,
  status: 'ACTIVE',
  hasSubmittedPhase: false,
  busyToday: false,
  day0Completed: true,
  ...extra,
});

const pubWith = (phase: string, players: any[], extra: Record<string, any> = {}): any => ({
  phase,
  day: 2,
  dangerMeter: 30,
  players: Object.fromEntries(players.map((p) => [p.uid, p])),
  history: { days: {} },
  ...extra,
});

describe('Check-in progress', () => {
  it('names who is still to go in the day, and lists busy players separately', () => {
    const s = checkInStatus(
      pubWith('MIDDAY', [
        player('a', 'Ana', { hasSubmittedPhase: true }),
        player('b', 'Ben'),
        player('c', 'Cy', { busyToday: true }),
        player('d', 'Dee', { status: 'ELIMINATED' }),
      ])
    );
    assert.deepEqual(s, { kind: 'day', done: 1, expected: 3, waitingOn: ['Ben'], excused: ['Cy'] });
  });

  it('shows no names or counts at night, even if old ticks are on the player records', () => {
    const pub = pubWith('NIGHT', [player('a', 'Ana', { hasSubmittedPhase: true }), player('b', 'Ben')]);
    assert.deepEqual(checkInStatus(pub), { kind: 'night', allIn: false });
    assert.deepEqual(checkInStatus({ ...pub, nightAllIn: true }), { kind: 'night', allIn: true });
  });

  it('shows nothing in Morning or Reveal', () => {
    assert.equal(checkInStatus(pubWith('MORNING', [player('a', 'Ana')])).kind, 'none');
    assert.equal(checkInStatus(pubWith('REVEAL', [player('a', 'Ana')])).kind, 'none');
  });

  it('counts tonight as complete from private check-ins or pre-update ticks', () => {
    const players = {
      a: player('a', 'Ana'),
      b: player('b', 'Ben', { hasSubmittedPhase: true }), // checked in before the update
      c: player('c', 'Cy', { status: 'ELIMINATED' }),
    };
    assert.equal(engine.everyoneCheckedInTonight(players, {}), false);
    assert.equal(engine.everyoneCheckedInTonight(players, { a: true }), true);
  });

  it('only accepts a check-in for the phase it belongs to', () => {
    assert.deepEqual(engine.SUBMISSION_TYPE_FOR_PHASE.NIGHT, ['night']);
    assert.ok(!engine.SUBMISSION_TYPE_FOR_PHASE.NIGHT.includes('vote'));
    assert.equal(engine.SUBMISSION_TYPE_FOR_PHASE.MORNING, undefined);
  });

  it('clears night check-ins when night starts and again at dawn', async () => {
    const game = makeGame({ phase: 'REVEAL', day: 2 });
    game.public.nightAllIn = true;
    game.serverMeta = { ...(game.serverMeta || {}), nightCheckins: { u3: true } };
    await db.ref(`games/${GAME_ID}`).set(game);
    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    let g = (await db.ref(`games/${GAME_ID}`).get()).val();
    assert.equal(g.public.phase, 'NIGHT');
    assert.equal(g.public.nightAllIn, false);
    assert.equal(g.serverMeta?.nightCheckins ?? null, null);

    await db.ref(`games/${GAME_ID}/serverMeta/nightCheckins`).set({ u3: true });
    await db.ref(`games/${GAME_ID}/public/nightAllIn`).set(true);
    await engine.advanceGamePhaseServer(GAME_ID, { force: true });
    g = (await db.ref(`games/${GAME_ID}`).get()).val();
    // Every day is three phases now: dawn opens straight onto the mission
    assert.equal(g.public.phase, 'MIDDAY');
    assert.equal(g.public.nightAllIn, false);
    assert.equal(g.serverMeta?.nightCheckins ?? null, null);
  });
});

describe('Early advance', () => {
  const NOW = 1_800_000_000_000;
  const view = (v: Partial<TickView>): TickView => ({
    phase: 'MIDDAY',
    paused: false,
    day: 2,
    phaseEndsAt: NOW + 3600_000,
    joinClosesAt: null,
    earlyAutoAdvance: true,
    earlyAdvanceAt: null,
    jitterScheduledForPhase: null,
    ...v,
  });

  it('never ends NIGHT early overnight even when everyone has checked in', () => {
    const players = { a: { status: 'ACTIVE', hasSubmittedPhase: true } };
    assert.equal(decideTick(view({ phase: 'NIGHT', players }), NOW, 600_000).kind, 'none');
    assert.equal(
      decideTick(view({ phase: 'NIGHT', nightAllIn: true }), NOW, 600_000).kind,
      'none',
      'night waits until morning so players do not wake up to an overnight mission or Fire Pit'
    );
    assert.equal(
      decideTick(view({ phase: 'NIGHT', nightAllIn: true, earlyAdvanceAt: NOW - 1 }), NOW, 600_000).kind,
      'none',
      'stale earlyAdvanceAt must not end night before phaseEndsAt'
    );
    assert.equal(
      decideTick(view({ phase: 'NIGHT', nightAllIn: true, phaseEndsAt: NOW }), NOW, 600_000).kind,
      'advance',
      'night still advances normally at its scheduled morning deadline'
    );
  });

  it("doesn't let a player who's away today hold up the day", () => {
    const players = {
      a: { status: 'ACTIVE', hasSubmittedPhase: true },
      b: { status: 'ACTIVE', hasSubmittedPhase: false, busyToday: true },
    };
    assert.equal(decideTick(view({ players }), NOW, 600_000).kind, 'scheduleEarly');
  });

  it("doesn't advance early when everyone is away and nobody has acted", () => {
    const players = { a: { status: 'ACTIVE', hasSubmittedPhase: false, busyToday: true } };
    assert.equal(decideTick(view({ players }), NOW, 600_000).kind, 'none');
  });
});

describe('WhatsApp dispatch', () => {
  const copy = THEMES.mafia.copy.pg;
  const hist = (day: number, extra: Record<string, any> = {}) => ({
    day,
    squadResults: {},
    eliminatedUid: null,
    eliminatedReason: null,
    nightSummary: null,
    dispatchHeadline: `Day ${day} Dawn Briefing`,
    ...extra,
  });

  it("Morning reports last night's news (written to the previous day)", () => {
    const pub = pubWith('MORNING', [player('a', 'Ana'), player('b', 'Ben', { status: 'ELIMINATED' })], {
      day: 3,
      history: {
        days: {
          2: hist(2, { nightSummary: 'Ben was eliminated in the night.' }),
          3: hist(3),
        },
      },
    });
    const d = buildDispatchPayload(pub, copy, 'Blackout');
    assert.equal(d.headline, 'Day 3 Dawn Briefing');
    assert.ok(d.bodyLines[0].includes('Ben was eliminated in the night.'));
    assert.ok(d.bodyLines.some((l) => l.includes('Blackout')));
    assert.ok(d.bodyLines.some((l) => l.startsWith('1 still in play')));
    assert.ok(!d.bodyLines.some((l) => /MORNING/.test(l)), 'no raw phase codes');
    assert.equal(d.stampText, 'BAD NIGHT');
  });

  it('Reveal names the faction only when eliminations are not blind', () => {
    const base = (revealedFaction: string | null) =>
      pubWith('REVEAL', [player('a', 'Ana'), player('b', 'Ben', { status: 'ELIMINATED', revealedFaction })], {
        history: {
          days: {
            2: hist(2, { eliminatedUid: 'b', eliminatedReason: 'Ben received the most votes (3).' }),
          },
        },
      });
    const open = buildDispatchPayload(base('HIDDEN'), copy);
    assert.equal(open.headline, `Ben ${copy.eliminatedVerb}!`);
    assert.ok(open.bodyLines.includes(`Ben was one of ${copy.hiddenFaction}.`));
    assert.equal(open.stampText, copy.eliminatedStamp);

    const blind = buildDispatchPayload(base(null), copy);
    assert.ok(!blind.bodyLines.some((l) => l.includes(copy.hiddenFaction) || l.includes(copy.loyalFaction)));
  });

  it('Reveal handles a tie and a small-game warning vote', () => {
    const tie = buildDispatchPayload(
      pubWith('REVEAL', [player('a', 'Ana')], {
        history: { days: { 2: hist(2, { eliminatedReason: 'Tied vote — no one was eliminated (+10% Danger).' }) } },
      }),
      copy
    );
    assert.match(tie.headline, /^No one /);
    const warned = buildDispatchPayload(
      pubWith('REVEAL', [player('a', 'Ana')], { day: 1, history: { days: { 1: hist(1, { warnedUid: 'a' }) } } }),
      copy
    );
    assert.equal(warned.headline, 'Ana is on notice');
  });

  it('keeps one long line from crowding out the rest', () => {
    const pub = pubWith('REVEAL', [player('a', 'Ana')], {
      history: {
        days: {
          2: hist(2, {
            squadResults: { s1: { summary: 'x'.repeat(400) }, s2: { summary: 'short' } },
          }),
        },
      },
    });
    const d = buildDispatchPayload(pub, copy);
    assert.ok(d.bodyLines.every((l) => l.length <= 120));
    assert.ok(d.bodyLines.includes('short'));
  });
});
