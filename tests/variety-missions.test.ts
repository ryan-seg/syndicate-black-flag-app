import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  blindSketchLimit,
  blindStopTarget,
  deadMansTarget,
  normalizeWavelengthWord,
  parseBlindStopChoice,
  parseDeadMansChoice,
  parseWavelengthChoice,
  nextBlindStopRun,
  resolveBlindStopCommit,
  resolveDeadMansCommit,
  wavelengthTarget,
} from '../server/src/game/varietyMissions.ts';
import { resolveDilemmaMission } from '../server/src/dilemmaMissions.ts';
import { resolveV8Mission, v11MissionOptions } from '../server/src/game/socialMissions.ts';

describe('Variety mission helpers & scheduling', () => {
  it('normalizes wavelength words and parses choices safely', () => {
    assert.equal(normalizeWavelengthWord('  Coffee! '), 'coffee');
    assert.equal(normalizeWavelengthWord('Eggs'), 'egg');
    assert.equal(normalizeWavelengthWord('Glass'), 'glass');
    assert.equal(normalizeWavelengthWord('hot chocolate'), 'hot');
    for (const [a, b] of [['beaches', 'beach'], ['café', 'cafe'], ['glasses', 'glass'], ['Buses', 'bus'], ['berries', 'berry'], ['cookies', 'cookie'], ['Christmas', 'christmas'], ['été', 'ete']])
      assert.equal(normalizeWavelengthWord(a), b);
    assert.deepEqual(parseWavelengthChoice('sync:Coffee!'), { mode: 'sync', word: 'coffee' });
    assert.deepEqual(parseWavelengthChoice('ghost:eggs'), { mode: 'ghost', word: 'egg' });
    assert.equal(parseWavelengthChoice('bad:coffee'), null);
    assert.equal(wavelengthTarget(5), 3);
    assert.equal(wavelengthTarget(8), 4);
    assert.equal(wavelengthTarget(10), 5);
    assert.equal(wavelengthTarget(12), 6);
  });

  it('parses Blind Stop & Dead Man’s Switch choices and computes limits', () => {
    assert.deepEqual(parseBlindStopChoice('std:4950'), { mode: 'std', ms: 4950 });
    assert.deepEqual(parseBlindStopChoice('bullseye:99999'), { mode: 'bullseye', ms: 15000 });
    assert.equal(parseBlindStopChoice('std:nope'), null);
    assert.equal(blindStopTarget(5), 3);
    assert.equal(blindSketchLimit(5), 1);
    assert.equal(blindSketchLimit(8), 2);
    assert.equal(blindSketchLimit(12), 3);
    assert.equal(deadMansTarget(3), 10);
    assert.deepEqual(parseDeadMansChoice('bank:6'), { kind: 'bank', pts: 6 });
    assert.deepEqual(parseDeadMansChoice('bank:99'), { kind: 'bank', pts: 8 });
    assert.deepEqual(parseDeadMansChoice('bust'), { kind: 'bust' });
    assert.deepEqual(parseDeadMansChoice('short_circuit'), { kind: 'short_circuit' });
  });

  it('gates new missions behind varietyMissions in v11MissionOptions', () => {
    const recent = ['split_clues'];
    const off = v11MissionOptions(3, 8, 8, recent, { hasEvidencePhoto: true, hasVoiceClip: true });
    assert.ok(!off.includes('macro_crop'));
    assert.ok(!off.includes('blind_sketch'));

    const on = v11MissionOptions(3, 8, 8, recent, {
      hasEvidencePhoto: true,
      hasVoiceClip: true,
      varietyMissions: true,
    });
    assert.ok(on.includes('macro_crop'));
    assert.ok(on.includes('reversed_tape'));
    assert.ok(on.includes('blind_sketch'));
    assert.ok(on.includes('wavelength'));
    assert.ok(on.includes('blind_stop'));

    const squad = v11MissionOptions(2, 8, 8, [], { varietyMissions: true });
    assert.ok(squad.includes('dead_mans_switch'));
  });

  it('keeps 8+p Day 1 as squads, puts Split Clues on Day 3, and opens Day 4 for 8–11p and Day 3 varietyDay for 4–7p', () => {
    assert.deepEqual(v11MissionOptions(1, 8, 8, [], { varietyMissions: true }), [
      'alibi_lineup',
      'pecking_order',
    ]);
    assert.deepEqual(v11MissionOptions(3, 8, 8, [], { varietyMissions: true }), ['split_clues']);

    const day4 = v11MissionOptions(4, 8, 8, ['split_clues'], { varietyMissions: true, fakeArtist: true });
    for (const id of [
      'the_hot_seat',
      'the_dragnet',
      'the_safe_harbour',
      'blind_sketch',
      'wavelength',
      'blind_stop',
      'fake_artist',
    ]) {
      assert.ok(day4.includes(id), `expected ${id} on 8p Day 4`);
    }

    const smallDay3 = v11MissionOptions(3, 5, 5, ['split_clues'], { varietyDay: 3, varietyMissions: true });
    assert.ok(smallDay3.includes('blind_sketch'));
    assert.ok(smallDay3.includes('wavelength'));
    assert.ok(smallDay3.includes('blind_stop'));
  });
});

describe('Variety mission resolution', () => {
  const living = ['a', 'b', 'c', 'd', 'h1'];
  const names = { a: 'Alice', b: 'Bob', c: 'Cara', d: 'Dan', h1: 'Hector' };
  const factions = { a: 'LOYAL', b: 'LOYAL', c: 'LOYAL', d: 'LOYAL', h1: 'HIDDEN' } as const;

  const baseCtx = (missionId: any, submissions: Record<string, any>, extra: Record<string, any> = {}) => ({
    missionId,
    squadUids: living,
    submissions,
    factions: { ...factions },
    playerNames: names,
    rewardMode: 'direct_perks' as const,
    failDangerDelta: 15,
    dailyMissionCap: 30,
    livingUids: living,
    evidenceAuthorUid: 'b',
    wiretapAuthorUid: 'c',
    macroCropReveal: { imageDataUrl: 'data:image/jpeg;base64,FULL', caption: 'Mug — Bob' },
    reversedTapeReveal: { audioDataUrl: 'data:audio/webm;base64,ORIG', mimeType: 'audio/webm', caption: 'Owl — Cara' },
    buildBlurryIntel: () => 'blurry clue',
    ...extra,
  });

  it('Macro Crop and Reversed Tape attach full photo / original audio reveals', () => {
    const mc = resolveV8Mission(
      baseCtx('macro_crop', {
        a: { choice: 'crowd', targetUid: 'b' },
        b: { choice: 'crowd', targetUid: 'b' },
        c: { choice: 'snipe', targetUid: 'b' },
        d: { choice: 'crowd', targetUid: 'b' },
        h1: { choice: 'crowd', targetUid: 'a' },
      })
    );
    assert.equal(mc.passed, true);
    assert.equal(mc.revealPhoto?.caption, 'Mug — Bob');
    assert.match(mc.publicSummary, /Owner: Bob/);
    assert.deepEqual(mc.rewards.map((r) => r.uid), ['c']);

    const rt = resolveV8Mission(
      baseCtx('reversed_tape', {
        a: { choice: 'crowd', targetUid: 'c' },
        b: { choice: 'crowd', targetUid: 'c' },
        c: { choice: 'crowd', targetUid: 'a' },
        d: { choice: 'snipe', targetUid: 'c' },
        h1: { choice: 'muddy', targetUid: 'c' },
      })
    );
    assert.equal(rt.passed, false);
    assert.equal(rt.hiddenCausedFailure, true);
    assert.equal(rt.revealAudio?.caption, 'Owl — Cara');
    assert.match(rt.publicSummary, /Voice: Cara/);
  });

  it('Blind Sketch keeps gallery in lobby order and masks Smudge as Submitted Straight', () => {
    const mk = (extra: Record<string, string>) =>
      Object.fromEntries(
        living.map((u, i) => [u, { choice: extra[u] ?? 'straight', sketchDataUrl: `data:image/png;base64,S${i}` }])
      );

    const pass = resolveV8Mission(baseCtx('blind_sketch', mk({ a: 'best_in_show' })));
    assert.equal(pass.passed, true);
    assert.deepEqual(pass.sketches?.map((s) => s.uid), living);
    assert.equal(pass.rewards[0]?.uid, 'a');

    const fail = resolveV8Mission(baseCtx('blind_sketch', mk({ a: 'best_in_show', h1: 'smudge' })));
    assert.equal(fail.passed, false);
    assert.equal(fail.hiddenCausedFailure, true);
    assert.equal(fail.nearMiss, true);
    assert.equal(fail.publicReveals.find((r) => r.uid === 'h1')?.display, 'Sketched');
  });

  it('Wavelength rewards matching Sync clusters, Wildcard exact pairs, and hides Ghost Word on fail', () => {
    const pass = resolveV8Mission(
      baseCtx('wavelength', {
        a: { choice: 'sync:coffee' },
        b: { choice: 'sync:coffees' },
        c: { choice: 'sync:coffee' },
        d: { choice: 'wildcard:toast' },
        h1: { choice: 'wildcard:toast' },
      })
    );
    assert.equal(pass.passed, true);
    const wcWinners = pass.rewards.filter((r) => r.perk === 'ledger');
    assert.equal(wcWinners.length, 1);
    assert.ok(wcWinners[0].uid === 'd' || wcWinners[0].uid === 'h1');

    const fail = resolveV8Mission(
      baseCtx('wavelength', {
        a: { choice: 'sync:coffee' },
        b: { choice: 'sync:coffee' },
        c: { choice: 'sync:tea' },
        d: { choice: 'sync:milk' },
        h1: { choice: 'ghost:coffee' },
      })
    );
    assert.equal(fail.passed, false);
    assert.equal(fail.hiddenCausedFailure, true);
    assert.equal(fail.nearMiss, true);
    assert.equal(fail.publicReveals.find((r) => r.uid === 'h1')?.display, 'Coffee');
  });

  it('Blind Stop scores honestly and awards Bullseye winner over closest standard run', () => {
    const pass = resolveV8Mission(
      baseCtx('blind_stop', {
        a: { choice: 'std:5000' },
        b: { choice: 'bullseye:5200' },
        c: { choice: 'std:4600' },
        d: { choice: 'std:3900' },
        h1: { choice: 'std:6200' },
      })
    );
    assert.equal(pass.passed, true);
    assert.equal(pass.rewards[0]?.uid, 'b');
    assert.equal(pass.publicReveals.find((r) => r.uid === 'h1')?.display, '6.20s ✗');
  });

  it('Dead Man’s Switch runs as a squad mission and disguises Short-Circuit as Overloaded (0)', () => {
    const squad = ['a', 'b', 'h1'];
    const pass = resolveV8Mission(
      baseCtx(
        'dead_mans_switch',
        { a: { choice: 'bank:7' }, b: { choice: 'bank:5' }, h1: { choice: 'bank:0' } },
        { squadUids: squad }
      )
    );
    assert.equal(pass.passed, true);
    assert.equal(pass.rewards[0]?.uid, 'a');
    assert.ok(pass.privateIntelByUid.a?.length === 1);

    const fail = resolveV8Mission(
      baseCtx(
        'dead_mans_switch',
        { a: { choice: 'bank:4' }, b: { choice: 'bank:4' }, h1: { choice: 'short_circuit' } },
        { squadUids: squad }
      )
    );
    assert.equal(fail.passed, false);
    assert.equal(fail.dangerDelta, 15);
    assert.equal(fail.nearMiss, true);
    assert.equal(fail.hiddenCausedFailure, true);
    assert.equal(fail.publicReveals.find((r) => r.uid === 'h1')?.display, 'Overloaded (0)');
  });

  it('Anti-cheat hardening: tactile commit verification, wildcard cap, and valid location checks', () => {
    assert.deepEqual(
      resolveDeadMansCommit({ rawCharge: 6.4, overloadAt: 7, shortCircuit: false, isHidden: false }),
      { choice: 'bank:6', outcome: 'bank', pts: 6 }
    );
    assert.deepEqual(
      resolveDeadMansCommit({ rawCharge: 7.1, overloadAt: 7, shortCircuit: false, isHidden: false }),
      { choice: 'bust', outcome: 'bust', pts: 0 }
    );
    assert.deepEqual(
      resolveDeadMansCommit({ rawCharge: 5.2, overloadAt: 7, shortCircuit: true, isHidden: true }),
      { choice: 'short_circuit', outcome: 'short_circuit', pts: 0 }
    );
    assert.deepEqual(
      resolveDeadMansCommit({ rawCharge: 5.2, overloadAt: 7, shortCircuit: true, isHidden: false }),
      { choice: 'bank:5', outcome: 'bank', pts: 5 }
    );

    const legitStop = resolveBlindStopCommit({
      mode: 'bullseye',
      clientMs: 6450,
      serverStartedAt: 1000,
      nowMs: 7600,
      targetMs: 6500,
    });
    assert.equal(legitStop.finalMs, 6450);
    assert.equal(legitStop.hit, true);

    const forgedStop = resolveBlindStopCommit({
      mode: 'bullseye',
      clientMs: 4000,
      serverStartedAt: 1000,
      nowMs: 11000,
      targetMs: 6500,
    });
    assert.equal(forgedStop.finalMs, 10000);
    assert.equal(forgedStop.hit, false);

    const customTargetRes = resolveV8Mission(
      baseCtx(
        'blind_stop',
        {
          a: { choice: 'bullseye:6450' },
          b: { choice: 'std:5050' },
          c: { choice: 'std:5900' },
          d: { choice: 'std:2000' },
          h1: { choice: 'std:1000' },
        },
        { blindStopTargets: { a: 6500, b: 5000, c: 5500, d: 6000, h1: 7000 } }
      )
    );
    assert.equal(customTargetRes.passed, true);
    assert.equal(customTargetRes.publicReveals.find((r) => r.uid === 'a')?.display, '6.45s / 6.50s ✓ (Bullseye)');

    const wildcardCap = resolveV8Mission(
      baseCtx('wavelength', {
        a: { choice: 'wildcard:owl' },
        b: { choice: 'wildcard:owl' },
        c: { choice: 'wildcard:fox' },
        d: { choice: 'wildcard:fox' },
        h1: { choice: 'sync:cat' },
      })
    );
    assert.equal(wildcardCap.rewards.filter((r) => r.perk === 'ledger').length, 1);

    const harbour = resolveV8Mission(
      baseCtx('the_safe_harbour', {
        a: { choice: 'house_99' },
        b: { choice: 'house_1' },
        c: { choice: 'house_2' },
        d: { choice: 'house_3' },
        h1: { choice: 'house_99', targetUid: 'house_1' },
      })
    );
    for (const r of harbour.publicReveals) {
      assert.doesNotMatch(r.display, /HOUSE 99/);
    }

    const safehouse = resolveDilemmaMission({
      missionId: 'safehouse_drop',
      squadUids: ['a', 'b', 'h1'],
      submissions: { a: { choice: 'mars' }, b: { choice: 'docks' }, h1: { choice: 'cellar' } },
      factions: { a: 'LOYAL', b: 'LOYAL', h1: 'HIDDEN' },
      playerNames: names,
      rewardMode: 'direct_perks',
      failDangerDelta: 15,
      livingUids: living,
      safehouseLayout: { trap: 'docks', stash: 'cellar', safe: ['clocktower', 'greenhouse'] },
    });
    assert.ok(safehouse.publicReveals.every((r) => r.display !== 'Mars'));
  });
});

describe('One-shot missions are fair', () => {
  it('a slow connection does not turn a good stop into a miss', () => {
    const r = resolveBlindStopCommit({ mode: 'std', clientMs: 5000, serverStartedAt: 0, nowMs: 8500, targetMs: 5000 });
    assert.deepEqual([r.finalMs, r.hit], [5000, true]);
    // A time that hasn't happened yet is never believed
    assert.equal(resolveBlindStopCommit({ mode: 'std', clientMs: 5000, serverStartedAt: 0, nowMs: 1000, targetMs: 5000 }).hit, false);
  });

  it('reloading carries on the same clock, with one fresh start if it ran out unsent', () => {
    const first = { startedAt: 1000, targetMs: 6000, delayMs: 700 };
    const later = (now: number) => ({ startedAt: now + 900, targetMs: 4500, delayMs: 900 });
    assert.equal(nextBlindStopRun(null, first, 300), first);
    assert.equal(nextBlindStopRun(first, later(5000), 5000), first);
    const again = nextBlindStopRun(first, later(60_000), 60_000);
    assert.deepEqual(again, { startedAt: 60_900, targetMs: 6000, delayMs: 900, restarted: true });
    assert.equal(nextBlindStopRun(again, later(200_000), 200_000), again);
  });

  it('in the vault, a careful team passes and one saboteur makes the others gamble', () => {
    for (const size of [3, 4, 5]) {
      assert.ok(4 * size >= deadMansTarget(size));
      assert.ok(4 * (size - 1) < deadMansTarget(size));
      assert.ok(5 * (size - 1) >= deadMansTarget(size));
    }
  });
});
