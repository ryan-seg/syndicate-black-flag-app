// The offline demo: the real server engine running in the browser against an in-memory
// database, with bots filling the other seats. Rules live only in server/src/; this file
// handles what the HTTP endpoints do (simple writes for host buttons and player actions),
// saving to localStorage, and turning the database into the bundle the screens read.
import { readSketch, sketchGallery, type SketchEntry } from '../../../server/src/game/mediaMissions.ts';
import type { BlindStopRun } from '../../../server/src/game/varietyMissions.ts';
import { botSketch } from './bots.ts';
import {
  advanceGamePhaseServer,
  deadlineAfterResume,
  rewindGamePhaseServer,
  setEngineDatabase,
  missionLeadSwapServer,
  swapTodaysMissionServer,
} from '../../../server/src/engine.ts';
import { buildNewGameRecord, LIVE_OPTIONS } from '../../../server/src/newGame.ts';
import { computeServerScaling } from '../../../server/src/scaling.ts';
import { pickFreshDay0Prompts } from '../../config/themes.ts';
import type {
  AuctionPerk,
  ChatMessage,
  GameBundle,
  InviteSeat,
  PlayerSecret,
  PresetId,
  RolePreference,
  SquadAssignment,
  ThemeId,
  ToolAction,
} from '../../types/game';
import { generatePresetAvatar } from '../avatarFilter.ts';
import { sortStandings } from '../predictionStandings.ts';
import { voteReasonUpdates } from '../../../server/src/game/voteReasons.ts';
import { answerMeeting, askToMeet } from '../../../server/src/game/meetings.ts';
import { finalPleaUpdates, finaleTimeUpdates, publishPleas } from '../../../server/src/game/finalVote.ts';
import { teamPickUpdates } from '../../../server/src/game/teamLeader.ts';
import { readUpdates } from '../../../server/src/game/reads.ts';
import { predictionUpdates } from '../../../server/src/game/predictions.ts';
import {
  nextBlindStopRun,
  resolveBlindStopCommit,
  resolveDeadMansCommit,
  rollBlindStopTargetMs,
  rollDeadMansOverload,
} from '../../../server/src/game/varietyMissions.ts';
import { mySubmissionsFor, normalizeConfig, normalizePublicState } from '../bundleShape.ts';
import { normalizeSecret } from '../normalize.ts';
import { getSavedProfileName, saveLocalProfileName } from '../profileStore.ts';
import {
  getRecentDay0Prompts,
  getStartingCashForPlayer,
  recordCompletedGame,
  recordDay0Prompts,
} from '../statsStore.ts';
import { botIntake, botSubmissions } from './bots.ts';
import { FakeRtdb } from './memoryDb.ts';

const STORAGE_KEY = 'sbf_demo_store_v4';
const HOST_UID = 'demo_p_1';

const DEMO_NAMES = [
  'Alex', 'Jordan', 'Sam', 'Casey', 'Morgan', 'Riley', 'Taylor', 'Quinn',
  'Avery', 'Parker', 'Rowan', 'Devon', 'Reese', 'Blake', 'Sage', 'Drew',
  'Cameron', 'Hayden', 'Skyler', 'Emerson', 'Finley', 'Kendall', 'Logan', 'Peyton',
  'Charlie', 'Frankie', 'Jamie', 'Jesse', 'Kai', 'Remy',
];

type Faction = 'RANDOM' | 'LOYAL' | 'HIDDEN';

export interface DemoGameOptions {
  theme: ThemeId;
  preset: PresetId;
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
  simpleMode?: boolean;
  missionSquad?: boolean;
  smallTeams?: boolean;
  forcedHumanFaction?: Faction;
}

const randomId = (n = 8) => Math.random().toString(36).slice(2, 2 + n);

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

class DemoGame {
  private db = new FakeRtdb();
  private gameId = '';
  private myUid = HOST_UID;
  private forcedFaction: Faction = 'RANDOM';
  private listeners = new Set<(bundle: GameBundle) => void>();
  private queue: Promise<void> = Promise.resolve();
  private emitScheduled = false;

  constructor() {
    setEngineDatabase(() => this.db as any);
    this.db.onChange(() => this.scheduleEmit());
    this.load();
  }

  // ── Storage, subscriptions and the bundle ──────────────────────────────────

  private load(): void {
    try {
      const raw = storage()?.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved?.gameId && saved?.root?.games?.[saved.gameId]) {
          this.db.root = saved.root;
          this.gameId = saved.gameId;
          this.myUid = saved.myUid || HOST_UID;
          this.forcedFaction = saved.forcedFaction || 'RANDOM';
          return;
        }
      }
    } catch {
      // A broken save starts a fresh lobby
    }
    this.createNewGame({
      theme: 'traitors',
      preset: 'standard',
      tone: 'pg',
      playerCount: 1,
      title: 'Highland Castle',
      organiserName: getSavedProfileName() || 'Host',
    });
  }

  private save(): void {
    try {
      storage()?.setItem(
        STORAGE_KEY,
        JSON.stringify({ root: this.db.root, gameId: this.gameId, myUid: this.myUid, forcedFaction: this.forcedFaction })
      );
    } catch {
      // ignore storage quota errors
    }
  }

  private scheduleEmit(): void {
    if (this.emitScheduled) return;
    this.emitScheduled = true;
    queueMicrotask(() => {
      this.emitScheduled = false;
      this.save();
      const bundle = this.getBundle();
      this.listeners.forEach((fn) => fn(bundle));
    });
  }

  public subscribe(fn: (bundle: GameBundle) => void): () => void {
    this.listeners.add(fn);
    fn(this.getBundle());
    return () => this.listeners.delete(fn);
  }

  /** Resolves once every queued engine step (phase changes, bots) has finished. */
  public whenIdle(): Promise<void> {
    return this.queue;
  }

  private game(): any {
    return this.db.peek(`games/${this.gameId}`) || {};
  }

  public getBundle(): GameBundle {
    const g = this.game();
    const pub = normalizePublicState(g.public || {});
    const secret = normalizeSecret(g.secrets?.[this.myUid] ?? null) as PlayerSecret | null;
    const me = pub.players[this.myUid];
    const sortMsgs = (m: Record<string, ChatMessage> | undefined) =>
      Object.values(m || {}).sort((a, b) => a.timestamp - b.timestamp);
    const invites: InviteSeat[] = Object.values(pub.players).map((p) => ({
      token: `tok_${p.uid}`,
      seatName: p.displayName,
      claimedByUid: p.uid,
      isOrganiser: Boolean(g.organisers?.[p.uid]),
    }));
    const daySubs = g.submissions?.[`day_${pub.day || 0}`];
    const auction = daySubs?.auction?.[this.myUid];
    return {
      config: normalizeConfig(g.config || {}),
      public: pub,
      secret,
      covertMessages: secret?.faction === 'HIDDEN' ? sortMsgs(g.covert?.messages) : [],
      covertTeam: secret?.faction === 'HIDDEN' ? Object.keys(g.covert?.team || {}) : [],
      covertAmmo:
        secret?.faction === 'HIDDEN'
          ? { bullets: Number(g.covert?.bullets || 0), piercing: Number(g.covert?.piercingBullets || 0) }
          : null,
      counterIntelUsed: Boolean(g.covert?.counterIntelUsed),
      eliminatedMessages: me?.status === 'ELIMINATED' ? sortMsgs(g.eliminatedChat?.messages) : [],
      predictionStandings: me?.status === 'ELIMINATED' ? sortStandings(g.eliminatedChat?.predictionScores) : [],
      collectiveBallotTarget: g.eliminatedChat?.collectiveBallots?.[this.myUid] ?? null,
      invites,
      isOrganiser: Boolean(g.organisers?.[this.myUid]),
      myUid: this.myUid,
      debrief: g.debrief ?? null,
      mySubmissions: {
        ...mySubmissionsFor(daySubs, this.myUid),
        auctionBidAmount: Number(auction?.amount || 0),
        auctionPerk: auction?.perk ?? null,
      },
    };
  }

  /** Exposed for automated tests to inspect role assignments. */
  public _getTestSecrets(): Record<string, PlayerSecret> {
    return this.game().secrets || {};
  }

  /** For automated tests: write straight into the game record (paths relative to the game). */
  public _testWrite(updates: Record<string, unknown>): void {
    this.apply(updates);
  }

  public getDebugRoles(): Array<{
    uid: string;
    displayName: string;
    faction: 'LOYAL' | 'HIDDEN' | 'NEUTRAL';
    roleId: string;
    status: string;
  }> {
    const g = this.game();
    return Object.values<any>(g.public?.players || {}).map((p) => ({
      uid: p.uid,
      displayName: p.displayName,
      faction: g.secrets?.[p.uid]?.faction ?? 'LOYAL',
      roleId: g.secrets?.[p.uid]?.roleId ?? 'faithful',
      status: p.status,
    }));
  }

  // ── Writing ────────────────────────────────────────────────────────────────

  /** Multi-path write relative to the game, applied at once (like a quick endpoint). */
  private apply(updates: Record<string, unknown>): void {
    if (Object.keys(updates).length === 0) return;
    for (const [k, v] of Object.entries(updates)) {
      this.db.write(`games/${this.gameId}/${k}`.split('/').filter(Boolean), v);
    }
    this.db.writes++;
    this.db.notify();
  }

  /** Runs engine work one step at a time, so the demo never overlaps two phase changes. */
  private run(fn: () => Promise<void>): void {
    this.queue = this.queue.then(fn).catch((err) => {
      console.error('[demo]', err);
    });
  }

  private phase(): string {
    return String(this.game().public?.phase || '');
  }

  private botUids(): string[] {
    return Object.keys(this.game().public?.players || {}).filter((u) => u !== this.myUid);
  }

  private fillBots(): void {
    this.apply(botSubmissions(this.game(), this.botUids()));
  }

  /** The sandbox can fix which side the person playing is on: swap secrets with a bot. */
  private enforceFaction(): void {
    if (this.forcedFaction === 'RANDOM') return;
    const secrets = this.game().secrets || {};
    const mine = secrets[this.myUid];
    if (!mine || mine.faction === this.forcedFaction) return;
    const other = Object.keys(secrets).find((u) => u !== this.myUid && secrets[u]?.faction === this.forcedFaction);
    if (!other) return;
    this.apply({
      [`secrets/${this.myUid}`]: secrets[other],
      [`secrets/${other}`]: mine,
      [`covert/team/${this.myUid}`]: secrets[other].faction === 'HIDDEN' || null,
      [`covert/team/${other}`]: mine.faction === 'HIDDEN' || null,
    });
  }

  private resetFlagsIfMidday(): void {
    const pub = this.game().public || {};
    if (pub.phase !== 'MIDDAY') return;
    const updates: Record<string, unknown> = {};
    for (const uid of Object.keys(pub.players || {})) updates[`public/players/${uid}/hasSubmittedPhase`] = false;
    this.apply(updates);
  }

  private recordIfOver(): void {
    const g = this.game();
    const pub = g.public || {};
    if (pub.phase !== 'DEBRIEF') return;
    recordCompletedGame({
      gameId: pub.gameId,
      title: pub.title,
      theme: g.config?.theme,
      endedAt: Date.now(),
      days: pub.day,
      playerCount: Object.keys(pub.players || {}).length,
      winner: pub.winner,
      winReason: pub.winReason,
      participants: Object.values<any>(pub.players || {}).map((p) => {
        const faction = g.secrets?.[p.uid]?.faction ?? 'LOYAL';
        return { displayName: p.displayName, faction, won: Boolean(pub.winner && faction === pub.winner) };
      }),
    });
  }

  private rescale(): void {
    const n = Object.keys(this.game().public?.players || {}).length;
    this.apply({ 'config/scaling': computeServerScaling(Math.max(4, n)), 'public/flipUnlocked': n === 6 });
  }

  // ── Setting up games ───────────────────────────────────────────────────────

  public createNewGame(opts: DemoGameOptions): void {
    const count = Math.max(1, Math.min(30, opts.playerCount));
    const hostName = opts.organiserName?.trim() || 'Host';
    const handicaps = opts.winRateHandicapsEnabled ?? false;
    const prompts = pickFreshDay0Prompts(opts.theme, getRecentDay0Prompts(opts.theme), 4);
    recordDay0Prompts(opts.theme, prompts);
    const extras: Record<string, boolean> = {};
    if (typeof opts.missionSquad === 'boolean') extras.missionSquad = opts.missionSquad;
    if (typeof opts.smallTeams === 'boolean') extras.smallTeams = opts.smallTeams;
    if (typeof opts.simpleMode === 'boolean') extras.simpleMode = opts.simpleMode;

    this.gameId = `demo_${Date.now().toString(36)}`;
    this.myUid = HOST_UID;
    this.forcedFaction = opts.forcedHumanFaction ?? 'RANDOM';
    const { record } = buildNewGameRecord(
      { ...opts, organiserName: hostName, seatNames: [hostName], day0Prompts: prompts, extras },
      {
        uid: HOST_UID,
        gameId: this.gameId,
        joinCode: `alibi_${randomId(6)}`,
        startingCash: getStartingCashForPlayer(hostName, handicaps),
      }
    );
    record.public.players[HOST_UID].avatarUrl = generatePresetAvatar(hostName, opts.theme);
    record.invites = null;
    for (let i = 1; i < count; i++) {
      const uid = `demo_p_${i + 1}`;
      const name = DEMO_NAMES[i % DEMO_NAMES.length];
      record.public.players[uid] = this.newPlayer(uid, name, opts.theme, handicaps);
    }
    record.config.scaling = computeServerScaling(Math.max(4, count));
    record.public.flipUnlocked = count === 6;
    this.db.root = { games: { [this.gameId]: record } };
    this.db.notify();
  }

  private newPlayer(uid: string, name: string, theme: ThemeId, handicaps: boolean): Record<string, unknown> {
    return {
      uid,
      displayName: name,
      avatarUrl: generatePresetAvatar(name, theme),
      status: 'ACTIVE',
      eliminatedDay: null,
      revealedFaction: null,
      hasSubmittedPhase: false,
      busyToday: false,
      busyUsesCount: 0,
      dirtyCash: getStartingCashForPlayer(name, handicaps),
      afkMisses: 0,
      day0Completed: false,
    };
  }

  /** A ready-to-play solo game against bots (4–30 seats). */
  public startBotSandbox(opts: {
    theme: ThemeId;
    playerCount: number;
    forcedHumanFaction: Faction;
    skipDay0?: boolean;
    organiserName?: string;
    missionSquad?: boolean;
  }): void {
    const count = Math.max(4, Math.min(30, opts.playerCount));
    this.createNewGame({
      theme: opts.theme,
      preset: 'standard',
      tone: 'pg',
      playerCount: count,
      title: `Bot Sandbox (${count}p)`,
      organiserName: opts.organiserName?.trim() || 'You',
      missionSquad: opts.missionSquad ?? count <= 7,
      firePitFinale: opts.theme === 'traitors',
      forcedHumanFaction: opts.forcedHumanFaction,
    });
    this.advancePhase(); // Lobby → Day 0 (deals provisional roles)
    if (opts.skipDay0) {
      this.run(async () => {
        const pref: RolePreference =
          opts.forcedHumanFaction === 'HIDDEN' ? 'yes' : opts.forcedHumanFaction === 'LOYAL' ? 'no' : 'either';
        this.apply({
          [`submissions/day_0/intake/${this.myUid}`]: { ...botIntake(0), rolePreference: pref },
          [`public/players/${this.myUid}/day0Completed`]: true,
        });
      });
      this.advancePhase(); // Day 0 → Day 1
    }
  }

  public joinOpenGame(displayName: string): { ok: boolean; error?: string; uid?: string } {
    const g = this.game();
    const pub = g.public || {};
    const clean = displayName.trim().slice(0, 24);
    if (!clean) return { ok: false, error: 'Please enter your name' };
    if (pub.phase !== 'LOBBY') return { ok: false, error: 'Signups are closed — game already started' };
    if (pub.joinClosesAt && Date.now() >= pub.joinClosesAt) {
      return { ok: false, error: 'The signup deadline has passed' };
    }
    const count = Object.keys(pub.players || {}).length;
    if (count >= 30) return { ok: false, error: 'Lobby is full (max 30 players)' };
    const uid = `demo_p_${count + 1}_${randomId(3)}`;
    this.apply({
      [`public/players/${uid}`]: this.newPlayer(uid, clean, g.config?.theme, Boolean(g.config?.winRateHandicapsEnabled)),
    });
    this.rescale();
    return { ok: true, uid };
  }

  public removeLobbyPlayer(uid: string): void {
    if (this.phase() !== 'LOBBY' || uid === HOST_UID || uid === this.myUid) return;
    this.apply({ [`public/players/${uid}`]: null });
    this.rescale();
  }

  public clearDemoBots(): void {
    if (this.phase() !== 'LOBBY') return;
    const updates: Record<string, unknown> = {};
    for (const uid of this.botUids()) if (uid !== HOST_UID) updates[`public/players/${uid}`] = null;
    this.apply(updates);
    this.rescale();
  }

  public addDemoBots(targetTotal = 8): void {
    if (this.phase() !== 'LOBBY') return;
    const taken = new Set(Object.values<any>(this.game().public?.players || {}).map((p) => p.displayName.toLowerCase()));
    for (const name of DEMO_NAMES) {
      if (Object.keys(this.game().public?.players || {}).length >= targetTotal) break;
      if (taken.has(name.toLowerCase())) continue;
      this.joinOpenGame(name);
      taken.add(name.toLowerCase());
    }
  }

  public updateLobbySettings(opts: {
    theme: ThemeId;
    preset: PresetId;
    tone: 'pg' | 'gritty';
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
    day0Hours?: number;
    experience?: 'new' | 'settling' | 'some' | 'veteran';
    neutralEnabled?: boolean;
    extras?: Partial<Record<string, boolean>>;
  }): void {
    if (this.phase() !== 'LOBBY') return;
    const g = this.game();
    const cfg = g.config || {};
    const pub = g.public || {};
    const themeChanged = cfg.theme !== opts.theme;
    const u: Record<string, unknown> = {
      'config/theme': opts.theme,
      'config/preset': opts.preset,
      'config/tone': opts.tone,
    };
    const flags = [
      'progressiveUnlocks', 'specialistsEnabled', 'wildcardsEnabled', 'signatureMechanicEnabled',
      'firePitFinale', 'winRateHandicapsEnabled', 'dyingDeclarationsEnabled', 'blindEliminations',
      'neutralEnabled',
    ] as const;
    for (const k of flags) if (typeof opts[k] === 'boolean') u[`config/${k}`] = opts[k];
    if (typeof opts.day0Hours === 'number') u['config/schedule/day0Hours'] = opts.day0Hours;
    if (opts.experience) u['config/experience'] = opts.experience;
    for (const [k, v] of Object.entries(opts.extras || {})) if (typeof v === 'boolean') u[`config/${k}`] = v;
    if (opts.customPrompts) u['config/customPrompts'] = opts.customPrompts.slice(0, 5);
    if (themeChanged || !Array.isArray(cfg.day0Prompts) || cfg.day0Prompts.length === 0) {
      const drawn = pickFreshDay0Prompts(opts.theme, getRecentDay0Prompts(opts.theme), 4);
      recordDay0Prompts(opts.theme, drawn);
      u['config/day0Prompts'] = drawn;
    }
    if (opts.title.trim()) u['public/title'] = opts.title.trim();
    if (opts.joinClosesAt) {
      u['public/joinClosesAt'] = opts.joinClosesAt;
      u['public/phaseEndsAt'] = opts.joinClosesAt;
    }
    const handicaps = opts.winRateHandicapsEnabled ?? Boolean(cfg.winRateHandicapsEnabled);
    const hostName = opts.organiserName?.trim().slice(0, 24);
    for (const p of Object.values<any>(pub.players || {})) {
      const name = p.uid === HOST_UID && hostName ? hostName : p.displayName;
      if (name !== p.displayName) u[`public/players/${p.uid}/displayName`] = name;
      if (themeChanged || name !== p.displayName) {
        u[`public/players/${p.uid}/avatarUrl`] = generatePresetAvatar(name, opts.theme);
      }
      u[`public/players/${p.uid}/dirtyCash`] = getStartingCashForPlayer(name, handicaps);
    }
    this.apply(u);
  }

  public updateMyDisplayName(displayName: string): void {
    const cleaned = displayName.trim().slice(0, 24);
    if (!cleaned || !this.game().public?.players?.[this.myUid]) return;
    this.apply({ [`public/players/${this.myUid}/displayName`]: cleaned });
    saveLocalProfileName(cleaned, this.myUid);
  }

  public setJoinDeadline(joinClosesAt: number): void {
    this.apply({
      'public/joinClosesAt': joinClosesAt,
      ...(this.phase() === 'LOBBY' ? { 'public/phaseEndsAt': joinClosesAt } : {}),
    });
  }

  public updateDay0Options(opts: { day0Prompts?: string[]; phaseEndsAt?: number; delayToTomorrowMorning?: boolean }): void {
    if (this.phase() !== 'DAY_0') return;
    const u: Record<string, unknown> = {};
    if (Array.isArray(opts.day0Prompts) && opts.day0Prompts.length > 0) {
      u['config/day0Prompts'] = opts.day0Prompts.slice(0, 6);
    }
    if (opts.delayToTomorrowMorning) {
      const [hh, mm] = String(this.game().config?.schedule?.morning || '07:30').split(':').map(Number);
      const t = new Date();
      t.setDate(t.getDate() + 1);
      t.setHours(Number.isFinite(hh) ? hh : 7, Number.isFinite(mm) ? mm : 30, 0, 0);
      u['public/phaseEndsAt'] = t.getTime();
    } else if (typeof opts.phaseEndsAt === 'number' && opts.phaseEndsAt > Date.now() + 60_000) {
      u['public/phaseEndsAt'] = opts.phaseEndsAt;
    }
    this.apply(u);
  }

  public resetToLobby(): void {
    const g = this.game();
    const cfg = g.config || {};
    this.createNewGame({
      theme: cfg.theme ?? 'traitors',
      preset: cfg.preset ?? 'standard',
      tone: cfg.tone ?? 'pg',
      playerCount: 1,
      title: g.public?.title ?? 'Alibi',
      organiserName: g.public?.players?.[HOST_UID]?.displayName ?? 'Host',
      progressiveUnlocks: cfg.progressiveUnlocks,
      specialistsEnabled: cfg.specialistsEnabled,
      wildcardsEnabled: cfg.wildcardsEnabled,
      signatureMechanicEnabled: cfg.signatureMechanicEnabled,
      firePitFinale: cfg.firePitFinale,
      winRateHandicapsEnabled: cfg.winRateHandicapsEnabled,
      dyingDeclarationsEnabled: cfg.dyingDeclarationsEnabled,
      blindEliminations: cfg.blindEliminations,
    });
  }

  public switchDemoPerspective(uid: string): void {
    if (!this.game().public?.players?.[uid]) return;
    this.myUid = uid;
    this.db.notify();
  }

  // ── Host controls ──────────────────────────────────────────────────────────

  /** The host's Next button: bots fill any gaps, then the real engine moves on. */
  public advancePhase(): void {
    this.run(async () => {
      if (this.phase() === 'DEBRIEF') return;
      this.fillBots();
      await advanceGamePhaseServer(this.gameId, { force: true });
      this.enforceFaction();
      this.fillBots();
      this.recordIfOver();
    });
  }

  public rewindPhase(): void {
    this.run(async () => {
      await rewindGamePhaseServer(this.gameId);
    });
  }

  public togglePause(): void {
    const g = this.game();
    const paused = Boolean(g.public?.paused);
    const now = Date.now();
    const u: Record<string, unknown> = {
      'public/paused': !paused,
      'serverMeta/earlyAdvanceAt': null,
      'serverMeta/jitterScheduledForPhase': null,
    };
    if (!paused) {
      u['serverMeta/pausedAt'] = now;
    } else {
      const phase = String(g.public?.phase || '');
      const prev = Number(g.public?.phaseEndsAt || 0);
      const pausedAt = Number(g.serverMeta?.pausedAt || 0);
      if (prev > 0 && phase !== 'LOBBY' && phase !== 'DAY_0') {
        u['public/phaseEndsAt'] = deadlineAfterResume(phase, prev, pausedAt, now);
      }
      u['serverMeta/pausedAt'] = null;
    }
    this.apply(u);
  }

  public setGameOption(key: string, on: boolean): void {
    if (!LIVE_OPTIONS.has(key)) return;
    if (this.phase() !== 'LOBBY' && this.phase() !== 'DAY_0') return;
    this.apply({ [`config/${key}`]: on });
  }

  public swapTodaysMission(
    bucket: 'SOCIAL' | 'PUZZLE' | 'STRATEGY' = 'SOCIAL',
    allowed?: Array<'SOCIAL' | 'PUZZLE' | 'STRATEGY'>
  ): void {
    this.run(async () => {
      await swapTodaysMissionServer(this.db.ref(`games/${this.gameId}`) as any, bucket, allowed);
      this.resetFlagsIfMidday();
      this.fillBots();
    });
  }

  public resetMissionEntries(): void {
    const g = this.game();
    const day = Number(g.public?.day || 0);
    if (g.public?.phase !== 'MORNING' && g.public?.phase !== 'MIDDAY') return;
    this.apply({ [`submissions/day_${day}/mission`]: null });
    this.resetFlagsIfMidday();
  }

  /** Mission Lead swap. Resolves to an error message, or null when it worked. */
  public async missionLeadSwap(uidA: string, uidB: string): Promise<string | null> {
    let error: string | null = null;
    this.run(async () => {
      const r = await missionLeadSwapServer(this.gameId, this.myUid, uidA, uidB);
      if (r.ok) this.fillBots();
      else error = r.error;
    });
    await this.queue;
    return error;
  }

  public setCoHost(targetUid: string, isCoHost: boolean): void {
    this.apply({
      [`organisers/${targetUid}`]: isCoHost ? true : null,
      [`public/coHostUids/${targetUid}`]: isCoHost ? true : null,
    });
  }

  public assignSquads(squads: SquadAssignment[]): void {
    if (this.phase() !== 'MORNING') return;
    this.apply({ 'public/currentSquads': squads });
  }

  // ── Player actions ─────────────────────────────────────────────────────────

  private day(): number {
    return Number(this.game().public?.day || 0);
  }

  public submitDay0(
    avatarUrl: string,
    answers: Record<string, string> | undefined,
    rolePreference: RolePreference,
    twoTruths?: { truths: [string, string]; lie: string } | null,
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
  ): void {
    this.apply({
      [`submissions/day_0/intake/${this.myUid}`]: {
        avatarUrl,
        answers: answers ?? {},
        rolePreference,
        twoTruths: twoTruths ?? null,
        evidencePhoto: media?.evidencePhoto ?? null,
        voiceClip: media?.voiceClip ?? null,
        completedAt: Date.now(),
      },
      [`public/players/${this.myUid}/day0Completed`]: true,
      [`public/players/${this.myUid}/hasSubmittedPhase`]: true,
      ...(avatarUrl ? { [`public/players/${this.myUid}/avatarUrl`]: avatarUrl } : {}),
    });
  }

  public startBlindStop(): {
    startedAt: number;
    targetMs: number;
    delayMs: number;
    serverNow: number;
    alreadyStarted?: boolean;
  } {
    const g = this.game();
    const day = this.day();
    const now = Date.now();
    const cur = g.serverMeta?.tactileRuns?.[`day_${day}`]?.[this.myUid] as BlindStopRun | undefined;
    const targetMs =
      Number(g.serverMeta?.blindStopTargets?.[`day_${day}`]?.[this.myUid]) ||
      rollBlindStopTargetMs();
    const delayMs = 600 + Math.floor(Math.random() * 800);
    const run = nextBlindStopRun(cur, { startedAt: now + delayMs, targetMs, delayMs }, now);
    this.apply({ [`serverMeta/tactileRuns/day_${day}/${this.myUid}`]: run });
    return {
      startedAt: run.startedAt,
      targetMs: run.targetMs,
      delayMs: Math.max(0, run.startedAt - now),
      serverNow: now,
      alreadyStarted: run === cur,
    };
  }

  public fakeArtistDrawing(dataUrl?: string): { locked: boolean; sketches: SketchEntry[] } {
    const g = this.game();
    const day = this.day();
    const at = (g.public.currentSquads || []).findIndex((s: any) => s?.missionId === 'fake_artist');
    if (at < 0) throw new Error('That phase has already moved on.');
    const members: string[] = g.public.currentSquads[at].memberUids;
    const path = `serverMeta/fakeArtistSketches/day_${day}`;
    const stored: Record<string, string> = { ...(g.serverMeta?.fakeArtistSketches?.[`day_${day}`] || {}) };
    if (dataUrl !== undefined && typeof stored[this.myUid] !== 'string') {
      const drawing = readSketch(dataUrl);
      if (drawing === null) throw new Error('That drawing could not be read. Clear it and try again.');
      const updates: Record<string, unknown> = {};
      for (const u of members) {
        stored[u] = u === this.myUid ? drawing : (stored[u] ?? botSketch());
        updates[`${path}/${u}`] = stored[u];
        updates[`public/currentSquads/${at}/fakeArtist/drawn/${u}`] = true;
      }
      this.apply(updates);
    }
    const names = Object.fromEntries(members.map((u) => [u, g.public.players[u]?.displayName || 'Player']));
    return sketchGallery(stored, this.myUid, members, names);
  }

  public commitTactileMission(
    payload:
      | { missionId: 'blind_stop'; mode: 'std' | 'bullseye'; clientMs: number }
      | { missionId: 'dead_mans_switch'; rawCharge: number; shortCircuit: boolean }
  ): {
    choice: string;
    outcome?: 'bank' | 'bust' | 'short_circuit';
    pts?: number;
    finalMs?: number;
    targetMs?: number;
    hit?: boolean;
  } {
    const g = this.game();
    const day = this.day();
    const existingSub = g.submissions?.[`day_${day}`]?.mission?.[this.myUid];
    if (existingSub) {
      throw new Error('You already locked in your one try today.');
    }
    const now = Date.now();
    if (payload.missionId === 'blind_stop') {
      const run = g.serverMeta?.tactileRuns?.[`day_${day}`]?.[this.myUid] as
        | { startedAt?: number; targetMs?: number }
        | undefined;
      if (!run || !Number.isFinite(run.startedAt)) {
        throw new Error('Start the timer first.');
      }
      const targetMs = Number(run.targetMs) || rollBlindStopTargetMs();
      const out = resolveBlindStopCommit({
        mode: payload.mode,
        clientMs: payload.clientMs,
        serverStartedAt: Number(run.startedAt),
        nowMs: now,
        targetMs,
      });
      this.apply({
        [`submissions/day_${day}/mission/${this.myUid}`]: {
          choice: out.choice,
          sabotage: false,
          updatedAt: now,
        },
        [`public/players/${this.myUid}/hasSubmittedPhase`]: true,
      });
      return out;
    }
    const overloadAt =
      Number(g.serverMeta?.deadMansOverload?.[`day_${day}`]?.[this.myUid]) ||
      rollDeadMansOverload();
    const isHidden = g.secrets?.[this.myUid]?.faction === 'HIDDEN';
    const out = resolveDeadMansCommit({
      rawCharge: payload.rawCharge,
      overloadAt,
      shortCircuit: payload.shortCircuit,
      isHidden,
    });
    this.apply({
      [`submissions/day_${day}/mission/${this.myUid}`]: {
        choice: out.choice,
        sabotage: out.outcome === 'short_circuit',
        updatedAt: now,
      },
      [`public/players/${this.myUid}/hasSubmittedPhase`]: true,
    });
    return out;
  }

  public submitMission(
    choice: string,
    sabotage: boolean,
    _grab = false,
    extra?: Record<string, unknown>
  ): void {
    this.apply({
      [`submissions/day_${this.day()}/mission/${this.myUid}`]: { choice, sabotage, ...(extra || {}), updatedAt: Date.now() },
      [`public/players/${this.myUid}/hasSubmittedPhase`]: true,
    });
  }

  /** Observer: the Watchtower call, with an optional play-along answer. */
  public submitWatch(call: 'CLEAN' | 'DIRTY', aside: string): void {
    const text = aside.trim().slice(0, 100);
    this.apply({
      [`submissions/day_${this.day()}/mission/${this.myUid}`]: {
        choice: `WATCH:${call}`,
        sabotage: false,
        ...(text ? { aside: text } : {}),
        updatedAt: Date.now(),
      },
      [`public/players/${this.myUid}/hasSubmittedPhase`]: true,
    });
  }

  public submitDraft(targetUid: string | null): void {
    this.apply({
      [`submissions/day_${this.day()}/draft/${this.myUid}`]: targetUid ? { targetUid, updatedAt: Date.now() } : null,
    });
  }

  public readMyMidday(): { call: 'CLEAN' | 'DIRTY' | null; aside: string; draft: string | null } {
    const subs = this.game().submissions?.[`day_${this.day()}`] || {};
    const m = subs.mission?.[this.myUid];
    const call = m?.choice === 'WATCH:CLEAN' ? 'CLEAN' : m?.choice === 'WATCH:DIRTY' ? 'DIRTY' : null;
    return { call, aside: typeof m?.aside === 'string' ? m.aside : '', draft: subs.draft?.[this.myUid]?.targetUid ?? null };
  }

  public submitVote(
    targetUid: string | null,
    extra?: { targetUids?: string[]; trustTheRoom?: boolean }
  ): void {
    const prev = this.game().submissions?.[`day_${this.day()}`]?.vote?.[this.myUid];
    this.apply({
      [`submissions/day_${this.day()}/vote/${this.myUid}`]: {
        targetUid,
        ...(extra?.targetUids ? { targetUids: extra.targetUids } : {}),
        ...(typeof extra?.trustTheRoom === 'boolean' ? { trustTheRoom: extra.trustTheRoom } : {}),
        changesCount: Number(prev?.changesCount || 0) + 1,
        updatedAt: Date.now(),
      },
      [`public/players/${this.myUid}/hasSubmittedPhase`]: true,
    });
  }

  public submitCollectiveVote(targetUid: string | null): void {
    this.apply({ [`eliminatedChat/collectiveBallots/${this.myUid}`]: targetUid });
  }

  public submitCounterIntel(mode: 'spoof' | 'delay_spike', targetUid?: string | null): void {
    if (this.game().covert?.counterIntelUsed) return;
    this.apply({
      'covert/counterIntelUsed': true,
      ...(mode === 'spoof' && targetUid
        ? { 'serverMeta/spoofedUid': targetUid }
        : { 'serverMeta/delaySabotageActive': true }),
    });
  }

  public toggleBusyToday(): void {
    const g = this.game();
    const p = g.public?.players?.[this.myUid];
    if (!p) return;
    const used = Number(p.busyUsesCount || 0);
    if (!p.busyToday && used >= Number(g.config?.maxBusyUses ?? 2)) return;
    this.apply({
      [`public/players/${this.myUid}/busyToday`]: !p.busyToday,
      [`public/players/${this.myUid}/busyUsesCount`]: p.busyToday ? Math.max(0, used - 1) : used + 1,
    });
  }

  public submitNightAction(payload: {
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
  }): void {
    const { auctionAmount, auctionPerk, ...night } = payload;
    const day = this.day();
    this.apply({
      [`submissions/day_${day}/night/${this.myUid}`]: { ...night, updatedAt: Date.now() },
      [`submissions/day_${day}/auction/${this.myUid}`]:
        auctionAmount && auctionPerk ? { amount: auctionAmount, perk: auctionPerk, updatedAt: Date.now() } : null,
      [`public/players/${this.myUid}/hasSubmittedPhase`]: true,
      [`serverMeta/nightCheckins/${this.myUid}`]: true,
    });
  }

  public submitGossip(text: string): void {
    this.apply({ [`submissions/day_${this.day()}/gossip/${this.myUid}`]: text.slice(0, 100) });
  }

  public sendChat(channel: 'covert' | 'eliminated', text: string): void {
    if (!text.trim()) return;
    const id = `m_${Date.now()}_${randomId(4)}`;
    const msg: ChatMessage = {
      id,
      uid: this.myUid,
      senderName: this.game().public?.players?.[this.myUid]?.displayName ?? 'Player',
      text: text.trim().slice(0, 280),
      timestamp: Date.now(),
    };
    this.apply({ [`${channel === 'covert' ? 'covert' : 'eliminatedChat'}/messages/${id}`]: msg });
  }

  public submitDyingDeclaration(text: string): void {
    if (this.game().public?.players?.[this.myUid]?.status !== 'ELIMINATED') return;
    this.apply({ [`public/players/${this.myUid}/dyingDeclaration`]: text.trim().slice(0, 140) });
  }

  public submitVoteReason(targetUid: string | null, text: string): void {
    const res = voteReasonUpdates(this.game(), this.myUid, { targetUid, text });
    if ('error' in res) throw new Error(res.error);
    this.apply(res.updates);
  }

  /** Applies a checked choice, or throws the message to show. */
  private saveChecked(res: { updates: Record<string, unknown> } | { error: string }): void {
    if ('error' in res) throw new Error(res.error);
    this.apply(res.updates);
  }

  /** The demo doesn't wait for the last hour: your plea brings everyone's out. */
  public submitFinalPlea(text: string): void {
    this.saveChecked(finalPleaUpdates(this.game(), this.myUid, text));
    this.apply(publishPleas(this.game(), Date.now()));
  }

  public setFinaleTime(at: number | null): void {
    this.saveChecked(finaleTimeUpdates(this.game(), at, Date.now()));
  }

  public pickTeam(memberUids: string[]): void {
    this.saveChecked(teamPickUpdates(this.game(), this.myUid, memberUids));
  }

  public askToMeet(otherUid: string): void {
    this.saveChecked(askToMeet(this.game(), this.myUid, otherUid));
    // Bots always say yes
    if (this.botUids().includes(otherUid)) this.saveChecked(answerMeeting(this.game(), otherUid, this.myUid, true));
  }

  public answerMeeting(otherUid: string, accept: boolean): void {
    this.saveChecked(answerMeeting(this.game(), this.myUid, otherUid, accept));
  }

  public submitReads(read: { trust: string; suspect: string }): void {
    const res = readUpdates(this.game(), this.myUid, read);
    if ('error' in res) throw new Error(res.error);
    this.apply(res.updates);
  }

  public submitPrediction(call: { missions?: 'CLEAN' | 'DIRTY'; vote?: string }): void {
    const res = predictionUpdates(this.game(), this.myUid, call);
    if ('error' in res) throw new Error(res.error);
    this.apply(res.updates);
  }

  public submitGhostPrediction(targetUid: string): void {
    if (this.game().public?.players?.[this.myUid]?.status !== 'ELIMINATED') return;
    this.apply({ [`public/players/${this.myUid}/ghostPredictionUid`]: targetUid });
  }
}

export type { DemoGame };
export const localDemoEngine = new DemoGame();
