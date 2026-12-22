import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  dossierArrestCount,
  phaseEntrySeenKey,
  resolveFinalDossier,
  resolveFirePitStep2,
  selectEndgameMode,
} from '../server/src/game/hybridEndgame.ts';
import { normalizePreset, resolveGameRules } from '../server/src/setupRules.ts';

function playersMap(uids: string[]) {
  return Object.fromEntries(uids.map((u) => [u, u.toUpperCase()]));
}

describe('Rules v8.1 Phase 5 — Hybrid Endgame', () => {
  it('routes <=5 survivors or 1 Hidden to 2-Step Fire Pit, and 6+ / 2+ Hidden to Final Dossier', () => {
    assert.equal(selectEndgameMode(5, 2), 'fire_pit');
    assert.equal(selectEndgameMode(4, 1), 'fire_pit');
    assert.equal(selectEndgameMode(7, 1), 'fire_pit');
    assert.equal(selectEndgameMode(6, 2), 'final_dossier');
    assert.equal(selectEndgameMode(12, 3), 'final_dossier');
  });

  it('uses Top N arrests when N === 2 and Top N + 1 arrests when N >= 3', () => {
    assert.equal(dossierArrestCount(2), 2);
    assert.equal(dossierArrestCount(3), 4);
    assert.equal(dossierArrestCount(4), 5);
    // Games that started with 12+ players get the spare arrest with 2 left too
    assert.equal(dossierArrestCount(2, 11), 2);
    assert.equal(dossierArrestCount(2, 12), 3);
    assert.equal(dossierArrestCount(1, 12), 1);
  });

  it('resolves Final Dossier cleanly (catch-all Loyal win vs miss-one Hidden win)', () => {
    const uids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
    const names = playersMap(uids);

    const winRes = resolveFinalDossier({
      livingUids: uids,
      hiddenUids: ['p5', 'p6'],
      playerNames: names,
      voteSubs: {
        p1: { targetUids: ['p5', 'p6'] },
        p2: { targetUids: ['p5', 'p6'] },
        p3: { targetUids: ['p5', 'p6'] },
        p4: { targetUids: ['p5', 'p6'] },
        p5: { targetUids: ['p1', 'p2'] },
        p6: { targetUids: ['p1', 'p2'] },
      },
    });
    assert.equal(winRes.arrestCount, 2);
    assert.equal(winRes.winner, 'LOYAL');
    assert.deepEqual(winRes.caughtHiddenUids.sort(), ['p5', 'p6']);

    const loseRes = resolveFinalDossier({
      livingUids: uids,
      hiddenUids: ['p5', 'p6'],
      playerNames: names,
      voteSubs: {
        p1: { targetUids: ['p5', 'p2'] },
        p2: { targetUids: ['p5', 'p3'] },
        p3: { targetUids: ['p5', 'p2'] },
        p4: { targetUids: ['p5', 'p2'] },
        p5: { targetUids: ['p1', 'p2'] },
        p6: { targetUids: ['p1', 'p2'] },
      },
    });
    assert.equal(loseRes.winner, 'HIDDEN');
    assert.deepEqual(loseRes.missedHiddenUids, ['p6']);
  });

  it('gives N+1 arrest buffer in large Final Dossier (3 Hidden -> Top 4 arrested)', () => {
    const uids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10'];
    const names = playersMap(uids);
    const res = resolveFinalDossier({
      livingUids: uids,
      hiddenUids: ['p8', 'p9', 'p10'],
      playerNames: names,
      voteSubs: {
        p1: { targetUids: ['p1', 'p8', 'p9'] },
        p2: { targetUids: ['p4', 'p8', 'p9'] },
        p3: { targetUids: ['p4', 'p8', 'p10'] },
        p4: { targetUids: ['p8', 'p9', 'p10'] },
        p5: { targetUids: ['p4', 'p9', 'p10'] },
        p6: { targetUids: ['p4', 'p8', 'p10'] },
        p7: { targetUids: ['p4', 'p8', 'p9'] },
      },
    });
    assert.equal(res.arrestCount, 4);
    assert.equal(res.winner, 'LOYAL');
  });

  it('resolves Final Dossier boundary tie with finalDayTraitorEdge favouring Hidden survival', () => {
    const uids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
    const res = resolveFinalDossier({
      livingUids: uids,
      hiddenUids: ['p5', 'p6'],
      playerNames: playersMap(uids),
      finalDayTraitorEdge: true,
      voteSubs: {
        p1: { targetUids: ['p5', 'p6'] },
        p2: { targetUids: ['p5', 'p3'] },
        p3: { targetUids: ['p5', 'p2'] },
        p4: { targetUids: ['p5', 'p6'] },
        p5: { targetUids: ['p1', 'p2'] },
      },
    });
    assert.equal(res.arrestCount, 2);
    assert.equal(res.winner, 'HIDDEN');
    assert.ok(res.arrestedUids.includes('p2'));
  });

  it('resolves 2-Step Fire Pit Step 2 (Trust the Room >50% vs 1 Final Suspect)', () => {
    const uids = ['p1', 'p2', 'p3'];
    const names = playersMap(uids);

    const trustClean = resolveFirePitStep2({
      livingUids: uids,
      hiddenUids: [],
      playerNames: names,
      voteSubs: {
        p1: { trustTheRoom: true },
        p2: { trustTheRoom: true },
        p3: { targetUid: 'p1' },
      },
    });
    assert.equal(trustClean.trustedRoom, true);
    assert.equal(trustClean.winner, 'LOYAL');

    const trustBlunder = resolveFirePitStep2({
      livingUids: uids,
      hiddenUids: ['p3'],
      playerNames: names,
      voteSubs: {
        p1: { trustTheRoom: true },
        p2: { trustTheRoom: true },
        p3: { trustTheRoom: true },
      },
    });
    assert.equal(trustBlunder.trustedRoom, true);
    assert.equal(trustBlunder.winner, 'HIDDEN');

    const banishCatch = resolveFirePitStep2({
      livingUids: uids,
      hiddenUids: ['p3'],
      playerNames: names,
      voteSubs: {
        p1: { targetUid: 'p3' },
        p2: { targetUid: 'p3' },
        p3: { targetUid: 'p1' },
      },
    });
    assert.equal(banishCatch.trustedRoom, false);
    assert.equal(banishCatch.eliminatedUid, 'p3');
    assert.equal(banishCatch.winner, 'LOYAL');
  });
});

describe('Rules v8.1 Phase 5 — Pop-up Keys & Simplified Host Setup', () => {
  it('formats phase-entry seen keys as ${gameId}:d${day}:${phase}', () => {
    assert.equal(phaseEntrySeenKey('abc123', 2, 'MIDDAY'), 'abc123:d2:MIDDAY');
    assert.equal(phaseEntrySeenKey('abc123', 5, 'FINALE'), 'abc123:d5:FINALE');
  });

  it('enforces Pure Alliances across all v8 presets while reading legacy preset names safely', () => {
    assert.equal(normalizePreset('standard'), 'tactical');
    assert.equal(normalizePreset('hardcore'), 'cutthroat');
    assert.equal(normalizePreset('unknown'), 'classic');

    for (const n of [4, 6, 7, 8, 10, 12, 20, 30]) {
      for (const p of ['classic', 'tactical', 'cutthroat'] as const) {
        const r = resolveGameRules(p, n);
        assert.equal(r.lastStandRecruit, false, `${p} ${n}p should not recruit`);
        assert.equal(r.neutralWildcard, false, `${p} ${n}p should not add neutral wildcard`);
      }
    }
  });
});
