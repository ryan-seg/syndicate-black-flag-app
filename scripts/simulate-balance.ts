// Balance check: plays whole games on the real engine with bots that follow clues, and reports how
// often the Traitors win at each group size. Bots don't argue, bluff or read people, so treat the
// numbers as a guide for comparing rules, not as a forecast for a real group.
//
//   npm run sim                      every size, 200 games each, Classic
//   npm run sim -- 7 500 cutthroat   one size (or 7,8,9), games per size, preset
//
// SIM_MISSIONS=1 adds how each mission went; SIM_EVENTS=1 how often key moments happen.
// SIM_SCALING='{"startingBullets":2}' tries different scaling numbers without editing the table.
import '../tests/helpers/browserStubs.ts';
import { FakeRtdb } from '../tests/helpers/fakeRtdb.ts';
import { advanceGamePhaseServer, setEngineDatabase } from '../server/src/engine.ts';
import { buildNewGameRecord } from '../server/src/newGame.ts';
import { namesPerBallot } from '../server/src/game/finalVote.ts';
import { rulesVersionOf } from '../server/src/game/core.ts';
import { isV11Rules, nextShortlistSize } from '../server/src/game/rulesV11.ts';
import { botSubmissions } from '../src/services/demo/bots.ts';
import { setupStateForPreset, type GamePreset } from '../src/config/gameSetup.ts';

const [sizesArg = 'all', gamesArg = '200', presetArg = 'classic'] = process.argv.slice(2);
const sizes = sizesArg === 'all' ? Array.from({ length: 27 }, (_, i) => i + 4) : sizesArg.split(',').map(Number);
const GAMES = Number(gamesArg);
const PRESET = presetArg as GamePreset;
const OVERRIDE = process.env.SIM_SCALING ? JSON.parse(process.env.SIM_SCALING) : null;

/** How far each bot's hunch strays from the shared evidence: higher = a less perceptive group. */
const NOISE = Number(process.env.SIM_NOISE || 1.2);
/** Wrong theories the whole room shares, which more voters don't cancel out. Calibrated on v9. */
const BIAS = Number(process.env.SIM_BIAS || 0.5);
/** Share of private clues that get passed on and believed. */
const SHARED = Number(process.env.SIM_SHARED || 0.5);
/** How often an Ally slips up on a mission that needs coordination. */
const HONEST_ERROR = Number(process.env.SIM_ERROR || 0.18);

const inPlay = (p: any) => p?.status === 'ACTIVE' || p?.status === 'COMPROMISED';
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
const top = (uids: string[], score: (u: string) => number) =>
  uids.map((u) => [u, score(u)] as const).sort((a, b) => b[1] - a[1]).map(([u]) => u);

/** This game's shared theories: a lasting one per player, plus one that changes daily. */
let theories: Record<string, number> = {};
const theory = (k: string) => (theories[k] ??= gauss());

/** Shared suspicion from what the group can see and tell each other: results, votes and clues. */
function suspicion(g: any): Record<string, number> {
  const players = g.public.players;
  const s: Record<string, number> = Object.fromEntries(Object.keys(players).map((u) => [u, 0]));
  const side = (u: string) => players[u]?.revealedFaction ?? null;
  for (const u of Object.keys(s)) s[u] = BIAS * (0.7 * theory(u) + 0.7 * theory(`${u}@${g.public.day}`));
  for (const day of Object.values<any>(g.public.history?.days || {})) {
    const results = day?.squadResults || {};
    for (const sq of day?.squads || []) {
      const r = results[sq.squadId];
      if (!r || sq.memberUids.length === Object.keys(players).length) continue;
      const caught = sq.memberUids.some((u: string) => side(u) === 'HIDDEN');
      for (const u of sq.memberUids) {
        s[u] += r.outcome === 'SABOTAGED' ? (caught ? 0.1 : 1.8 / sq.memberUids.length) : -0.2;
      }
    }
    const out = day?.eliminatedUid;
    if (out && side(out)) {
      for (const b of day.voteRevealOrder || []) {
        if (!(b.voterUid in s) || !b.targetUid) continue;
        if (b.targetUid === out) s[b.voterUid] += side(out) === 'HIDDEN' ? -0.7 : 0.25;
      }
    }
  }
  const seen = new Set<string>();
  const read = (text: string) => {
    if (seen.has(text)) return;
    seen.add(text);
    const list = text.match(/\[(.+?)\]/);
    if (!list) return;
    const names = list[1].split(', ').filter((n) => n in s);
    const sign = /(Loyal|Family member|Crew member|Faithful|The Family|The Crew|The Faithful)/.test(text) ? -1 : 1;
    if (sign > 0 && names.some((u) => side(u) === 'HIDDEN')) return;
    const open = names.filter((u) => inPlay(players[u]) || !side(u));
    for (const u of open) s[u] += (sign * 1.6) / Math.max(1, open.length);
  };
  for (const [uid, sec] of Object.entries<any>(g.secrets || {})) {
    if (sec.faction !== 'HIDDEN' && inPlay(players[uid])) for (const c of sec.blurryIntel || []) if (believed(uid, c)) read(c.text);
  }
  for (const d of Object.values<any>(g.public.history?.days || {})) if (d?.publicRoomClue) read(d.publicRoomClue);
  return s;
}

function submissions(g: any, uids: string[]): Record<string, any> {
  const pub = g.public;
  const updates = botSubmissions(g, uids) as Record<string, any>;
  const living = uids.filter((u) => inPlay(pub.players[u]));
  const hidden = living.filter((u) => g.secrets?.[u]?.faction === 'HIDDEN');
  const allies = living.filter((u) => !hidden.includes(u));
  const sus = pub.day >= 1 ? suspicion(g) : {};
  const key = (type: string, u: string) => `submissions/day_${pub.day}/${type}/${u}`;
  const hunch = (from: string, pool: string[]) => top(pool.filter((u) => u !== from), (u) => sus[u] + NOISE * gauss());

  if (pub.phase === 'MIDDAY') {
    const mission = pub.currentSquads?.[0]?.missionId;
    for (const u of allies) {
      const sub = updates[key('mission', u)];
      if (!sub || String(sub.choice || '').startsWith('WATCH')) continue;
      // A Traitor who lies about their piece throws some of the room off
      if (mission === 'split_clues') {
        const lied = hidden.some((h) => updates[key('mission', h)]?.sabotage);
        const truth = g.serverMeta.splitAnswer[`day_${pub.day}`];
        sub.choice = Math.random() < (lied ? 0.55 : 0.85) ? truth : 'wrong';
      } else if (mission === 'the_dragnet') sub.targetUid = hunch(u, living)[0];
      else if (Math.random() < HONEST_ERROR) {
        const slip: Record<string, any> = {
          alibi_lineup: { choice: 'dark_horse' }, pecking_order: { choice: 'side_bet' }, short_straw: { choice: 'ticket' },
          watch_duty: { choice: 'barricade' }, the_courier: { choice: 'take_cut' }, silent_veto: { choice: 'keep' },
          blackmail_file: { choice: 'shield_a' }, scapegoat_pact: { choice: 'skim_protection' },
          the_hand_off: { choice: 'skim_crate' }, the_stash: { choice: 'reach' }, the_hot_seat: { choice: 'snipe' },
          evidence_locker: { choice: 'snipe' }, the_wiretap: { choice: 'snipe' },
          macro_crop: { choice: 'snipe' }, reversed_tape: { choice: 'snipe' },
          blind_sketch: { choice: 'best_in_show' }, wavelength: { choice: 'sync:zebra' },
          blind_stop: { choice: 'std:2000' }, dead_mans_switch: { choice: 'bust' },
        };
        const team = pub.currentSquads.find((s: any) => s.memberUids.includes(u));
        const layout = g.serverMeta?.safehouseLayouts?.[`day_${pub.day}`]?.[team?.squadId];
        if (mission === 'safehouse_drop' && layout) slip[mission] = { choice: Math.random() < 0.85 ? layout.stash : layout.trap };
        Object.assign(sub, slip[mission] || {});
      }
    }
  }
  // The leader takes themselves and those they trust; a Traitor leader sometimes stays off the team
  const lead = pub.teamLeader;
  if (lead?.uid && living.includes(lead.uid) && (pub.phase === 'EVENING' || pub.phase === 'NIGHT') && !lead.pick) {
    const others = top(living.filter((u) => u !== lead.uid), (u) => -sus[u] + NOISE * gauss());
    const joins = !hidden.includes(lead.uid) || Math.random() < 0.6;
    updates['public/teamLeader/pick'] = [...(joins ? [lead.uid] : []), ...others].slice(0, lead.size);
  }
  if (pub.phase === 'EVENING' || pub.phase === 'FINALE') {
    const runoff: string[] | null = pub.eveningRunoffUids || pub.firePitRunoffUids || pub.finaleRunoff?.tiedUids || null;
    const pool = runoff ? living.filter((u) => runoff.includes(u)) : living;
    const step2 = pub.phase === 'FINALE' && pub.endgameMode === 'fire_pit' && Number(pub.firePitStep) >= 2;
    const dossierN = namesPerBallot(pub);
    const v10 = rulesVersionOf(g.config) >= 10;
    for (const u of living) {
      const isH = hidden.includes(u);
      const ranked = isH
        ? top(pool.filter((x) => x !== u && !hidden.includes(x)), (x) => sus[x] + NOISE * gauss())
        : hunch(u, pool);
      const sub: any = { targetUid: ranked[0] ?? null, changesCount: 1, updatedAt: 1 };
      if (pub.phase === 'FINALE' && pub.endgameMode === 'final_dossier') sub.targetUids = ranked.slice(0, dossierN);
      if (step2) {
        let trust = false;
        if (v10 && isH) trust = Math.random() < 0.6;
        else if (v10 && pub.firePitSecretUid) {
          const found = Object.values<any>(pub.players).filter((p) => p.revealedFaction === 'HIDDEN').length;
          const field = [...living.filter((x) => x !== u), pub.firePitSecretUid];
          const w = field.map((x) => Math.exp(sus[x] + (NOISE / 2) * gauss()));
          const total = w.reduce((a, b) => a + b, 0);
          const p = w[w.length - 1] / total;
          const next = Math.max(...w.slice(0, -1)) / total;
          trust = Number(g.config.scaling.hiddenCount) - found <= 1 && p > next;
        }
        if (trust) sub.targetUid = null;
        sub.trustTheRoom = trust;
      }
      updates[key('vote', u)] = sub;
    }
  }
  if (pub.phase === 'NIGHT' && hidden.length > 0) {
    // Remove the players nobody suspects; the shared plan stands in for the Traitor chat
    // (someone hit once is worth finishing off where a first hit only silences)
    const quiet = top(allies, (u) => -sus[u] + 0.8 * gauss() + (pub.players[u].hitDay ? 1 : 0));
    const listed = quiet.filter((u) => (pub.shortlistUids || []).includes(u));
    for (const u of hidden) {
      const sub = updates[key('night', u)];
      sub.targetUid = listed[0] ?? null;
      sub.secondTargetUid = listed[1] ?? null;
      sub.fireBullet = pub.day >= 2 && listed.length > 0;
      sub.shortlistUids = quiet.slice(0, isV11Rules(g.config) ? nextShortlistSize(g.config, pub, living.length) : living.length <= 5 ? 2 : 3);
    }
  }
  return updates;
}

const heard: Record<string, boolean> = {};
/** One clue goes to a whole team, so whether it is believed is decided per clue, not per holder. */
function believed(_uid: string, clue: { day: number; text: string }): boolean {
  return (heard[`${clue.day}:${clue.text}`] ??= Math.random() < SHARED);
}

interface MissionRow { id: string; failed: boolean; traitorOnTeam: boolean; sabotaged: boolean }
function missionLog(g: any): MissionRow[] {
  return Object.entries<any>(g.public.history?.days || {}).flatMap(([d, day]) =>
    (day?.squads || []).flatMap((sq: any) => {
      const r = day.squadResults?.[sq.squadId];
      if (!r) return [];
      const subs = g.submissions?.[`day_${d}`]?.mission || {};
      return [{
        id: sq.missionId,
        failed: r.outcome === 'SABOTAGED',
        traitorOnTeam: sq.memberUids.some((u: string) => g.secrets[u]?.faction === 'HIDDEN'),
        sabotaged: sq.memberUids.some((u: string) => subs[u]?.sabotage),
      }];
    })
  );
}

function finalEvents(g: any, seen: Set<string>): string[] {
  const days = g.public.history?.days || {};
  if (days['1']?.eliminatedUid) seen.add('someone voted out on Day 1');
  if (Object.values<any>(g.public.players).some((p) => p.status === 'ELIMINATED' && p.eliminatedBy !== 'vote')) seen.add('someone taken out at night');
  seen.add(`ended on day ${g.public.day}`);
  return [...seen];
}

async function play(n: number) {
  theories = {};
  for (const k of Object.keys(heard)) delete heard[k];
  const db = new FakeRtdb();
  setEngineDatabase(() => db as any);
  const setup = setupStateForPreset(PRESET, n);
  const uids = Array.from({ length: n }, (_, i) => `p${i + 1}`);
  const { record } = buildNewGameRecord(
    { theme: 'mafia', preset: PRESET, ...setup, organiserName: 'p1', seatNames: ['p1'], extras: { missionSquad: setup.missionSquad, nightChoice: false, prizePot: false } } as any,
    { uid: 'p1', gameId: 'g', joinCode: 'x', startingCash: 100 }
  );
  for (const u of uids) (record as any).public.players[u] = { ...(record as any).public.players.p1, uid: u, displayName: u };
  db.root = { games: { g: record } };
  const game = () => structuredClone(db.peek('games/g'));
  let reload = false;
  let mode: string | null = null;
  const events = new Set<string>();
  for (let i = 0; i < 90; i++) {
    const g = game();
    if (g.public.piercingBulletReady) reload = true;
    const left = Object.values<any>(g.public.players).filter(inPlay).length;
    if (g.public.eveningRunoffUids?.length) events.add('tie revote');
    if (g.public.phase === 'MIDDAY' && (g.public.shortlistUids?.length || 0) > (left <= 5 ? 2 : 3)) events.add('longer Shortlist');
    if (g.public.phase === 'EVENING' && Object.values<any>(g.public.players).some((p) => p.hitDay)) events.add('someone silenced');
    if (g.public.phase === 'FINALE') mode = g.public.endgameMode;
    if (g.public.phase === 'DEBRIEF') return { winner: g.public.winner, day: Number(g.public.day), reload, mode, reason: String(g.public.winReason || ''), missions: missionLog(g), events: finalEvents(g, events) };
    if (OVERRIDE && g.public.phase === 'DAY_0') {
      // The deal at the end of Day 0 rewrites the numbers, so change them straight after it
      await db.ref('games/g').update(submissions(g, uids));
      await advanceGamePhaseServer('g', { force: true });
      const u: Record<string, any> = {};
      for (const [k, v] of Object.entries(OVERRIDE)) u[`config/scaling/${k}`] = v;
      if (OVERRIDE.startingBullets !== undefined) {
        u['serverMeta/bullets'] = OVERRIDE.startingBullets;
        u['covert/bullets'] = OVERRIDE.startingBullets;
      }
      await db.ref('games/g').update(u);
      continue;
    }
    await db.ref('games/g').update(submissions(g, uids));
    await advanceGamePhaseServer('g', { force: true });
  }
  throw new Error(`A ${n}-player game never finished`);
}

const pct = (x: number, of = GAMES) => (of ? `${((100 * x) / of).toFixed(1)}%` : '-').padStart(6);
console.log(`${PRESET}, ${GAMES} games per size. Target: Traitors win 40-55%.`);
const log: MissionRow[] = [];
const eventLog: string[] = [];
for (const n of sizes) {
  const r = [];
  for (let i = 0; i < GAMES; i++) r.push(await play(n));
  for (const x of r) {
    log.push(...x.missions);
    eventLog.push(...x.events);
  }
  const wins = r.filter((x) => x.winner === 'HIDDEN').length;
  const finale = r.filter((x) => x.mode);
  const share = wins / GAMES;
  const margin = 196 * Math.sqrt((share * (1 - share)) / GAMES);
  console.log(
    `${String(n).padStart(2)}p  Traitors ${pct(wins)} (±${margin.toFixed(1)})  reload ${pct(r.filter((x) => x.reload).length)}  ` +
      `finale ${pct(finale.length)}, Traitors win ${pct(finale.filter((x) => x.winner === 'HIDDEN').length, finale.length)} of those  ` +
      `avg day ${(r.reduce((a, x) => a + x.day, 0) / GAMES).toFixed(1)}`
  );
}

if (process.env.SIM_EVENTS) {
  console.log(`\nShare of games (all sizes above together) with:`);
  for (const e of [...new Set(eventLog)].sort()) console.log(`${e.padEnd(28)} ${pct(eventLog.filter((x) => x === e).length, sizes.length * GAMES)}`);
}

if (process.env.SIM_MISSIONS) {
  console.log('\nMission            played   failed   failed: sabotaged / Traitor played along / no Traitor on it');
  const rate = (rows: MissionRow[]) => pct(rows.filter((m) => m.failed).length, rows.length);
  for (const id of [...new Set(log.map((m) => m.id))].sort()) {
    const rows = log.filter((m) => m.id === id);
    console.log(
      `${id.padEnd(18)} ${String(rows.length).padStart(6)}  ${rate(rows)}   ` +
        `${rate(rows.filter((m) => m.sabotaged))} / ${rate(rows.filter((m) => m.traitorOnTeam && !m.sabotaged))} / ${rate(rows.filter((m) => !m.traitorOnTeam))}`
    );
  }
}

if (process.env.SIM_REASONS) {
  // How games end, most common first (names removed)
  const tally: Record<string, number> = {};
  for (const n of sizes) {
    for (let i = 0; i < GAMES; i++) {
      const x = await play(n);
      const why = `${n}p ${x.winner} ${x.reason.replace(/\[.*?\]|\bp\d+\b|\(.*?\)|\d+ /g, '_')}`;
      tally[why] = (tally[why] || 0) + 1;
    }
  }
  for (const [why, c] of Object.entries(tally).sort((a, b) => b[1] - a[1])) console.log(pct(c), why);
}
