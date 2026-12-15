// Server push alerts (server/src/push.ts): messages must never hint at anyone's role, reminders
// go out once per phase to the players who haven't acted, and dead subscriptions are removed.
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { GAME_ID, makeGame } from './helpers/gameFixture.ts';

const push = await import('../server/src/push.ts');

let db: FakeRtdb;
let sent: Array<{ endpoint: string; payload: any }>;
let failWith: Record<string, number>;

const sub = (n: string, preset = 'all_key') => ({
  endpoint: `https://push.example/${n}`,
  keys: { p256dh: 'p', auth: 'a' },
  preset,
  createdAt: 1,
});

beforeEach(() => {
  db = new FakeRtdb();
  sent = [];
  failWith = {};
  push.setPushSender(async (s: any, payload: string) => {
    const code = failWith[s.endpoint];
    if (code) throw Object.assign(new Error('push failed'), { statusCode: code });
    sent.push({ endpoint: s.endpoint, payload: JSON.parse(payload) });
  });
});
afterEach(() => push.setPushSender(null));

describe('Phase alerts', () => {
  it('send identical, role-blind text to everyone still playing', async () => {
    const game = makeGame({ phase: 'NIGHT', day: 2 });
    await db.ref(`games/${GAME_ID}`).set(game);
    await db.ref(`pushSubscriptions/${GAME_ID}`).set({
      u1: { a: sub('hidden-1') },
      u3: { b: sub('loyal-3') },
    });
    await push.notifyPhaseChange(db as any, GAME_ID);
    assert.equal(sent.length, 2);
    assert.deepEqual(sent[0].payload.body, sent[1].payload.body, 'Hidden and Loyal see the same alert');
    assert.match(sent[0].payload.url, new RegExp(`game=${GAME_ID}`));
  });

  it('skip action phases for eliminated players and deadline-only subscribers', async () => {
    const game = makeGame({ phase: 'EVENING', day: 2, statuses: { u4: 'ELIMINATED' } });
    await db.ref(`games/${GAME_ID}`).set(game);
    await db.ref(`pushSubscriptions/${GAME_ID}`).set({
      u3: { a: sub('quiet', 'deadlines_only') },
      u4: { b: sub('ghost') },
      u5: { c: sub('active') },
    });
    await push.notifyPhaseChange(db as any, GAME_ID);
    assert.deepEqual(sent.map((s) => s.endpoint), ['https://push.example/active']);
  });

  it('remove subscriptions the push service says are gone', async () => {
    await db.ref(`games/${GAME_ID}`).set(makeGame({ phase: 'MORNING', day: 2 }));
    await db.ref(`pushSubscriptions/${GAME_ID}`).set({ u3: { gone: sub('gone') } });
    failWith['https://push.example/gone'] = 410;
    await push.notifyPhaseChange(db as any, GAME_ID);
    assert.equal((await db.ref(`pushSubscriptions/${GAME_ID}/u3/gone`).get()).val(), null);
  });

  it('sends dawn & reveal alerts to both active and eliminated players under threePhaseDay', async () => {
    const game = makeGame({ phase: 'MIDDAY', day: 2, statuses: { u4: 'ELIMINATED' } });
    game.config.threePhaseDay = true;
    await db.ref(`games/${GAME_ID}`).set(game);
    await db.ref(`pushSubscriptions/${GAME_ID}`).set({
      u1: { a: sub('hidden') },
      u3: { b: sub('loyal') },
      u4: { c: sub('ghost') },
    });
    await push.notifyPhaseChange(db as any, GAME_ID);
    assert.equal(sent.length, 3);
    const hiddenMsg = sent.find((s) => s.endpoint.endsWith('/hidden'))?.payload.body;
    const loyalMsg = sent.find((s) => s.endpoint.endsWith('/loyal'))?.payload.body;
    const ghostMsg = sent.find((s) => s.endpoint.endsWith('/ghost'))?.payload.body;
    assert.equal(hiddenMsg, loyalMsg, 'living players see identical dawn copy');
    assert.match(ghostMsg, /overnight/i, 'eliminated players still receive morning dispatch');

    sent = [];
    await db.ref(`games/${GAME_ID}/public/phase`).set('NIGHT');
    await push.notifyPhaseChange(db as any, GAME_ID);
    assert.equal(sent.length, 3);
    assert.equal(
      sent.find((s) => s.endpoint.endsWith('/hidden'))?.payload.body,
      sent.find((s) => s.endpoint.endsWith('/loyal'))?.payload.body,
      'living players see identical night reveal copy'
    );
    assert.match(sent.find((s) => s.endpoint.endsWith('/ghost'))?.payload.body, /reveal/i);
  });

  it('keeps push subscriptions at DEBRIEF while a Play Again rematch vote is open', async () => {
    const game = makeGame({ phase: 'DEBRIEF', day: 3 });
    game.public.rematch = { status: 'OPEN', closesAt: Date.now() + 3600_000, nextHostUid: 'u1', votes: { u1: true } };
    await db.ref(`games/${GAME_ID}`).set(game);
    await db.ref(`pushSubscriptions/${GAME_ID}`).set({ u1: { a: sub('host') } });
    await push.notifyPhaseChange(db as any, GAME_ID);
    assert.ok((await db.ref(`pushSubscriptions/${GAME_ID}/u1`).get()).val(), 'subscriptions preserved for rematch alert');
  });
});

describe('Deadline reminders', () => {
  it('go once per phase, only to players who have not acted', async () => {
    const now = Date.now();
    const game = makeGame({ phase: 'EVENING', day: 2 });
    game.public.phaseEndsAt = now + 30 * 60_000;
    game.public.players.u3.hasSubmittedPhase = true;
    game.public.players.u5.busyToday = true;
    await db.ref(`games/${GAME_ID}`).set(game);
    await db.ref(`pushSubscriptions/${GAME_ID}`).set({
      u3: { a: sub('done') },
      u4: { b: sub('late') },
      u5: { c: sub('busy') },
    });
    const view = { phase: 'EVENING', day: 2, paused: false, phaseEndsAt: game.public.phaseEndsAt };
    await push.maybeSendNudges(db as any, GAME_ID, view, now);
    await push.maybeSendNudges(db as any, GAME_ID, view, now + 60_000);
    assert.deepEqual(sent.map((s) => s.endpoint), ['https://push.example/late']);
  });

  it('wait until the last hour', async () => {
    const now = Date.now();
    const view = { phase: 'MIDDAY', day: 2, paused: false, phaseEndsAt: now + 3 * 3600_000 };
    await db.ref(`pushSubscriptions/${GAME_ID}`).set({ u4: { b: sub('late') } });
    assert.equal(await push.maybeSendNudges(db as any, GAME_ID, view, now), 0);
  });
});

describe('Subscription input', () => {
  it('accepts a browser subscription and rejects junk', () => {
    assert.ok(push.parseSubscription({ endpoint: 'https://fcm.example/x', keys: { p256dh: 'p', auth: 'a' } }, 'all_key'));
    assert.equal(push.parseSubscription({ endpoint: 'http://insecure/x', keys: { p256dh: 'p', auth: 'a' } }, 'all_key'), null);
    assert.equal(push.parseSubscription({ endpoint: 'https://x' }, 'all_key'), null);
  });
});
