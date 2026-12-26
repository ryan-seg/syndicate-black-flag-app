// The host's Back button: snapshots taken before each phase change, and restoring them.
import type * as admin from 'firebase-admin';
import { getDb, withPhaseLock } from './core.ts';
import { computeNextScheduledTimeMs, computePhaseDeadline } from './schedule.ts';

export async function rewindGamePhaseServer(gameId: string): Promise<{ phase: string; day: number }> {
  const result = await withPhaseLock(gameId, () => rewindGamePhaseUnlocked(gameId));
  if (!result) throw new Error('Another phase change is in progress — try again in a moment');
  return result;
}

// ---------------------------------------------------------------------------------------
// Rewind ("Back") works from snapshots: before every phase transition the engine stores the
// state that transition may change, and Back restores the latest one. This undoes everything
// a transition did (night kills, mission payouts, danger, squads, history) instead of
// guessing at a partial undo.
// ---------------------------------------------------------------------------------------
export const REWIND_STACK_LIMIT = 1;
export const SNAPSHOT_META_KEYS = [
  'delayedDangerPending',
  'delaySabotageActive',
  'suppressedUid',
  'spoofedUid',
  'flipUsed',
  'ballots',
  'nightCheckins',
  'missionAnswers',
  'dawnResults',
  'safehouseLayouts',
  'surrenderedVotes',
  'noProtection',
  'anonymousBallotUsed',
  'anonymousBallotDay',
  'pendingNightRewards',
  'bullets',
  'piercingBullets',
  'lastBlurryIntelPolarity',
  'freezeTonightDanger',
  'shrinkNextShortlist',
  'hotSeatAuthor',
  'evidenceAuthor',
  'wiretapAuthor',
  'fakeArtistWord',
  'splitAnswer',
  'splitPackId',
  'nightGuessScores',
  'votedBeforeRunoff',
] as const;
/** Per-player fields that belong to the device/player rather than to the game clock. */
export const LIVE_PLAYER_FIELDS = ['avatarUrl', 'hasPin', 'newDeviceAlert', 'dyingDeclaration', 'ghostPredictionUid'];
/** Public fields that organisers change outside phase transitions. */
export const LIVE_PUBLIC_FIELDS = ['paused', 'coHostUids', 'title', 'roomCode', 'joinCode', 'hostUid', 'finaleAt'];

export function phaseDeadlineAfterRewind(config: any, phase: string, now: number): number {
  if (phase === 'DAY_0') return computeNextScheduledTimeMs(config?.schedule, 'morning', now, 8 * 3600_000);
  return computePhaseDeadline(config?.schedule, phase, now);
}

export function buildRewindSnapshot(game: any): Record<string, any> {
  const pub = game.public || {};
  const players: Record<string, any> = {};
  Object.entries<any>(pub.players || {}).forEach(([uid, p]) => {
    const copy = { ...p };
    delete copy.avatarUrl; // large, and never changed by a transition
    players[uid] = copy;
  });
  const meta: Record<string, any> = {};
  SNAPSHOT_META_KEYS.forEach((k) => {
    if (game.serverMeta?.[k] !== undefined) meta[k] = game.serverMeta[k];
  });
  const day = Number(pub.day || 0);
  const daySubs = game.submissions?.[`day_${day}`] || {};
  return {
    phase: pub.phase,
    day,
    takenAt: Date.now(),
    rolesFinal: Boolean(game.serverMeta?.rolesFinal),
    public: { ...pub, players },
    secrets: game.secrets || null,
    meta,
    collectiveBallots: game.eliminatedChat?.collectiveBallots || null,
    // The only submissions a transition rewrites are the day's ballots (finale archiving)
    votes: { vote: daySubs.vote || null, eveningVote: daySubs.eveningVote || null },
  };
}

export async function rewindGamePhaseUnlocked(gameId: string): Promise<{ phase: string; day: number }> {
  const db = getDb();
  const gameRef = db.ref(`games/${gameId}`) as admin.database.Reference;
  const snap = await gameRef.get();
  if (!snap.exists()) throw new Error('Game not found');
  const game = snap.val();
  const pub = game.public || {};
  if (pub.phase === 'LOBBY' || pub.phase === 'DAY_0' || pub.phase === 'DEBRIEF') {
    throw new Error(`Cannot move back from ${pub.phase}`);
  }

  const stack: any[] = Array.isArray(game.serverMeta?.rewindStack)
    ? game.serverMeta.rewindStack.filter(Boolean)
    : [];
  const target = stack[stack.length - 1];
  if (!target) {
    throw new Error('Nothing to go back to — Back works for phases reached after this update was deployed.');
  }
  if (target.phase === 'LOBBY') {
    throw new Error('Cannot move back to the lobby once roles are dealt');
  }
  const snapUids = Object.keys(target.public?.players || {}).sort();
  const liveUids = Object.keys(pub.players || {}).sort();
  if (snapUids.join(',') !== liveUids.join(',')) {
    throw new Error('Players changed seats or left since that phase, so it can no longer be restored.');
  }

  const now = Date.now();
  const lastAdvanceAt =
    Number(game.serverMeta?.lastManualAdvanceAt || 0) || Number(target.takenAt || 0);
  if (lastAdvanceAt > 0 && now - lastAdvanceAt > 5 * 60_000) {
    throw new Error('Undo is only available within 5 minutes of a phase advance.');
  }
  if (game.serverMeta?.privateResultsViewed === true) {
    throw new Error('Cannot undo after private Night or Reveal results have been viewed.');
  }

  const restoredPublic: Record<string, any> = { ...target.public };
  LIVE_PUBLIC_FIELDS.forEach((k) => {
    if (pub[k] !== undefined) restoredPublic[k] = pub[k];
    else delete restoredPublic[k];
  });
  const restoredPlayers: Record<string, any> = {};
  Object.entries<any>(target.public.players || {}).forEach(([uid, p]) => {
    const merged = { ...p };
    LIVE_PLAYER_FIELDS.forEach((k) => {
      const live = pub.players?.[uid]?.[k];
      if (live !== undefined) merged[k] = live;
      else delete merged[k];
    });
    restoredPlayers[uid] = merged;
  });
  restoredPublic.players = restoredPlayers;
  restoredPublic.phaseEndsAt = phaseDeadlineAfterRewind(game.config, target.phase, now);
  // Inside the restored public tree: Firebase rejects an update that writes both "public" and a
  // path under it, so a separate public/history/... key made every Back fail.
  const dayKey = String(target.day);
  const history = { ...(restoredPublic.history || {}) };
  const days = { ...(history.days || {}) };
  days[dayKey] = {
    ...(days[dayKey] || {}),
    hostNotice: `Host undid an accidental phase advance back to ${target.phase} (Day ${target.day}).`,
  };
  history.days = days;
  restoredPublic.history = history;

  const updates: Record<string, any> = {
    public: restoredPublic,
    'serverMeta/rewindStack': stack.slice(0, -1),
    'serverMeta/lastManualAdvanceAt': null,
    'serverMeta/earlyAdvanceAt': null,
    'serverMeta/jitterScheduledForPhase': null,
    'eliminatedChat/collectiveBallots': target.collectiveBallots ?? null,
    [`submissions/day_${target.day}/vote`]: target.votes?.vote ?? null,
    [`submissions/day_${target.day}/eveningVote`]: target.votes?.eveningVote ?? null,
  };
  SNAPSHOT_META_KEYS.forEach((k) => {
    updates[`serverMeta/${k}`] = target.meta?.[k] ?? null;
  });
  // The copies of the ammo count that the Hidden team's screen reads
  updates['covert/bullets'] = target.meta?.bullets ?? null;
  updates['covert/piercingBullets'] = target.meta?.piercingBullets ?? null;
  // Final roles are never swapped back to the provisional Day-0 deal
  if (target.rolesFinal || !game.serverMeta?.rolesFinal) {
    updates.secrets = target.secrets ?? null;
  }
  await gameRef.update(updates);
  return { phase: target.phase, day: target.day };
}
