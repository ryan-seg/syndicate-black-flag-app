import * as admin from 'firebase-admin';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { advanceGamePhaseServer, computeEarlyAdvanceJitterMs } from './engine';
import { computeServerScaling } from './scaling';

admin.initializeApp();

export const createGame = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Anonymous auth required');
  const uid = request.auth.uid;
  const {
    title,
    theme,
    preset,
    tone,
    seatNames,
    progressiveUnlocks,
    specialistsEnabled,
    wildcardsEnabled,
    signatureMechanicEnabled,
    firePitFinale,
    gossipEnabled,
    dyingDeclarationsEnabled,
    blindEliminations,
    winRateHandicapsEnabled,
    day0Prompts,
  } = request.data as Record<string, any>;

  const resolvedTheme = theme === 'pirates' || theme === 'traitors' ? theme : 'mafia';
  const count = Math.max(4, Math.min(30, seatNames?.length || 8));
  const scaling = computeServerScaling(count);
  const gameId = `game_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const invites: Record<string, any> = {};

  (seatNames || []).slice(0, 30).forEach((name: string, idx: number) => {
    const token = `tok_${Math.random().toString(36).slice(2, 10)}`;
    invites[token] = {
      token,
      seatName: String(name).trim() || `Player ${idx + 1}`,
      claimedByUid: idx === 0 ? uid : null,
      isOrganiser: idx === 0,
    };
  });

  await admin.database().ref(`games/${gameId}`).set({
    config: {
      theme: resolvedTheme,
      preset: preset || 'standard',
      tone: tone || 'pg',
      progressiveUnlocks: progressiveUnlocks ?? true,
      specialistsEnabled: specialistsEnabled ?? preset !== 'casual',
      wildcardsEnabled: wildcardsEnabled ?? preset !== 'casual',
      signatureMechanicEnabled: signatureMechanicEnabled ?? preset !== 'casual',
      firePitFinale: firePitFinale ?? resolvedTheme === 'traitors',
      blindEliminations: blindEliminations ?? preset === 'hardcore',
      gossipEnabled: gossipEnabled ?? preset !== 'casual',
      dyingDeclarationsEnabled: dyingDeclarationsEnabled ?? preset !== 'casual',
      winRateHandicapsEnabled: Boolean(winRateHandicapsEnabled),
      neutralEnabled: preset === 'hardcore' && count >= 10,
      tieBreakerMode: 'hung_or_captain',
      earlyAutoAdvance: true,
      weekendPause: false,
      weekendBlitz: false,
      customPrompts: [],
      day0Prompts: Array.isArray(day0Prompts) ? day0Prompts.slice(0, 6) : [],
      schedule: { morning: '07:30', midday: '08:00', evening: '13:30', night: '19:30' },
      scaling,
    },
    public: {
      gameId,
      title:
        title ||
        (resolvedTheme === 'pirates'
          ? 'Black Flag'
          : resolvedTheme === 'traitors'
          ? 'The Castle'
          : 'The Syndicate'),
      phase: 'LOBBY',
      day: 0,
      phaseEndsAt: Date.now() + 3600_000,
      paused: false,
      dangerMeter: 0,
      activeEventId: null,
      manifestRoleIds: [],
      captainUid: null,
      lastCaptainUid: null,
      winner: null,
      winReason: null,
      recentMissionIds: [],
      currentSquads: [],
      players: {
        [uid]: {
          uid,
          displayName: seatNames?.[0] || 'Organiser',
          avatarUrl: '',
          status: 'ACTIVE',
          eliminatedDay: null,
          revealedFaction: null,
          hasSubmittedPhase: false,
          busyToday: false,
          dirtyCash: 100,
          afkMisses: 0,
          day0Completed: false,
        },
      },
      history: { days: {} },
    },
    organisers: { [uid]: true },
    invites,
  });

  return { gameId, invites };
});

export const claimInviteToken = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Anonymous auth required');
  const { gameId, token } = request.data as { gameId: string; token: string };
  const uid = request.auth.uid;
  const db = admin.database();
  const invRef = db.ref(`games/${gameId}/invites/${token}`);
  const snap = await invRef.get();

  if (!snap.exists()) throw new HttpsError('not-found', 'Invalid invite token');
  const invite = snap.val();
  if (invite.claimedByUid && invite.claimedByUid !== uid) {
    throw new HttpsError('already-exists', 'Seat already claimed on another device');
  }

  await invRef.update({ claimedByUid: uid });
  await db.ref(`games/${gameId}/public/players/${uid}`).update({
    uid,
    displayName: invite.seatName,
    status: 'ACTIVE',
    dirtyCash: 100,
    afkMisses: 0,
    busyToday: false,
    hasSubmittedPhase: false,
  });

  if (invite.isOrganiser) {
    await db.ref(`games/${gameId}/organisers/${uid}`).set(true);
  }

  return { uid };
});

export const organiserAdvancePhase = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Auth required');
  const { gameId } = request.data as { gameId: string };
  const orgSnap = await admin.database().ref(`games/${gameId}/organisers/${request.auth.uid}`).get();
  if (!orgSnap.exists()) throw new HttpsError('permission-denied', 'Organiser only');

  await advanceGamePhaseServer(gameId);
  return { ok: true };
});

export const organiserTogglePause = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Auth required');
  const { gameId } = request.data as { gameId: string };
  const orgSnap = await admin.database().ref(`games/${gameId}/organisers/${request.auth.uid}`).get();
  if (!orgSnap.exists()) throw new HttpsError('permission-denied', 'Organiser only');

  const pausedRef = admin.database().ref(`games/${gameId}/public/paused`);
  const cur = (await pausedRef.get()).val();
  await pausedRef.set(!cur);
  return { paused: !cur };
});

export const organiserResetInvite = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Auth required');
  const { gameId, token } = request.data as { gameId: string; token: string };
  const orgSnap = await admin.database().ref(`games/${gameId}/organisers/${request.auth.uid}`).get();
  if (!orgSnap.exists()) throw new HttpsError('permission-denied', 'Organiser only');

  await admin.database().ref(`games/${gameId}/invites/${token}/claimedByUid`).set(null);
  return { ok: true };
});

export const organiserKickAfk = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Auth required');
  const { gameId, targetUid } = request.data as { gameId: string; targetUid: string };
  const orgSnap = await admin.database().ref(`games/${gameId}/organisers/${request.auth.uid}`).get();
  if (!orgSnap.exists()) throw new HttpsError('permission-denied', 'Organiser only');

  await admin.database().ref(`games/${gameId}/public/players/${targetUid}/status`).set('AFK_REMOVED');
  return { ok: true };
});

export const organiserRemovePlayer = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Auth required');
  const { gameId, targetUid } = request.data as { gameId: string; targetUid: string };
  const orgSnap = await admin.database().ref(`games/${gameId}/organisers/${request.auth.uid}`).get();
  if (!orgSnap.exists()) throw new HttpsError('permission-denied', 'Organiser only');
  if (!targetUid || targetUid === request.auth.uid) {
    throw new HttpsError('invalid-argument', 'Cannot remove host');
  }
  const db = admin.database();
  const phaseSnap = await db.ref(`games/${gameId}/public/phase`).get();
  if (phaseSnap.val() !== 'LOBBY') {
    throw new HttpsError('failed-precondition', 'Players can only be removed in LOBBY');
  }
  await db.ref(`games/${gameId}/public/players/${targetUid}`).remove();
  const playersSnap = await db.ref(`games/${gameId}/public/players`).get();
  const newCount = playersSnap.exists() ? Object.keys(playersSnap.val()).length : 1;
  await db.ref(`games/${gameId}/config/scaling`).set(computeServerScaling(Math.max(4, newCount)));
  return { ok: true, playerCount: newCount };
});

export const setBusyToday = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Auth required');
  const { gameId, busy } = request.data as { gameId: string; busy: boolean };
  await admin
    .database()
    .ref(`games/${gameId}/public/players/${request.auth.uid}/busyToday`)
    .set(Boolean(busy));
  return { busy: Boolean(busy) };
});

export const submitDyingDeclaration = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Auth required');
  const { gameId, text } = request.data as { gameId: string; text: string };
  const uid = request.auth.uid;
  const statusSnap = await admin
    .database()
    .ref(`games/${gameId}/public/players/${uid}/status`)
    .get();
  if (statusSnap.val() !== 'ELIMINATED') {
    throw new HttpsError('failed-precondition', 'Only eliminated players can submit final words');
  }
  await admin
    .database()
    .ref(`games/${gameId}/public/players/${uid}/dyingDeclaration`)
    .set(String(text || '').trim().slice(0, 140));
  return { ok: true };
});

export const useCounterIntel = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Auth required');
  const { gameId, mode, targetUid } = request.data as {
    gameId: string;
    mode: 'spoof' | 'delay_spike';
    targetUid?: string;
  };
  const uid = request.auth.uid;
  const db = admin.database();
  const factionSnap = await db.ref(`games/${gameId}/secrets/${uid}/faction`).get();
  if (factionSnap.val() !== 'HIDDEN') {
    throw new HttpsError('permission-denied', 'Hidden faction only');
  }
  const usedSnap = await db.ref(`games/${gameId}/covert/counterIntelUsed`).get();
  if (usedSnap.val()) {
    throw new HttpsError('already-exists', 'Counter-Intel already used');
  }

  const updates: Record<string, any> = {
    'covert/counterIntelUsed': true,
  };
  if (mode === 'spoof' && targetUid) {
    updates['serverMeta/spoofedUid'] = targetUid;
  } else {
    updates['serverMeta/delaySabotageActive'] = true;
  }
  await db.ref(`games/${gameId}`).update(updates);
  return { ok: true };
});

export const captainAssignSquads = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Auth required');
  const { gameId, squads } = request.data as { gameId: string; squads: unknown[] };
  const pubSnap = await admin.database().ref(`games/${gameId}/public`).get();
  const pub = pubSnap.val();
  if (!pub || pub.captainUid !== request.auth.uid) {
    throw new HttpsError('permission-denied', 'Only current Captain can assign squads');
  }
  if (pub.phase !== 'MORNING' || pub.activeEventId === 'storm_surge') {
    throw new HttpsError('failed-precondition', 'Captain can only assign squads during Morning outside Storm Surge');
  }
  await admin.database().ref(`games/${gameId}/public/currentSquads`).set(squads);
  return { ok: true };
});

export const scheduledPhaseTick = onSchedule('every 5 minutes', async () => {
  const db = admin.database();
  const gamesSnap = await db.ref('games').get();
  if (!gamesSnap.exists()) return;

  const now = Date.now();
  const promises: Promise<void>[] = [];

  gamesSnap.forEach((child) => {
    const game = child.val();
    const pub = game?.public;
    if (!pub || pub.paused || pub.phase === 'LOBBY' || pub.phase === 'DEBRIEF') return;

    // Early auto-advance with 5–15 min jitter if all active players submitted
    if (game.config?.earlyAutoAdvance && !game.serverMeta?.jitterScheduledForPhase) {
      const active = Object.values(pub.players || {}).filter(
        (p: any) => p.status === 'ACTIVE' || p.status === 'COMPROMISED'
      ) as Array<any>;
      const allSubmitted = active.length > 0 && active.every((p) => p.hasSubmittedPhase);
      if (allSubmitted) {
        const jitteredEnd = Math.min(pub.phaseEndsAt, now + computeEarlyAdvanceJitterMs());
        promises.push(
          child.ref.update({
            'public/phaseEndsAt': jitteredEnd,
            'serverMeta/jitterScheduledForPhase': `${pub.day}_${pub.phase}`,
          })
        );
        return;
      }
    }

    if (pub.phaseEndsAt && now >= pub.phaseEndsAt) {
      promises.push(advanceGamePhaseServer(child.key!));
    }
  });

  await Promise.all(promises);
});
