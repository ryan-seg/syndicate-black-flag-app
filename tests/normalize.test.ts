// Firebase drops empty lists, so a new player's secret arrives without `powerResults`. The
// Ledger screen used to read `.length` of it and crash the whole app.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSecret } from '../src/services/normalize.ts';

describe('Private secret from Firebase', () => {
  it('fills in a missing ledger list', () => {
    const s = normalizeSecret({ faction: 'LOYAL', roleId: 'soldier', powerUsed: false });
    assert.deepEqual(s?.powerResults, []);
    assert.deepEqual(s?.activePerks, {});
  });

  it('turns a numbered-key object back into a list and drops junk', () => {
    const s = normalizeSecret({
      faction: 'HIDDEN',
      roleId: 'mole',
      powerResults: { 0: { day: 1, summary: 'a' }, 2: { day: 2, summary: 'b' }, 3: null },
    });
    assert.deepEqual(s?.powerResults.map((r) => r.summary), ['a', 'b']);
  });

  it('returns null when there is no secret yet', () => {
    assert.equal(normalizeSecret(null), null);
  });
});
