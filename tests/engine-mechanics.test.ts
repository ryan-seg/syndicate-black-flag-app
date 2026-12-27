// Game-mechanics tests for the authoritative server engine (server/src/engine.ts):
// mission payouts, ballots, night actions, endings and the organiser's Back button.
// Needs the server dependencies: `npm --prefix server install`.
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { GAME_ID, makeGame } from './helpers/gameFixture.ts';

const engine = await import('../server/src/engine.ts');
const { MISSION_CATALOG } = await import('../server/src/missionCatalog.ts');

let db: FakeRtdb;
const seed = (game: any) => db.ref(`games/${GAME_ID}`).set(game);
const readGame = async () => (await db.ref(`games/${GAME_ID}`).get()).val();
const advance = (opts?: any) => engine.advanceGamePhaseServer(GAME_ID, opts);

beforeEach(() => {
  db = new FakeRtdb();
  engine.setEngineDatabase(() => db as any);
});
afterEach(() => engine.setEngineDatabase(null));

function middayGame(missionId: string, members: string[], missionSubs: Record<string, any>, extra?: (g: any) => void) {
  return makeGame({
    phase: 'MIDDAY',
    day: 2,
    submissions: { day_2: { mission: missionSubs } },
    extra: (g) => {
      g.public.currentSquads = [
        { squadId: 'sq_2_1', name: 'Crew A', memberUids: members, leadUid: members[0], missionId },
      ];
      extra?.(g);
    },
  });
}

describe('Silent Veto: a fake surrender (u1 is a Traitor)', () => {
  // u1 fakes, and still sends a ballot with a reason that evening
  const play = async (choices: Record<string, string>) => {
    await seed(
      middayGame(
        'silent_veto',
        ['u1', 'u3', 'u4'],
        Object.fromEntries(Object.entries(choices).map(([u, choice]) => [u, { choice }])),
        (g) => (g.config.rulesVersion = 11)
      )
    );
    await advance({ force: true });
    assert.equal((await readGame()).public.phase, 'EVENING');
    await db.ref(`games/${GAME_ID}/submissions/day_2/vote`).set({
      u1: { targetUid: 'u5', reason: 'hunch' },
      u3: { targetUid: 'u5', reason: 'hunch' },
      u4: { targetUid: 'u6' },
      u6: { targetUid: 'u4' },
      u7: { targetUid: 'u5' },
      u8: { targetUid: 'u5' }, // no tie, so no revote
    });
    await advance({ force: true });
    const g = await readGame();
    const day = g.public.history.days['2'];
    const row = (uid: string) => {
      const { voterUid, voterName, ...rest } = day.voteRevealOrder.find((v: any) => v.voterUid === uid);
      return rest;
    };
    return { g, row };
  };

  it('looks the same as a real one in the vote list when the team passes', async () => {
    const { g, row } = await play({ u1: 'phantom_martyr', u3: 'surrender_vote', u4: 'keep_vote' });
    assert.deepEqual(row('u1'), row('u3'));
    assert.equal(row('u1').targetUid ?? null, null);
    assert.equal(row('u4').targetUid, 'u6');
    assert.equal(g.public.players.u1.afkMisses, g.public.players.u3.afkMisses);
  });

  it('still lets them vote when the team fails, because they are shown as keeping it', async () => {
    const { row } = await play({ u1: 'phantom_martyr', u3: 'keep_vote', u4: 'keep_vote' });
    assert.equal(row('u1').targetUid, 'u5');
    assert.equal(row('u3').targetUid, 'u5');
  });
});

describe('Mission payouts match the mission cards', () => {
  const dilemmaId = 'the_gold_carriage';
  const dilemma = MISSION_CATALOG[dilemmaId].dilemma!;

  it('pays the advertised safe and bold amounts on a clean dilemma, and nothing to no-shows', async () => {
    await seed(
      middayGame(dilemmaId, ['u3', 'u4', 'u5'], {
        u3: { choice: dilemma.safeOption, sabotage: false },
        u4: { choice: dilemma.boldOption, sabotage: false },
      })
    );
    await advance();
    const g = await readGame();
    assert.equal(g.public.players.u3.dirtyCash, 100 + dilemma.safeCash);
    assert.equal(g.public.players.u4.dirtyCash, 100 + dilemma.boldCash);
    assert.equal(g.public.players.u5.dirtyCash, 100, 'no submission, no pay');
    const ledger = (uid: string) => (g.secrets[uid].powerResults || []).map((r: any) => r.summary).join(' | ');
    assert.match(ledger('u3'), new RegExp(`\\+${dilemma.safeCash} Dirty Cash`));
    assert.match(ledger('u5'), /no mission submitted/);
  });

  it('still pays the safe choice when the squad is sabotaged, and nothing for the bold one', async () => {
    await seed(
      middayGame(dilemmaId, ['u1', 'u3', 'u4'], {
        u1: { choice: dilemma.boldOption, sabotage: true },
        u3: { choice: dilemma.safeOption, sabotage: false },
        u4: { choice: dilemma.boldOption, sabotage: false },
      })
    );
    await advance();
    const g = await readGame();
    assert.equal(g.public.history.days['2'].squadResults.sq_2_1.outcome, 'SABOTAGED');
    assert.equal(g.public.players.u3.dirtyCash, 100 + dilemma.safeCash);
    assert.equal(g.public.players.u4.dirtyCash, 100);
  });

  it('pays the full reward only for a verified puzzle solve', async () => {
    const wordleId = Object.keys(MISSION_CATALOG).find(
      (id) => MISSION_CATALOG[id].gameKind === 'wordle_puzzle'
    )!;
    const target = engine.wordleTargetFor(wordleId, 2, 'sq_2_1');
    const full = MISSION_CATALOG[wordleId].cleanRewardCash;
    await seed(
      middayGame(wordleId, ['u3', 'u4', 'u5'], {
        u3: { choice: `SOLVED:${target}`, sabotage: false },
        u4: { choice: 'SOLVED:FAKED', sabotage: false },
        u5: { choice: 'ATTEMPT:CRANE', sabotage: false },
      })
    );
    await advance();
    const g = await readGame();
    assert.equal(g.public.players.u3.dirtyCash, 100 + full);
    assert.equal(g.public.players.u4.dirtyCash, 100 + Math.round(full * 0.75), 'claimed solve is not trusted');
    assert.equal(g.public.players.u5.dirtyCash, 100 + Math.round(full * 0.75));
  });

  it('uses the mission’s own threshold range', async () => {
    const id = Object.keys(MISSION_CATALOG).find((k) => MISSION_CATALOG[k].gameKind === 'threshold_sum')!;
    const { minPerPlayer, maxPerPlayer } = MISSION_CATALOG[id].thresholdTarget!;
    const pick = Math.round((minPerPlayer + maxPerPlayer) / 2);
    await seed(
      middayGame(id, ['u3', 'u4'], {
        u3: { choice: `NUM:${pick}`, sabotage: false },
        u4: { choice: `NUM:${pick}`, sabotage: false },
      })
    );
    await advance();
    const g = await readGame();
    assert.match(g.public.history.days['2'].squadResults.sq_2_1.summary, /Hit threshold/);
    assert.equal(g.public.players.u3.dirtyCash, 100 + MISSION_CATALOG[id].cleanRewardCash);
  });

  it('makes a Counter-Intel delayed sabotage look exactly like a clean mission today', async () => {
    const id = 'the_armoury_run';
    const reward = MISSION_CATALOG[id].cleanRewardCash;
    await seed(
      middayGame(
        id,
        ['u1', 'u3'],
        { u1: { choice: 'x', sabotage: true }, u3: { choice: 'x', sabotage: false } },
        (g) => {
          g.serverMeta.delaySabotageActive = true;
        }
      )
    );
    await advance();
    const g = await readGame();
    const result = g.public.history.days['2'].squadResults.sq_2_1;
    assert.equal(result.outcome, 'CLEAN');
    assert.equal(g.public.dangerMeter, 15, 'danger cooled like a clean squad');
    assert.equal(g.public.players.u3.dirtyCash, 100 + reward, 'squad paid like a clean squad');
    assert.equal(g.serverMeta.delayedDangerPending, 25, 'full sabotage swing (+20 and the -5) lands at dawn');
    assert.equal(g.serverMeta.delaySabotageActive, false);
  });
});

describe('Evening ballots', () => {
  const evening = (votes: Record<string, any>, extra?: (g: any) => void) =>
    makeGame({
      phase: 'EVENING',
      day: 2,
      statuses: { u8: 'ELIMINATED' },
      submissions: { day_2: { vote: votes } },
      extra,
    });

  it('ignores votes for eliminated players and self-votes', async () => {
    await seed(
      evening({
        u1: { targetUid: 'u8' },
        u2: { targetUid: 'u2' },
        u3: { targetUid: 'u5' },
        u4: { targetUid: 'u5' },
      })
    );
    await advance();
    const g = await readGame();
    assert.equal(g.public.history.days['2'].eliminatedUid, 'u5');
    assert.equal(g.public.players.u8.status, 'ELIMINATED');
    const u1 = g.public.history.days['2'].voteRevealOrder.find((b: any) => b.voterUid === 'u1');
    assert.equal(u1.targetName, 'No vote');
  });

  it('lets the Captain break a tie only by having voted for one of the tied players', async () => {
    const pirates = (g: any) => {
      g.config.theme = 'pirates';
      g.public.captainUid = 'u6';
    };
    await seed(
      evening(
        { u1: { targetUid: 'u4' }, u2: { targetUid: 'u4' }, u3: { targetUid: 'u5' }, u6: { targetUid: 'u5' } },
        pirates
      )
    );
    await advance();
    assert.equal((await readGame()).public.history.days['2'].eliminatedUid, 'u5');

    await seed(
      evening(
        { u1: { targetUid: 'u4' }, u2: { targetUid: 'u4' }, u3: { targetUid: 'u5' }, u7: { targetUid: 'u5' } },
        pirates
      )
    );
    await advance();
    const g = await readGame();
    assert.equal(g.public.history.days['2'].eliminatedUid ?? null, null, 'captain abstained: tie stands');
    assert.equal(g.public.dangerMeter, 25); // a tie adds a flat +5
  });

  it('penalises a day where no ballots count at all', async () => {
    await seed(evening({}));
    await advance();
    const g = await readGame();
    assert.equal(g.public.history.days['2'].eliminatedUid ?? null, null);
    assert.equal(g.public.dangerMeter, 25); // a tie adds a flat +5
  });

  it('keeps voters anonymous in the public record on anonymous-ballot days', async () => {
    await seed(
      evening({ u3: { targetUid: 'u5' }, u4: { targetUid: 'u5' } }, (g) => {
        g.public.activeEventId = 'citywide_blackout';
      })
    );
    await advance();
    const g = await readGame();
    const pubOrder = g.public.history.days['2'].voteRevealOrder;
    assert.ok(pubOrder.every((b: any) => b.voterUid.startsWith('anon_')));
    assert.ok(!JSON.stringify(pubOrder).includes('Player 3'));
    assert.ok(g.serverMeta.ballots.day_2.some((b: any) => b.voterUid === 'u3'));
  });
});

describe('Night actions', () => {
  const night = (subs: Record<string, any>, extra?: (g: any) => void, statuses?: any) =>
    makeGame({ phase: 'NIGHT', day: 2, statuses, submissions: { day_2: { night: subs } }, extra });

  it('only recruits when a majority of the acting Hidden choose the Flip', async () => {
    await seed(
      night(
        { u1: { targetUid: 'u3', useFlip: true }, u2: { targetUid: 'u4' } },
        (g) => (g.public.flipUnlocked = true)
      )
    );
    await advance();
    let g = await readGame();
    assert.ok(!Object.values<any>(g.secrets).some((s) => s.isRecruited), 'split team: no flip');
    assert.equal(
      Object.values<any>(g.public.players).filter((p) => p.status === 'ELIMINATED').length,
      1,
      'a normal hit happens instead'
    );

    await seed(
      night(
        { u1: { targetUid: 'u3', useFlip: true }, u2: { targetUid: 'u3', useFlip: true } },
        (g) => (g.public.flipUnlocked = true)
      )
    );
    await advance();
    g = await readGame();
    assert.equal(g.secrets.u3.faction, 'HIDDEN');
    assert.equal(g.public.players.u3.status, 'ACTIVE');
  });

  it('reveals the faction of a player eliminated by a second hit in Compromise mode', async () => {
    await seed(
      night(
        { u1: { targetUid: 'u3' }, u2: { targetUid: 'u3' } },
        (g) => (g.config.scaling.nightMode = 'COMPROMISE'),
        { u3: 'COMPROMISED' }
      )
    );
    await advance();
    const g = await readGame();
    assert.equal(g.public.players.u3.status, 'ELIMINATED');
    assert.equal(g.public.players.u3.revealedFaction, 'LOYAL');
  });

  const withSpecialists = (g: any) => {
    g.config.preset = 'classic';
    g.config.progressiveUnlocks = false;
    g.config.wildcardsEnabled = false;
    g.config.signatureMechanicEnabled = false;
    g.config.gossipEnabled = false;
    g.secrets.u5.roleId = 'wiretap';
  };

  it('scans the squad the chosen player served in', async () => {
    await seed(
      night({ u5: { targetUid: 'u6', inspectorMode: 'squad' } }, (g) => {
        withSpecialists(g);
        g.public.currentSquads = [
          { squadId: 'sq_2_1', name: 'Crew A', memberUids: ['u3', 'u4', 'u5'], missionId: 'the_laundry' },
          { squadId: 'sq_2_2', name: 'Crew B', memberUids: ['u6', 'u1', 'u2'], missionId: 'the_laundry' },
        ];
      })
    );
    await advance();
    const g = await readGame();
    assert.match(g.secrets.u5.powerResults.at(-1).summary, /Crew B contained 2 Undercover Agent\(s\)/);
  });

  it('inspects the real ballot even on an anonymous day', async () => {
    await seed(
      night({ u5: { targetUid: 'u6', inspectorMode: 'ballot' } }, (g) => {
        withSpecialists(g);
        g.public.history.days['2'].voteRevealOrder = [
          { voterUid: 'anon_1', voterName: 'Ballot #1', targetUid: 'u4', targetName: 'Player 4' },
        ];
        g.serverMeta.ballots = {
          day_2: [{ voterUid: 'u6', voterName: 'Player 6', targetUid: 'u4', targetName: 'Player 4' }],
        };
      })
    );
    await advance();
    const g = await readGame();
    assert.match(g.secrets.u5.powerResults.at(-1).summary, /Player 6 voted for Player 4/);
  });

  it('records suspect picks in the private ledger without losing other results that night', async () => {
    await seed(
      night(
        {
          u5: { targetUid: 'u6', inspectorMode: 'squad', suspectPick: 'u1' },
          u7: { targetUid: null, suspectPick: 'u2' },
        },
        (g) => {
          withSpecialists(g);
          g.secrets.u5.powerResults = [{ day: 1, summary: 'Earlier entry' }];
        }
      )
    );
    await advance();
    const g = await readGame();
    const u5 = g.secrets.u5.powerResults.map((r: any) => r.summary);
    assert.equal(u5[0], 'Earlier entry', 'older entries are kept');
    assert.ok(u5.some((t: string) => /Squad Scan/.test(t)), 'specialist result kept');
    assert.ok(u5.some((t: string) => /marked Player 1/.test(t)), 'suspect pick recorded');
    assert.match(g.secrets.u7.powerResults.at(-1).summary, /marked Player 2/);
  });

  it('ignores specialist targets who are already out', async () => {
    await seed(night({ u5: { targetUid: 'u8', inspectorMode: 'squad' } }, withSpecialists, { u8: 'ELIMINATED' }));
    await advance();
    const g = await readGame();
    assert.equal(g.secrets.u5.powerUsed, false, 'power not spent on an invalid target');
  });
});

describe('Endings', () => {
  it('keeps playing to the evening vote when delayed danger fills the meter at dawn', async () => {
    await seed(
      makeGame({
        phase: 'NIGHT',
        day: 2,
        extra: (g) => {
          g.public.dangerMeter = 80;
          g.serverMeta.delayedDangerPending = 25;
        },
      })
    );
    await advance();
    const g = await readGame();
    assert.equal(g.public.dangerMeter, 100);
    assert.notEqual(g.public.phase, 'DEBRIEF', 'the evening vote is the last chance');
    assert.equal(g.public.winner ?? null, null);
  });

  it('explains a Loyal win that came from Hidden players being removed for inactivity', async () => {
    await seed(makeGame({ phase: 'REVEAL', day: 2, statuses: { u1: 'AFK_REMOVED', u2: 'ELIMINATED' } }));
    await advance();
    const g = await readGame();
    assert.equal(g.public.winner, 'LOYAL');
    assert.match(g.public.winReason, /inactivity/);
  });

  it('says so when a Fire Pit round ends because nobody voted', async () => {
    await seed(makeGame({ phase: 'FINALE', day: 5, extra: (g) => (g.config.firePitFinale = true) }));
    await advance();
    const g = await readGame();
    assert.equal(g.public.phase, 'DEBRIEF');
    assert.match(g.public.winReason, /No banishment votes/);
  });

  it('removes a finished game from the scheduler index', async () => {
    await seed(makeGame({ phase: 'REVEAL', day: 2, statuses: { u1: 'ELIMINATED', u2: 'ELIMINATED' } }));
    await db.ref(`activeGames/${GAME_ID}`).set(true);
    await advance();
    assert.equal((await db.ref(`activeGames/${GAME_ID}`).get()).exists(), false);
  });
});

describe('Organiser Back button', () => {
  it('undoes a night completely, and replaying it does not kill twice', async () => {
    await seed(
      makeGame({
        phase: 'NIGHT',
        day: 2,
        submissions: { day_2: { night: { u1: { targetUid: 'u3' }, u2: { targetUid: 'u3' } } } },
      })
    );
    await advance();
    let g = await readGame();
    assert.equal(g.public.players.u3.status, 'ELIMINATED');
    assert.equal(g.public.day, 3);

    const back = await engine.rewindGamePhaseServer(GAME_ID);
    assert.deepEqual(back, { phase: 'NIGHT', day: 2 });
    g = await readGame();
    assert.equal(g.public.phase, 'NIGHT');
    assert.equal(g.public.day, 2);
    assert.equal(g.public.players.u3.status, 'ACTIVE');
    assert.equal(g.public.dangerMeter, 20);
    assert.ok(g.public.phaseEndsAt > Date.now(), 'fresh deadline');

    // force: close to a deadline the rewound night can start paused
    await advance({ force: true });
    g = await readGame();
    assert.equal(g.public.day, 3);
    const dead = Object.values<any>(g.public.players).filter((p) => p.status === 'ELIMINATED');
    assert.deepEqual(dead.map((p) => p.uid), ['u3']);
  });

  it('undoes an evening vote and keeps the ballots', async () => {
    await seed(
      makeGame({
        phase: 'EVENING',
        day: 2,
        submissions: { day_2: { vote: { u3: { targetUid: 'u5' }, u4: { targetUid: 'u5' } } } },
      })
    );
    await advance();
    assert.equal((await readGame()).public.players.u5.status, 'ELIMINATED');
    await engine.rewindGamePhaseServer(GAME_ID);
    const g = await readGame();
    assert.equal(g.public.phase, 'EVENING');
    assert.equal(g.public.players.u5.status, 'ACTIVE');
    assert.equal(g.submissions.day_2.vote.u3.targetUid, 'u5');
  });

  it('never re-deals roles after going back to Day 0', async () => {
    const lobby = makeGame({ phase: 'LOBBY', day: 0 });
    delete lobby.secrets;
    lobby.config.scaling = undefined;
    await seed(lobby);
    await advance(); // -> DAY_0 (provisional deal)
    await advance(); // -> MORNING day 1 (final deal)
    const finalRoles = (await readGame()).secrets;

    await engine.rewindGamePhaseServer(GAME_ID);
    assert.equal((await readGame()).public.phase, 'DAY_0');
    assert.deepEqual((await readGame()).secrets, finalRoles, 'Back keeps the final roles');
    await advance();
    assert.deepEqual((await readGame()).secrets, finalRoles, 'and going forward again does not re-deal');
  });

  it('keeps organiser changes made since the snapshot, such as pausing', async () => {
    await seed(makeGame({ phase: 'MORNING', day: 2 }));
    await advance();
    await db.ref(`games/${GAME_ID}/public/paused`).set(true);
    await engine.rewindGamePhaseServer(GAME_ID);
    const g = await readGame();
    assert.equal(g.public.phase, 'MORNING');
    assert.equal(g.public.paused, true);
  });

  it('refuses when players changed seats since that phase', async () => {
    await seed(makeGame({ phase: 'MORNING', day: 2 }));
    await advance();
    const g = await readGame();
    await db.ref(`games/${GAME_ID}/public/players`).update({
      u9: { ...g.public.players.u8, uid: 'u9' },
      u8: null,
    });
    await assert.rejects(engine.rewindGamePhaseServer(GAME_ID), /changed seats/);
  });

  it('explains when there is nothing to go back to', async () => {
    await seed(makeGame({ phase: 'MIDDAY', day: 2 }));
    await assert.rejects(engine.rewindGamePhaseServer(GAME_ID), /Nothing to go back to/);
  });
});
