import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  FAKE_ARTIST_MIN,
  dealFakeArtist,
  readSketch,
  sketchGallery,
  pickEvidencePhotoCard,
  pickWiretapCard,
} from '../server/src/game/mediaMissions.ts';
import { resolveV8Mission, v11MissionOptions } from '../server/src/game/socialMissions.ts';

describe('Media & Sketch Mission helpers', () => {
  it('pickEvidencePhotoCard returns null when absent and never reuses an author', () => {
    const living = ['a', 'b', 'c'];
    assert.equal(pickEvidencePhotoCard({}, living), null);

    const intake = {
      a: { evidencePhoto: { promptId: 'photo_mug', prompt: 'Mug', imageDataUrl: 'data:image/jpeg;base64,AAA' } },
      b: { evidencePhoto: { promptId: 'photo_desk', prompt: 'Desk', imageDataUrl: 'data:image/jpeg;base64,BBB' } },
      dead: { evidencePhoto: { promptId: 'photo_keys', prompt: 'Keys', imageDataUrl: 'data:image/jpeg;base64,CCC' } },
    };
    const picked = pickEvidencePhotoCard(intake, living, ['a'], () => 0);
    assert.equal(picked?.authorUid, 'b');
    assert.equal(picked?.imageDataUrl, 'data:image/jpeg;base64,BBB');

    assert.equal(pickEvidencePhotoCard(intake, living, ['a', 'b']), null);

    // Oversized / non-data URLs are ignored
    const bad = { a: { evidencePhoto: { promptId: 'x', prompt: 'x', imageDataUrl: 'https://evil.example/a.jpg' } } };
    assert.equal(pickEvidencePhotoCard(bad, ['a']), null);
  });

  it('pickWiretapCard returns null when absent, picks pitchRate, and never reuses an author', () => {
    const living = ['a', 'b'];
    assert.equal(pickWiretapCard({}, living), null);

    const intake = {
      a: { voiceClip: { promptId: 'sfx_owl', prompt: 'Owl', audioDataUrl: 'data:audio/webm;base64,AAA', mimeType: 'audio/webm' } },
      b: { voiceClip: { promptId: 'line_tea', prompt: 'Tea', audioDataUrl: 'data:audio/mp4;base64,BBB', mimeType: 'audio/mp4' } },
    };
    const low = pickWiretapCard(intake, living, ['a'], () => 0.1);
    assert.equal(low?.authorUid, 'b');
    assert.equal(low?.pitchRate, 0.82);

    const high = pickWiretapCard(intake, living, ['a'], () => 0.9);
    assert.equal(high?.authorUid, 'b');
    assert.equal(high?.pitchRate, 1.22);
    assert.equal(pickWiretapCard(intake, living, ['a', 'b']), null);
  });

  it('pickEvidencePhotoCard and pickWiretapCard pass through pre-baked crop and audio URLs', () => {
    const intake = {
      a: {
        evidencePhoto: {
          promptId: 'photo_mug',
          prompt: 'Mug',
          imageDataUrl: 'data:image/jpeg;base64,FULL',
          macroCropDataUrl: 'data:image/jpeg;base64,CROP',
        },
        voiceClip: {
          promptId: 'sfx_owl',
          prompt: 'Owl',
          audioDataUrl: 'data:audio/webm;base64,ORIG',
          mimeType: 'audio/webm',
          reversedAudioDataUrl: 'data:audio/wav;base64,REV',
          pitchedAudioDataUrl: 'data:audio/wav;base64,PITCH',
        },
      },
    };
    const photo = pickEvidencePhotoCard(intake, ['a'], [], () => 0);
    assert.equal(photo?.macroCropDataUrl, 'data:image/jpeg;base64,CROP');
    const clip = pickWiretapCard(intake, ['a'], [], () => 0);
    assert.equal(clip?.reversedAudioDataUrl, 'data:audio/wav;base64,REV');
    assert.equal(clip?.pitchedAudioDataUrl, 'data:audio/wav;base64,PITCH');
  });

  it('dealFakeArtist gives Loyal the secret word, Hidden 4 candidates, and uses rng instead of gameId/day', () => {
    const members = ['a', 'b', 'c', 'h1'];
    const factions = { a: 'LOYAL', b: 'LOYAL', c: 'NEUTRAL', h1: 'HIDDEN' } as const;
    const dealt = dealFakeArtist(members, { ...factions }, 'game-123', 4, () => 0.1);
    const other = dealFakeArtist(members, { ...factions }, 'game-123', 4, () => 0.9);

    assert.notEqual(dealt.secretWord, other.secretWord);
    assert.equal(dealt.cardsByUid.a.word, dealt.secretWord);
    assert.equal(dealt.cardsByUid.a.candidates, null);
    assert.equal(dealt.cardsByUid.c.word, dealt.secretWord);
    assert.equal(dealt.cardsByUid.h1.word, null);
    assert.equal(dealt.cardsByUid.h1.candidates?.length, 4);
    assert.ok(dealt.cardsByUid.h1.candidates?.includes(dealt.secretWord));
  });

  it('v11MissionOptions gates evidence_locker, the_wiretap, and fake_artist on whole-group days after Split Clues', () => {
    const recent = ['split_clues'];
    const none = v11MissionOptions(3, 8, 8, recent, {});
    assert.ok(!none.includes('evidence_locker'));
    assert.ok(!none.includes('the_wiretap'));
    assert.ok(!none.includes('fake_artist'));

    const all = v11MissionOptions(3, 8, 8, recent, {
      hasEvidencePhoto: true,
      hasVoiceClip: true,
      fakeArtist: true,
    });
    assert.ok(all.includes('evidence_locker'));
    assert.ok(all.includes('the_wiretap'));
    assert.ok(all.includes('fake_artist'));

    const tooSmall = v11MissionOptions(4, 5, FAKE_ARTIST_MIN - 1, recent, { fakeArtist: true });
    assert.ok(!tooSmall.includes('fake_artist'));
  });
});

describe('Media & Sketch Mission resolution', () => {
  const living = ['a', 'b', 'c', 'd', 'h1'];
  const names = { a: 'Alice', b: 'Bob', c: 'Cara', d: 'Dan', h1: 'Hector' };
  const factions = { a: 'LOYAL', b: 'LOYAL', c: 'LOYAL', d: 'LOYAL', h1: 'HIDDEN' } as const;

  const baseCtx = (missionId: 'evidence_locker' | 'the_wiretap' | 'fake_artist', submissions: Record<string, any>) => ({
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
    fakeArtistWord: 'Lighthouse',
    buildBlurryIntel: () => 'clue',
  });

  it('resolves evidence_locker and the_wiretap with crowd pass, snipe reward, self-snipe block, and muddy sabotage', () => {
    const pass = resolveV8Mission(
      baseCtx('evidence_locker', {
        a: { choice: 'crowd', targetUid: 'b' },
        b: { choice: 'snipe', targetUid: 'b' }, // photographer self-snipe yields nothing
        c: { choice: 'crowd', targetUid: 'b' },
        d: { choice: 'snipe', targetUid: 'b' },
        h1: { choice: 'crowd', targetUid: 'b' },
      })
    );
    assert.equal(pass.passed, true);
    assert.match(pass.publicSummary, /Photographer: Bob/);
    assert.deepEqual(pass.rewards.map((r) => r.uid), ['d']);

    const fail = resolveV8Mission(
      baseCtx('the_wiretap', {
        a: { choice: 'crowd', targetUid: 'c' },
        b: { choice: 'crowd', targetUid: 'c' },
        c: { choice: 'crowd', targetUid: 'a' },
        d: { choice: 'snipe', targetUid: 'c' },
        h1: { choice: 'muddy', targetUid: 'c' }, // cancels 1 crowd vote -> 1 < 2 needed
      })
    );
    assert.equal(fail.passed, false);
    assert.equal(fail.hiddenCausedFailure, true);
    assert.match(fail.publicSummary, /Voice: Cara/);
    assert.ok(fail.publicReveals.every((r) => !/\((Crowd|Snipe)\)$/.test(r.display)));
    assert.equal(fail.rewards[0]?.uid, 'd');
  });

  it('resolves fake_artist keeping sketches in livingUids order on both pass and fail', () => {
    const mk = (targetForAll: string) =>
      Object.fromEntries(
        living.map((u, i) => [
          u,
          { choice: 'accuse', targetUid: targetForAll === u ? 'a' : targetForAll, sketchDataUrl: `data:image/png;base64,SKETCH${i}` },
        ])
      );

    const pass = resolveV8Mission(baseCtx('fake_artist', mk('h1')));
    assert.equal(pass.passed, true);
    assert.equal(pass.dangerDelta, 0);
    assert.match(pass.publicSummary, /Secret word: Lighthouse/);
    assert.deepEqual(pass.sketches?.map((s) => s.uid), living);
    assert.ok(pass.rewards.length === 1);
    assert.ok(['a', 'b', 'c', 'd'].includes(pass.rewards[0].uid));

    const fail = resolveV8Mission(baseCtx('fake_artist', mk('a')));
    assert.equal(fail.passed, false);
    assert.equal(fail.dangerDelta, 30);
    assert.deepEqual(fail.publicReveals, []);
    assert.match(fail.publicSummary, /Secret word: Lighthouse/);
    assert.deepEqual(fail.sketches?.map((s) => s.uid), living);
  });
});

describe('The Fake Artist drawings', () => {
  it('shows nobody the drawings until they have locked in their own', () => {
    const png = 'data:image/png;base64,AAAA';
    const stored = { a: png, b: '' };
    const names = { a: 'Ann', b: 'Bob', c: 'Cat' };
    assert.deepEqual(sketchGallery(stored, 'c', ['a', 'b', 'c'], names), { locked: false, sketches: [] });
    assert.deepEqual(sketchGallery(null, 'c', ['c'], names), { locked: false, sketches: [] });
    // Skipping counts as locking in, but shows no drawing
    assert.deepEqual(sketchGallery(stored, 'b', ['a', 'b', 'c'], names), {
      locked: true,
      sketches: [{ uid: 'a', name: 'Ann', dataUrl: png }],
    });
    assert.equal(readSketch(png), png);
    assert.equal(readSketch(''), '');
    assert.equal(readSketch('https://example.com/x.png'), null);
    assert.equal(readSketch(`data:image/png;base64,${'A'.repeat(60_000)}`), null);
  });
});
