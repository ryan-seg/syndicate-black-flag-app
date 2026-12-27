import type { SketchEntry } from '../../server/src/game/mediaMissions.ts';
import { awaitingSideReveal } from '../config/unlocks';
import { equalTo, get, onValue, orderByChild, push, query, ref, set } from 'firebase/database';
import type {
  AuctionPerk,
  ChatMessage,
  DebriefData,
  GameBundle,
  GameConfig,
  InviteSeat,
  PublicGameState,
  RolePreference,
  SquadAssignment,
  ThemeId,
  ToolAction,
  NightChoice,
} from '../types/game';
import { auth, db, ensureAnonymousAuth, isFirebaseConfigured } from './firebase';
import { localDemoEngine } from './demo/demoGame';
import { normalizeSecret } from './normalize';
import { sortStandings } from './predictionStandings';
import { emptyMySubmissions, normalizeConfig, normalizePublicState } from './bundleShape';
import { getSavedProfileName, saveLocalProfileName } from './profileStore';
import type { PlayerWinStats } from './statsStore';

/** Setup choices from the lobby's game setup card. */
export type SetupExtrasPayload = {
  experience?: 'new' | 'settling' | 'some' | 'veteran';
  neutralEnabled?: boolean;
  extras?: Partial<
    Record<
      | 'moleTasks'
      | 'prizePot'
      | 'ghostHaunting'
      | 'comebacks'
      | 'nightChoice'
      | 'evidenceAids'
      | 'earlyAutoAdvance'
      | 'threePhaseDay'
      | 'missionStakes'
      | 'smallTeams'
      | 'missionSquad'
      | 'missionWheel',
      boolean
    >
  >;
};

const rawBackendUrl = (import.meta.env.VITE_BACKEND_URL as string | undefined)?.trim().replace(/\/+$/, '') || '';
const BACKEND_URL = rawBackendUrl
  ? /^https?:\/\//i.test(rawBackendUrl)
    ? rawBackendUrl
    : `https://${rawBackendUrl}`
  : '';

async function callBackend<T = unknown>(name: string, payload: Record<string, unknown>): Promise<T> {
  if (BACKEND_URL) {
    await ensureAnonymousAuth();
    const token = await auth?.currentUser?.getIdToken();
    const url = `${BACKEND_URL}/api/${name}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const body = (await res.text()).trim();
      let message = body;
      try {
        const parsed = JSON.parse(body) as { error?: unknown };
        if (typeof parsed?.error === 'string' && parsed.error) message = parsed.error;
      } catch {
        // not JSON: keep the raw text
      }
      throw new Error(message || `HTTP ${res.status} ${res.statusText || ''} from ${url}`.trim());
    }
    return (await res.json()) as T;
  }
  // The legacy Cloud Functions backend has been retired; the Express API is the only backend.
  throw new Error(`VITE_BACKEND_URL is not set, so "${name}" cannot reach the game server.`);
}

/** One posted score (see server/src/hallOfFame.ts) */
export interface HallEntry {
  gameId: string;
  teamName: string;
  players: string[];
  playerCount: number;
  totalGold: number;
  goldPerPlayer: number;
  scores?: Array<{ name: string; gold: number }>;
  days: number;
  winner: 'LOYAL' | 'HIDDEN' | null;
  theme: string;
  postedAt: number;
}

/** Bot games and builds without Firebase run in the browser; nothing may reach the live database. */
function isLocalGame(gameId?: string | null): boolean {
  return !isFirebaseConfigured || !db || Boolean(gameId && gameId.startsWith('demo_'));
}

export class GameService {
  public isDemoMode(): boolean {
    return !isFirebaseConfigured;
  }

  public async claimInvite(gameId: string, token: string): Promise<string | null> {
    if (!isFirebaseConfigured) {
      return localDemoEngine.getBundle().myUid;
    }
    const uid = await ensureAnonymousAuth();
    const res = await callBackend<{ uid: string }>('claimInviteToken', { gameId, token });
    return res.uid ?? uid;
  }

  public async createSeatTransfer(
    gameId: string
  ): Promise<{ token: string; url: string; expiresAt: number }> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) {
      throw new Error('Seat transfer links are only available in Live Games.');
    }
    const res = await callBackend<{ token: string; expiresAt: number }>('createSeatTransfer', {
      gameId,
    });
    const base = `${window.location.origin}${window.location.pathname}`;
    const url = `${base}?game=${encodeURIComponent(gameId)}&transfer=${encodeURIComponent(
      res.token
    )}`;
    return { token: res.token, url, expiresAt: res.expiresAt };
  }

  public async claimSeatTransfer(
    gameId: string,
    token: string
  ): Promise<{ ok: boolean; uid: string; gameId: string }> {
    if (!isFirebaseConfigured) {
      throw new Error('Firebase is not configured on this build.');
    }
    await ensureAnonymousAuth();
    return callBackend<{ ok: boolean; uid: string; gameId: string }>('claimSeatTransfer', {
      gameId,
      token,
    });
  }

  public subscribeGame(
    gameId: string | null,
    onUpdate: (bundle: GameBundle) => void
  ): () => void {
    if (!db || !gameId || isLocalGame(gameId)) {
      return localDemoEngine.subscribe(onUpdate);
    }

    let currentUid = '';
    const state: Partial<GameBundle> = {
      covertMessages: [],
      covertTeam: [],
      covertAmmo: null,
      counterIntelUsed: false,
      eliminatedMessages: [],
      invites: [],
      isOrganiser: false,
      debrief: null,
      mySubmissions: emptyMySubmissions(),
    };

    const emitIfReady = () => {
      if (state.config && state.public && currentUid) {
        onUpdate({
          config: state.config,
          public: state.public,
          secret: state.secret ?? null,
          covertMessages: state.covertMessages ?? [],
          covertTeam: state.covertTeam ?? [],
          covertAmmo: state.covertAmmo ?? null,
          counterIntelUsed: Boolean(state.counterIntelUsed),
          eliminatedMessages: state.eliminatedMessages ?? [],
          predictionStandings: state.predictionStandings ?? [],
          collectiveBallotTarget: state.collectiveBallotTarget ?? null,
          invites: state.invites ?? [],
          isOrganiser: Boolean(state.isOrganiser),
          myUid: currentUid,
          debrief: state.debrief ?? null,
          mySubmissions: state.mySubmissions!,
        });
      }
    };

    const unsubs: (() => void)[] = [];
    let daySubUnsubs: (() => void)[] = [];
    let subscribedDay: number | null = null;

    const syncDaySubscriptions = (uid: string, day: number) => {
      if (!db || subscribedDay === day) return;
      subscribedDay = day;
      daySubUnsubs.forEach((u) => u());
      daySubUnsubs = [];
      state.mySubmissions = emptyMySubmissions();
      daySubUnsubs.push(
        onValue(ref(db, `games/${gameId}/submissions/day_${day}/mission/${uid}`), (snap) => {
          const val = snap.val() as { choice?: string; sabotage?: boolean; grab?: boolean } | null;
          state.mySubmissions = {
            ...state.mySubmissions!,
            missionSubmitted: snap.exists(),
            missionChoice: val?.choice ?? null,
            missionSabotage: Boolean(val?.sabotage),
            missionGrab: Boolean(val?.grab),
          };
          emitIfReady();
        })
      );
      daySubUnsubs.push(
        onValue(ref(db, `games/${gameId}/submissions/day_${day}/vote/${uid}`), (snap) => {
          const val = snap.val() as { targetUid?: string | null; changesCount?: number } | null;
          state.mySubmissions = {
            ...state.mySubmissions!,
            voteTargetUid: val?.targetUid ?? null,
            voteChangesCount: val?.changesCount ?? 0,
          };
          emitIfReady();
        })
      );
      daySubUnsubs.push(
        onValue(ref(db, `games/${gameId}/submissions/day_${day}/night/${uid}`), (snap) => {
          const val = snap.val() as NightChoice | null;
          state.mySubmissions = {
            ...state.mySubmissions!,
            nightSubmitted: snap.exists(),
            night: val ? { ...val, targetUid: val.targetUid ?? null } : null,
          };
          emitIfReady();
        })
      );
      daySubUnsubs.push(
        onValue(ref(db, `games/${gameId}/submissions/day_${day}/gossip/${uid}`), (snap) => {
          const val = snap.val();
          state.mySubmissions = {
            ...state.mySubmissions!,
            gossipSubmitted: snap.exists(),
            gossipText: typeof val === 'string' ? val : null,
          };
          emitIfReady();
        })
      );
    };

    // The covert channel is only readable by the Hidden. A refused listener never comes back, so
    // start these when this player's side is known, and again if it changes (roles are dealt
    // twice: when the game starts and again on Day 1).
    let covertUnsubs: Array<() => void> = [];
    let watchingCovert = false;
    const watchCovert = (on: boolean) => {
      if (on === watchingCovert || !db) return;
      watchingCovert = on;
      covertUnsubs.forEach((u) => u());
      covertUnsubs = [];
      state.covertMessages = [];
      state.covertTeam = [];
      state.covertAmmo = null;
      state.counterIntelUsed = false;
      if (!on) return;
      const listen = (key: string, apply: (val: unknown) => void) =>
        covertUnsubs.push(
          onValue(ref(db!, `games/${gameId}/covert/${key}`), (snap) => {
            apply(snap.val());
            emitIfReady();
          })
        );
      listen('messages', (val) => {
        state.covertMessages = Object.values((val as Record<string, ChatMessage>) ?? {}).sort(
          (a, b) => a.timestamp - b.timestamp
        );
      });
      listen('counterIntelUsed', (val) => (state.counterIntelUsed = Boolean(val)));
      listen('team', (val) => (state.covertTeam = Object.keys((val as Record<string, boolean>) ?? {})));
      const ammo = (part: { bullets?: number; piercing?: number }) =>
        (state.covertAmmo = { bullets: 0, piercing: 0, ...state.covertAmmo, ...part });
      listen('bullets', (val) => ammo({ bullets: Number(val || 0) }));
      listen('piercingBullets', (val) => ammo({ piercing: Number(val || 0) }));
    };
    unsubs.push(() => covertUnsubs.forEach((u) => u()));

    // The same goes for the chat of players who are out: it is refused to anyone still in, and to
    // anyone who hasn't left their last words yet, so it can only start once both are done.
    let outUnsubs: Array<() => void> = [];
    const syncOutChat = (uid: string) => {
      const me = state.public?.players?.[uid];
      const allowed =
        Boolean(state.config && state.public) &&
        me?.status === 'ELIMINATED' &&
        (!state.config!.dyingDeclarationsEnabled || Boolean(me.dyingDeclaration)) &&
        !awaitingSideReveal(state.config!, state.public!, uid);
      if (allowed === outUnsubs.length > 0 || !db) return;
      outUnsubs.forEach((u) => u());
      outUnsubs = [];
      state.eliminatedMessages = [];
      state.predictionStandings = [];
      state.collectiveBallotTarget = null;
      if (!allowed) return;
      const listen = (key: string, apply: (val: unknown) => void) =>
        outUnsubs.push(
          onValue(ref(db!, `games/${gameId}/eliminatedChat/${key}`), (snap) => {
            apply(snap.val());
            emitIfReady();
          })
        );
      listen('messages', (val) => {
        state.eliminatedMessages = Object.values((val as Record<string, ChatMessage>) ?? {}).sort(
          (a, b) => a.timestamp - b.timestamp
        );
      });
      listen('predictionScores', (val) => (state.predictionStandings = sortStandings(val)));
      listen(`collectiveBallots/${uid}`, (val) => (state.collectiveBallotTarget = (val as string) ?? null));
    };
    unsubs.push(() => outUnsubs.forEach((u) => u()));

    ensureAnonymousAuth().then((uid) => {
      if (!uid || !db) return;
      currentUid = uid;

      unsubs.push(
        onValue(ref(db, `games/${gameId}/config`), (snap) => {
          const rawCfg = snap.val() as Partial<GameConfig> | null;
          if (!rawCfg) return;
          state.config = normalizeConfig(rawCfg);
          syncOutChat(uid);
          emitIfReady();
        })
      );
      unsubs.push(
        onValue(ref(db, `games/${gameId}/public`), (snap) => {
          const raw = snap.val() as Partial<PublicGameState> | null;
          if (!raw) return;
          state.public = normalizePublicState(raw);
          syncDaySubscriptions(uid, state.public.day || 0);
          syncOutChat(uid);
          emitIfReady();
        })
      );
      unsubs.push(
        onValue(ref(db, `games/${gameId}/secrets/${uid}`), (snap) => {
          state.secret = normalizeSecret(snap.val());
          watchCovert(state.secret?.faction === 'HIDDEN');
          emitIfReady();
        })
      );
      unsubs.push(
        onValue(ref(db, `games/${gameId}/organisers/${uid}`), (snap) => {
          state.isOrganiser = Boolean(snap.val());
          emitIfReady();
        })
      );
      unsubs.push(
        onValue(ref(db, `games/${gameId}/debrief`), (snap) => {
          state.debrief = (snap.val() as DebriefData) ?? null;
          emitIfReady();
        })
      );
    });

    return () => {
      unsubs.forEach((u) => u());
      daySubUnsubs.forEach((u) => u());
    };
  }

  public createDemoGame(opts: {
    theme: ThemeId;
    preset: 'classic' | 'tactical' | 'cutthroat' | 'casual' | 'standard' | 'hardcore';
    tone: 'pg' | 'gritty';
    playerCount: number;
    title: string;
    organiserName?: string;
    joinClosesAt?: number;
    customPrompts?: string[];
    progressiveUnlocks?: boolean;
    specialistsEnabled?: boolean;
    wildcardsEnabled?: boolean;
    signatureMechanicEnabled?: boolean;
    firePitFinale?: boolean;
    winRateHandicapsEnabled?: boolean;
    gossipEnabled?: boolean;
    dyingDeclarationsEnabled?: boolean;
    blindEliminations?: boolean;
  }): void {
    localDemoEngine.createNewGame(opts);
  }

  public startBotSandbox(opts: {
    theme: ThemeId;
    playerCount: number;
    forcedHumanFaction: 'RANDOM' | 'LOYAL' | 'HIDDEN';
    skipDay0?: boolean;
    organiserName?: string;
    missionSquad?: boolean;
  }): void {
    localDemoEngine.startBotSandbox(opts);
  }

  public getDemoDebugRoles(): Array<{
    uid: string;
    displayName: string;
    faction: 'LOYAL' | 'HIDDEN' | 'NEUTRAL';
    roleId: string;
    status: string;
  }> {
    return localDemoEngine.getDebugRoles();
  }

  public async createLiveGame(opts: {
    theme: ThemeId;
    preset: 'classic' | 'tactical' | 'cutthroat' | 'casual' | 'standard' | 'hardcore';
    tone: 'pg' | 'gritty';
    title: string;
    organiserName: string;
    joinClosesAt: number;
    customPrompts?: string[];
    day0Prompts?: string[];
    progressiveUnlocks?: boolean;
    specialistsEnabled?: boolean;
    wildcardsEnabled?: boolean;
    signatureMechanicEnabled?: boolean;
    firePitFinale?: boolean;
    winRateHandicapsEnabled?: boolean;
    gossipEnabled?: boolean;
    dyingDeclarationsEnabled?: boolean;
    blindEliminations?: boolean;
    day0Hours?: number;
    allowedMissionBuckets?: Array<'SOCIAL' | 'PUZZLE' | 'STRATEGY'>;
    schedule?: GameConfig['schedule'];
    readyCheckMinutes?: number;
    readyCheckScope?: 'actors' | 'living' | 'all';
    singleSquadWatchtower?: boolean;
  } & SetupExtrasPayload): Promise<{ gameId: string; joinCode: string }> {
    return callBackend<{ gameId: string; joinCode: string }>('createGame', opts);
  }

  public async updateLobbySettings(
    gameId: string,
    opts: {
      theme: ThemeId;
      preset: 'classic' | 'tactical' | 'cutthroat' | 'casual' | 'standard' | 'hardcore';
      tone: 'pg' | 'gritty';
      title: string;
      organiserName: string;
      joinClosesAt: number;
      customPrompts?: string[];
      day0Prompts?: string[];
      progressiveUnlocks?: boolean;
      specialistsEnabled?: boolean;
      wildcardsEnabled?: boolean;
      singleSquadWatchtower?: boolean;
      signatureMechanicEnabled?: boolean;
      firePitFinale?: boolean;
      winRateHandicapsEnabled?: boolean;
      gossipEnabled?: boolean;
      dyingDeclarationsEnabled?: boolean;
      blindEliminations?: boolean;
      day0Hours?: number;
      allowedMissionBuckets?: Array<'SOCIAL' | 'PUZZLE' | 'STRATEGY'>;
      schedule?: GameConfig['schedule'];
      readyCheckMinutes?: number;
      readyCheckScope?: 'actors' | 'living' | 'all';
    } & SetupExtrasPayload
  ): Promise<void> {
    if (opts.organiserName?.trim()) {
      saveLocalProfileName(opts.organiserName, auth?.currentUser?.uid);
    }
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) {
      localDemoEngine.updateLobbySettings(opts);
      return;
    }
    await callBackend('organiserUpdateSettings', { gameId, ...opts });
  }

  /** Fetch the user's UID-linked profile display name (local cache + server sync). */
  public async getProfileName(): Promise<string | null> {
    const uid = auth?.currentUser?.uid ?? null;
    const local = getSavedProfileName(uid);
    if (!isFirebaseConfigured) return local;
    try {
      const authedUid = await ensureAnonymousAuth();
      const res = await callBackend<{ displayName?: string | null }>('getProfile', {});
      const remote = typeof res?.displayName === 'string' && res.displayName.trim()
        ? res.displayName.trim()
        : null;
      if (remote) {
        saveLocalProfileName(remote, authedUid);
        return remote;
      }
      return getSavedProfileName(authedUid) ?? local;
    } catch {
      return local;
    }
  }

  /** Save the user's UID-linked profile display name and update their current lobby seat if in LOBBY. */
  public async updateProfileName(displayName: string, gameId?: string): Promise<string> {
    const cleaned = displayName.trim().slice(0, 24);
    if (!cleaned) throw new Error('Enter a player name first.');
    const localUid = auth?.currentUser?.uid ?? null;
    saveLocalProfileName(cleaned, localUid);
    if (!isFirebaseConfigured || (gameId && gameId.startsWith('demo_'))) {
      localDemoEngine.updateMyDisplayName(cleaned);
      if (!isFirebaseConfigured) return cleaned;
    }
    try {
      const authedUid = await ensureAnonymousAuth();
      saveLocalProfileName(cleaned, authedUid);
      await callBackend('updateProfile', {
        displayName: cleaned,
        ...(gameId && !gameId.startsWith('demo_') ? { gameId } : {}),
      });
    } catch {
      // Local profile is already saved; if offline, still succeed for local demo
      if (gameId && !gameId.startsWith('demo_')) {
        throw new Error('Could not update your name on the server.');
      }
    }
    return cleaned;
  }

  public async updateDay0Options(
    gameId: string,
    opts: { day0Prompts?: string[]; phaseEndsAt?: number; delayToTomorrowMorning?: boolean }
  ): Promise<void> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) {
      localDemoEngine.updateDay0Options(opts);
      return;
    }
    await callBackend('organiserUpdateDay0', { gameId, ...opts });
  }

  /** Mark a pop-up notice as read, on every device. */
  public async dismissNotice(gameId: string, noticeId: string): Promise<void> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) return;
    await callBackend('dismissNotice', { gameId, noticeId });
  }

  /** Give a team that got its own member's Two Truths someone else's statements. */
  public async repickTwoTruths(gameId: string): Promise<string[]> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) return [];
    const res = (await callBackend('organiserRepickTwoTruths', { gameId })) as { teams?: string[] } | undefined;
    return res?.teams ?? [];
  }

  public async swapTodaysMission(
    gameId: string,
    bucket: 'SOCIAL' | 'PUZZLE' | 'STRATEGY' = 'SOCIAL',
    allowedMissionBuckets?: Array<'SOCIAL' | 'PUZZLE' | 'STRATEGY'>
  ): Promise<void> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) {
      localDemoEngine.swapTodaysMission(bucket, allowedMissionBuckets);
      return;
    }
    await callBackend('organiserSwapMission', { gameId, bucket, allowedMissionBuckets });
  }

  public async setCoHost(gameId: string, targetUid: string, isCoHost: boolean): Promise<void> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) {
      localDemoEngine.setCoHost(targetUid, isCoHost);
      return;
    }
    await callBackend('organiserSetCoHost', { gameId, targetUid, isCoHost });
  }

  public async resetMissionEntries(gameId: string): Promise<void> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) {
      localDemoEngine.resetMissionEntries();
      return;
    }
    await callBackend('organiserResetMissionEntries', { gameId });
  }

  public switchDemoPerspective(uid: string): void {
    localDemoEngine.switchDemoPerspective(uid);
  }

  public async removeLobbyPlayer(gameId: string, targetUid: string): Promise<void> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) {
      localDemoEngine.removeLobbyPlayer(targetUid);
      return;
    }
    await callBackend('organiserRemovePlayer', { gameId, targetUid });
  }

  public clearDemoBots(): void {
    localDemoEngine.clearDemoBots();
  }

  public addDemoBots(targetTotal = 8): void {
    localDemoEngine.addDemoBots(targetTotal);
  }

  /**
   * Advance one phase. Pass the phase/day the organiser was looking at so a double tap, or a
   * tap that races the scheduler, can't skip an extra phase.
   */
  public async advancePhase(
    gameId: string,
    expected?: { phase?: string; day?: number }
  ): Promise<void> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) {
      localDemoEngine.advancePhase();
      return;
    }
    await callBackend('organiserAdvancePhase', {
      gameId,
      ...(expected?.phase ? { expectedPhase: expected.phase } : {}),
      ...(typeof expected?.day === 'number' ? { expectedDay: expected.day } : {}),
    });
  }

  public async rewindPhase(gameId: string): Promise<void> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) {
      localDemoEngine.rewindPhase();
      return;
    }
    await callBackend('organiserRewindPhase', { gameId });
  }

  /** Host options that can change mid-game. */
  public async setGameOption(
    gameId: string,
    key:
      | 'prizePot'
      | 'nightChoice'
      | 'earlyAutoAdvance'
      | 'missionSquad'
      | 'missionWheel',
    on: boolean
  ): Promise<void> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) {
      localDemoEngine.setGameOption(key, on);
      return;
    }
    await callBackend('organiserSetOption', { gameId, key, on });
  }

  /** Eliminated players: send the one anonymous haunting for the next morning. */
  public async ghostHaunt(gameId: string, text: string): Promise<void> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) return;
    await callBackend('ghostHaunt', { gameId, text });
  }

  /** After the game: would you play again? */
  public async rematchVote(gameId: string, yes: boolean): Promise<void> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) return;
    await callBackend('rematchVote', { gameId, yes });
  }

  /** Host: post (or rename) the group's score in the Hall of Fame; null takes it down. */
  public async postHallOfFame(gameId: string, teamName: string | null): Promise<void> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) {
      throw new Error('The Hall of Fame is for live games only.');
    }
    await callBackend('hallOfFame', teamName === null ? { gameId, remove: true } : { gameId, teamName });
  }

  /** Every posted score for one team size, best total first. Returns an unsubscribe function. */
  public subscribeHallOfFame(playerCount: number, cb: (entries: HallEntry[]) => void): () => void {
    if (!isFirebaseConfigured || !db) {
      cb([]);
      return () => {};
    }
    const q = query(ref(db, 'hallOfFame'), orderByChild('playerCount'), equalTo(playerCount));
    return onValue(
      q,
      (snap) => {
        const list: HallEntry[] = [];
        snap.forEach((c) => {
          list.push(c.val() as HallEntry);
        });
        cb(list.sort((a, b) => b.totalGold - a.totalGold || a.postedAt - b.postedAt));
      },
      () => cb([])
    );
  }

  /** Host: change the answer window, pick the next host, or start the new game now. */
  public async rematchHost(
    gameId: string,
    opts: { closesInMinutes?: number; nextHostUid?: string; startNow?: boolean }
  ): Promise<{ newGameId?: string | null }> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) return {};
    return (await callBackend('rematchHost', { gameId, ...opts })) as { newGameId?: string | null };
  }

  /** Hidden: mark today's secret task as done. */
  public async markMoleTaskDone(gameId: string): Promise<void> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) {
      throw new Error('Secret tasks run in live games only.');
    }
    await callBackend('moleTaskDone', { gameId });
  }

  /** Anyone: call out a player you think is doing a secret task. */
  public async callOut(gameId: string, targetUid: string): Promise<{ left: number }> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) {
      throw new Error('Call-outs run in live games only.');
    }
    return callBackend<{ left: number }>('callOut', { gameId, targetUid });
  }

  public async togglePause(gameId: string): Promise<void> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) {
      localDemoEngine.togglePause();
      return;
    }
    await callBackend('organiserTogglePause', { gameId });
  }

  public async pressReadyCheck(gameId: string, durationMinutes?: number): Promise<void> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) {
      localDemoEngine.togglePause();
      return;
    }
    await callBackend('readyCheck', {
      gameId,
      ...(durationMinutes !== undefined ? { durationMinutes } : {}),
    });
  }

  public async cancelReadyCheck(gameId: string): Promise<void> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) return;
    await callBackend('cancelReadyCheck', { gameId });
  }

  public async setReadyCheckMinutes(gameId: string, minutes: number): Promise<void> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) return;
    await callBackend('organiserSetReadyCheckMinutes', { gameId, minutes });
  }

  public async setReadyCheckSettings(
    gameId: string,
    settings: { minutes?: number; scope?: 'actors' | 'living' | 'all' }
  ): Promise<void> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) return;
    await callBackend('organiserSetReadyCheckMinutes', { gameId, ...settings });
  }

  public async submitDay0(
    gameId: string,
    uid: string,
    avatarUrl: string,
    answers?: Record<string, string>,
    rolePreference: RolePreference = 'either',
    twoTruths?: { truths: [string, string]; lie: string },
    media?: {
      evidencePhoto?: {
        promptId: string;
        prompt: string;
        imageDataUrl: string;
        macroCropDataUrl?: string | null;
      } | null;
      voiceClip?: {
        promptId: string;
        prompt: string;
        audioDataUrl: string;
        mimeType: string;
        reversedAudioDataUrl?: string | null;
        pitchedAudioDataUrl?: string | null;
      } | null;
    }
  ): Promise<void> {
    if (!db || isLocalGame(gameId)) {
      localDemoEngine.submitDay0(avatarUrl, answers, rolePreference, twoTruths, media);
      return;
    }
    await set(ref(db, `games/${gameId}/submissions/day_0/intake/${uid}`), {
      avatarUrl,
      answers: answers ?? {},
      rolePreference,
      twoTruths: twoTruths ?? null,
      evidencePhoto: media?.evidencePhoto ?? null,
      voiceClip: media?.voiceClip ?? null,
      completedAt: Date.now(),
    });
    await callBackend('syncSubmissionFlag', { gameId, day: 0, type: 'intake', avatarUrl }).catch(
      () => undefined
    );
  }

  public async getMyDay0Submission(
    gameId: string,
    uid: string
  ): Promise<{
    avatarUrl?: string;
    answers?: Record<string, string>;
    rolePreference?: RolePreference;
    twoTruths?: { truths: [string, string]; lie: string } | null;
    evidencePhoto?: {
      promptId: string;
      prompt: string;
      imageDataUrl: string;
      macroCropDataUrl?: string | null;
    } | null;
    voiceClip?: {
      promptId: string;
      prompt: string;
      audioDataUrl: string;
      mimeType: string;
      reversedAudioDataUrl?: string | null;
      pitchedAudioDataUrl?: string | null;
    } | null;
  } | null> {
    if (!isFirebaseConfigured || !db || gameId.startsWith('demo_')) {
      return null;
    }
    try {
      const snap = await get(ref(db, `games/${gameId}/submissions/day_0/intake/${uid}`));
      if (!snap.exists()) return null;
      return snap.val() as {
        avatarUrl?: string;
        answers?: Record<string, string>;
        rolePreference?: RolePreference;
        twoTruths?: { truths: [string, string]; lie: string } | null;
        evidencePhoto?: {
          promptId: string;
          prompt: string;
          imageDataUrl: string;
          macroCropDataUrl?: string | null;
        } | null;
        voiceClip?: {
          promptId: string;
          prompt: string;
          audioDataUrl: string;
          mimeType: string;
          reversedAudioDataUrl?: string | null;
          pitchedAudioDataUrl?: string | null;
        } | null;
      };
    } catch {
      return null;
    }
  }

  public async startBlindStop(
    gameId: string,
    day: number
  ): Promise<{
    startedAt: number;
    targetMs: number;
    delayMs: number;
    serverNow: number;
    alreadyStarted?: boolean;
  }> {
    if (!isFirebaseConfigured || !db || gameId.startsWith('demo_')) {
      return localDemoEngine.startBlindStop();
    }
    return (await callBackend('tactileStart', { gameId, day })) as {
      startedAt: number;
      targetMs: number;
      delayMs: number;
      serverNow: number;
      alreadyStarted?: boolean;
    };
  }

  /** The Fake Artist: locks in a drawing ('' = skipped), or with none just fetches the gallery. */
  public async fakeArtistDrawing(
    gameId: string,
    day: number,
    dataUrl?: string
  ): Promise<{ locked: boolean; sketches: SketchEntry[] }> {
    if (!isFirebaseConfigured || !db || gameId.startsWith('demo_')) {
      return localDemoEngine.fakeArtistDrawing(dataUrl);
    }
    return (await callBackend('fakeArtistDrawing', {
      gameId,
      day,
      ...(dataUrl === undefined ? {} : { dataUrl }),
    })) as { locked: boolean; sketches: SketchEntry[] };
  }

  public async commitTactileMission(
    gameId: string,
    day: number,
    payload:
      | { missionId: 'blind_stop'; mode: 'std' | 'bullseye'; clientMs: number }
      | { missionId: 'dead_mans_switch'; rawCharge: number; shortCircuit: boolean }
  ): Promise<{
    choice: string;
    outcome?: 'bank' | 'bust' | 'short_circuit';
    pts?: number;
    finalMs?: number;
    targetMs?: number;
    hit?: boolean;
  }> {
    if (!isFirebaseConfigured || !db || gameId.startsWith('demo_')) {
      return localDemoEngine.commitTactileMission(payload);
    }
    return (await callBackend('tactileCommit', { gameId, day, ...payload })) as {
      choice: string;
      outcome?: 'bank' | 'bust' | 'short_circuit';
      pts?: number;
      finalMs?: number;
      targetMs?: number;
      hit?: boolean;
    };
  }

  public async submitMission(
    gameId: string,
    day: number,
    uid: string,
    choice: string,
    sabotage: boolean,
    grab = false,
    extra?: {
      targetUid?: string | null;
      spoilIfElected?: boolean;
      spoofDisplay?: string;
      sketchDataUrl?: string | null;
    }
  ): Promise<void> {
    if (!isFirebaseConfigured || !db || gameId.startsWith('demo_')) {
      localDemoEngine.submitMission(choice, sabotage, grab, extra);
      return;
    }
    await set(ref(db, `games/${gameId}/submissions/day_${day}/mission/${uid}`), {
      choice,
      sabotage,
      ...(grab ? { grab: true } : {}),
      ...(extra?.targetUid ? { targetUid: extra.targetUid } : {}),
      ...(extra?.spoilIfElected ? { spoilIfElected: true } : {}),
      ...(extra?.spoofDisplay ? { spoofDisplay: extra.spoofDisplay } : {}),
      ...(extra?.sketchDataUrl ? { sketchDataUrl: extra.sketchDataUrl } : {}),
      updatedAt: Date.now(),
    });
    await callBackend('syncSubmissionFlag', { gameId, day, type: 'mission' }).catch(() => undefined);
  }

  /** Observer: the Watchtower call (and an optional play-along answer). Changeable until close. */
  public async submitWatch(gameId: string, day: number, uid: string, call: 'CLEAN' | 'DIRTY', aside: string): Promise<void> {
    if (!db || isLocalGame(gameId)) {
      if (gameId.startsWith('demo_')) localDemoEngine.submitWatch(call, aside);
      return;
    }
    const text = aside.trim().slice(0, 100);
    await set(ref(db, `games/${gameId}/submissions/day_${day}/mission/${uid}`), {
      choice: `WATCH:${call}`,
      sabotage: false,
      ...(text ? { aside: text } : {}),
      updatedAt: Date.now(),
    });
    await callBackend('syncSubmissionFlag', { gameId, day, type: 'mission' }).catch(() => undefined);
  }

  /** Anyone: the player you want tested on tomorrow's mission (null clears it). */
  public async submitDraft(gameId: string, day: number, uid: string, targetUid: string | null): Promise<void> {
    if (!db || isLocalGame(gameId)) {
      if (gameId.startsWith('demo_')) localDemoEngine.submitDraft(targetUid);
      return;
    }
    await set(
      ref(db, `games/${gameId}/submissions/day_${day}/draft/${uid}`),
      targetUid ? { targetUid, updatedAt: Date.now() } : null
    );
  }

  /** Read back this player's own Watchtower call and draft (both private to them). */
  public async readMyMidday(gameId: string, day: number, uid: string): Promise<{ call: 'CLEAN' | 'DIRTY' | null; aside: string; draft: string | null }> {
    if (!db || isLocalGame(gameId)) {
      return gameId.startsWith('demo_') ? localDemoEngine.readMyMidday() : { call: null, aside: '', draft: null };
    }
    const [m, d] = await Promise.all([
      get(ref(db, `games/${gameId}/submissions/day_${day}/mission/${uid}`)).then((x) => x.val()).catch(() => null),
      get(ref(db, `games/${gameId}/submissions/day_${day}/draft/${uid}`)).then((x) => x.val()).catch(() => null),
    ]);
    const call = m?.choice === 'WATCH:CLEAN' ? 'CLEAN' : m?.choice === 'WATCH:DIRTY' ? 'DIRTY' : null;
    return { call, aside: typeof m?.aside === 'string' ? m.aside : '', draft: d?.targetUid ?? null };
  }

  public async submitVote(
    gameId: string,
    day: number,
    uid: string,
    targetUid: string | null,
    changesCount: number,
    extra?: { targetUids?: string[]; trustTheRoom?: boolean }
  ): Promise<void> {
    if (!db || isLocalGame(gameId)) {
      localDemoEngine.submitVote(targetUid, extra);
      return;
    }
    await set(ref(db, `games/${gameId}/submissions/day_${day}/vote/${uid}`), {
      targetUid,
      ...(extra?.targetUids ? { targetUids: extra.targetUids } : {}),
      ...(typeof extra?.trustTheRoom === 'boolean' ? { trustTheRoom: extra.trustTheRoom } : {}),
      changesCount: changesCount + 1,
      updatedAt: Date.now(),
    });
    await callBackend('syncSubmissionFlag', { gameId, day, type: 'vote' }).catch(() => undefined);
  }

  /** Why you voted that way; shown beside your ballot at the reveal. An empty line removes it. */
  public async submitVoteReason(gameId: string, targetUid: string | null, text: string): Promise<void> {
    if (!db || isLocalGame(gameId)) {
      localDemoEngine.submitVoteReason(targetUid, text);
      return;
    }
    await callBackend('submitVoteReason', { gameId, targetUid, text });
  }

  /** One line on why you should be trusted; everyone's appear together before the finale closes. */
  public async submitFinalPlea(gameId: string, text: string): Promise<void> {
    if (!db || isLocalGame(gameId)) {
      localDemoEngine.submitFinalPlea(text);
      return;
    }
    await callBackend('submitFinalPlea', { gameId, text });
  }

  /** Host: when the finale closes. Null goes back to the usual evening time. */
  public async setFinaleTime(gameId: string, at: number | null): Promise<void> {
    if (!db || isLocalGame(gameId)) {
      localDemoEngine.setFinaleTime(at);
      return;
    }
    await callBackend('organiserSetFinaleTime', { gameId, at });
  }

  public async submitCollectiveVote(
    gameId: string,
    uid: string,
    targetUid: string | null
  ): Promise<void> {
    if (!db || isLocalGame(gameId)) {
      localDemoEngine.submitCollectiveVote(targetUid);
      return;
    }
    await set(ref(db, `games/${gameId}/eliminatedChat/collectiveBallots/${uid}`), targetUid);
  }

  public async submitCounterIntel(
    gameId: string,
    mode: 'spoof' | 'delay_spike',
    targetUid?: string | null
  ): Promise<void> {
    if (!db || isLocalGame(gameId)) {
      localDemoEngine.submitCounterIntel(mode, targetUid);
      return;
    }
    await callBackend('useCounterIntel', { gameId, mode, targetUid });
  }

  /** True when this build can register phones for server-sent alerts. */
  public canUseServerPush(gameId: string): boolean {
    return Boolean(BACKEND_URL) && isFirebaseConfigured && !gameId.startsWith('demo_');
  }

  public async getPushPublicKey(): Promise<string> {
    const res = await fetch(`${BACKEND_URL}/api/push/publicKey`);
    if (!res.ok) throw new Error('Push alerts are not available on the server');
    const body = (await res.json()) as { publicKey?: string };
    if (!body.publicKey) throw new Error('Push alerts are not available on the server');
    return body.publicKey;
  }

  public async registerPush(
    gameId: string,
    subscription: PushSubscriptionJSON,
    preset: 'all_key' | 'deadlines_only'
  ): Promise<void> {
    if (isLocalGame(gameId)) return;
    await callBackend('push/subscribe', { gameId, subscription, preset });
  }

  public async unregisterPush(gameId: string, endpoint: string): Promise<void> {
    if (isLocalGame(gameId)) return;
    await callBackend('push/unsubscribe', { gameId, endpoint });
  }

  /** Win rates for this game's players from the server (the same numbers handicaps use). */
  public async getPlayerStats(gameId: string): Promise<PlayerWinStats[] | null> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) return null;
    const res = await callBackend<{
      stats: Array<{ displayName: string; gamesPlayed: number; wins: number; winRate: number; startingCash: number }>;
    }>('playerStats', { gameId });
    return res.stats
      .map((s) => ({
        displayName: s.displayName,
        gamesPlayed: s.gamesPlayed,
        wins: s.wins,
        loyalWins: 0,
        hiddenWins: 0,
        winRate: s.winRate,
        handicap:
          s.startingCash < 100
            ? ('HIGH_WIN_HANDICAP' as const)
            : s.startingCash > 100
            ? ('UNDERDOG_BOOST' as const)
            : ('NONE' as const),
      }))
      .sort((a, b) => b.winRate - a.winRate || b.wins - a.wins);
  }

  public async toggleBusyToday(gameId: string, _uid: string, current: boolean): Promise<void> {
    if (!db || isLocalGame(gameId)) {
      localDemoEngine.toggleBusyToday();
      return;
    }
    await callBackend('setBusyToday', { gameId, busy: !current });
  }

  public async submitNight(
    gameId: string,
    day: number,
    uid: string,
    payload: {
      targetUid: string | null;
      secondTargetUid?: string | null;
      inspectorMode?: 'squad' | 'ballot';
      useFlip?: boolean;
      suspectPick?: string | null;
      auctionAmount?: number;
      auctionPerk?: AuctionPerk | null;
      fireBullet?: boolean;
      shortlistUids?: string[];
      toolAction?: ToolAction;
    }
  ): Promise<void> {
    if (!db || isLocalGame(gameId)) {
      localDemoEngine.submitNightAction(payload);
      return;
    }
    await set(ref(db, `games/${gameId}/submissions/day_${day}/night/${uid}`), {
      ...payload,
      updatedAt: Date.now(),
    });
    // A changed check-in replaces the whole thing, so a bid that was taken out is removed too
    await set(
      ref(db, `games/${gameId}/submissions/day_${day}/auction/${uid}`),
      payload.auctionAmount && payload.auctionPerk
        ? { amount: payload.auctionAmount, perk: payload.auctionPerk, updatedAt: Date.now() }
        : null
    );
    await callBackend('syncSubmissionFlag', { gameId, day, type: 'night' }).catch(() => undefined);
  }

  public async submitGossip(gameId: string, day: number, uid: string, text: string): Promise<void> {
    if (!db || isLocalGame(gameId)) {
      localDemoEngine.submitGossip(text);
      return;
    }
    await set(ref(db, `games/${gameId}/submissions/day_${day}/gossip/${uid}`), text.slice(0, 100));
  }

  public async sendChat(
    gameId: string,
    channel: 'covert' | 'eliminated',
    uid: string,
    senderName: string,
    text: string
  ): Promise<void> {
    if (!db || isLocalGame(gameId)) {
      localDemoEngine.sendChat(channel, text);
      return;
    }
    const path =
      channel === 'covert'
        ? `games/${gameId}/covert/messages`
        : `games/${gameId}/eliminatedChat/messages`;
    await push(ref(db, path), {
      uid,
      senderName,
      text: text.trim().slice(0, 280),
      timestamp: Date.now(),
    });
  }

  public async assignSquads(gameId: string, squads: SquadAssignment[]): Promise<void> {
    if (!db || isLocalGame(gameId)) {
      localDemoEngine.assignSquads(squads);
      return;
    }
    await callBackend('captainAssignSquads', { gameId, squads });
  }

  /** Mission Lead: swap two players between squads, once a day. */
  public async missionLeadSwap(gameId: string, uidA: string, uidB: string): Promise<void> {
    if (!db || isLocalGame(gameId)) {
      const error = await localDemoEngine.missionLeadSwap(uidA, uidB);
      if (error) throw new Error(error);
      return;
    }
    await callBackend('missionLeadSwap', { gameId, uidA, uidB });
  }

  public async submitDyingDeclaration(gameId: string, _uid: string, text: string): Promise<void> {
    if (!db || isLocalGame(gameId)) {
      localDemoEngine.submitDyingDeclaration(text);
      return;
    }
    await callBackend('submitDyingDeclaration', {
      gameId,
      text: text.trim().slice(0, 140),
    });
  }

  public async joinOpenGame(
    gameId: string,
    joinCode: string,
    displayName: string,
    pin?: string
  ): Promise<{ ok: boolean; error?: string; uid?: string }> {
    if (!db || isLocalGame(gameId)) {
      return localDemoEngine.joinOpenGame(displayName);
    }
    try {
      await ensureAnonymousAuth();
      const res = await callBackend<{ uid: string }>('joinOpenGame', {
        gameId,
        joinCode,
        displayName,
        ...(pin ? { pin } : {}),
      });
      return { ok: true, uid: res.uid };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Unable to join game' };
    }
  }

  public async reclaimSeatByPin(
    gameId: string,
    displayName: string,
    pin: string
  ): Promise<{ ok: boolean; error?: string; uid?: string }> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) {
      return { ok: false, error: 'PIN reconnect is only available in Live Games.' };
    }
    try {
      await ensureAnonymousAuth();
      const res = await callBackend<{ ok: boolean; uid: string }>('reclaimSeatByPin', {
        gameId,
        displayName,
        pin,
      });
      return { ok: true, uid: res.uid };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Could not reclaim seat' };
    }
  }

  public async setPlayerPin(gameId: string, pin: string): Promise<void> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) {
      throw new Error('PINs are only needed for Live Games.');
    }
    await callBackend('setPlayerPin', { gameId, pin });
  }

  public async resetPlayerPin(gameId: string, targetUid: string): Promise<void> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) return;
    await callBackend('organiserResetPlayerPin', { gameId, targetUid });
  }

  public async leaveLobby(gameId: string): Promise<void> {
    if (!isFirebaseConfigured || gameId.startsWith('demo_')) {
      return;
    }
    await callBackend('leaveLobby', { gameId });
  }

  public async setJoinDeadline(gameId: string, joinClosesAt: number): Promise<void> {
    if (!db || isLocalGame(gameId)) {
      localDemoEngine.setJoinDeadline(joinClosesAt);
      return;
    }
    await callBackend('organiserSetJoinDeadline', { gameId, joinClosesAt });
  }

  public resetToLobby(): void {
    if (typeof window !== 'undefined' && window.location.search) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    localDemoEngine.resetToLobby();
  }

  public getGroupJoinUrl(gameId: string, joinCode: string): string {
    const base = window.location.origin + window.location.pathname;
    return `${base}?game=${encodeURIComponent(gameId)}&join=${encodeURIComponent(joinCode)}`;
  }

  public getInviteUrl(gameId: string, invite: InviteSeat): string {
    const base = window.location.origin + window.location.pathname;
    return `${base}?game=${encodeURIComponent(gameId)}&invite=${encodeURIComponent(invite.token)}`;
  }

  public async fetchAdminGames(password: string): Promise<{
    games: AdminGameSummary[];
    generatedAt: number;
  }> {
    if (!BACKEND_URL) {
      throw new Error('VITE_BACKEND_URL is not configured on this build.');
    }
    const res = await fetch(`${BACKEND_URL}/api/admin/games`, {
      method: 'GET',
      headers: {
        'X-Admin-Password': password,
      },
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const data = (await res.json()) as { error?: string };
        if (data?.error) msg = data.error;
      } catch {
        // ignore parse failure
      }
      throw new Error(msg);
    }
    return (await res.json()) as { games: AdminGameSummary[]; generatedAt: number };
  }

  public async exportAdminGame(
    password: string,
    gameId: string
  ): Promise<Record<string, unknown>> {
    if (!BACKEND_URL) {
      throw new Error('VITE_BACKEND_URL is not configured on this build.');
    }
    const res = await fetch(`${BACKEND_URL}/api/admin/export/${encodeURIComponent(gameId)}`, {
      method: 'GET',
      headers: {
        'X-Admin-Password': password,
      },
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const data = (await res.json()) as { error?: string };
        if (data?.error) msg = data.error;
      } catch {
        // ignore parse failure
      }
      throw new Error(msg);
    }
    return (await res.json()) as Record<string, unknown>;
  }

  public async adminRemovePlayer(
    password: string,
    gameId: string,
    targetUid: string
  ): Promise<{ ok: boolean; mode: string }> {
    if (!BACKEND_URL) throw new Error('VITE_BACKEND_URL is not configured on this build.');
    const res = await fetch(`${BACKEND_URL}/api/admin/removePlayer`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Password': password,
      },
      body: JSON.stringify({ gameId, targetUid }),
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const data = (await res.json()) as { error?: string };
        if (data?.error) msg = data.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    return (await res.json()) as { ok: boolean; mode: string };
  }

  public async adminSetHost(
    password: string,
    gameId: string,
    hostUid: string
  ): Promise<{ ok: boolean; hostUid: string }> {
    if (!BACKEND_URL) throw new Error('VITE_BACKEND_URL is not configured on this build.');
    const res = await fetch(`${BACKEND_URL}/api/admin/setHost`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Password': password,
      },
      body: JSON.stringify({ gameId, hostUid }),
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const data = (await res.json()) as { error?: string };
        if (data?.error) msg = data.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    return (await res.json()) as { ok: boolean; hostUid: string };
  }

  public async adminCreateTransferForPlayer(
    password: string,
    gameId: string,
    targetUid: string
  ): Promise<{ token: string; url: string; expiresAt: number }> {
    if (!BACKEND_URL) throw new Error('VITE_BACKEND_URL is not configured on this build.');
    const res = await fetch(`${BACKEND_URL}/api/admin/createTransferForPlayer`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Password': password,
      },
      body: JSON.stringify({ gameId, targetUid }),
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const data = (await res.json()) as { error?: string };
        if (data?.error) msg = data.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    const data = (await res.json()) as { token: string; expiresAt: number };
    const base = `${window.location.origin}${window.location.pathname}`;
    const url = `${base}?game=${encodeURIComponent(gameId)}&transfer=${encodeURIComponent(
      data.token
    )}`;
    return { token: data.token, url, expiresAt: data.expiresAt };
  }

  public async adminCloseGame(
    password: string,
    gameId: string,
    deleteGame = false
  ): Promise<{ ok: boolean; mode: string; gameId: string }> {
    if (!BACKEND_URL) throw new Error('VITE_BACKEND_URL is not configured on this build.');
    const res = await fetch(`${BACKEND_URL}/api/admin/closeGame`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Password': password,
      },
      body: JSON.stringify({ gameId, deleteGame }),
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const data = (await res.json()) as { error?: string };
        if (data?.error) msg = data.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    return (await res.json()) as { ok: boolean; mode: string; gameId: string };
  }

  public async dismissDeviceAlert(gameId: string): Promise<void> {
    if (!db || isLocalGame(gameId)) return;
    await callBackend('dismissDeviceAlert', { gameId });
  }

  /** Tomorrow's leader names the team; everyone sees it. */
  public async pickTeam(gameId: string, memberUids: string[]): Promise<void> {
    if (!db || isLocalGame(gameId)) localDemoEngine.pickTeam(memberUids);
    else await callBackend('pickTeam', { gameId, memberUids });
  }

  /** Ask one player for today's private meeting. */
  public async askToMeet(gameId: string, otherUid: string): Promise<void> {
    if (!db || isLocalGame(gameId)) localDemoEngine.askToMeet(otherUid);
    else await callBackend('askToMeet', { gameId, otherUid });
  }

  public async answerMeeting(gameId: string, otherUid: string, accept: boolean): Promise<void> {
    if (!db || isLocalGame(gameId)) localDemoEngine.answerMeeting(otherUid, accept);
    else await callBackend('answerMeeting', { gameId, otherUid, accept });
  }

  /** Host: a one-time link that hands a missing player's seat to someone new. */
  public async createStandInLink(gameId: string, targetUid: string, name: string): Promise<string> {
    if (!db || isLocalGame(gameId)) throw new Error('Stand-ins are only for live games.');
    const { token } = await callBackend<{ token: string }>('createStandInLink', { gameId, targetUid, name });
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('game', gameId);
    url.searchParams.set('transfer', token);
    return url.toString();
  }

  /** Who you trust and suspect today; shown to everyone when the vote opens. */
  public async submitReads(gameId: string, read: { trust: string; suspect: string }): Promise<void> {
    if (!db || isLocalGame(gameId)) {
      localDemoEngine.submitReads(read);
      return;
    }
    await callBackend('submitReads', { gameId, ...read });
  }

  /** Players who are out: call today's mission results and vote before they come in. */
  public async submitPrediction(
    gameId: string,
    call: { missions?: 'CLEAN' | 'DIRTY'; vote?: string }
  ): Promise<void> {
    if (!db || isLocalGame(gameId)) {
      localDemoEngine.submitPrediction(call);
      return;
    }
    await callBackend('submitPrediction', { gameId, ...call });
  }

  public async submitGhostPrediction(gameId: string, targetUid: string): Promise<void> {
    if (!db || isLocalGame(gameId)) {
      localDemoEngine.submitGhostPrediction(targetUid);
      return;
    }
    await callBackend('submitGhostPrediction', { gameId, targetUid });
  }

  public async adminUnlockPin(
    password: string,
    gameId: string,
    targetUid: string,
    resetPin = false
  ): Promise<{ ok: boolean; resetPin: boolean }> {
    if (!BACKEND_URL) throw new Error('VITE_BACKEND_URL is not configured on this build.');
    const res = await fetch(`${BACKEND_URL}/api/admin/unlockPin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Password': password,
      },
      body: JSON.stringify({ gameId, targetUid, resetPin }),
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const data = (await res.json()) as { error?: string };
        if (data?.error) msg = data.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    return (await res.json()) as { ok: boolean; resetPin: boolean };
  }
  public async lookupGameByCode(codeOrId: string): Promise<{
    gameId: string;
    roomCode: string;
    title: string;
    phase: string;
    joinCode: string;
    players: Array<{ uid: string; displayName: string; hasPin: boolean; pinResetOpen?: boolean }>;
  }> {
    if (!BACKEND_URL) throw new Error('VITE_BACKEND_URL is not configured on this build.');
    const clean = codeOrId.trim().toLowerCase().replace(/\s+/g, '-');
    const res = await fetch(`${BACKEND_URL}/api/lookupGame/${encodeURIComponent(clean)}`);
    const data = (await res.json().catch(() => ({}))) as any;
    if (!res.ok) {
      throw new Error(data?.error || `HTTP ${res.status}`);
    }
    return data;
  }
}

export interface AdminGameSummary {
  gameId: string;
  roomCode?: string;
  title: string;
  theme: ThemeId;
  preset: string;
  phase: string;
  day: number;
  paused: boolean;
  dangerMeter: number;
  winner: string | null;
  winReason: string | null;
  createdAt: number;
  elapsedMs: number;
  hostUid?: string | null;
  organiserUids?: string[];
  playerCount: number;
  activeCount: number;
  players: Array<{
    uid: string;
    displayName: string;
    status: string;
    eliminatedDay: number | null;
    revealedFaction: string | null;
    busyToday: boolean;
    day0Completed: boolean;
  }>;
  currentSquads: Array<{
    squadId: string;
    missionId: string;
    memberNames: string[];
  }>;
  missionLog: Array<{
    day: number;
    activeEventId: string | null;
    dangerMeterAfter: number | null;
    eliminatedName: string | null;
    compromisedName: string | null;
    nightHitNames: string[];
    squads: Array<{
      squadId: string;
      missionId: string;
      outcome: string;
      dangerDelta: number;
      memberNames: string[];
    }>;
    gossipCount: number;
  }>;
}

export const gameService = new GameService();
