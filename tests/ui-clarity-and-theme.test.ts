import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/browserStubs.ts';
import { botSubmissions } from '../src/services/demo/bots.ts';
import { THEMES } from '../src/config/themes.ts';
import { themeTerms } from '../server/src/game/themeWords.ts';
import { factionLabel, themeizeText } from '../src/services/wording.ts';
import { plainReceipt } from '../src/services/plainWords.ts';
import { missionGuide } from '../src/services/missionGuide.ts';
import { computeServerScaling } from '../server/src/scaling.ts';

describe('Bot runoff voting restriction', () => {
  it('restricts every bot ballot strictly to eveningRunoffUids during a runoff', () => {
    const uids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
    const players = Object.fromEntries(
      uids.map((u) => [u, { uid: u, displayName: u.toUpperCase(), status: 'ACTIVE' }])
    );
    const secrets = Object.fromEntries(
      uids.map((u, i) => [u, { faction: i === 0 ? 'HIDDEN' : 'LOYAL' }])
    );
    const game = {
      config: { theme: 'pirates', tone: 'pg', preset: 'classic', rulesVersion: 11 },
      public: {
        phase: 'EVENING',
        day: 3,
        players,
        eveningRunoffUids: ['p2', 'p3'],
        history: { days: {} },
      },
      secrets,
      submissions: { day_3: {} },
    };

    const updates = botSubmissions(game, uids);
    for (const u of uids) {
      const sub = updates[`submissions/day_3/vote/${u}`] as { targetUid: string } | undefined;
      assert.ok(sub, `expected bot ${u} to vote`);
      assert.ok(
        ['p2', 'p3'].includes(sub!.targetUid),
        `bot ${u} voted for ${sub!.targetUid} outside runoff [p2, p3]`
      );
    }
  });
});

describe('Theme wording consistency across server and client', () => {
  it('returns consistent Black Flag terms from themeTerms and factionLabel', () => {
    const piratesCopy = THEMES.pirates.copy.pg;
    const terms = themeTerms('pirates');
    assert.equal(terms.hiddenRank, 'Royal Navy Mole');
    assert.equal(terms.hiddenFaction, 'The Crown Spies');
    assert.equal(terms.loyalRank, 'Buccaneer');
    assert.equal(terms.loyalFaction, 'The Crew');
    assert.equal(terms.dangerMeter, 'Navy Pursuit');

    assert.equal(factionLabel('HIDDEN', piratesCopy), 'Royal Navy Mole');
    assert.equal(factionLabel('HIDDEN', piratesCopy, true), 'The Crown Spies');
    assert.equal(factionLabel('LOYAL', piratesCopy, true), 'The Crew');
    assert.equal(factionLabel('LOYAL', piratesCopy), 'Buccaneer');
  });

  it('rewrites legacy saved logs without leaving Hidden, Traitor, or Danger behind', () => {
    const piratesCopy = THEMES.pirates.copy.pg;
    const raw =
      'Failed (+22% Danger). At least one is Hidden. DRAGNET HIT: At least one Traitor is among [A, B]! Too many Allies were caught.';
    const themed = themeizeText(raw, piratesCopy);
    assert.match(themed, /\+22% Navy Pursuit/);
    assert.match(themed, /is a Royal Navy Mole/);
    assert.match(themed, /At least one Royal Navy Mole/);
    assert.match(themed, /Too many of The Crew/);
    assert.doesNotMatch(themed, /\b(Hidden|Traitor|Allies|Danger)\b/);

    assert.equal(
      plainReceipt('The Ledger (Squad): Team 1 contained 1 Hidden operative(s).', piratesCopy),
      'The Crown Spies on that team (The Ledger): Team 1 contained 1 Royal Navy Mole.'
        .replace('1 Royal Navy Mole.', '1 Royal Navy Mole(s).')
    );
  });
});

describe('Mission guide clarity', () => {
  it('no longer hardcodes 5.00s for blind_stop and obeys bracketed-word rules', () => {
    const players = Object.fromEntries(
      ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((u) => [u, { uid: u, status: 'ACTIVE' }])
    );
    const guide = missionGuide('blind_stop', 8, {
      config: { theme: 'pirates', tone: 'pg', preset: 'classic', rulesVersion: 11, scaling: computeServerScaling(8) } as any,
      public: { players } as any,
    });
    assert.ok(guide);
    const combined = Object.values(guide!).join(' ');
    assert.doesNotMatch(combined, /5\.00s/);
    const bare = combined.replace(/\([^)]*\)/g, '');
    assert.doesNotMatch(bare, /Blurry Intel|Night Shield|Extra Ballot|\bTools?\b|Shortlist|Spyglass|Bullet/);
  });
});
