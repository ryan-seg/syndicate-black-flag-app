// Rules v9: 6–7 player squads, small-table clues, the Watchtower prize, Cutthroat's 1–2 twists,
// and blind eliminations on the final two days only. Games dealt under v8 keep the rules they started with.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/browserStubs.ts';
import { FakeRtdb } from './helpers/fakeRtdb.ts';
import { buildNewGameRecord } from '../server/src/newGame.ts';
import { advanceGamePhaseServer, setEngineDatabase } from '../server/src/engine.ts';
import { twistForDay } from '../server/src/game/missions.ts';
import { buildAlternatingBlurryIntel, buildDiscreetClue } from '../server/src/game/tools.ts';
import { blindEliminationsOn } from '../server/src/setupRules.ts';
import { WHOLE_LOBBY_MISSIONS } from '../server/src/game/socialMissions.ts';
import { botSubmissions } from '../src/services/demo/bots.ts';
import { setupStateForPreset, type GamePreset } from '../src/config/gameSetup.ts';

const ANON = new Set(['citywide_blackout', 'thick_fog', 'candlelit_table']);

interface PlayOptions {
  singleSquadWatchtower?: boolean;
  /** Pin the game to an older rules version from the deal onwards. */
  rulesVersion?: number;
}

/** Plays a whole game with bots, calling `onStep` after every phase change. */
async function playGame(
  n: number,
  preset: GamePreset,
  onStep: (game: any, before: any) => void,
  opts: PlayOptions = {}
): Promise<void> {
  const db = new FakeRtdb();
  setEngineDatabase(() => db as any);
  const setup = setupStateForPreset(preset, n, opts);
  const uids = Array.from({ length: n }, (_, i) => `p${i + 1}`);
  const { record } = buildNewGameRecord(
    {
      theme: 'mafia',
      preset,
      ...setup,
      organiserName: 'p1',
      seatNames: ['p1'],
      extras: { missionSquad: setup.missionSquad, nightChoice: false, prizePot: false },
      singleSquadWatchtower: opts.singleSquadWatchtower,
    },
    { uid: 'p1', gameId: 'g', joinCode: 'x', startingCash: 100 }
  );
  for (const u of uids) {
    record.public.players[u] = { ...record.public.players.p1, uid: u, displayName: u };
  }
  db.root = { games: { g: record } };
  const game = () => structuredClone(db.peek('games/g'));
  for (let i = 0; i < 80 && game().public.phase !== 'DEBRIEF'; i++) {
    const before = game();
    await db.ref('games/g').update(botSubmissions(before, uids));
    await advanceGamePhaseServer('g', { force: true });
    // Every deal stamps the current version, so pin the older one straight after it
    if (opts.rulesVersion) await db.ref('games/g').update({ 'config/rulesVersion': opts.rulesVersion });
    onStep(game(), before);
  }
  assert.equal(game().public.phase, 'DEBRIEF');
}

const livingCount = (g: any): number =>
  Object.values<any>(g.public.players).filter((p) => p.status === 'ACTIVE').length;
const squadSizes = (g: any): number[] => g.public.currentSquads.map((s: any) => s.memberUids.length);

/** Runs `check` on every squad-mission day over several games. */
async function onSquadDays(n: number, opts: PlayOptions, check: (game: any) => void): Promise<void> {
  for (let i = 0; i < 8; i++) {
    await playGame(
      n,
      'classic',
      (g, before) => {
        if (g.public.phase !== 'MIDDAY' || before.public.phase === 'MIDDAY') return;
        if (!WHOLE_LOBBY_MISSIONS.has(g.public.currentSquads[0].missionId)) check(g);
      },
      opts
    );
  }
}

describe('Rules v9 — 6–7 player squad formats', () => {
  it('plays two squads of 3 by default, with one Observer at 7', async () => {
    for (const n of [6, 7]) {
      await onSquadDays(n, {}, (g) => {
        const living = livingCount(g);
        assert.deepEqual(squadSizes(g), living >= 6 ? [3, 3] : [3]);
        assert.equal((g.public.currentObservers || []).length, living - (living >= 6 ? 6 : 3));
      });
    }
  });

  it('plays one squad of 3 with everyone else observing if the host picks Watchtower', async () => {
    for (const n of [6, 7]) {
      await onSquadDays(n, { singleSquadWatchtower: true }, (g) => {
        assert.deepEqual(squadSizes(g), [3]);
        assert.equal((g.public.currentObservers || []).length, livingCount(g) - 3);
      });
    }
  });

  it('a 6-player Watchtower game dealt under v8 keeps the squads it had', async () => {
    let seen = 0;
    await onSquadDays(6, { rulesVersion: 8, singleSquadWatchtower: true }, (g) => {
      // Day 1 is planned in the same step as the final deal, before this test pins the version
      if (g.public.day < 2 || livingCount(g) !== 6) return;
      assert.deepEqual(squadSizes(g), [3, 3]);
      seen++;
    });
    assert.ok(seen > 0);
  });
});

describe('Rules v9 — clues at small tables', () => {
  const names = (us: string[]) => Object.fromEntries(us.map((u) => [u, u]));
  const sides = (us: string[], hidden: string[]): any =>
    Object.fromEntries(us.map((u) => [u, hidden.includes(u) ? 'HIDDEN' : 'LOYAL']));
  const six = ['a', 'b', 'c', 'd', 'e', 't'];

  it('reads the same whether the last Traitor is in the squad or not', () => {
    for (const squad of [['a', 'b', 'c'], ['a', 'b', 't']]) {
      for (let i = 0; i < 20; i++) {
        const texts = [
          buildDiscreetClue(squad, six, sides(six, ['t']), names(six))!.text,
          buildAlternatingBlurryIntel(squad, six, sides(six, ['t']), names(six), null, true).text,
        ];
        for (const text of texts) {
          const listed = text.match(/\[(.*)\]/)![1].split(', ');
          assert.equal(listed.length, 5);
          assert.ok(listed.includes('t'));
        }
      }
    }
  });

  it('never says there was no clue when every Traitor is in the squad', () => {
    const eight = ['a', 'b', 'c', 'd', 'e', 'f', 't', 'u'];
    const clue = buildDiscreetClue(['a', 'b', 't', 'u'], eight, sides(eight, ['t', 'u']), names(eight));
    assert.match(clue!.text, /at least one is Loyal/);
    assert.equal(buildDiscreetClue(['a', 'b', 'c', 't'], eight, sides(eight, ['t', 'u']), names(eight)), null);
  });

  it('holds clues back on Day 1 with 6 players (and 7 play Split Clues that day, which gives none)', async () => {
    const day1Clues: Record<number, number> = { 6: 0, 7: 0 };
    let later = 0;
    for (const n of [6, 7]) {
      for (let i = 0; i < 10; i++) {
        await playGame(n, 'classic', (g) => {
          for (const s of Object.values<any>(g.secrets || {})) {
            for (const c of s.blurryIntel || []) {
              if (c.day === 1) day1Clues[n]++;
              else if (n === 6) later++;
            }
          }
        });
      }
    }
    assert.equal(day1Clues[6], 0);
    assert.ok(later > 0);
  });
});

describe('Rules v9 — Watchtower prize', () => {
  it('pays right calls with a chance at one Extra Ballot, never Gold', async () => {
    let right = 0;
    let won = 0;
    for (let i = 0; i < 25; i++) {
      await playGame(5, 'classic', (g, before) => {
        for (const p of Object.values<any>(g.public.players)) assert.equal(p.dirtyCash, 100);
        if (before.public.phase !== 'MIDDAY') return;
        const lines = Object.values<any>(g.secrets)
          .flatMap((s) => s.powerResults || [])
          .filter((r) => r.day === before.public.day && /^Watchtower: you called it right/.test(r.summary));
        const winners = lines.filter((r) => /counts double \(Extra Ballot\)/.test(r.summary)).length;
        assert.ok(winners <= 1);
        if (lines.length > 0) right++;
        won += winners;
      });
    }
    assert.ok(won > 0 && won < right, `${won} of ${right}`);
  });
});

describe('Rules v9 — twists', () => {
  it('schedules 1 twist in 5-day games and 2 in longer ones, never on Day 1 or in a row', () => {
    for (const theme of ['mafia', 'pirates', 'traitors'] as const) {
      for (const [days, count] of [[5, 1], [6, 2], [7, 2], [8, 2], [9, 2]]) {
        const on = Array.from({ length: days }, (_, i) => i + 1).filter((d) => twistForDay(theme, d, days));
        assert.equal(on.length, count);
        assert.ok(!on.includes(1));
        for (let i = 1; i < on.length; i++) assert.ok(on[i] - on[i - 1] >= 2);
        assert.ok(ANON.has(twistForDay(theme, on[0], days)!));
      }
    }
  });

  it('follows the schedule in Cutthroat and has none in Classic or Tactical', async () => {
    for (const [preset, n] of [['cutthroat', 12], ['cutthroat', 8], ['tactical', 9], ['classic', 8]] as const) {
      await playGame(n, preset, (g) => {
        // Day 1 opens in the same step as the final deal, before this test pins the version
        if (g.public.phase !== 'MIDDAY' || g.public.day < 2) return;
        const want =
          preset === 'cutthroat' ? twistForDay('mafia', g.public.day, g.config.scaling.targetDays) : null;
        assert.equal(g.public.activeEventId ?? null, want);
      }, { rulesVersion: 9 });
    }
  });
});

describe('Rules v9 — blind eliminations', () => {
  it('covers only the final two days, but the whole of a v8 game', () => {
    const cfg = { blindEliminations: true, rulesVersion: 9, scaling: { targetDays: 5 } };
    assert.deepEqual([1, 2, 3, 4, 5].map((d) => blindEliminationsOn(cfg, d)), [false, false, false, true, true]);
    assert.equal(blindEliminationsOn({ ...cfg, rulesVersion: 8 }, 1), true);
    assert.equal(blindEliminationsOn({ ...cfg, blindEliminations: false }, 5), false);
  });

  it('shows sides until the last two days of a Cutthroat game, then hides them', async () => {
    let shown = 0;
    let hidden = 0;
    for (let i = 0; i < 25; i++) {
      await playGame(10, 'cutthroat', (g, before) => {
        if (g.public.phase === 'DEBRIEF' || before.public.phase === 'FINALE') return;
        // Rules v11: sides come out in the morning, so look when the night ends
        if (before.public.phase !== 'NIGHT') return;
        for (const p of Object.values<any>(g.public.players)) {
          if (p.status !== 'ELIMINATED' || p.eliminatedDay !== before.public.day) continue;
          if (p.eliminatedDay <= g.config.scaling.targetDays - 2) {
            assert.equal(p.revealedFaction, g.secrets[p.uid].faction);
            shown++;
          } else {
            assert.ok(!p.revealedFaction, `day ${p.eliminatedDay} should be blind`);
            hidden++;
          }
        }
      });
    }
    assert.ok(shown > 0 && hidden > 0, `shown ${shown}, hidden ${hidden}`);
  });
});
