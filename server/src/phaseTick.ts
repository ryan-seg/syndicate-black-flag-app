// The 60-second scheduler loop that moves games to their next phase.
import * as admin from 'firebase-admin';
import { advanceGamePhaseServer, closeFinishedGames, computeEarlyAdvanceJitterMs } from './engine';
import { REMATCH_PENDING_PATH, startDueRematches } from './rematch';
import { ACTIVE_GAMES_PATH, decideTick, GRACE_PHASES, graceExtension, loadPlayers, readTickView } from './tick';
import { maybeSendNudges, sendToPlayers, notifyPhaseChange } from './push';
import { withPhaseLock } from './game/core.ts';
import { publishPleas } from './game/finalVote.ts';
import { announceRematch, rematchDeps } from './routes/endgame';

/** Gives a phase one extra half hour when too few players have acted by the deadline. */
export async function maybeExtendForStragglers(
  db: admin.database.Database,
  gameId: string,
  view: NonNullable<Awaited<ReturnType<typeof readTickView>>>,
  now: number
): Promise<boolean> {
  if (!GRACE_PHASES.has(String(view.phase))) return false;
  if (view.phase === 'EVENING' && view.fixedReveal) return false;
  const field = async (p: string) => (await db.ref(`games/${gameId}/${p}`).get()).val();
  if (view.phase === 'FINALE' && view.oneVoteFinale) {
    // The host's live time and the one-hour revote end when they say they will
    const [at, runoff] = await Promise.all([field('public/finaleAt'), field('public/finaleRunoff')]);
    if (at || runoff) return false;
  }
  const [enabled, graceFor, checkins, title] = await Promise.all([
    field('config/graceExtension'),
    field('public/graceFor'),
    view.phase === 'NIGHT' ? field('serverMeta/nightCheckins') : Promise.resolve(null),
    field('public/title'),
  ]);
  if (enabled === false) return false;
  const players = view.players ?? (await loadPlayers(db, gameId));
  const ext = graceExtension(view.phase, view.day, players, checkins, graceFor, now);
  if (!ext) return false;
  await db.ref(`games/${gameId}`).update({
    'public/phaseEndsAt': ext.extendTo,
    'public/graceFor': ext.marker,
    'serverMeta/earlyAdvanceAt': null,
  });
  const url = `./?game=${encodeURIComponent(gameId)}`;
  const messages: Record<string, any> = {};
  ext.waitingUids.forEach((uid) => {
    messages[uid] = {
      title: title || 'Alibi',
      body: 'Extra 30 minutes: not enough moves are in yet. Lock yours in now.',
      tag: `alibi-grace-${ext.marker}`,
      url,
    };
  });
  await sendToPlayers(db as any, gameId, messages, 'nudge').catch(() => 0);
  return true;
}

export let phaseTickRunning = false;

export async function runPhaseTick(): Promise<void> {
  // A slow tick must not overlap the next one, or both could advance the same game.
  if (phaseTickRunning) return;
  phaseTickRunning = true;
  try {
    await runPhaseTickOnce();
  } finally {
    phaseTickRunning = false;
  }
}

export async function runPhaseTickOnce(): Promise<void> {
  const db = admin.database();
  const indexSnap = await db.ref(ACTIVE_GAMES_PATH).get();
  const gameIds = Object.keys(indexSnap.val() || {});
  const now = Date.now();

  const results = await Promise.allSettled(
    gameIds.map(async (gameId) => {
      const view = await readTickView(db, gameId);
      if (view && (view.paused || view.phase === 'FINALE')) {
        const expSnap = await db.ref(`games/${gameId}/public/readyCheck/expiresAt`).get();
        if (expSnap.exists() && Number(expSnap.val() || 0) <= now) {
          await db.ref(`games/${gameId}/public/readyCheck`).set(null);
        }
      }
      let action = decideTick(view, now, computeEarlyAdvanceJitterMs());
      if (action.kind === 'needPlayers' && view) {
        view.players = await loadPlayers(db, gameId);
        action = decideTick(view, now, computeEarlyAdvanceJitterMs());
      }
      switch (action.kind) {
        case 'drop':
          await db.ref(`${ACTIVE_GAMES_PATH}/${gameId}`).remove();
          return;
        case 'scheduleEarly':
          await db.ref(`games/${gameId}`).update({
            'serverMeta/earlyAdvanceAt': action.at,
            'serverMeta/jitterScheduledForPhase': action.marker,
          });
          return;
        case 'publishPleas':
          await withPhaseLock(gameId, async () => {
            const gameRef = db.ref(`games/${gameId}`);
            const updates = publishPleas((await gameRef.get()).val(), now);
            if (Object.keys(updates).length) await gameRef.update(updates);
          });
          return;
        case 'advance': {
          if (await maybeExtendForStragglers(db, gameId, view!, now)) return;
          await advanceFromTick(gameId, { phase: view!.phase, day: view!.day });
          return;
        }
        default:
          if (view) await maybeSendNudges(db, gameId, view, now);
          return;
      }
    })
  );
  // allSettled: one failing game must not hide errors from (or abort reporting on) the others
  results.forEach((r) => {
    if (r.status === 'rejected') console.error('Phase tick error:', r.reason);
  });

  // Play-again votes whose answer window has closed
  try {
    const pending = (await db.ref(REMATCH_PENDING_PATH).get()).val() || {};
    const due = Object.entries<any>(pending).filter(([, at]) => Number(at) <= now);
    if (due.length) {
      await startDueRematches(rematchDeps());
      for (const [oldId] of due) {
        const newId = (await db.ref(`games/${oldId}/public/rematch/newGameId`).get()).val();
        await announceRematch(oldId, newId);
      }
    }
  } catch (err) {
    console.error('Play-again tick error:', err);
  }

  // Finished games close a few days after they end
  try {
    await closeFinishedGames(now);
  } catch (err) {
    console.error('Close finished games error:', err);
  }
}

export async function advanceFromTick(gameId: string, pub: any): Promise<void> {
  // Pass the phase this tick observed so a game that has already moved on (organiser click,
  // another worker) is not advanced a second time.
  const result = await advanceGamePhaseServer(gameId, {
    expectedPhase: pub.phase,
    expectedDay: Number(pub.day || 0),
  });
  if (result.advanced) announcePhase(gameId);
}

/** Push the new phase to players' phones. Never blocks or fails the phase change itself. */
export function announcePhase(gameId: string): void {
  notifyPhaseChange(admin.database(), gameId).catch((err) =>
    console.warn(`Phase alert for ${gameId} failed:`, err?.message || err)
  );
}

// Run authoritative phase tick every 60 seconds in-process
setInterval(() => {
  runPhaseTick().catch((err) => console.error('Phase tick error:', err));
}, 60 * 1000);
