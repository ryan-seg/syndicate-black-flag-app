// The one-vote finale (`config.scaling.oneVoteFinale`): everyone names as many suspects as there are
// Traitors left and the most-named go together, with a one-hour revote if the last places tie. Also
// the one-line pleas shown an hour before voting closes, and the host's live closing time.
// Nothing shown before the end depends on anyone's side, except how many Traitors are left.
import { computeNextScheduledTimeMs, computePhaseDeadline } from './schedule.ts';
import { cleanVoteReason } from './voteReasons.ts';

export const PLEA_LEAD_MS = 60 * 60_000;
export const FINAL_REVOTE_MS = 60 * 60_000;
/** The least time a finale stays open when the host picks when it closes */
const MIN_OPEN_MS = 30 * 60_000;
const MIN_NOTICE_MS = 10 * 60_000;
const MAX_AHEAD_MS = 4 * 24 * 3600_000;

export interface FinaleRunoff {
  /** Tied for the last places */
  tiedUids: string[];
  /** Named by enough people already */
  certainUids?: string[];
  /** Places still to fill from the tied players */
  slots: number;
}

type Result = { updates: Record<string, unknown> } | { error: string };

const inPlay = (p: any) => p?.status === 'ACTIVE' || p?.status === 'COMPROMISED';

export function isOneVoteFinale(config: any): boolean {
  return Boolean(config?.scaling?.oneVoteFinale);
}

/** How many go: one per Traitor left, plus the size's spare places, never over half the room. */
export function finalVoteOuts(hidden: number, survivors: number, spare: number): number {
  const n = Math.max(1, hidden);
  return Math.max(n, Math.min(n + Math.min(spare, n), Math.floor(survivors / 2)));
}

/** How many names each voter gives in the ballot that is open. */
export function namesPerBallot(pub: any): number {
  return Math.max(1, Number(pub?.finaleRunoff?.slots || pub?.dossierTargetCount || 1));
}

export type FinalVoteOutcome =
  | { kind: 'runoff'; runoff: FinaleRunoff; tallies: Record<string, number> }
  | { kind: 'done'; outUids: string[]; tallies: Record<string, number>; /** The last places tied again and were drawn at random */ draw?: { uids: string[]; winners: string[] } };

export function countFinalVote(opts: {
  livingUids: string[];
  voteSubs: Record<string, any>;
  names: number;
  outs: number;
  runoff?: FinaleRunoff | null;
  /** Players a second tie spares first (the full Danger meter's tiebreak in bigger games) */
  sparedOnTie?: string[];
}): FinalVoteOutcome {
  const { livingUids, voteSubs, names, outs, runoff } = opts;
  const pool = runoff ? livingUids.filter((u) => runoff.tiedUids.includes(u)) : livingUids;
  const tallies: Record<string, number> = {};
  for (const voter of livingUids) {
    const sub = voteSubs?.[voter];
    const list: unknown[] = Array.isArray(sub?.targetUids) ? sub.targetUids : [sub?.targetUid];
    const valid = [...new Set(list)].filter((t): t is string => typeof t === 'string' && t !== voter && pool.includes(t));
    for (const t of valid.slice(0, names)) tallies[t] = (tallies[t] || 0) + 1;
  }
  const certain = runoff ? (runoff.certainUids || []).filter((u) => livingUids.includes(u)) : [];
  const places = runoff ? runoff.slots : outs;
  const votes = (u: string) => tallies[u] || 0;
  const spared = new Set(opts.sparedOnTie || []);
  // In a revote someone tied goes even if nobody voted again
  const named = (runoff ? pool : pool.filter((u) => votes(u) > 0))
    .map((u) => ({ u, draw: Math.random() + (spared.has(u) ? 1 : 0) }))
    .sort((a, b) => votes(b.u) - votes(a.u) || a.draw - b.draw)
    .map((x) => x.u);
  if (!runoff && named.length > places && votes(named[places - 1]) === votes(named[places])) {
    const cutoff = votes(named[places]);
    const above = named.filter((u) => votes(u) > cutoff);
    return {
      kind: 'runoff',
      tallies,
      runoff: { tiedUids: named.filter((u) => votes(u) === cutoff).sort(), certainUids: above, slots: places - above.length },
    };
  }
  const out = named.slice(0, places);
  const done = { kind: 'done' as const, tallies, outUids: [...certain, ...out] };
  // A draw that spares some of them first isn't an even one, so it never goes on the wheel
  if (spared.size > 0 || named.length <= places || votes(named[places - 1]) !== votes(named[places])) return done;
  const level = (u: string) => votes(u) === votes(named[places]);
  return { ...done, draw: { uids: named.filter(level), winners: out.filter(level) } };
}

// ---- Final pleas ----

/** Saves one player's plea. Private until every plea is shown together. */
export function finalPleaUpdates(game: any, uid: string, text: unknown): Result {
  const pub = game?.public || {};
  if (!isOneVoteFinale(game?.config) || pub.phase !== 'FINALE') return { error: 'Pleas are only for the finale' };
  if (!inPlay(pub.players?.[uid])) return { error: 'Only players still in the game can make a plea' };
  if (pub.finalPleasOutAt) return { error: 'The pleas are already out' };
  return { updates: { [`secrets/${uid}/finalPlea`]: cleanVoteReason(text) || null } };
}

export function pleasDue(phase: string | null, phaseEndsAt: number | null, outAt: unknown, now: number): boolean {
  return phase === 'FINALE' && !outAt && Number(phaseEndsAt) > now && Number(phaseEndsAt) - now <= PLEA_LEAD_MS;
}

/** Shows every plea at once. */
export function publishPleas(game: any, now: number): Record<string, unknown> {
  const pub = game?.public || {};
  if (!isOneVoteFinale(game?.config) || pub.phase !== 'FINALE' || pub.finalPleasOutAt) return {};
  const pleas: Record<string, string> = {};
  for (const [uid, p] of Object.entries<any>(pub.players || {})) {
    const text = cleanVoteReason(game.secrets?.[uid]?.finalPlea);
    if (inPlay(p) && text) pleas[uid] = text;
  }
  return { 'public/finalPleas': Object.keys(pleas).length ? pleas : null, 'public/finalPleasOutAt': now };
}

// ---- The host's live time ----

/** The host can set the time on the last planned day, and move it until the first ballot closes. */
export function finaleTimeOpen(config: any, pub: any): boolean {
  if (!isOneVoteFinale(config) || pub?.finaleRunoff) return false;
  if (pub?.phase === 'FINALE') return true;
  return (
    ['MORNING', 'MIDDAY', 'EVENING', 'REVEAL', 'NIGHT'].includes(String(pub?.phase)) &&
    Number(pub?.day || 0) >= Number(config?.scaling?.targetDays || 99)
  );
}

/** When the finale is expected to open, if it hasn't yet. */
function finaleOpensAt(config: any, pub: any, now: number): number {
  if (pub.phase === 'FINALE') return now;
  if (pub.phase === 'NIGHT') return Math.max(now, Number(pub.phaseEndsAt || 0));
  const night = computeNextScheduledTimeMs(config?.schedule, 'night', now, 0);
  return computeNextScheduledTimeMs(config?.schedule, 'morning', night, 0);
}

export function finaleTimeUpdates(game: any, at: unknown, now: number): Result {
  const pub = game?.public || {};
  if (!finaleTimeOpen(game?.config, pub)) return { error: 'The finale time can be set from the last planned day' };
  const live = pub.phase === 'FINALE';
  if (at === null) {
    return {
      updates: {
        'public/finaleAt': null,
        ...(live ? { 'public/phaseEndsAt': computePhaseDeadline(game.config?.schedule, 'FINALE', now) } : {}),
      },
    };
  }
  if (typeof at !== 'number' || !Number.isFinite(at)) return { error: 'Pick a date and time' };
  if (at > now + MAX_AHEAD_MS) return { error: 'Pick a time within the next 4 days' };
  if (live && at < now + MIN_NOTICE_MS) return { error: 'Give everyone at least 10 minutes' };
  if (!live && at < finaleOpensAt(game.config, pub, now) + MIN_OPEN_MS) {
    return { error: 'The finale opens tomorrow morning. Pick a time at least 30 minutes after that' };
  }
  if (!live) return { updates: { 'public/finaleAt': at } };
  return {
    updates: {
      'public/finaleAt': at,
      'public/phaseEndsAt': at,
      // Setting a time starts a paused clock, or the finale would never close then
      ...(pub.paused
        ? { 'public/paused': false, 'public/autoPausedForReady': null, 'public/readyCheck': null, 'serverMeta/pausedAt': null }
        : {}),
    },
  };
}

/** When a finale opening now closes: the host's time if it still works, or the usual evening time. */
export function finaleClosesAt(config: any, pub: any, usual: number, now: number): number {
  const at = Number(pub?.finaleAt || 0);
  return isOneVoteFinale(config) && at >= now + MIN_OPEN_MS && at <= now + MAX_AHEAD_MS ? at : usual;
}
