// Game engine entry points: phase lock orchestration and thin dispatch to per-phase handlers.
// The rest of the rules live in ./game/ and are re-exported here.
import type * as admin from 'firebase-admin';
import { type AdvanceOptions, type AdvanceResult, getDb, resolveTheme, withPhaseLock } from './game/core.ts';
import { REWIND_STACK_LIMIT, buildRewindSnapshot } from './game/rewind.ts';
import { handleDayStart, handleLobbyToDay0, handleMorningToMidday } from './game/phases/dayStart.ts';
import { handleMiddayResolution } from './game/phases/midday.ts';
import { handleEveningVote, handleFirePitFinale, handleRevealToNight, handleV8HybridFinale } from './game/phases/voting.ts';
import { isV8Rules } from './game/shortlist.ts';

export * from './game/core.ts';
export * from './game/closeFinished.ts';
export * from './game/schedule.ts';
export * from './game/missions.ts';
export * from './game/rewind.ts';
export * from './game/night.ts';
export * from './game/endGame.ts';
export * from './game/missionAdmin.ts';
export * from './game/missionLead.ts';
export * from './game/winConditions.ts';
export * from './game/dealRoles.ts';
export * from './game/shortlist.ts';
export * from './game/tools.ts';
export * from './game/socialMissions.ts';
export * from './game/hybridEndgame.ts';
export * from './day0Prompts.ts';

export async function advanceGamePhaseServer(
  gameId: string,
  options?: AdvanceOptions
): Promise<AdvanceResult> {
  const result = await withPhaseLock(gameId, () => advanceGamePhaseUnlocked(gameId, options));
  return result ?? { advanced: false, reason: 'busy' };
}

async function advanceGamePhaseUnlocked(
  gameId: string,
  options?: AdvanceOptions
): Promise<AdvanceResult> {
  const db = getDb();
  const gameRef = db.ref(`games/${gameId}`) as admin.database.Reference;
  const snap = await gameRef.get();
  if (!snap.exists()) throw new Error('Game not found');

  const game = snap.val();
  const pub = game.public || {};
  if (options?.expectedPhase !== undefined && pub.phase !== options.expectedPhase) {
    return { advanced: false, reason: 'stale' };
  }
  if (options?.expectedDay !== undefined && Number(pub.day || 0) !== options.expectedDay) {
    return { advanced: false, reason: 'stale' };
  }
  if (pub.paused && !options?.force) {
    return { advanced: false, reason: 'paused' };
  }
  if (pub.phase === 'DEBRIEF') {
    return { advanced: false, reason: 'stale' };
  }
  const stack: any[] = Array.isArray(game.serverMeta?.rewindStack)
    ? game.serverMeta.rewindStack.filter(Boolean)
    : [];
  await gameRef.update({
    'serverMeta/rewindStack': [...stack, buildRewindSnapshot(game)].slice(-REWIND_STACK_LIMIT),
  });
  await runPhaseTransition(gameRef, game);
  return { advanced: true };
}

async function runPhaseTransition(gameRef: admin.database.Reference, game: any): Promise<void> {
  const pub = game.public || {};
  const config = game.config || {};
  const secrets = game.secrets || {};
  const serverMeta = game.serverMeta || {};
  const theme = resolveTheme(config.theme);
  const now = Date.now();

  if (pub.phase === 'LOBBY') {
    await handleLobbyToDay0(gameRef, game, config, now);
    return;
  }
  if (pub.phase === 'DAY_0' || pub.phase === 'NIGHT') {
    await handleDayStart(gameRef, game, pub, config, theme, now);
    return;
  }
  if (pub.phase === 'MORNING') {
    await handleMorningToMidday(gameRef, pub, config, now);
    return;
  }
  if (pub.phase === 'MIDDAY') {
    await handleMiddayResolution(gameRef, game, pub, config, secrets, serverMeta, now);
    return;
  }
  if (pub.phase === 'FINALE' && isV8Rules(config)) {
    await handleV8HybridFinale(gameRef, game, pub, config, secrets, now);
    return;
  }
  if (pub.phase === 'FINALE' && config.firePitFinale) {
    await handleFirePitFinale(gameRef, game, pub, config, secrets, theme, now);
    return;
  }
  if (pub.phase === 'EVENING' || pub.phase === 'FINALE') {
    await handleEveningVote(gameRef, game, pub, config, secrets, serverMeta, theme, now);
    return;
  }
  if (pub.phase === 'REVEAL') {
    await handleRevealToNight(gameRef, game, pub, config, secrets, now);
  }
}
