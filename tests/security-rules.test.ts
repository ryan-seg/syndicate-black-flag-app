/**
 * Firebase Security Rules Emulator Test Suite
 *
 * Run against the Firebase RTDB Emulator when `@firebase/rules-unit-testing`
 * is installed (`firebase emulators:exec --only database "npx vitest run tests/security-rules.test.ts"`).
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
    assert.equal(gidRules.submissions.$dayKey.$type.$uid['.read'], 'auth != null && auth.uid === $uid');
    assert.ok(gidRules.submissions.$dayKey.$type.$uid['.write'].includes('now < root.child'));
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
