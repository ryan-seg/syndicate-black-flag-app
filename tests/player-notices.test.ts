// The pop-up wording: why it happened and what it means, without naming anyone's side.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { THEMES } from '../src/config/themes.ts';
import { buildPlayerNotices } from '../src/services/playerNotices.ts';

const copy = THEMES.traitors.copy.pg;
const base = { copy, totalPlayers: 5, heldBack: true, hauntingOn: true };

describe('Player pop-up notices', () => {
  it('explains an injury and what it means', () => {
    const [n] = buildPlayerNotices({
      ...base,
      me: { status: 'COMPROMISED' } as any,
      notices: { d1_injured: { type: 'injured', day: 1, params: { canVote: true, heldBack: true }, at: 1 } },
    });
    assert.equal(n.title, 'You were injured overnight');
    assert.ok(n.points.some((p) => /One more attack/.test(p)));
    assert.ok(n.points.some((p) => /no mission Gold/.test(p)));
    assert.ok(n.points.some((p) => /can still vote/.test(p)));
  });

  it('hides notices already dismissed', () => {
    const list = buildPlayerNotices({
      ...base,
      me: { status: 'ACTIVE' } as any,
      notices: { d1_healed: { type: 'healed', day: 2, at: 1, seen: true } },
    });
    assert.equal(list.length, 0);
  });

  it('explains an injury from before the update once', () => {
    const list = buildPlayerNotices({ ...base, me: { status: 'COMPROMISED' } as any, notices: undefined });
    assert.equal(list[0].id, 'legacy_injured');
    const after = buildPlayerNotices({
      ...base,
      me: { status: 'COMPROMISED' } as any,
      notices: { legacy_injured: { seen: true } },
    });
    assert.equal(after.length, 0);
  });

  it('shows notices oldest first and never says who did it', () => {
    const list = buildPlayerNotices({
      ...base,
      me: { status: 'ELIMINATED' } as any,
      notices: {
        d2_killed: { type: 'killed', day: 2, at: 20 },
        d1_protected: { type: 'protected', day: 1, at: 10 },
      },
    });
    assert.deepEqual(list.map((n) => n.id), ['d1_protected', 'd2_killed']);
    assert.ok(list.every((n) => !/Player \d/.test(n.why + n.points.join(' '))));
  });
});
