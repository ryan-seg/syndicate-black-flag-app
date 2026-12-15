/**
 * Static checks on database.rules.json. Behavioural tests against the RTDB emulator live in
 * tests/rules/database-rules.emulator.test.ts (`npm run test:rules:emulator`).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('Firebase RTDB Security Rules static & policy verification', () => {
  const rulesPath = path.resolve(process.cwd(), 'database.rules.json');
  const rules = JSON.parse(fs.readFileSync(rulesPath, 'utf8'));
  const gidRules = rules.rules.games.$gid;

  it('(a) isolates secrets/$uid to owning auth.uid and restricts covert to ACTIVE HIDDEN players', () => {
    assert.equal(gidRules.secrets.$uid['.read'], 'auth != null && auth.uid === $uid');
    assert.equal(gidRules.secrets.$uid['.write'], false);
    assert.ok(gidRules.covert['.read'].includes("faction').val() === 'HIDDEN'"));
    assert.ok(gidRules.covert['.read'].includes("status').val() === 'ACTIVE'"));
  });

  it('(b) prevents reading other players ballots/submissions prior to REVEAL', () => {
    const types = Object.keys(gidRules.submissions.$dayKey);
    assert.deepEqual(types.sort(), ['auction', 'draft', 'gossip', 'intake', 'mission', 'night', 'vote']);
    for (const type of types) {
      const node = gidRules.submissions.$dayKey[type].$uid;
      assert.equal(node['.read'], 'auth != null && auth.uid === $uid', type);
      assert.ok(node['.write'].includes('now < root.child'), type);
      assert.ok(node['.write'].includes("/phase').val()"), `${type} is phase-gated`);
      assert.ok(node['.validate'], `${type} validates its data`);
    }
  });

  it('(c) prevents clients from mutating public (dangerMeter, phase, players) or secrets', () => {
    assert.equal(gidRules.public['.write'], false);
    assert.equal(gidRules.config['.write'], false);
    assert.equal(gidRules.secrets.$uid['.write'], false);
    assert.equal(gidRules.serverMeta['.read'], false);
    assert.equal(gidRules.serverMeta['.write'], false);
  });

  it('(d) enforces dyingDeclaration before eliminatedChat access when enabled', () => {
    assert.ok(gidRules.eliminatedChat['.read'].includes('dyingDeclaration'));
    assert.ok(gidRules.eliminatedChat.messages.$msgId['.write'].includes('dyingDeclaration'));
  });
});
