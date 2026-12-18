// Finished games close a few days after they end.
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import * as engine from '../server/src/engine.ts';

const DAY = 24 * 3600_000;

it('closes a finished game three days after it ends, and leaves newer ones alone', async () => {
  const db = new FakeRtdb();
  engine.setEngineDatabase(() => db as any);
  const now = Date.now();
  db.root = {
    games: {
      old: { public: { phase: 'DEBRIEF', endedAt: now - 4 * DAY } },
      recent: { public: { phase: 'DEBRIEF', endedAt: now - DAY } },
      rewound: { public: { phase: 'EVENING' } },
      voting: { public: { phase: 'DEBRIEF', endedAt: now - 4 * DAY } },
    },
    finishedGames: { old: now - 4 * DAY, recent: now - DAY, rewound: now - 4 * DAY, voting: now - 4 * DAY },
    rematchPending: { voting: now + DAY },
    pushSubscriptions: { old: { u1: { s: {} } }, rewound: { u2: { s: {} } } },
  };
  const closed = await engine.closeFinishedGames(now);
  assert.deepEqual(closed.sort(), ['old', 'rewound']);
  assert.equal(db.root.games.old.public.closedAt, now);
  assert.equal(db.root.pushSubscriptions?.old, undefined);
  // The host took this one Back out of the end screen: it keeps playing and keeps its alerts
  assert.equal(db.root.games.rewound.public.closedAt, undefined);
  assert.ok(db.root.pushSubscriptions?.rewound);
  // Not yet three days, or a "Play again?" vote still open
  assert.equal(db.root.games.recent.public.closedAt, undefined);
  assert.equal(db.root.games.voting.public.closedAt, undefined);
  assert.deepEqual(Object.keys(db.root.finishedGames).sort(), ['recent', 'voting']);
  engine.setEngineDatabase(null);
});
