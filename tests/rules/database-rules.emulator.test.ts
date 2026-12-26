// Behavioural tests for database.rules.json against the Firebase Realtime Database emulator.
// They are not part of `npm test` because they need the emulator (Java). Run:
//
//   npx firebase-tools emulators:exec --only database "npm run test:rules"
//
// or start the emulator yourself and set FIREBASE_DATABASE_EMULATOR_HOST=localhost:9000.
import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  connectDatabaseEmulator,
  get,
  getDatabase,
  push,
  ref,
  set,
  type Database,
} from 'firebase/database';

const HOST = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
if (!HOST) {
  throw new Error(
    'FIREBASE_DATABASE_EMULATOR_HOST is not set. Run via: npx firebase-tools emulators:exec --only database "npm run test:rules"'
  );
}
const [EMU_HOST, EMU_PORT] = HOST.split(':');
const NS = `alibi-rules-${process.pid}`;
const BASE = `http://${HOST}`;
const G = 'game_rules_1';

async function admin(method: 'PUT' | 'PATCH', p: string, body: unknown): Promise<void> {
  const res = await fetch(`${BASE}/${p}.json?ns=${NS}`, {
    method,
    headers: { Authorization: 'Bearer owner' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${p}: ${res.status} ${await res.text()}`);
}

const apps: FirebaseApp[] = [];
const dbs = new Map<string, Database>();
function as(uid: string): Database {
  let db = dbs.get(uid);
  if (!db) {
    const app = initializeApp(
      { projectId: 'alibi-test', databaseURL: `http://${HOST}?ns=${NS}` },
      `user-${uid}`
    );
    apps.push(app);
    db = getDatabase(app);
    connectDatabaseEmulator(db, EMU_HOST, Number(EMU_PORT), { mockUserToken: { user_id: uid } });
    dbs.set(uid, db);
  }
  return db;
}

async function allowed(p: Promise<unknown>): Promise<void> {
  await p;
}
async function denied(p: Promise<unknown>): Promise<void> {
  await assert.rejects(p, /permission.denied/i);
}

function seedGame(phase: string, day: number, extra: Record<string, unknown> = {}) {
  const players: Record<string, unknown> = {};
  for (const uid of ['h1', 'l1', 'l2', 'dead']) {
    players[uid] = {
      uid,
      displayName: uid,
      status: uid === 'dead' ? 'ELIMINATED' : 'ACTIVE',
      dirtyCash: 100,
    };
  }
  return {
    public: { phase, day, phaseEndsAt: Date.now() + 3600_000, players, ...extra },
    secrets: {
      h1: { faction: 'HIDDEN', roleId: 'undercover', bonusGold: 40 },
      l1: { faction: 'LOYAL', roleId: 'soldier' },
      l2: { faction: 'LOYAL', roleId: 'soldier' },
      dead: { faction: 'LOYAL', roleId: 'soldier' },
    },
    config: { dyingDeclarationsEnabled: false },
  };
}

before(async () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'database.rules.json'), 'utf8');
  const res = await fetch(`${BASE}/.settings/rules.json?ns=${NS}`, {
    method: 'PUT',
    headers: { Authorization: 'Bearer owner' },
    body: rules,
  });
  assert.equal(res.status, 200, await res.text());
});

after(async () => {
  await Promise.all(apps.map((a) => deleteApp(a)));
});

const sub = (type: string, day: number, uid: string) => `games/${G}/submissions/day_${day}/${type}/${uid}`;

describe('RTDB rules: votes', () => {
  beforeEach(() => admin('PUT', `games/${G}`, seedGame('EVENING', 2)));

  it('accepts a vote for a living player on the current day', async () => {
    await allowed(set(ref(as('l1'), sub('vote', 2, 'l1')), { targetUid: 'h1', changesCount: 1, updatedAt: 1 }));
    await allowed(set(ref(as('l2'), sub('vote', 2, 'l2')), { targetUid: null, changesCount: 1, updatedAt: 1 }));
  });

  it('rejects votes for eliminated, unknown or self targets', async () => {
    await denied(set(ref(as('l1'), sub('vote', 2, 'l1')), { targetUid: 'dead', changesCount: 1 }));
    await denied(set(ref(as('l1'), sub('vote', 2, 'l1')), { targetUid: 'nobody', changesCount: 1 }));
    await denied(set(ref(as('l1'), sub('vote', 2, 'l1')), { targetUid: 'l1', changesCount: 1 }));
  });

  it('rejects votes for another day, another player, or outside the voting phase', async () => {
    await denied(set(ref(as('l1'), sub('vote', 3, 'l1')), { targetUid: 'h1', changesCount: 1 }));
    await denied(set(ref(as('l1'), sub('vote', 2, 'l2')), { targetUid: 'h1', changesCount: 1 }));
    await admin('PATCH', `games/${G}/public`, { phase: 'MIDDAY' });
    await denied(set(ref(as('l1'), sub('vote', 2, 'l1')), { targetUid: 'h1', changesCount: 1 }));
  });

  it('rejects unexpected fields and oversize values', async () => {
    await denied(set(ref(as('l1'), sub('vote', 2, 'l1')), { targetUid: 'h1', changesCount: 1, weight: 5 }));
  });

  it('rejects ballots from eliminated players', async () => {
    await denied(set(ref(as('dead'), sub('vote', 2, 'dead')), { targetUid: 'h1', changesCount: 1 }));
  });

  it('accepts finale votes', async () => {
    await admin('PATCH', `games/${G}/public`, { phase: 'FINALE' });
    await allowed(set(ref(as('l1'), sub('vote', 2, 'l1')), { targetUid: 'h1', changesCount: 1 }));
  });
});

describe('RTDB rules: missions', () => {
  beforeEach(() => admin('PUT', `games/${G}`, seedGame('MIDDAY', 2)));

  it('lets anyone submit a mission choice, but only Hidden players sabotage', async () => {
    await allowed(set(ref(as('l1'), sub('mission', 2, 'l1')), { choice: 'A', sabotage: false, updatedAt: 1 }));
    await allowed(set(ref(as('h1'), sub('mission', 2, 'h1')), { choice: 'A', sabotage: true, updatedAt: 1 }));
    await denied(set(ref(as('l1'), sub('mission', 2, 'l1')), { choice: 'A', sabotage: true, updatedAt: 1 }));
  });

  it('rejects mission choices longer than 200 characters or outside Morning/Midday', async () => {
    await denied(set(ref(as('l1'), sub('mission', 2, 'l1')), { choice: 'x'.repeat(201), sabotage: false }));
    await admin('PATCH', `games/${G}/public`, { phase: 'EVENING' });
    await denied(set(ref(as('l1'), sub('mission', 2, 'l1')), { choice: 'A', sabotage: false }));
  });
});

describe('RTDB rules: night actions & auction', () => {
  beforeEach(() => admin('PUT', `games/${G}`, seedGame('NIGHT', 2)));

  it('accepts a normal night check-in', async () => {
    await allowed(
      set(ref(as('h1'), sub('night', 2, 'h1')), { targetUid: 'l1', useFlip: false, updatedAt: 1 })
    );
    await allowed(set(ref(as('l1'), sub('night', 2, 'l1')), { suspectPick: 'h1', updatedAt: 1 }));
    // v11 Night Guess lets any living player guess themselves
    await allowed(set(ref(as('l1'), sub('night', 2, 'l1')), { suspectPick: 'l1', updatedAt: 1 }));
  });

  it('allows Hidden self-target only when silencing is enabled', async () => {
    await denied(set(ref(as('h1'), sub('night', 2, 'h1')), { targetUid: 'h1', updatedAt: 1 }));
    await denied(set(ref(as('l1'), sub('night', 2, 'l1')), { targetUid: 'l1', updatedAt: 1 }));
    await admin('PATCH', `games/${G}/config/scaling`, { silencing: true });
    await allowed(set(ref(as('h1'), sub('night', 2, 'h1')), { targetUid: 'h1', updatedAt: 1 }));
    await denied(set(ref(as('l1'), sub('night', 2, 'l1')), { targetUid: 'l1', updatedAt: 1 }));
  });

  it('rejects night targets who are already out', async () => {
    await denied(set(ref(as('h1'), sub('night', 2, 'h1')), { targetUid: 'dead', updatedAt: 1 }));
    await denied(
      set(ref(as('l1'), sub('night', 2, 'l1')), { targetUid: 'l2', secondTargetUid: 'dead', updatedAt: 1 })
    );
  });

  it('only accepts bids the player can afford', async () => {
    await allowed(set(ref(as('l1'), sub('auction', 2, 'l1')), { amount: 100, perk: 'alibi', updatedAt: 1 }));
    await denied(set(ref(as('l1'), sub('auction', 2, 'l1')), { amount: 101, perk: 'alibi', updatedAt: 1 }));
    await denied(set(ref(as('l1'), sub('auction', 2, 'l1')), { amount: 10, perk: 'free_win', updatedAt: 1 }));
    // Private secret-task Gold counts too, but only your own
    await allowed(set(ref(as('h1'), sub('auction', 2, 'h1')), { amount: 140, perk: 'alibi', updatedAt: 1 }));
    await denied(set(ref(as('h1'), sub('auction', 2, 'h1')), { amount: 141, perk: 'alibi', updatedAt: 1 }));
  });
});

describe('RTDB rules: intake & gossip', () => {
  it('accepts the Day-0 dossier only during Day 0', async () => {
    await admin('PUT', `games/${G}`, seedGame('DAY_0', 0));
    const dossier = { answers: { '0': 'hi' }, rolePreference: 'yes', twoTruths: null, completedAt: 1 };
    await allowed(set(ref(as('l1'), sub('intake', 0, 'l1')), dossier));
    await denied(set(ref(as('l1'), sub('intake', 0, 'l1')), { ...dossier, rolePreference: 'always' }));
    await admin('PATCH', `games/${G}/public`, { phase: 'MORNING', day: 1 });
    await denied(set(ref(as('l2'), sub('intake', 0, 'l2')), dossier));
  });

  it('validates optional evidencePhoto and voiceClip on Day 0 and sketchDataUrl on missions', async () => {
    await admin('PUT', `games/${G}`, seedGame('DAY_0', 0));
    const base = { answers: { '0': 'hi' }, rolePreference: 'either', completedAt: 1 };
    await allowed(
      set(ref(as('l1'), sub('intake', 0, 'l1')), {
        ...base,
        evidencePhoto: {
          promptId: 'photo_mug',
          prompt: 'Your mug',
          imageDataUrl: 'data:image/jpeg;base64,abc',
          macroCropDataUrl: 'data:image/jpeg;base64,crop',
        },
        voiceClip: {
          promptId: 'sfx_owl',
          prompt: 'Owl hoot',
          audioDataUrl: 'data:audio/webm;base64,abc',
          mimeType: 'audio/webm',
          reversedAudioDataUrl: 'data:audio/wav;base64,rev',
          pitchedAudioDataUrl: 'data:audio/wav;base64,pitch',
        },
      })
    );
    await denied(
      set(ref(as('l2'), sub('intake', 0, 'l2')), {
        ...base,
        evidencePhoto: { promptId: 'photo_mug', prompt: 'Too big', imageDataUrl: 'x'.repeat(220001) },
      })
    );
    await denied(
      set(ref(as('l2'), sub('intake', 0, 'l2')), {
        ...base,
        voiceClip: { promptId: 'sfx_owl', prompt: 'Too big', audioDataUrl: 'x'.repeat(220001), mimeType: 'audio/webm' },
      })
    );
    await admin('PATCH', `games/${G}/public`, { phase: 'MIDDAY', day: 2 });
    await allowed(
      set(ref(as('l1'), sub('mission', 2, 'l1')), {
        choice: 'accuse',
        sabotage: false,
        targetUid: 'h1',
        sketchDataUrl: 'data:image/png;base64,abc',
      })
    );
    await denied(
      set(ref(as('l2'), sub('mission', 2, 'l2')), {
        choice: 'accuse',
        sabotage: false,
        targetUid: 'h1',
        sketchDataUrl: 'x'.repeat(60001),
      })
    );
  });

  it('blocks direct client writes on one-shot tactile missions except Observer WATCH calls', async () => {
    await admin('PUT', `games/${G}`, seedGame('MIDDAY', 2));
    await admin('PATCH', `games/${G}/public`, {
      currentSquads: [{ squadId: 'sq1', missionId: 'blind_stop', memberUids: ['l1', 'l2', 'h1'] }],
    });
    await denied(
      set(ref(as('l1'), sub('mission', 2, 'l1')), { choice: 'bullseye:5000', sabotage: false, updatedAt: 1 })
    );
    await admin('PATCH', `games/${G}/public`, {
      currentSquads: [{ squadId: 'sq1', missionId: 'dead_mans_switch', memberUids: ['l1', 'h1'] }],
    });
    await denied(
      set(ref(as('l1'), sub('mission', 2, 'l1')), { choice: 'bank:8', sabotage: false, updatedAt: 1 })
    );
    await allowed(
      set(ref(as('l2'), sub('mission', 2, 'l2')), { choice: 'WATCH:CLEAN', sabotage: false, updatedAt: 1 })
    );
  });

  it('limits gossip to 100 characters on the current day', async () => {
    await admin('PUT', `games/${G}`, seedGame('MORNING', 2));
    await allowed(set(ref(as('l1'), sub('gossip', 2, 'l1')), 'psst'));
    await denied(set(ref(as('l1'), sub('gossip', 2, 'l1')), 'x'.repeat(101)));
    await denied(set(ref(as('l1'), sub('gossip', 1, 'l1')), 'yesterday'));
  });

  it('rejects unknown submission types', async () => {
    await admin('PUT', `games/${G}`, seedGame('MORNING', 2));
    await denied(set(ref(as('l1'), sub('bonus', 2, 'l1')), { cash: 1000 }));
  });
});

describe('RTDB rules: chats & ghost ballots', () => {
  beforeEach(() => admin('PUT', `games/${G}`, seedGame('MORNING', 2)));

  it('makes the covert chat append-only', async () => {
    const msg = { uid: 'h1', senderName: 'h1', text: 'hi', timestamp: 1 };
    const created = await push(ref(as('h1'), `games/${G}/covert/messages`), msg);
    // Overwriting (even your own message) and deleting are refused
    await denied(set(created, { ...msg, text: 'edited' }));
    await denied(set(created, null));
    // Loyal players can neither read nor write it
    await denied(push(ref(as('l1'), `games/${G}/covert/messages`), { ...msg, uid: 'l1' }));
    await denied(get(ref(as('l1'), `games/${G}/covert`)));
  });

  it('rejects malformed or oversize chat messages', async () => {
    await denied(
      push(ref(as('h1'), `games/${G}/covert/messages`), { uid: 'h1', text: 'x'.repeat(281), timestamp: 1 })
    );
    await denied(push(ref(as('h1'), `games/${G}/covert/messages`), { uid: 'h1', text: 'no timestamp' }));
  });

  it('only lets ghosts back a living player', async () => {
    const ballot = (uid: string) => ref(as(uid), `games/${G}/eliminatedChat/collectiveBallots/${uid}`);
    await allowed(set(ballot('dead'), 'h1'));
    await denied(set(ballot('dead'), 'dead'));
    await allowed(set(ballot('dead'), null));
    await denied(set(ballot('l1'), 'h1'));
  });
});
