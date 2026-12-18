import { pickWildcardEvent } from '../config/events.ts';
import { buildAwards, buildHiddenReveal } from '../../server/src/debrief.ts';
import {
  DILEMMA_MISSIONS,
  generateSafehouseHints,
  generateSafehouseLayout,
  pickDilemmaMissionId,
  resolveDilemmaMission,
  type DilemmaMissionId,
  type MissionPlayerSubmission,
  type SafehouseLayout,
} from '../../server/src/dilemmaMissions.ts';
import { normalizePreset, resolveGameRules } from '../../server/src/setupRules.ts';
import { getThemeSpecialists, ROLES } from '../config/roles.ts';
import { computeActiveSquads, computeScalingProfile, getNightKillLimit } from '../config/scaling.ts';
import { pickFreshDay0Prompts } from '../config/themes.ts';
import { getActiveFeatures } from '../config/unlocks.ts';
import type {
  ChatMessage,
  DebriefData,
  DebriefEvent,
  GameAward,
  GameBundle,
  GameConfig,
  InviteSeat,
  PlayerSecret,
  PublicPlayer,
  RoleId,
  RolePreference,
  SquadAssignment,
  SquadResult,
  ThemeId,
  VoteRevealEntry,
} from '../types/game';
import { generatePresetAvatar } from './avatarFilter.ts';
import {
  getRecentDay0Prompts,
  getStartingCashForPlayer,
  recordCompletedGame,
  recordDay0Prompts,
} from './statsStore.ts';
import { SMALL_DANGER } from '../../server/src/scaling.ts';
import { resultsAtDawnOn } from './options.ts';
import { getSavedProfileName, saveLocalProfileName } from './profileStore.ts';
import { simpleModeUpdates } from './simpleMode.ts';

interface InternalDemoStore {
  bundle: GameBundle;
  allSecrets: Record<string, PlayerSecret>;
  day0Profiles: Record<
    string,
    {
      answers: Record<string, string>;
      rolePreference: RolePreference;
      twoTruths?: { truths: [string, string]; lie: string };
    }
  >;
  missionSubmissions: Record<
    string,
    {
      choice: string;
      sabotage: boolean;
      grab?: boolean;
      targetUid?: string | null;
      spoilIfElected?: boolean;
      spoofDisplay?: string;
    }
  >;
  voteSubmissions: Record<string, { targetUid: string | null; changesCount: number }>;
  nightSubmissions: Record<
    string,
    {
      targetUid: string | null;
      secondTargetUid?: string | null;
      inspectorMode?: 'squad' | 'ballot';
      useFlip?: boolean;
      suspectPick?: string | null;
    }
  >;
  gossipSubmissions: Record<string, string>;
  auctionSubmissions: Record<string, { amount: number; perk: 'alibi' | 'extra_ballot' | 'leaked_tally' }>;
  suppressedUid: string | null;
  /** "Results at dawn": mission results held until the night resolves */
  pendingDawn?: {
    day: number;
    results: Record<string, SquadResult>;
    cashInc: Record<string, number>;
    heal: string[];
  } | null;
  spoofedUid: string | null;
  /** Today's handoff mission, if any (see server/src/handoff.ts) */
  handoff?: {
    day: number;
    squadId: string;
    courierUid: string;
    receiverUid: string;
    hand: Array<'C' | 'D'>;
    passed: Array<'C' | 'D'> | null;
  } | null;
  safehouseLayouts?: Record<string, SafehouseLayout>;
  surrenderedVotes?: string[];
  noProtectionUids?: string[];
  delaySabotageActive: boolean;
  delayedDangerPending: number;
  flipUsed: boolean;
  timeline: DebriefEvent[];
  voteAudit: Record<string, { friendlyVotes: number; totalChanges: number }>;
  forcedHumanFaction?: 'RANDOM' | 'LOYAL' | 'HIDDEN';
}

const STORAGE_KEY = 'sbf_demo_store_v3';

const DEMO_NAMES = [
  'Alex', 'Jordan', 'Sam', 'Casey', 'Morgan', 'Riley', 'Taylor', 'Quinn',
  'Avery', 'Parker', 'Rowan', 'Devon', 'Reese', 'Blake', 'Sage', 'Drew',
  'Cameron', 'Hayden', 'Skyler', 'Emerson', 'Finley', 'Kendall', 'Logan', 'Peyton',
  'Charlie', 'Frankie', 'Jamie', 'Jesse', 'Kai', 'Remy',
];

const DEMO_DAY0_ANSWERS = [
  'Always late to meetings',
  'Left the stove on twice',
  'Never loses at poker',
  'Secretly loves karaoke',
  'Over-explains every story',
  'Drinks espresso at midnight',
];

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Weighted random pick without replacement based on RolePreference ('yes'=3, 'either'=1, 'no'=0.15). */
function pickWeightedHiddenUids(
  uids: string[],
  count: number,
  prefs: Record<string, { rolePreference: RolePreference }>
): string[] {
  const pool = [...uids];
  const chosen: string[] = [];
  const weightFor = (uid: string) => {
    const p = prefs[uid]?.rolePreference ?? 'either';
    return p === 'yes' ? 3 : p === 'no' ? 0.15 : 1;
  };

  while (chosen.length < count && pool.length > 0) {
    const total = pool.reduce((sum, u) => sum + weightFor(u), 0);
    let r = Math.random() * total;
    let pickedIdx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      r -= weightFor(pool[i]);
      if (r <= 0) {
        pickedIdx = i;
        break;
      }
    }
    chosen.push(pool.splice(pickedIdx, 1)[0]);
  }
  return chosen;
}

/** Returns a random 5–15 minute jitter in milliseconds for early auto-advance. */
export function computeEarlyAdvanceJitterMs(): number {
  const minMs = 5 * 60 * 1000;
  const maxMs = 15 * 60 * 1000;
  return minMs + Math.floor(Math.random() * (maxMs - minMs + 1));
}

class LocalDemoEngine {
  private store: InternalDemoStore | null = null;
  private listeners = new Set<(bundle: GameBundle) => void>();

  constructor() {
    this.load();
  }

  private load(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        this.store = JSON.parse(raw) as InternalDemoStore;
        // Migrate older cached demo lobbies whose gameId started with "game_" instead of "demo_"
        // so gameService routes them locally instead of hitting the live backend with a 403.
        if (this.store?.bundle?.public?.gameId && !this.store.bundle.public.gameId.startsWith('demo_')) {
          this.store.bundle.public.gameId = `demo_${this.store.bundle.public.gameId.replace(/^game_/, '')}`;
          localStorage.setItem(STORAGE_KEY, JSON.stringify(this.store));
        }
      }
    } catch {
      this.store = null;
    }
    if (!this.store) {
      this.createNewGame({
        theme: 'traitors',
        preset: 'standard',
        tone: 'pg',
        playerCount: 1,
        title: 'Highland Castle',
        organiserName: getSavedProfileName() || 'Host',
      });
    }
  }

  public updateMyDisplayName(displayName: string): void {
    if (!this.store) return;
    const cleaned = displayName.trim().slice(0, 24);
    if (!cleaned) return;
    const uid = this.store.bundle.myUid;
    if (this.store.bundle.public.players[uid]) {
      this.store.bundle.public.players[uid].displayName = cleaned;
    }
    const inv = this.store.bundle.invites.find((i) => i.claimedByUid === uid);
    if (inv) inv.seatName = cleaned;
    saveLocalProfileName(cleaned, uid);
    this.save();
  }

  private save(): void {
    if (!this.store) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.store));
    } catch {
      // ignore storage quota errors
    }
    const bundle = this.getBundle();
    this.listeners.forEach((fn) => fn(bundle));
  }

  public subscribe(fn: (bundle: GameBundle) => void): () => void {
    this.listeners.add(fn);
    fn(this.getBundle());
    return () => this.listeners.delete(fn);
  }

  public getBundle(): GameBundle {
    if (!this.store) this.load();
    const s = this.store!;
    const myUid = s.bundle.myUid;
    const mySecret = s.allSecrets[myUid] ?? null;
    const isHidden = mySecret?.faction === 'HIDDEN';
    const isElim = s.bundle.public.players[myUid]?.status === 'ELIMINATED';

    return {
      ...s.bundle,
      secret: mySecret,
      covertMessages: isHidden ? s.bundle.covertMessages : [],
      eliminatedMessages: isElim ? s.bundle.eliminatedMessages : [],
    };
  }

  /** Exposed strictly for automated tests to inspect internal role assignments. */
  public _getTestSecrets(): Record<string, PlayerSecret> {
    return this.store?.allSecrets ?? {};
  }

  public switchDemoPerspective(uid: string): void {
    if (!this.store) return;
    this.store.bundle.myUid = uid;
    const inv = this.store.bundle.invites.find((i) => i.claimedByUid === uid);
    this.store.bundle.isOrganiser = Boolean(inv?.isOrganiser);
    this.save();
  }

  public createNewGame(opts: {
    theme: ThemeId;
    preset: 'casual' | 'standard' | 'hardcore';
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
    forcedHumanFaction?: 'RANDOM' | 'LOYAL' | 'HIDDEN';
  }): void {
    const count = Math.max(1, Math.min(30, opts.playerCount));
    const scaling = computeScalingProfile(Math.max(4, count));
    const handicapsEnabled = opts.winRateHandicapsEnabled ?? false;
    const players: Record<string, PublicPlayer> = {};
    const invites: InviteSeat[] = [];
    const day0Profiles: InternalDemoStore['day0Profiles'] = {};
    const joinClosesAt = opts.joinClosesAt ?? Date.now() + 24 * 3600_000;
    const joinCode = `alibi_${Math.random().toString(36).slice(2, 8)}`;

    for (let i = 0; i < count; i++) {
      const uid = `demo_p_${i + 1}`;
      const name = i === 0 && opts.organiserName?.trim()
        ? opts.organiserName.trim()
        : DEMO_NAMES[i % DEMO_NAMES.length];
      players[uid] = {
        uid,
        displayName: name,
        avatarUrl: generatePresetAvatar(name, opts.theme),
        status: 'ACTIVE',
        eliminatedDay: null,
        revealedFaction: null,
        hasSubmittedPhase: false,
        busyToday: false,
        dirtyCash: getStartingCashForPlayer(name, handicapsEnabled),
        afkMisses: 0,
        day0Completed: i > 0,
      };
      invites.push({
        token: `tok_${Math.random().toString(36).slice(2, 8)}`,
        seatName: name,
        claimedByUid: uid,
        isOrganiser: i === 0,
      });
      if (i > 0) {
        day0Profiles[uid] = {
          answers: { '0': DEMO_DAY0_ANSWERS[i % DEMO_DAY0_ANSWERS.length] },
          rolePreference: 'either',
        };
      }
    }

    const drawnPrompts = pickFreshDay0Prompts(
      opts.theme,
      getRecentDay0Prompts(opts.theme),
      4
    );
    recordDay0Prompts(opts.theme, drawnPrompts);

    const config: GameConfig = {
      theme: opts.theme,
      preset: opts.preset,
      tone: opts.tone,
      progressiveUnlocks: opts.progressiveUnlocks ?? true,
      specialistsEnabled: opts.specialistsEnabled ?? (opts.preset !== 'casual'),
      wildcardsEnabled: opts.wildcardsEnabled ?? (opts.preset !== 'casual'),
      signatureMechanicEnabled: opts.signatureMechanicEnabled ?? (opts.preset !== 'casual'),
      firePitFinale: opts.firePitFinale ?? (opts.theme === 'traitors'),
      winRateHandicapsEnabled: handicapsEnabled,
      blindEliminations: opts.blindEliminations ?? (opts.preset === 'hardcore'),
      gossipEnabled: opts.gossipEnabled ?? (opts.preset !== 'casual'),
      dyingDeclarationsEnabled: opts.dyingDeclarationsEnabled ?? (opts.preset !== 'casual'),
      neutralEnabled: opts.preset === 'hardcore' && count >= 10,
      tieBreakerMode: 'hung_or_captain',
      earlyAutoAdvance: true,
      customPrompts: opts.customPrompts ?? [],
      day0Prompts: drawnPrompts,
      schedule: { morning: '07:30', midday: '08:00', evening: '13:30', night: '19:30' },
      scaling,
      rulesVersion: 5,
    };

    if (opts.simpleMode) {
      for (const [path, value] of Object.entries(simpleModeUpdates(config, true))) {
        const parts = path.split('/').slice(1);
        let cur: Record<string, unknown> = config as unknown as Record<string, unknown>;
        for (let i = 0; i < parts.length - 1; i++) {
          cur = (cur[parts[i]] ??= {}) as Record<string, unknown>;
        }
        cur[parts[parts.length - 1]] = value;
      }
    }
    if (typeof opts.missionSquad === 'boolean') {
      config.missionSquad = opts.missionSquad;
    }
    if (typeof opts.smallTeams === 'boolean') {
      config.smallTeams = opts.smallTeams;
    }

    const bundle: GameBundle = {
      config,
      public: {
        gameId: `demo_${Date.now().toString(36)}`,
        title:
          opts.title ||
          (opts.theme === 'mafia'
            ? 'The Syndicate'
            : opts.theme === 'pirates'
            ? 'Black Flag'
            : 'The Castle'),
        phase: 'LOBBY',
        day: 0,
        phaseEndsAt: joinClosesAt,
        joinCode,
        joinClosesAt,
        paused: false,
        dangerMeter: 0,
        activeEventId: null,
        manifestRoleIds: [],
        captainUid: null,
        lastCaptainUid: null,
        winner: null,
        winReason: null,
        neutralWinnerUid: null,
        flipUnlocked: count === 6,
        recentMissionIds: [],
        currentSquads: [],
        players,
        history: { days: {} },
      },
      secret: null,
      covertMessages: [],
      counterIntelUsed: false,
      eliminatedMessages: [],
      collectiveBallotTarget: null,
      invites,
      isOrganiser: true,
      myUid: 'demo_p_1',
      debrief: null,
      mySubmissions: {
        missionSubmitted: false,
        voteTargetUid: null,
        voteChangesCount: 0,
        nightSubmitted: false,
        gossipSubmitted: false,
        auctionBidAmount: 0,
        auctionPerk: null,
      },
    };

    this.store = {
      bundle,
      allSecrets: {},
      day0Profiles,
      missionSubmissions: {},
      voteSubmissions: {},
      nightSubmissions: {},
      gossipSubmissions: {},
      auctionSubmissions: {},
      suppressedUid: null,
      spoofedUid: null,
      delaySabotageActive: false,
      delayedDangerPending: 0,
      flipUsed: false,
      timeline: [],
      voteAudit: {},
      forcedHumanFaction: opts.forcedHumanFaction ?? 'RANDOM',
    };
    this.save();
  }

  /**
   * Launch a ready-to-play solo bot sandbox game (4–30 players) for testing and ironing out issues.
   */
  public startBotSandbox(opts: {
    theme: ThemeId;
    playerCount: number;
    simpleMode: boolean;
    forcedHumanFaction: 'RANDOM' | 'LOYAL' | 'HIDDEN';
    skipDay0?: boolean;
    organiserName?: string;
    missionSquad?: boolean;
  }): void {
    const count = Math.max(4, Math.min(30, opts.playerCount));
    const missionSquad = opts.missionSquad ?? count <= 7;
    this.createNewGame({
      theme: opts.theme,
      preset: opts.simpleMode ? 'casual' : 'standard',
      tone: 'pg',
      playerCount: count,
      title: `Bot Sandbox (${count}p)`,
      organiserName: opts.organiserName?.trim() || 'You',
      simpleMode: opts.simpleMode,
      missionSquad,
      firePitFinale: opts.theme === 'traitors',
      forcedHumanFaction: opts.forcedHumanFaction,
    });
    if (opts.skipDay0) {
      const p1 = this.store?.bundle.public.players['demo_p_1'];
      if (p1) p1.day0Completed = true;
      if (this.store) {
        this.store.day0Profiles['demo_p_1'] = {
          answers: { '0': DEMO_DAY0_ANSWERS[0] },
          rolePreference:
            opts.forcedHumanFaction === 'HIDDEN'
              ? 'yes'
              : opts.forcedHumanFaction === 'LOYAL'
                ? 'no'
                : 'either',
        };
      }
      this.dealRoles();
      this.enterMorning(1);
      this.enterMidday();
    } else {
      this.startDay0();
    }
  }

  /** Debug helper for Bot Sandbox: returns every player's secret faction and status. */
  public getDebugRoles(): Array<{
    uid: string;
    displayName: string;
    faction: 'LOYAL' | 'HIDDEN' | 'NEUTRAL';
    roleId: string;
    status: string;
  }> {
    if (!this.store) return [];
    const players = this.store.bundle.public.players || {};
    return Object.values(players).map((p) => {
      const sec = this.store!.allSecrets[p.uid];
      return {
        uid: p.uid,
        displayName: p.displayName,
        faction: sec?.faction ?? 'LOYAL',
        roleId: sec?.roleId ?? 'faithful',
        status: p.status,
      };
    });
  }

  public startDay0(): void {
    if (!this.store) return;
    const day0Hours = Math.max(
      1,
      Math.min(48, Number(this.store.bundle.config.schedule?.day0Hours ?? 24))
    );
    this.store.bundle.public.phase = 'DAY_0';
    this.store.bundle.public.phaseEndsAt = Date.now() + day0Hours * 3600_000;
    this.dealRoles();
    this.save();
  }

  private dealRoles(): void {
    const s = this.store!;
    const { config } = s.bundle;
    const allUids = shuffle(Object.keys(s.bundle.public.players));
    const scaling = computeScalingProfile(allUids.length);
    config.scaling = scaling;

    const hiddenCount = scaling.hiddenCount;
    const forced = s.forcedHumanFaction ?? 'RANDOM';
    let hiddenUids: string[];
    if (forced === 'HIDDEN' && allUids.includes('demo_p_1')) {
      const others = allUids.filter((u) => u !== 'demo_p_1');
      hiddenUids = [
        'demo_p_1',
        ...pickWeightedHiddenUids(others, Math.max(0, hiddenCount - 1), s.day0Profiles),
      ];
    } else if (forced === 'LOYAL' && allUids.includes('demo_p_1')) {
      const others = allUids.filter((u) => u !== 'demo_p_1');
      hiddenUids = pickWeightedHiddenUids(others, hiddenCount, s.day0Profiles);
    } else {
      hiddenUids = pickWeightedHiddenUids(allUids, hiddenCount, s.day0Profiles);
    }
    const hiddenSet = new Set(hiddenUids);
    const remainingUids = shuffle(allUids.filter((u) => !hiddenSet.has(u)));
    const orderedUids = [...hiddenUids, ...remainingUids];

    const specialistPool = shuffle(getThemeSpecialists(config.theme));
    const activeSpecialists: typeof specialistPool = [];
    if (config.specialistsEnabled && specialistPool.length > 0) {
      while (activeSpecialists.length < scaling.loyalSpecialists) {
        activeSpecialists.push(...shuffle(specialistPool));
      }
      activeSpecialists.length = scaling.loyalSpecialists;
    }
    const manifestIds: RoleId[] = config.specialistsEnabled ? specialistPool.map((r) => r.id) : [];

    const hiddenBase: RoleId =
      config.theme === 'mafia'
        ? 'undercover'
        : config.theme === 'pirates'
        ? 'mole'
        : 'traitor';
    const hiddenCounter: RoleId =
      config.theme === 'mafia'
        ? 'planted_evidence'
        : config.theme === 'pirates'
        ? 'false_flag'
        : 'blackmail';
    const loyalBase: RoleId =
      config.theme === 'mafia'
        ? 'soldier'
        : config.theme === 'pirates'
        ? 'corsair'
        : 'faithful';
    const neutralRole: RoleId =
      config.theme === 'mafia'
        ? 'freelancer'
        : config.theme === 'pirates'
        ? 'stowaway'
        : 'double_agent';

    const secrets: Record<string, PlayerSecret> = {};
    orderedUids.forEach((uid, idx) => {
      if (idx < hiddenCount) {
        secrets[uid] = {
          faction: 'HIDDEN',
          roleId: idx === 0 ? hiddenCounter : hiddenBase,
          powerUsed: false,
          powerResults: [],
          isRecruited: false,
        };
      } else if (config.neutralEnabled && orderedUids.length >= 10 && idx === hiddenCount) {
        secrets[uid] = {
          faction: 'NEUTRAL',
          roleId: neutralRole,
          powerUsed: false,
          powerResults: [],
          isRecruited: false,
        };
      } else {
        const specIdx =
          idx - hiddenCount - (config.neutralEnabled && orderedUids.length >= 10 ? 1 : 0);
        const spec = activeSpecialists[specIdx];
        secrets[uid] = {
          faction: 'LOYAL',
          roleId: spec ? spec.id : loyalBase,
          powerUsed: false,
          powerResults: [],
          isRecruited: false,
        };
      }
      s.voteAudit[uid] = { friendlyVotes: 0, totalChanges: 0 };
    });

    s.allSecrets = secrets;
    s.bundle.public.manifestRoleIds = manifestIds;
    s.timeline.push({
      day: 0,
      phase: 'DAY_0',
      timestamp: Date.now(),
      text: `Roles dealt for ${orderedUids.length} players (${hiddenCount} Hidden).`,
      category: 'system',
    });
  }

  public submitDay0(
    avatarUrl: string,
    answers?: Record<string, string>,
    rolePreference: RolePreference = 'either',
    twoTruths?: { truths: [string, string]; lie: string }
  ): void {
    if (!this.store) return;
    const myUid = this.store.bundle.myUid;
    const p = this.store.bundle.public.players[myUid];
    if (p) {
      if (avatarUrl) p.avatarUrl = avatarUrl;
      p.day0Completed = true;
      p.hasSubmittedPhase = true;
    }
    this.store.day0Profiles[myUid] = {
      answers: answers ?? {},
      rolePreference,
      twoTruths,
    };
    this.save();
  }

  public advancePhase(): void {
    if (!this.store) return;
    const pub = this.store.bundle.public;
    if (pub.phase === 'LOBBY') {
      this.startDay0();
      return;
    }
    if (pub.phase === 'DAY_0') {
      // Re-deal using all submitted Day-0 role preferences right as Day 1 begins (3-phase loop)
      this.dealRoles();
      this.enterMorning(1);
      this.enterMidday();
      return;
    }
    if (pub.phase === 'MORNING') {
      this.enterMidday();
      return;
    }
    if (pub.phase === 'MIDDAY') {
      this.resolveMiddayAndEnterEvening();
      return;
    }
    if (pub.phase === 'EVENING') {
      this.resolveEveningAndEnterReveal();
      if (this.store.bundle.public.phase === 'DEBRIEF') return;
      if (this.checkWinConditions()) {
        this.enterDebrief();
      } else {
        this.enterNight();
      }
      return;
    }
    if (pub.phase === 'REVEAL') {
      if (this.checkWinConditions()) {
        this.enterDebrief();
      } else {
        this.enterNight();
      }
      return;
    }
    if (pub.phase === 'NIGHT') {
      this.resolveNight();
      if (this.checkWinConditions(false, false)) {
        this.enterDebrief();
      } else if (pub.day >= this.store.bundle.config.scaling.targetDays) {
        pub.phase = 'FINALE';
        pub.phaseEndsAt = Date.now() + 3600_000;
        this.store.voteSubmissions = {};
        this.resetPhaseFlags();
        this.save();
      } else {
        this.enterMorning(pub.day + 1);
        this.enterMidday();
      }
      return;
    }
    if (pub.phase === 'FINALE') {
      if (this.store.bundle.config.firePitFinale) {
        this.resolveFirePitFinale();
      } else {
        this.checkWinConditions(true);
        this.enterDebrief();
      }
    }
  }

  private resetPhaseFlags(): void {
    const s = this.store!;
    Object.values(s.bundle.public.players).forEach((p) => {
      p.hasSubmittedPhase = false;
    });
    s.bundle.mySubmissions = {
      missionSubmitted: false,
      voteTargetUid: null,
      voteChangesCount: 0,
      nightSubmitted: false,
      gossipSubmitted: false,
      auctionBidAmount: 0,
      auctionPerk: null,
    };
  }

  private enterMorning(day: number): void {
    const s = this.store!;
    const pub = s.bundle.public;
    pub.phase = 'MORNING';
    pub.day = day;
    pub.phaseEndsAt = Date.now() + 2 * 3600_000;
    this.resetPhaseFlags();
    Object.values(pub.players).forEach((p) => {
      p.busyToday = false;
    });

    // Apply any delayed sabotage Danger Meter spike from Counter-Intel
    if (s.delayedDangerPending > 0) {
      pub.dangerMeter = Math.min(100, pub.dangerMeter + s.delayedDangerPending);
      s.timeline.push({
        day,
        phase: 'MORNING',
        timestamp: Date.now(),
        text: `Delayed sabotage spike hit (+${s.delayedDangerPending}% Danger).`,
        category: 'sabotage',
      });
      s.delayedDangerPending = 0;
    }

    const features = getActiveFeatures(s.bundle.config, day);

    // Daily wildcard
    if (features.wildcards) {
      const ev = pickWildcardEvent(s.bundle.config.theme);
      pub.activeEventId = ev.id;
    } else {
      pub.activeEventId = null;
    }

    // Pirates rotating Captain (The Helm) — never two consecutive days
    if (s.bundle.config.theme === 'pirates' && features.signatureMechanic) {
      const eligible = Object.values(pub.players).filter(
        (p) => (p.status === 'ACTIVE' || p.status === 'COMPROMISED') && p.uid !== pub.captainUid
      );
      if (eligible.length > 0) {
        const cap = eligible[Math.floor(Math.random() * eligible.length)];
        pub.lastCaptainUid = pub.captainUid;
        pub.captainUid = cap.uid;
      }
    } else {
      pub.captainUid = null;
    }

    // Build squads
    const active = shuffle(
      Object.values(pub.players).filter((p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED')
    );
    const squadCount = computeActiveSquads(
      s.bundle.config.scaling.baseSquads ?? s.bundle.config.scaling.dailySquads,
      active.length,
      Boolean(s.bundle.config.singleSquadWatchtower)
    );
    // Milestone 4: Assign today's Async Dilemma Mission (Day 1 always draws alibi_lineup)
    const pickedDilemmaId: DilemmaMissionId = pickDilemmaMissionId(day, pub.recentMissionIds);
    pub.recentMissionIds = [...pub.recentMissionIds, pickedDilemmaId];
    pub.lastMissionBucket = 'SOCIAL';

    const squads: SquadAssignment[] = Array.from({ length: squadCount }, (_, i) => ({
      squadId: `sq_${day}_${i + 1}`,
      name:
        s.bundle.config.theme === 'mafia'
          ? `Crew ${String.fromCharCode(65 + i)}`
          : s.bundle.config.theme === 'pirates'
          ? `Longboat ${i + 1}`
          : `Team ${i + 1}`,
      memberUids: [],
      leadUid: null,
      missionId: pickedDilemmaId,
      triviaClue: null,
      twoTruthsClue: null,
      dilemmaNominees: null,
      dilemmaSpotlight: null,
    }));
    active.forEach((p, idx) => {
      const sq = squads[idx % squads.length];
      sq.memberUids.push(p.uid);
      if (!sq.leadUid) sq.leadUid = p.uid;
    });

    const activeUids = active.map((p) => p.uid);
    const factionsMap: Record<string, 'LOYAL' | 'HIDDEN' | 'NEUTRAL'> = {};
    Object.entries(s.allSecrets).forEach(([uid, sec]) => {
      factionsMap[uid] = sec.faction;
      sec.safehouseHint = null;
    });
    s.safehouseLayouts = {};
    s.surrenderedVotes = [];
    s.noProtectionUids = [];

    for (const sq of squads) {
      const outsiders = shuffle(activeUids.filter((u) => !sq.memberUids.includes(u)));
      const nomineePool = outsiders.length >= 2 ? outsiders : shuffle(activeUids);
      if (sq.missionId === 'alibi_lineup') {
        sq.dilemmaNominees = nomineePool.slice(0, 4);
      } else if (sq.missionId === 'blackmail_file' && nomineePool.length >= 2) {
        sq.dilemmaSpotlight = [nomineePool[0], nomineePool[1]];
      } else if (sq.missionId === 'safehouse_drop') {
        const layout = generateSafehouseLayout();
        s.safehouseLayouts[sq.squadId] = layout;
        const hints = generateSafehouseHints(sq.memberUids, factionsMap, layout);
        for (const [uid, text] of Object.entries(hints)) {
          if (s.allSecrets[uid]) {
            s.allSecrets[uid].safehouseHint = { day, text };
          }
        }
      }
    }

    pub.currentSquads = squads;
    s.handoff = null;
    s.gossipSubmissions = {};

    pub.history.days[String(day)] = {
      day,
      eventId: pub.activeEventId,
      captainUid: pub.captainUid,
      squads,
      squadResults: {},
      voteRevealOrder: [],
      eliminatedUid: null,
      eliminatedReason: null,
      nightSummary: null,
      gossipPrinted: [],
      dispatchHeadline: `Day ${day} Dawn Briefing`,
    };

    if (this.checkWinConditions(false, false)) {
      this.enterDebrief();
      return;
    }

    this.save();
  }

  private enterMidday(): void {
    const s = this.store!;
    s.bundle.public.phase = 'MIDDAY';
    s.bundle.public.phaseEndsAt = Date.now() + 4 * 3600_000;
    s.missionSubmissions = {};
    this.resetPhaseFlags();
    this.save();
  }

  private resolveMiddayAndEnterEvening(): void {
    const s = this.store!;
    const pub = s.bundle.public;
    const dayKey = String(pub.day);
    const dayHist = pub.history.days[dayKey];
    const results: Record<string, SquadResult> = {};
    let totalSabotagesToday = 0;
    let dailySabotageDangerAdded = 0;
    const MAX_DAILY_SABOTAGE_DANGER = 45;
    // Once full, the meter stays full until the evening's last-chance vote.
    const meterWasFull = pub.dangerMeter >= 100;
    const dangerBefore = pub.dangerMeter;
    const before = Object.fromEntries(
      Object.values(pub.players).map((p) => [p.uid, { cash: p.dirtyCash, status: p.status }])
    );
    const doubleStakes =
      pub.activeEventId === 'truce_night' ||
      pub.activeEventId === 'calm_seas' ||
      pub.activeEventId === 'truce_at_the_turret';
    const leakActive =
      pub.activeEventId === 'rat_on_the_wire' ||
      pub.activeEventId === 'whisper_in_the_hall';
    let leakUsed = false;

    const isSafeChoice = (choice: string | undefined) => {
      const txt = (choice ?? '').toLowerCase();
      return (
        txt.includes('safe') ||
        txt.includes('standard') ||
        txt.includes('single') ||
        txt.includes('seal') ||
        txt.includes('intact') ||
        txt.includes('bury')
      );
    };
    const isSolvedChoice = (choice: string | undefined) => {
      const txt = (choice ?? '').trim();
      return (
        txt.startsWith('SOLVED:') ||
        txt === 'SOLVED_3_OF_3' ||
        ['1632', '312', '482', '975', '531', '120'].includes(txt)
      );
    };
    const dilemmaIds = new Set([
      'the_gold_carriage',
      'the_wine_cellar',
      'the_treasury_vault',
      'dead_drop',
      'union_ballot_box',
      'penthouse_safe',
      'powder_keg_watch',
      'midnight_longboat',
      'treasure_cove_cache',
    ]);
    const thresholdIds = new Set([
      'hot_potato_cauldron',
      'hot_potato_briefcase',
      'hot_potato_cannon',
    ]);

    const newDilemmaIds = new Set<string>(DILEMMA_MISSIONS.map((m) => m.id));
    const resolvedRules = resolveGameRules(
      normalizePreset(s.bundle.config.preset),
      Object.keys(pub.players).length,
      { singleSquadWatchtower: Boolean(s.bundle.config.singleSquadWatchtower) }
    );
    const dilemmaFailDelta =
      s.bundle.config.scaling.failDangerDelta ?? s.bundle.config.scaling.sabotageDelta ?? 20;
    const dilemmaDailyCap =
      s.bundle.config.scaling.dailyMissionDangerCap ?? MAX_DAILY_SABOTAGE_DANGER;
    const factionsMap: Record<string, 'LOYAL' | 'HIDDEN' | 'NEUTRAL'> = {};
    const playerNamesMap: Record<string, string> = {};
    const livingUidsList: string[] = [];
    Object.values(pub.players).forEach((p) => {
      playerNamesMap[p.uid] = p.displayName;
      if (p.status === 'ACTIVE' || p.status === 'COMPROMISED') livingUidsList.push(p.uid);
      factionsMap[p.uid] = s.allSecrets[p.uid]?.faction ?? 'LOYAL';
    });

    const buildBotDilemmaSub = (
      missionId: DilemmaMissionId,
      uid: string,
      sq: SquadAssignment,
      isHidden: boolean
    ): MissionPlayerSubmission => {
      const mates = sq.memberUids.filter((u) => u !== uid);
      const randMate = mates.length > 0 ? mates[Math.floor(Math.random() * mates.length)] : uid;
      switch (missionId) {
        case 'alibi_lineup': {
          const nominees = sq.dilemmaNominees && sq.dilemmaNominees.length > 0 ? sq.dilemmaNominees : livingUidsList;
          const topNom = nominees[0] ?? uid;
          const altNom = nominees[1] ?? topNom;
          if (isHidden && Math.random() < 0.45) {
            return { choice: 'split_ballot', targetUid: topNom };
          }
          if (Math.random() < 0.25) {
            return { choice: 'dark_horse', targetUid: altNom };
          }
          return { choice: 'team_vote', targetUid: topNom };
        }
        case 'short_straw': {
          if (isHidden && Math.random() < 0.45) return { choice: 'skim' };
          const r = Math.random();
          if (r < 0.35) return { choice: 'carry' };
          if (r < 0.8) return { choice: 'steady' };
          return { choice: 'pocket_ticket' };
        }
        case 'watch_duty': {
          if (isHidden && Math.random() < 0.45) {
            return {
              choice: 'ghost_shift',
              spoofDisplay: Math.random() < 0.5 ? 'keep_watch' : 'run_supplies',
            };
          }
          const r = Math.random();
          if (r < 0.45) return { choice: 'keep_watch' };
          if (r < 0.85) return { choice: 'run_supplies' };
          return { choice: 'barricade' };
        }
        case 'safehouse_drop': {
          const layout = s.safehouseLayouts?.[sq.squadId];
          if (layout) {
            if (isHidden && Math.random() < 0.4) return { choice: layout.trap };
            if (Math.random() < 0.25) return { choice: layout.stash };
            return { choice: layout.safe[Math.floor(Math.random() * layout.safe.length)] };
          }
          return { choice: 'docks' };
        }
        case 'the_courier': {
          const spoil = isHidden && Math.random() < 0.5;
          const choice = Math.random() < 0.2 ? 'take_cut' : 'back_squad';
          return { choice, targetUid: randMate, ...(spoil ? { spoilIfElected: true } : {}) };
        }
        case 'silent_veto': {
          if (isHidden && Math.random() < 0.45) return { choice: 'phantom_martyr' };
          return { choice: Math.random() < 0.5 ? 'surrender_vote' : 'keep_vote' };
        }
        case 'blackmail_file': {
          const pair = sq.dilemmaSpotlight ?? [livingUidsList[0] ?? uid, livingUidsList[1] ?? uid];
          if (isHidden && Math.random() < 0.45) return { choice: 'shield_a', targetUid: pair[0] };
          if (Math.random() < 0.2) return { choice: 'shield_b', targetUid: pair[1] };
          return { choice: 'expose_both' };
        }
        case 'scapegoat_pact': {
          const skim = (isHidden && Math.random() < 0.5) || (!isHidden && Math.random() < 0.2);
          return { choice: skim ? 'skim_protection' : 'play_clean', targetUid: randMate };
        }
      }
    };

    pub.currentSquads.forEach((sq) => {
      if (newDilemmaIds.has(sq.missionId)) {
        const subsForSquad: Record<string, MissionPlayerSubmission> = {};
        sq.memberUids.forEach((uid) => {
          const existing = s.missionSubmissions[uid];
          if (existing) {
            subsForSquad[uid] = {
              choice: existing.choice,
              targetUid: existing.targetUid ?? null,
              spoilIfElected: existing.spoilIfElected,
              spoofDisplay: existing.spoofDisplay,
            };
          } else {
            subsForSquad[uid] = buildBotDilemmaSub(
              sq.missionId as DilemmaMissionId,
              uid,
              sq,
              s.allSecrets[uid]?.faction === 'HIDDEN'
            );
          }
        });

        const res = resolveDilemmaMission({
          missionId: sq.missionId as DilemmaMissionId,
          squadUids: sq.memberUids,
          submissions: subsForSquad,
          factions: factionsMap,
          playerNames: playerNamesMap,
          rewardMode: resolvedRules.missionRewardMode,
          failDangerDelta: dilemmaFailDelta,
          livingUids: livingUidsList,
          safehouseLayout: s.safehouseLayouts?.[sq.squadId],
          spotlightPair: sq.dilemmaSpotlight ?? undefined,
        });

        let appliedDelta = 0;
        if (!res.passed) {
          totalSabotagesToday += 1;
          const raw = Math.round(dilemmaFailDelta * (doubleStakes ? 2 : 1));
          const remaining = Math.max(0, dilemmaDailyCap - dailySabotageDangerAdded);
          appliedDelta = Math.min(raw, remaining);
          dailySabotageDangerAdded += appliedDelta;
          pub.dangerMeter = meterWasFull ? 100 : Math.min(100, pub.dangerMeter + appliedDelta);
        }

        res.rewards.forEach((r) => {
          const sec = s.allSecrets[r.uid];
          if (!sec) return;
          if (!sec.activePerks) {
            sec.activePerks = { alibi: false, extraBallot: false, leakedTally: false };
          }
          if (r.perk === 'night_shield') {
            sec.activePerks.alibi = true;
            sec.activePerks.alibiExpiresDay = pub.day;
          } else if (r.perk === 'extra_ballot') {
            sec.activePerks.extraBallot = true;
          } else if (r.perk === 'spyglass') {
            sec.activePerks.spyglass = true;
          }
          if (r.bonusGold && r.bonusGold > 0) {
            sec.bonusGold = (sec.bonusGold ?? 0) + r.bonusGold;
          }
        });

        Object.entries(res.privateIntelByUid).forEach(([uid, clues]) => {
          const sec = s.allSecrets[uid];
          if (!sec || !clues || clues.length === 0) return;
          const prev = Array.isArray(sec.blurryIntel) ? sec.blurryIntel : [];
          sec.blurryIntel = [...prev, ...clues.map((text) => ({ day: pub.day, text }))];
        });

        s.surrenderedVotes = [...(s.surrenderedVotes ?? []), ...res.surrenderedVoteUids];
        s.noProtectionUids = [...(s.noProtectionUids ?? []), ...res.noProtectionUids];

        results[sq.squadId] = {
          squadId: sq.squadId,
          name: sq.name,
          missionId: sq.missionId,
          outcome: res.passed ? 'CLEAN' : 'SABOTAGED',
          dangerDelta: res.passed ? 0 : appliedDelta,
          summary: res.passed
            ? `${sq.name}: ${res.publicSummary}`
            : `${sq.name}: ${res.publicSummary} (+${appliedDelta}% Danger).`,
          dilemmaReveals: res.publicReveals,
          choices: res.publicReveals.map((rev) => ({ name: rev.name, answer: rev.display })),
        };
        return;
      }

      // Ally temptation: anyone may have grabbed extra Gold (demo bots do now and then)
      const tempted = s.bundle.config.temptation === true && !(s.handoff && s.handoff.squadId === sq.squadId);
      const grabbers = tempted
        ? sq.memberUids.filter((u) =>
            s.missionSubmissions[u] ? Boolean(s.missionSubmissions[u].grab) : u !== s.bundle.myUid && Math.random() < 0.12
          )
        : [];
      const payGrabbers = () =>
        grabbers.forEach((u) => {
          const pl = pub.players[u];
          if (pl && pl.status !== 'COMPROMISED') pl.dirtyCash += 150;
        });
      const dirtySummary = `${sq.name} came back dirty: someone sabotaged it or grabbed extra Gold.`;
      let sabotaged = false;
      const ho = s.handoff && s.handoff.squadId === sq.squadId && s.handoff.day === pub.day ? s.handoff : null;
      let hoPlayed: 'C' | 'D' | null = null;
      if (ho) {
        const passed = ho.passed ?? ho.hand.slice(1);
        const mine = (s.missionSubmissions[ho.receiverUid]?.choice ?? '').match(/^PLAY:([01])$/);
        if (mine) hoPlayed = passed[Number(mine[1])];
        else {
          const hidden = s.allSecrets[ho.receiverUid]?.faction === 'HIDDEN';
          hoPlayed = passed.includes('D') && hidden && Math.random() < 0.55 ? 'D' : passed.includes('C') ? 'C' : 'D';
        }
        sabotaged = hoPlayed === 'D';
      } else {
        sq.memberUids.forEach((uid) => {
          const sub = s.missionSubmissions[uid];
          const sec = s.allSecrets[uid];
          if (sub) {
            if (sub.sabotage && sec?.faction === 'HIDDEN') sabotaged = true;
          } else if (uid !== s.bundle.myUid && sec?.faction === 'HIDDEN') {
            if (Math.random() < 0.55) sabotaged = true;
          }
        });
      }

      const isDilemma = dilemmaIds.has(sq.missionId);
      const isThreshold = thresholdIds.has(sq.missionId);

      let leakNote = '';
      if (leakActive && !leakUsed) {
        const submitted = sq.memberUids.filter((u) => s.missionSubmissions[u]?.choice);
        if (submitted.length > 0) {
          const leakedUid = submitted[Math.floor(Math.random() * submitted.length)];
          const leakedName = pub.players[leakedUid]?.displayName ?? 'Someone';
          leakNote = ` [Leaked tip: ${leakedName} chose "${s.missionSubmissions[leakedUid].choice.slice(0, 32)}"]`;
          leakUsed = true;
        }
      }

      const uniformFailDelta = Number(
        s.bundle.config.scaling.failDangerDelta ?? s.bundle.config.scaling.sabotageDelta ?? 20
      );
      const dailyMissionCap = Number(
        s.bundle.config.scaling.dailyMissionDangerCap ?? MAX_DAILY_SABOTAGE_DANGER
      );

      if (sabotaged || grabbers.length > 0) {
        totalSabotagesToday++;
        const rawDelta = Math.round(uniformFailDelta * (doubleStakes ? 2 : 1));
        const remainingCap = Math.max(0, dailyMissionCap - dailySabotageDangerAdded);
        const delta = Math.min(rawDelta, remainingCap);
        dailySabotageDangerAdded += delta;

        if (isDilemma) {
          sq.memberUids.forEach((uid) => {
            const pl = pub.players[uid];
            if (pl && isSafeChoice(s.missionSubmissions[uid]?.choice)) {
              pl.dirtyCash += 50;
            }
          });
        }

        if (sabotaged && s.delaySabotageActive) {
          s.delayedDangerPending += delta;
          s.delaySabotageActive = false;
          results[sq.squadId] = {
            squadId: sq.squadId,
            name: sq.name,
            missionId: sq.missionId,
            outcome: 'CLEAN',
            dangerDelta: 0,
            summary: `${sq.name} reported clean (delayed spike!).${leakNote}`,
          };
        } else {
          pub.dangerMeter = meterWasFull ? 100 : Math.min(100, pub.dangerMeter + delta);
          if (pub.dangerMeter >= 100) pub.redAlert = true;
          if (grabbers.length > 0) payGrabbers();
          results[sq.squadId] = {
            squadId: sq.squadId,
            name: sq.name,
            missionId: sq.missionId,
            outcome: 'SABOTAGED',
            dangerDelta: delta,
            summary: `${sq.name} failed (+${delta}% Danger).${leakNote}`,
          };
        }
        s.timeline.push({
          day: pub.day,
          phase: 'MIDDAY',
          timestamp: Date.now(),
          text: `${sq.name} failed (+${delta}%).`,
          category: 'sabotage',
        });
      } else {
        let cool = -5 * (doubleStakes ? 2 : 1);
        let extraSummary = '';
        if (isThreshold) {
          const nums = sq.memberUids.map((uid) => {
            const m = (s.missionSubmissions[uid]?.choice ?? '').match(/^NUM:(\d+)/);
            return m ? Math.max(1, Math.min(10, Number(m[1]))) : 4 + Math.floor(Math.random() * 3);
          });
          const sum = nums.reduce((a, b) => a + b, 0);
          const low = 4 * Math.max(1, sq.memberUids.length);
          const high = 6 * Math.max(1, sq.memberUids.length);
          if (sum >= low && sum <= high) {
            cool -= 5;
            extraSummary = ` Hit threshold (${sum} in ${low}–${high}, +$40 bonus!).`;
          } else {
            cool = 0;
            extraSummary = ` Missed threshold (${sum} outside ${low}–${high}).`;
          }
        }

        if (!meterWasFull) pub.dangerMeter = Math.max(0, pub.dangerMeter + cool);
        sq.memberUids.forEach((uid) => {
          const pl = pub.players[uid];
          if (pl) {
            let reward = 100;
            if (isDilemma) {
              reward = isSafeChoice(s.missionSubmissions[uid]?.choice) ? 50 : 180;
            } else if (isThreshold) {
              reward = extraSummary.includes('Hit threshold') ? 140 : 60;
            } else if (isSolvedChoice(s.missionSubmissions[uid]?.choice)) {
              reward = 130;
            }
            pl.dirtyCash += reward;
          }
        });
        results[sq.squadId] = {
          squadId: sq.squadId,
          name: sq.name,
          missionId: sq.missionId,
          outcome: 'CLEAN',
          dangerDelta: cool,
          summary: `${sq.name} completed without sabotage (${cool}% Danger).${extraSummary}${leakNote}`,
        };
      }
    });

    // The handoff: name the pair and the card played (never what they held)
    const hoToday = s.handoff && s.handoff.day === pub.day ? s.handoff : null;
    if (hoToday && results[hoToday.squadId]) {
      const r = results[hoToday.squadId];
      const courier = pub.players[hoToday.courierUid]?.displayName ?? 'Someone';
      const receiver = pub.players[hoToday.receiverUid]?.displayName ?? 'Someone';
      r.handoff = {
        courierUid: hoToday.courierUid,
        receiverUid: hoToday.receiverUid,
        card: r.outcome === 'SABOTAGED' ? 'dirty' : 'clean',
      };
      r.summary =
        r.outcome === 'SABOTAGED'
          ? `${r.name}: a dirty card was played. ${courier} passed two cards to ${receiver}.`
          : `${r.summary} A clean card was played (${courier} passed to ${receiver}).`;
    }

    // Who picked what (never who sabotaged)
    if (s.bundle.config.missionChoices !== false) {
      for (const sq of pub.currentSquads) {
        const r = results[sq.squadId];
        if (!r) continue;
        const choices = sq.memberUids
          .filter((u) => s.missionSubmissions[u])
          .map((u) => {
            const raw = String(s.missionSubmissions[u].choice ?? '').trim();
            if (hoToday && sq.squadId === hoToday.squadId) {
              const trust = raw.match(/^TRUST:(.+)$/);
              const answer =
                u === hoToday.courierUid ? 'passed two cards on'
                : u === hoToday.receiverUid ? 'played a card'
                : trust ? `trusted ${pub.players[trust[1]]?.displayName ?? 'someone'} more` : 'kept watch';
              return { name: pub.players[u]?.displayName ?? 'Someone', answer };
            }
            const num = raw.match(/^(?:NUM|EST):(-?\d+(?:\.\d+)?)$/);
            const answer = num ? num[1] : pub.players[raw]?.displayName ?? (raw.slice(0, 48) || 'no answer');
            return { name: pub.players[u]?.displayName ?? 'Someone', answer };
          });
        if (choices.length) r.choices = choices;
      }
    }
    for (const sq of pub.currentSquads) {
      const r = results[sq.squadId];
      const clue = (sq.triviaClue || sq.twoTruthsClue) as { demoAnswer?: string } | null | undefined;
      const answer = clue?.demoAnswer;
      if (!r || !answer) continue;
      const choices = sq.memberUids.filter((u) => s.missionSubmissions[u]).map((u) => s.missionSubmissions[u].choice);
      const correct = choices.filter((c) => c === answer).length;
      r.answerReveal = sq.triviaClue
        ? { kind: 'quiz', prompt: sq.triviaClue.prompt, answer: sq.triviaClue.answer, writer: answer, correct, total: choices.length }
        : { kind: 'two_truths', playerName: sq.twoTruthsClue!.playerName, lie: answer, correct, total: choices.length };
    }
    if (resultsAtDawnOn(s.bundle.config, Object.keys(pub.players).length)) {
      // Hold back pay, healing and team results until the night resolves
      const cashInc: Record<string, number> = {};
      const heal: string[] = [];
      for (const p of Object.values(pub.players)) {
        const b = before[p.uid];
        if (!b) continue;
        if (p.dirtyCash !== b.cash) cashInc[p.uid] = p.dirtyCash - b.cash;
        if (b.status === 'COMPROMISED' && p.status === 'ACTIVE') heal.push(p.uid);
        p.dirtyCash = b.cash;
        p.status = b.status;
      }
      s.pendingDawn = { day: pub.day, results, cashInc, heal };
      if (dayHist) dayHist.resultsPending = { dangerChange: pub.dangerMeter - dangerBefore, teams: Object.keys(results).length };
    } else if (dayHist) {
      dayHist.squadResults = results;
    }

    if (this.checkWinConditions(false, false)) {
      this.enterDebrief();
      return;
    }

    pub.phase = 'EVENING';
    pub.phaseEndsAt = Date.now() + 4 * 3600_000;
    s.voteSubmissions = {};
    this.resetPhaseFlags();
    this.save();
  }

  private resolveEveningAndEnterReveal(): void {
    const s = this.store!;
    const pub = s.bundle.public;
    const aliveAll = Object.values(pub.players).filter(
      (p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED'
    );
    const allowCompromisedVote = aliveAll.length <= 3;
    const activePlayers = aliveAll.filter((p) => p.status === 'ACTIVE' || allowCompromisedVote);
    const tallies: Record<string, number> = {};
    const revealOrder: VoteRevealEntry[] = [];
    const captainVoteTarget = pub.captainUid ? s.voteSubmissions[pub.captainUid]?.targetUid ?? null : null;

    activePlayers.forEach((p) => {
      let targetUid: string | null = null;
      const explicitSub = s.voteSubmissions[p.uid];

      if (p.busyToday) {
        targetUid = null;
        p.afkMisses = 0;
      } else if (explicitSub) {
        targetUid = explicitSub.targetUid;
        p.afkMisses = 0;
      } else if (p.uid === s.bundle.myUid) {
        // Human missed evening vote without Busy Today
        targetUid = null;
        p.afkMisses += 1;
        if (p.afkMisses >= 2) {
          p.status = 'AFK_REMOVED';
          s.timeline.push({
            day: pub.day,
            phase: 'EVENING',
            timestamp: Date.now(),
            text: `${p.displayName} was removed for 2 consecutive unexcused AFK misses.`,
            category: 'system',
          });
        }
      } else {
        const candidates = activePlayers.filter((c) => c.uid !== p.uid);
        const pick = candidates[Math.floor(Math.random() * candidates.length)];
        targetUid = pick?.uid ?? null;
      }

      const sec = s.allSecrets[p.uid];
      const nullified = s.suppressedUid === p.uid;
      const weight = nullified ? 0 : sec?.activePerks?.extraBallot ? 2 : 1;
      if (sec?.activePerks?.extraBallot) sec.activePerks.extraBallot = false;

      if (targetUid && weight > 0) {
        tallies[targetUid] = (tallies[targetUid] ?? 0) + weight;
        if (sec?.faction === 'LOYAL' && s.allSecrets[targetUid]?.faction === 'LOYAL') {
          s.voteAudit[p.uid].friendlyVotes += 1;
        }
      }

      revealOrder.push({
        voterUid: p.uid,
        voterName: p.displayName,
        targetUid,
        targetName: targetUid ? pub.players[targetUid]?.displayName ?? 'Unknown' : 'No vote',
        weight,
        nullified,
      });
    });

    // Clear suppressor after evening vote resolves
    s.suppressedUid = null;

    // Eliminated collective vote
    if (s.bundle.collectiveBallotTarget && s.bundle.config.scaling.eliminatedCollectiveVoteWeight > 0) {
      const w =
        pub.activeEventId === 'mutinous_whispers'
          ? s.bundle.config.scaling.eliminatedCollectiveVoteWeight * 2
          : s.bundle.config.scaling.eliminatedCollectiveVoteWeight;
      tallies[s.bundle.collectiveBallotTarget] = (tallies[s.bundle.collectiveBallotTarget] ?? 0) + w;
    }

    // Determine top target
    let maxVotes = 0;
    let leaders: string[] = [];
    Object.entries(tallies).forEach(([uid, count]) => {
      if (count > maxVotes) {
        maxVotes = count;
        leaders = [uid];
      } else if (count === maxVotes) {
        leaders.push(uid);
      }
    });

    const isRedAlert = Boolean(pub.redAlert) || pub.dangerMeter >= 100;
    const tieDelta = Number(s.bundle.config.scaling.tieVoteDangerDelta ?? 5);
    let eliminatedUid: string | null = null;
    let reason = `No majority reached (+${tieDelta}% Danger).`;

    if (leaders.length === 1 && maxVotes > 0) {
      eliminatedUid = leaders[0];
      reason = `${pub.players[eliminatedUid]?.displayName} received the most votes (${maxVotes}).`;
    } else if (leaders.length > 1) {
      if (isRedAlert) {
        // In local bot sandbox, resolve Red Alert tie by awarding Hidden win if deadlocked
        pub.winner = 'HIDDEN';
        pub.winReason = 'Red Alert vote deadlocked — Hidden operatives win!';
        this.enterDebrief();
        return;
      } else if (s.bundle.config.theme === 'pirates' && pub.captainUid && !leaders.includes(pub.captainUid)) {
        eliminatedUid =
          captainVoteTarget && leaders.includes(captainVoteTarget) ? captainVoteTarget : leaders[0];
        reason = `Tie broken by Captain ${pub.players[pub.captainUid]?.displayName}.`;
      } else {
        pub.dangerMeter = Math.min(100, pub.dangerMeter + tieDelta);
        if (pub.dangerMeter >= 100) pub.redAlert = true;
      }
    } else if (isRedAlert) {
      pub.winner = 'HIDDEN';
      pub.winReason = 'Red Alert vote deadlocked — Hidden operatives win!';
      this.enterDebrief();
      return;
    }

    if (eliminatedUid && pub.players[eliminatedUid]) {
      const target = pub.players[eliminatedUid];
      const targetSec = s.allSecrets[eliminatedUid];
      target.status = 'ELIMINATED';
      target.eliminatedDay = pub.day;
      target.eliminatedBy = 'vote';
      if (!s.bundle.config.blindEliminations) {
        target.revealedFaction = targetSec?.faction ?? 'LOYAL';
      }

      if (isRedAlert) {
        pub.redAlert = false;
        pub.redAlertRunoffUids = null;
        if (targetSec?.faction === 'HIDDEN') {
          const remainingHidden = Object.values(pub.players).filter(
            (p) =>
              p.uid !== eliminatedUid &&
              (p.status === 'ACTIVE' || p.status === 'COMPROMISED') &&
              s.allSecrets[p.uid]?.faction === 'HIDDEN'
          ).length;
          if (remainingHidden === 0) {
            pub.winner = 'LOYAL';
            pub.winReason = `Red Alert banishment caught the last Hidden operative (${target.displayName})!`;
            this.enterDebrief();
            return;
          } else {
            const resetTo = Number(s.bundle.config.scaling.redAlertResetTo ?? 65);
            pub.dangerMeter = resetTo;
            reason = `Red Alert! ${target.displayName} was Hidden — Danger Meter resets to ${resetTo}%.`;
          }
        } else {
          pub.winner = 'HIDDEN';
          pub.winReason = `Red Alert banishment eliminated ${target.displayName} (Loyal) — Hidden operatives win!`;
          this.enterDebrief();
          return;
        }
      }

      // Safety Net: 8–11 players if 1 Hidden exits Day 1 -> unlock 1x Flip
      const totalPlayers = Object.keys(pub.players).length;
      if (
        pub.day === 1 &&
        totalPlayers >= 8 &&
        totalPlayers <= 11 &&
        targetSec?.faction === 'HIDDEN' &&
        !s.flipUsed
      ) {
        pub.flipUnlocked = true;
      }

      // Non-Game-Ending Neutral Wildcard objective (eliminated Days 2–4):
      // Logs Solo / Co-Victory Bonus Trophy while main Loyal vs. Hidden match continues
      if (targetSec?.faction === 'NEUTRAL' && pub.day >= 2 && pub.day <= 4) {
        const reasonText = `${target.displayName} (${ROLES[targetSec.roleId].name}) completed their secret objective on Day ${pub.day} and earned the Bonus Trophy!`;
        pub.neutralWinnerUid = eliminatedUid;
        pub.neutralWinnerReason = reasonText;
        s.timeline.push({
          day: pub.day,
          phase: 'EVENING',
          timestamp: Date.now(),
          text: reasonText,
          category: 'system',
        });
      }

      s.timeline.push({
        day: pub.day,
        phase: 'EVENING',
        timestamp: Date.now(),
        text: `${target.displayName} was voted out.`,
        category: 'vote',
      });
    }

    const dayHist = pub.history.days[String(pub.day)];
    if (dayHist) {
      dayHist.voteRevealOrder = shuffle(revealOrder);
      dayHist.eliminatedUid = eliminatedUid;
      dayHist.eliminatedReason = reason;
    }

    pub.phase = 'REVEAL';
    pub.phaseEndsAt = Date.now() + 1800_000;
    this.save();
  }

  private resolveFirePitFinale(): void {
    const s = this.store!;
    const pub = s.bundle.public;
    const active = Object.values(pub.players).filter(
      (p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED'
    );
    const tallies: Record<string, number> = {};
    let banishRequests = 0;

    active.forEach((p) => {
      const sub = s.voteSubmissions[p.uid];
      const target = sub ? sub.targetUid : null;
      if (target) {
        banishRequests++;
        tallies[target] = (tallies[target] ?? 0) + 1;
      }
    });

    if (banishRequests === 0) {
      // Unanimous End Game at the Fire Pit
      const hiddenAlive = active.filter((p) => s.allSecrets[p.uid]?.faction === 'HIDDEN').length;
      pub.winner = hiddenAlive > 0 ? 'HIDDEN' : 'LOYAL';
      pub.winReason =
        hiddenAlive > 0
          ? 'Unanimous vote to End Game at the Fire Pit — a Hidden player remained and took everything!'
          : 'Unanimous vote to End Game at the Fire Pit — all Hidden players were eliminated!';
      this.enterDebrief();
      return;
    }

    const maxFireVotes = Math.max(...Object.values(tallies));
    const tiedTop = Object.entries(tallies)
      .filter(([, cnt]) => cnt === maxFireVotes)
      .map(([uid]) => uid);
    let topUid = tiedTop[Math.floor(Math.random() * tiedTop.length)];
    if (
      tiedTop.length > 1 &&
      s.bundle.config.theme === 'pirates' &&
      pub.captainUid &&
      !tiedTop.includes(pub.captainUid)
    ) {
      const capPick = s.voteSubmissions[pub.captainUid]?.targetUid;
      if (capPick && tiedTop.includes(capPick)) topUid = capPick;
    }
    if (topUid && pub.players[topUid]) {
      const target = pub.players[topUid];
      target.status = 'ELIMINATED';
      target.eliminatedDay = pub.day;
      target.revealedFaction = s.allSecrets[target.uid]?.faction ?? 'LOYAL';
      s.timeline.push({
        day: pub.day,
        phase: 'FINALE',
        timestamp: Date.now(),
        text: `Fire Pit Banishment: ${target.displayName} was banished (${maxFireVotes} votes).`,
        category: 'vote',
      });
    }

    const remaining = Object.values(pub.players).filter(
      (p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED'
    );
    const hiddenLeft = remaining.filter((p) => s.allSecrets[p.uid]?.faction === 'HIDDEN').length;

    if (hiddenLeft === 0 || remaining.length <= 2) {
      pub.winner = hiddenLeft > 0 ? 'HIDDEN' : 'LOYAL';
      pub.winReason =
        hiddenLeft > 0
          ? 'Down to the final two — a Hidden player survived the Fire Pit!'
          : 'Final Fire Pit banishment eliminated the last Hidden player!';
      this.enterDebrief();
    } else {
      // Another Fire Pit round!
      s.voteSubmissions = {};
      this.resetPhaseFlags();
      pub.phaseEndsAt = Date.now() + 1800_000;
      this.save();
    }
  }

  private enterNight(): void {
    const s = this.store!;
    s.bundle.public.phase = 'NIGHT';
    s.bundle.public.phaseEndsAt = Date.now() + 4 * 3600_000;
    s.nightSubmissions = {};
    s.auctionSubmissions = {};
    this.resetPhaseFlags();
    this.save();
  }

  /** "Results at dawn": publish the held-back mission results, pay and healing. */
  private applyDawnResults(): void {
    const s = this.store!;
    const p = s.pendingDawn;
    if (!p) return;
    const pub = s.bundle.public;
    const dayHist = pub.history.days[String(p.day)];
    if (dayHist) {
      dayHist.squadResults = p.results;
      dayHist.resultsPending = null;
      dayHist.resultsAtDawn = true;
    }
    for (const [uid, inc] of Object.entries(p.cashInc)) {
      if (pub.players[uid]) pub.players[uid].dirtyCash += inc;
    }
    for (const uid of p.heal) {
      if (pub.players[uid]?.status === 'COMPROMISED') pub.players[uid].status = 'ACTIVE';
    }
    s.pendingDawn = null;
  }

  private resolveNight(): void {
    this.applyDawnResults();
    const s = this.store!;
    const pub = s.bundle.public;
    const scaling = s.bundle.config.scaling;
    const features = getActiveFeatures(s.bundle.config, pub.day);

    const aliveHidden = Object.values(pub.players).filter(
      (p) => (p.status === 'ACTIVE' || p.status === 'COMPROMISED') && s.allSecrets[p.uid]?.faction === 'HIDDEN'
    );
    if (aliveHidden.length > 0) {
      pub.dangerMeter = Math.min(100, pub.dangerMeter + scaling.passiveNightDanger);
    }

    // Resolve Nightfall currency spend (The Armoury / The Envelope / Smuggler's Cove)
    if (features.signatureMechanic) {
      const perks: ('alibi' | 'extra_ballot' | 'leaked_tally')[] = [
        'alibi',
        'extra_ballot',
        'leaked_tally',
      ];
      for (const perk of perks) {
        const bids = shuffle(
          Object.entries(s.auctionSubmissions).filter(
            ([uid, b]) =>
              b.perk === perk && b.amount > 0 && (pub.players[uid]?.dirtyCash ?? 0) >= b.amount
          )
        ).sort((a, b) => b[1].amount - a[1].amount);
        if (bids.length === 0) continue;

        const [winnerUid, winBid] = bids[0];
        const pl = pub.players[winnerUid];
        const sec = s.allSecrets[winnerUid];
        if (!pl || !sec) continue;

        pl.dirtyCash -= winBid.amount;
        if (!sec.activePerks) sec.activePerks = {};
        if (perk === 'alibi') sec.activePerks.alibi = true;
        if (perk === 'extra_ballot') sec.activePerks.extraBallot = true;
        if (perk === 'leaked_tally' && pub.currentSquads.length > 0) {
          const sq = pub.currentSquads[0];
          const hiddenInSq = sq.memberUids.filter((m) => s.allSecrets[m]?.faction === 'HIDDEN').length;
          sec.powerResults.push({
            day: pub.day,
            summary: `Blind Bid Leak: ${sq.name} contained ${hiddenInSq} Hidden operative(s).`,
          });
        }
        s.timeline.push({
          day: pub.day,
          phase: 'NIGHT',
          timestamp: Date.now(),
          text: `${pl.displayName} won a blind bid (${perk}) for $${winBid.amount}.`,
          category: 'auction',
        });
      }
    }

    // Resolve specialist powers (only when specialists are active today)
    const dayHist = pub.history.days[String(pub.day)];
    if (features.specialists) {
      Object.entries(s.nightSubmissions).forEach(([uid, sub]) => {
        const sec = s.allSecrets[uid];
        if (!sec || sec.powerUsed || !sub.targetUid) return;
      const role = ROLES[sec.roleId];

      const effectiveFaction = (u: string) =>
        s.spoofedUid === u ? 'HIDDEN' : s.allSecrets[u]?.faction ?? 'LOYAL';

      if (role.archetype === 'comparator' && sub.secondTargetUid) {
        const same = effectiveFaction(sub.targetUid) === effectiveFaction(sub.secondTargetUid);
        sec.powerUsed = true;
        sec.powerResults.push({
          day: pub.day,
          summary: `${pub.players[sub.targetUid]?.displayName} & ${pub.players[sub.secondTargetUid]?.displayName}: ${same ? 'SAME_SIDE' : 'DIFFERENT_SIDES'}`,
        });
      } else if (role.archetype === 'inspector') {
        sec.powerUsed = true;
        if (sub.inspectorMode === 'ballot') {
          const ballot = dayHist?.voteRevealOrder.find((v) => v.voterUid === sub.targetUid);
          sec.powerResults.push({
            day: pub.day,
            summary: `Ballot Inspect: ${pub.players[sub.targetUid]?.displayName} voted for ${ballot?.targetName ?? 'No vote'}.`,
          });
        } else {
          const sq = pub.currentSquads[0];
          const cnt = sq
            ? sq.memberUids.filter((m) => effectiveFaction(m) === 'HIDDEN').length
            : 0;
          sec.powerResults.push({
            day: pub.day,
            summary: `Squad Scan: ${sq?.name ?? 'Squad 1'} contained ${cnt} Hidden operative(s).`,
          });
        }
      } else if (role.archetype === 'protector' && sub.targetUid !== uid) {
        sec.powerUsed = true;
        const targetSec = s.allSecrets[sub.targetUid];
        if (targetSec) {
          targetSec.activePerks = { ...targetSec.activePerks, alibi: true };
        }
        sec.powerResults.push({
          day: pub.day,
          summary: `Shielded ${pub.players[sub.targetUid]?.displayName} for the night.`,
        });
      } else if (role.archetype === 'suppressor') {
        sec.powerUsed = true;
        s.suppressedUid = sub.targetUid;
        sec.powerResults.push({
          day: pub.day,
          summary: `Quietly nullified ${pub.players[sub.targetUid]?.displayName}'s next evening ballot.`,
        });
      }
    });
    }

    // Clear 1-night spoof after specialist checks resolve
    s.spoofedUid = null;

    // Night Hit(s) or Recruit/Flip (unless Truce Night / Calm Seas)
    const isTruce =
      pub.activeEventId === 'truce_night' ||
      pub.activeEventId === 'calm_seas' ||
      pub.activeEventId === 'truce_at_the_turret';
    const summaries: string[] = [];

    if (!isTruce && aliveHidden.length > 0) {
      // Check if Recruit/Flip was triggered
      const flipSub = aliveHidden
        .map((h) => s.nightSubmissions[h.uid])
        .find((sub) => sub?.useFlip && sub?.targetUid);

      if (pub.flipUnlocked && !s.flipUsed && flipSub?.targetUid) {
        const targetSec = s.allSecrets[flipSub.targetUid];
        if (targetSec && targetSec.faction === 'LOYAL') {
          targetSec.faction = 'HIDDEN';
          targetSec.isRecruited = true;
          s.flipUsed = true;
          pub.flipUnlocked = false;
          summaries.push('Whispers spread in the dark — no casualty reported.');
          s.timeline.push({
            day: pub.day,
            phase: 'NIGHT',
            timestamp: Date.now(),
            text: `${pub.players[flipSub.targetUid]?.displayName} was recruited/flipped to Hidden!`,
            category: 'night',
          });
        }
      } else {
        const limit = getNightKillLimit(scaling.nightMode, pub.day, aliveHidden.length);
        const isMarkStrike = limit.kills === 0 && limit.marks > 0;
        const maxHits = isMarkStrike ? limit.marks : limit.kills;

        const chosenTargets: string[] = [];
        for (const h of aliveHidden) {
          const sub = s.nightSubmissions[h.uid];
          if (sub?.targetUid && !chosenTargets.includes(sub.targetUid)) {
            chosenTargets.push(sub.targetUid);
          }
          if (maxHits >= 2 && sub?.secondTargetUid && !chosenTargets.includes(sub.secondTargetUid)) {
            chosenTargets.push(sub.secondTargetUid);
          }
        }

        if (chosenTargets.length < maxHits) {
          const loyalTargets = shuffle(
            Object.values(pub.players).filter(
              (p) =>
                (p.status === 'ACTIVE' || p.status === 'COMPROMISED') &&
                s.allSecrets[p.uid]?.faction !== 'HIDDEN' &&
                !chosenTargets.includes(p.uid)
            )
          );
          for (const lt of loyalTargets) {
            if (chosenTargets.length >= maxHits) break;
            chosenTargets.push(lt.uid);
          }
        }

        for (const targetUid of chosenTargets.slice(0, maxHits)) {
          const target = pub.players[targetUid];
          if (!target) continue;
          const targetSec = s.allSecrets[targetUid];
          const shielded = Boolean(targetSec?.activePerks?.alibi);
          const alreadyMarked = Boolean(targetSec?.marked || target.status === 'COMPROMISED');

          if (isMarkStrike) {
            if (alreadyMarked) {
              if (shielded) {
                if (targetSec?.activePerks) targetSec.activePerks.alibi = false;
                if (targetSec) targetSec.marked = true;
                summaries.push('A Night Shield blocked an ambush in the dark.');
              } else {
                target.status = 'ELIMINATED';
                target.eliminatedDay = pub.day;
                target.eliminatedBy = 'night';
                if (targetSec) targetSec.marked = false;
                if (!s.bundle.config.blindEliminations) {
                  target.revealedFaction = targetSec?.faction ?? 'LOYAL';
                }
                summaries.push(`${target.displayName} was eliminated in the night.`);
              }
            } else if (shielded) {
              if (targetSec?.activePerks) targetSec.activePerks.alibi = false;
              summaries.push('A Night Shield blocked an ambush in the dark.');
            } else {
              if (targetSec) {
                targetSec.marked = true;
                targetSec.powerResults.push({
                  day: pub.day,
                  summary: 'You were Marked in the night. One more night strike will eliminate you.',
                });
              }
              summaries.push('Someone was Marked in the night.');
            }
          } else if (shielded) {
            if (targetSec?.activePerks) targetSec.activePerks.alibi = false;
            summaries.push('A Night Shield blocked an ambush in the dark.');
          } else {
            target.status = 'ELIMINATED';
            target.eliminatedDay = pub.day;
            target.eliminatedBy = 'night';
            if (targetSec) targetSec.marked = false;
            if (!s.bundle.config.blindEliminations) {
              target.revealedFaction = targetSec?.faction ?? 'LOYAL';
            }
            summaries.push(`${target.displayName} was eliminated in the night.`);
          }
        }
      }
    }

    const nightSummary =
      summaries.length > 0 ? summaries.join(' ') : 'A quiet night — no casualties reported.';
    s.timeline.push({
      day: pub.day,
      phase: 'NIGHT',
      timestamp: Date.now(),
      text: nightSummary,
      category: 'night',
    });

    if (dayHist) dayHist.nightSummary = nightSummary;

    // The suspicion board: an anonymous count of tonight's private picks (bots pick at random)
    if (dayHist && s.bundle.config.suspicionBoard !== false) {
      const inPlay = Object.values(pub.players).filter((p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED');
      const counts: Record<string, number> = {};
      for (const p of Object.values(pub.players)) {
        let pick = s.nightSubmissions[p.uid]?.suspectPick ?? null;
        if (!pick && p.uid !== s.bundle.myUid && s.nightSubmissions[p.uid]) {
          const others = inPlay.filter((o) => o.uid !== p.uid);
          pick = others.length ? others[Math.floor(Math.random() * others.length)].uid : null;
        }
        if (!pick || pick === p.uid || !inPlay.some((o) => o.uid === pick)) continue;
        counts[pick] = (counts[pick] || 0) + 1;
      }
      const board = Object.entries(counts)
        .map(([uid, count]) => ({ uid, name: pub.players[uid]?.displayName ?? 'Someone', count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
        .slice(0, 3);
      dayHist.suspicionBoard = board.length ? board : null;
    }
  }

  // Danger 100% triggers Red Alert on Evening rather than auto-ending outside of Evening.
  private checkWinConditions(isFinale = false, _dangerCounts = true): boolean {
    const s = this.store!;
    const pub = s.bundle.public;
    if (pub.winner === 'NEUTRAL') return true;

    const alive = Object.values(pub.players).filter(
      (p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED'
    );
    const hiddenAlive = alive.filter((p) => s.allSecrets[p.uid]?.faction === 'HIDDEN').length;
    const loyalAlive = alive.filter((p) => s.allSecrets[p.uid]?.faction === 'LOYAL').length;

    if (hiddenAlive === 0) {
      pub.winner = 'LOYAL';
      pub.winReason = 'All Hidden operatives were eliminated!';
      return true;
    }
    if (hiddenAlive >= loyalAlive) {
      pub.winner = 'HIDDEN';
      pub.winReason = 'Hidden operatives achieved numerical parity.';
      return true;
    }
    if (isFinale && hiddenAlive > 0) {
      pub.winner = 'HIDDEN';
      pub.winReason = 'At least one Hidden operative survived the Final Tribunal.';
      return true;
    }
    return false;
  }

  private enterDebrief(): void {
    this.applyDawnResults();
    const s = this.store!;
    s.bundle.public.phase = 'DEBRIEF';
    const trueRoles: DebriefData['trueRoles'] = {};
    Object.values(s.bundle.public.players).forEach((p) => {
      const sec = s.allSecrets[p.uid];
      p.revealedFaction = sec?.faction ?? 'LOYAL';
      trueRoles[p.uid] = {
        faction: sec?.faction ?? 'LOYAL',
        roleId: sec?.roleId ?? 'soldier',
        displayName: p.displayName,
      };
    });

    // Same awards and reveal as live games, so the demo shows what players will see
    const demoGame = {
      config: s.bundle.config,
      public: s.bundle.public,
      secrets: s.allSecrets,
      submissions: {},
      serverMeta: {},
    };
    const awards: GameAward[] = buildAwards(demoGame, s.bundle.public.winner ?? 'LOYAL');
    const hiddenReveal = buildHiddenReveal(demoGame);

    s.bundle.debrief = {
      timeline: s.timeline,
      awards,
      trueRoles,
      hiddenReveal,
    };

    const winner = s.bundle.public.winner;
    recordCompletedGame({
      gameId: s.bundle.public.gameId,
      title: s.bundle.public.title,
      theme: s.bundle.config.theme,
      endedAt: Date.now(),
      days: s.bundle.public.day,
      playerCount: Object.keys(s.bundle.public.players).length,
      winner,
      winReason: s.bundle.public.winReason,
      participants: Object.values(s.bundle.public.players).map((p) => {
        const faction = s.allSecrets[p.uid]?.faction ?? 'LOYAL';
        return {
          displayName: p.displayName,
          faction,
          won: Boolean(winner && faction === winner),
        };
      }),
    });

    this.save();
  }

  // Player actions
  public submitMission(
    choice: string,
    sabotage: boolean,
    grab = false,
    extra?: { targetUid?: string | null; spoilIfElected?: boolean; spoofDisplay?: string }
  ): void {
    if (!this.store) return;
    const uid = this.store.bundle.myUid;
    this.store.missionSubmissions[uid] = {
      choice,
      sabotage,
      ...(grab ? { grab: true } : {}),
      ...(extra?.targetUid !== undefined ? { targetUid: extra.targetUid } : {}),
      ...(extra?.spoilIfElected ? { spoilIfElected: true } : {}),
      ...(extra?.spoofDisplay ? { spoofDisplay: extra.spoofDisplay } : {}),
    };
    const ho = this.store.handoff;
    const discard = choice.match(/^DISCARD:([0-2])$/);
    if (ho && ho.courierUid === uid && !ho.passed && discard) {
      ho.passed = ho.hand.filter((_, i) => i !== Number(discard[1]));
      const rec = this.store.allSecrets[ho.receiverUid];
      if (rec?.handoff) rec.handoff.hand = ho.passed;
    }
    this.store.bundle.mySubmissions.missionGrab = grab;
    this.store.bundle.public.players[uid].hasSubmittedPhase = true;
    this.store.bundle.mySubmissions.missionSubmitted = true;
    this.store.bundle.mySubmissions.missionChoice = choice;
    this.store.bundle.mySubmissions.missionSabotage = sabotage;
    this.save();
  }

  public submitVote(targetUid: string | null): void {
    if (!this.store) return;
    const uid = this.store.bundle.myUid;
    const prev = this.store.voteSubmissions[uid];
    const changes = (prev?.changesCount ?? 0) + 1;
    this.store.voteSubmissions[uid] = { targetUid, changesCount: changes };
    this.store.voteAudit[uid].totalChanges = Math.max(this.store.voteAudit[uid].totalChanges, changes);
    this.store.bundle.public.players[uid].hasSubmittedPhase = true;
    this.store.bundle.mySubmissions.voteTargetUid = targetUid;
    this.store.bundle.mySubmissions.voteChangesCount = changes;
    this.save();
  }

  public submitCollectiveVote(targetUid: string | null): void {
    if (!this.store) return;
    this.store.bundle.collectiveBallotTarget = targetUid;
    this.save();
  }

  public submitCounterIntel(mode: 'spoof' | 'delay_spike', targetUid?: string | null): void {
    if (!this.store || this.store.bundle.counterIntelUsed) return;
    if (mode === 'spoof' && targetUid) {
      this.store.spoofedUid = targetUid;
    } else if (mode === 'delay_spike') {
      this.store.delaySabotageActive = true;
    }
    this.store.bundle.counterIntelUsed = true;
    this.store.timeline.push({
      day: this.store.bundle.public.day,
      phase: this.store.bundle.public.phase,
      timestamp: Date.now(),
      text: `Hidden team deployed Counter-Intel (${mode}).`,
      category: 'power',
    });
    this.save();
  }

  public setGameOption(
    key:
      | 'evidenceAids'
      | 'moleTasks'
      | 'prizePot'
      | 'ghostHaunting'
      | 'comebacks'
      | 'nightChoice'
      | 'earlyAutoAdvance'
      | 'compromisedPenalty'
      | 'nightKills'
      | 'slowDanger'
      | 'resultsAtDawn'
      | 'highTide'
      | 'suspicionBoard'
      | 'missionChoices'
      | 'simpleMode'
      | 'temptation'
      | 'handoff'
      | 'threePhaseDay'
      | 'missionStakes'
      | 'smallTeams'
      | 'missionSquad',
    on: boolean
  ): void {
    if (!this.store) return;
    if (key === 'simpleMode') {
      const config = this.store.bundle.config as unknown as Record<string, unknown>;
      for (const [path, value] of Object.entries(simpleModeUpdates(config, on))) {
        const k = path.replace(/^config\//, '');
        if (value === null) delete config[k];
        else config[k] = value;
      }
      this.save();
      return;
    }
    if (key === 'slowDanger') {
      const row = SMALL_DANGER[Object.keys(this.store.bundle.public.players).length];
      if (row) {
        const [d, p] = on ? row.slow : row.classic;
        this.store.bundle.config.scaling.sabotageDelta = d;
        this.store.bundle.config.scaling.passiveNightDanger = p;
        this.store.bundle.config.slowDanger = on;
      }
      this.save();
      return;
    }
    if (key === 'nightKills') {
      const sc = this.store.bundle.config.scaling;
      if (sc.nightMode === 'STANDARD' || sc.nightMode === 'COMPROMISE') sc.nightMode = on ? 'STANDARD' : 'COMPROMISE';
      this.save();
      return;
    }
    // The catch-up switch now means the Tide
    if (key === 'comebacks') this.store.bundle.config.tide = on;
    this.store.bundle.config[key] = on;
    this.save();
  }

  public toggleBusyToday(): void {
    if (!this.store) return;
    const uid = this.store.bundle.myUid;
    const p = this.store.bundle.public.players[uid];
    if (!p) return;
    const maxUses = this.store.bundle.config.maxBusyUses ?? 2;
    const used = p.busyUsesCount ?? 0;
    if (!p.busyToday) {
      if (used >= maxUses) return;
      p.busyToday = true;
      p.busyUsesCount = used + 1;
    } else {
      p.busyToday = false;
      p.busyUsesCount = Math.max(0, used - 1);
    }
    this.save();
  }

  public submitGhostPrediction(targetUid: string): void {
    if (!this.store) return;
    const uid = this.store.bundle.myUid;
    const p = this.store.bundle.public.players[uid];
    if (p && p.status === 'ELIMINATED') {
      p.ghostPredictionUid = targetUid;
      this.save();
    }
  }

  public submitNightAction(payload: {
    targetUid: string | null;
    secondTargetUid?: string | null;
    inspectorMode?: 'squad' | 'ballot';
    useFlip?: boolean;
    suspectPick?: string | null;
    auctionAmount?: number;
    auctionPerk?: 'alibi' | 'extra_ballot' | 'leaked_tally' | null;
  }): void {
    if (!this.store) return;
    const uid = this.store.bundle.myUid;
    this.store.nightSubmissions[uid] = {
      targetUid: payload.targetUid,
      secondTargetUid: payload.secondTargetUid,
      inspectorMode: payload.inspectorMode,
      useFlip: payload.useFlip,
      suspectPick: payload.suspectPick,
    };
    if (payload.auctionAmount && payload.auctionPerk) {
      this.store.auctionSubmissions[uid] = {
        amount: payload.auctionAmount,
        perk: payload.auctionPerk,
      };
      this.store.bundle.mySubmissions.auctionBidAmount = payload.auctionAmount;
      this.store.bundle.mySubmissions.auctionPerk = payload.auctionPerk;
    } else {
      // A changed check-in without a bid takes the old bid back
      delete this.store.auctionSubmissions[uid];
      this.store.bundle.mySubmissions.auctionBidAmount = 0;
      this.store.bundle.mySubmissions.auctionPerk = null;
    }
    this.store.bundle.public.players[uid].hasSubmittedPhase = true;
    this.store.bundle.mySubmissions.nightSubmitted = true;
    this.store.bundle.mySubmissions.night = { ...payload, targetUid: payload.targetUid ?? null };
    this.save();
  }

  public submitGossip(text: string): void {
    if (!this.store) return;
    const uid = this.store.bundle.myUid;
    this.store.gossipSubmissions[uid] = text.slice(0, 100);
    this.store.bundle.mySubmissions.gossipSubmitted = true;
    this.store.bundle.mySubmissions.gossipText = text.slice(0, 100);
    this.save();
  }

  public sendChat(channel: 'covert' | 'eliminated', text: string): void {
    if (!this.store || !text.trim()) return;
    const uid = this.store.bundle.myUid;
    const p = this.store.bundle.public.players[uid];
    const msg: ChatMessage = {
      id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      uid,
      senderName: p?.displayName ?? 'Player',
      text: text.trim().slice(0, 280),
      timestamp: Date.now(),
    };
    if (channel === 'covert') {
      this.store.bundle.covertMessages = [...this.store.bundle.covertMessages, msg];
    } else {
      this.store.bundle.eliminatedMessages = [...this.store.bundle.eliminatedMessages, msg];
    }
    this.save();
  }

  public togglePause(): void {
    if (!this.store) return;
    this.store.bundle.public.paused = !this.store.bundle.public.paused;
    this.save();
  }

  public rewindPhase(): void {
    if (!this.store) return;
    const pub = this.store.bundle.public;
    if (pub.phase === 'EVENING') {
      pub.phase = 'MIDDAY';
      this.store.bundle.mySubmissions.voteTargetUid = null;
    } else if (pub.phase === 'MIDDAY') {
      pub.phase = 'MORNING';
      this.store.bundle.mySubmissions.missionSubmitted = false;
    } else if (pub.phase === 'MORNING') {
      if (pub.day <= 1) {
        pub.phase = 'DAY_0';
        pub.day = 0;
      } else {
        pub.phase = 'NIGHT';
        pub.day = pub.day - 1;
      }
    } else if (pub.phase === 'REVEAL' || pub.phase === 'NIGHT') {
      pub.phase = 'EVENING';
      this.store.bundle.mySubmissions.voteTargetUid = null;
    }
    Object.values(pub.players).forEach((p) => {
      p.hasSubmittedPhase = false;
    });
    this.save();
  }

  public assignSquads(squads: SquadAssignment[]): void {
    if (!this.store) return;
    this.store.bundle.public.currentSquads = squads;
    this.save();
  }

  public submitDyingDeclaration(text: string): void {
    if (!this.store) return;
    const uid = this.store.bundle.myUid;
    const p = this.store.bundle.public.players[uid];
    if (p) {
      p.dyingDeclaration = text.trim().slice(0, 140);
      this.save();
    }
  }

  public joinOpenGame(displayName: string): { ok: boolean; error?: string; uid?: string } {
    if (!this.store) return { ok: false, error: 'Game not ready' };
    const pub = this.store.bundle.public;
    const clean = displayName.trim().slice(0, 24);
    if (!clean) return { ok: false, error: 'Please enter your name' };
    if (pub.phase !== 'LOBBY') return { ok: false, error: 'Signups are closed — game already started' };
    if (pub.joinClosesAt && Date.now() >= pub.joinClosesAt) {
      return { ok: false, error: 'The signup deadline has passed' };
    }
    const existingCount = Object.keys(pub.players).length;
    if (existingCount >= 30) return { ok: false, error: 'Lobby is full (max 30 players)' };

    const uid = `demo_p_${existingCount + 1}_${Math.random().toString(36).slice(2, 5)}`;
    pub.players[uid] = {
      uid,
      displayName: clean,
      avatarUrl: generatePresetAvatar(clean, this.store.bundle.config.theme),
      status: 'ACTIVE',
      eliminatedDay: null,
      revealedFaction: null,
      hasSubmittedPhase: false,
      busyToday: false,
      dirtyCash: getStartingCashForPlayer(
        clean,
        this.store.bundle.config.winRateHandicapsEnabled
      ),
      afkMisses: 0,
      day0Completed: false,
    };
    this.store.bundle.invites.push({
      token: `tok_${Math.random().toString(36).slice(2, 8)}`,
      seatName: clean,
      claimedByUid: uid,
      isOrganiser: false,
    });
    const nextCount = Object.keys(pub.players).length;
    this.store.bundle.config.scaling = computeScalingProfile(Math.max(4, nextCount));
    pub.flipUnlocked = nextCount === 6;
    this.save();
    return { ok: true, uid };
  }

  public removeLobbyPlayer(uid: string): void {
    if (!this.store || this.store.bundle.public.phase !== 'LOBBY') return;
    const pub = this.store.bundle.public;
    if (uid === 'demo_p_1' || uid === this.store.bundle.myUid) return;
    if (!pub.players[uid]) return;

    delete pub.players[uid];
    delete this.store.day0Profiles[uid];
    this.store.bundle.invites = this.store.bundle.invites.filter(
      (i) => i.claimedByUid !== uid
    );
    const nextCount = Object.keys(pub.players).length;
    this.store.bundle.config.scaling = computeScalingProfile(Math.max(4, nextCount));
    pub.flipUnlocked = nextCount === 6;
    this.save();
  }

  public clearDemoBots(): void {
    if (!this.store || this.store.bundle.public.phase !== 'LOBBY') return;
    const pub = this.store.bundle.public;
    Object.keys(pub.players).forEach((uid) => {
      if (uid !== 'demo_p_1' && uid !== this.store!.bundle.myUid) {
        delete pub.players[uid];
        delete this.store!.day0Profiles[uid];
      }
    });
    this.store.bundle.invites = this.store.bundle.invites.filter(
      (i) => i.isOrganiser || i.claimedByUid === this.store!.bundle.myUid
    );
    const nextCount = Object.keys(pub.players).length;
    this.store.bundle.config.scaling = computeScalingProfile(Math.max(4, nextCount));
    pub.flipUnlocked = false;
    this.save();
  }

  public addDemoBots(targetTotal = 8): void {
    if (!this.store || this.store.bundle.public.phase !== 'LOBBY') return;
    const pub = this.store.bundle.public;
    const existingNames = new Set(
      Object.values(pub.players).map((p) => p.displayName.toLowerCase())
    );
    for (const candidate of DEMO_NAMES) {
      if (Object.keys(pub.players).length >= targetTotal) break;
      if (existingNames.has(candidate.toLowerCase())) continue;
      this.joinOpenGame(candidate);
      existingNames.add(candidate.toLowerCase());
    }
  }

  public updateLobbySettings(opts: {
    theme: ThemeId;
    preset: 'casual' | 'standard' | 'hardcore';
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
    if (!this.store || this.store.bundle.public.phase !== 'LOBBY') return;
    const pub = this.store.bundle.public;
    const cfg = this.store.bundle.config;
    const themeChanged = cfg.theme !== opts.theme;

    cfg.theme = opts.theme;
    cfg.preset = opts.preset;
    cfg.tone = opts.tone;
    cfg.progressiveUnlocks = opts.progressiveUnlocks ?? cfg.progressiveUnlocks;
    cfg.specialistsEnabled = opts.specialistsEnabled ?? cfg.specialistsEnabled;
    cfg.wildcardsEnabled = opts.wildcardsEnabled ?? cfg.wildcardsEnabled;
    cfg.signatureMechanicEnabled = opts.signatureMechanicEnabled ?? cfg.signatureMechanicEnabled;
    cfg.firePitFinale = opts.firePitFinale ?? cfg.firePitFinale;
    cfg.winRateHandicapsEnabled = opts.winRateHandicapsEnabled ?? cfg.winRateHandicapsEnabled;
    cfg.gossipEnabled = opts.gossipEnabled ?? cfg.gossipEnabled;
    cfg.dyingDeclarationsEnabled = opts.dyingDeclarationsEnabled ?? cfg.dyingDeclarationsEnabled;
    cfg.blindEliminations = opts.blindEliminations ?? cfg.blindEliminations;
    if (typeof opts.day0Hours === 'number') {
      cfg.schedule = { ...cfg.schedule, day0Hours: opts.day0Hours };
    }
    cfg.neutralEnabled =
      typeof opts.neutralEnabled === 'boolean'
        ? opts.neutralEnabled
        : opts.preset === 'hardcore' && Object.keys(pub.players).length >= 10;
    if (opts.experience) (cfg as unknown as Record<string, unknown>).experience = opts.experience;
    for (const [k, v] of Object.entries(opts.extras || {})) {
      if (typeof v === 'boolean') (cfg as unknown as Record<string, unknown>)[k] = v;
    }
    if (opts.customPrompts) cfg.customPrompts = opts.customPrompts.slice(0, 5);
    if (themeChanged || !cfg.day0Prompts || cfg.day0Prompts.length === 0) {
      const drawn = pickFreshDay0Prompts(opts.theme, getRecentDay0Prompts(opts.theme), 4);
      recordDay0Prompts(opts.theme, drawn);
      cfg.day0Prompts = drawn;
    }

    pub.title = opts.title.trim() || pub.title;
    if (opts.joinClosesAt) {
      pub.joinClosesAt = opts.joinClosesAt;
      pub.phaseEndsAt = opts.joinClosesAt;
    }
    const hostUid = pub.players[this.store.bundle.myUid] ? this.store.bundle.myUid : 'demo_p_1';
    const host = pub.players[hostUid];
    const cleanOrgName = opts.organiserName?.trim().slice(0, 24);
    const hostRenamed = Boolean(host && cleanOrgName && host.displayName !== cleanOrgName);
    if (host && cleanOrgName) {
      host.displayName = cleanOrgName;
      const hostInv = this.store.bundle.invites.find((i) => i.claimedByUid === hostUid);
      if (hostInv) hostInv.seatName = cleanOrgName;
    }
    Object.values(pub.players).forEach((p) => {
      if (themeChanged || (p.uid === hostUid && hostRenamed)) {
        p.avatarUrl = generatePresetAvatar(p.displayName, opts.theme);
      }
      p.dirtyCash = getStartingCashForPlayer(p.displayName, cfg.winRateHandicapsEnabled);
    });
    this.save();
  }

  public setJoinDeadline(joinClosesAt: number): void {
    if (!this.store) return;
    this.store.bundle.public.joinClosesAt = joinClosesAt;
    if (this.store.bundle.public.phase === 'LOBBY') {
      this.store.bundle.public.phaseEndsAt = joinClosesAt;
    }
    this.save();
  }

  public updateDay0Options(opts: {
    day0Prompts?: string[];
    phaseEndsAt?: number;
    delayToTomorrowMorning?: boolean;
  }): void {
    if (!this.store || this.store.bundle.public.phase !== 'DAY_0') return;
    if (Array.isArray(opts.day0Prompts) && opts.day0Prompts.length > 0) {
      this.store.bundle.config.day0Prompts = opts.day0Prompts.slice(0, 6);
    }
    if (opts.delayToTomorrowMorning) {
      const [hh, mm] = (this.store.bundle.config.schedule?.morning || '07:30')
        .split(':')
        .map(Number);
      const target = new Date();
      target.setDate(target.getDate() + 1);
      target.setHours(Number.isFinite(hh) ? hh : 7, Number.isFinite(mm) ? mm : 30, 0, 0);
      this.store.bundle.public.phaseEndsAt = target.getTime();
    } else if (typeof opts.phaseEndsAt === 'number' && opts.phaseEndsAt > Date.now() + 60_000) {
      this.store.bundle.public.phaseEndsAt = opts.phaseEndsAt;
    }
    this.save();
  }

  public swapTodaysMission(
    bucket: 'SOCIAL' | 'PUZZLE' | 'STRATEGY' = 'SOCIAL',
    allowedMissionBuckets?: Array<'SOCIAL' | 'PUZZLE' | 'STRATEGY'>
  ): void {
    if (!this.store) return;
    const pub = this.store.bundle.public;
    if (pub.phase !== 'MORNING' && pub.phase !== 'MIDDAY') return;
    if (Array.isArray(allowedMissionBuckets) && allowedMissionBuckets.length > 0) {
      this.store.bundle.config.allowedMissionBuckets = allowedMissionBuckets;
    }
    const nextId = pickDilemmaMissionId(Math.max(2, pub.day), pub.recentMissionIds);
    pub.recentMissionIds = [...pub.recentMissionIds, nextId];
    pub.currentSquads = pub.currentSquads.map((sq) => ({ ...sq, missionId: nextId }));
    pub.lastMissionBucket = bucket;
    this.resetMissionEntries();
  }

  public setCoHost(targetUid: string, isCoHost: boolean): void {
    if (!this.store) return;
    const pub = this.store.bundle.public;
    const next = { ...(pub.coHostUids ?? {}) };
    if (isCoHost) {
      next[targetUid] = true;
    } else {
      delete next[targetUid];
    }
    pub.coHostUids = next;
    this.save();
  }

  public resetMissionEntries(): void {
    if (!this.store) return;
    const pub = this.store.bundle.public;
    if (pub.phase !== 'MORNING' && pub.phase !== 'MIDDAY') return;
    this.store.bundle.mySubmissions.missionSubmitted = false;
    if (pub.phase === 'MIDDAY') {
      Object.values(pub.players).forEach((p) => {
        p.hasSubmittedPhase = false;
      });
    }
    this.save();
  }

  public resetToLobby(): void {
    const prev = this.store?.bundle;
    const hostPlayer = prev?.public.players['demo_p_1'] ?? Object.values(prev?.public.players ?? {})[0];
    this.createNewGame({
      theme: prev?.config.theme ?? 'traitors',
      preset: prev?.config.preset ?? 'standard',
      tone: prev?.config.tone ?? 'pg',
      playerCount: 1,
      title: prev?.public.title ?? 'Alibi',
      organiserName: hostPlayer?.displayName ?? 'Host',
      progressiveUnlocks: prev?.config.progressiveUnlocks ?? true,
      specialistsEnabled: prev?.config.specialistsEnabled ?? true,
      wildcardsEnabled: prev?.config.wildcardsEnabled ?? true,
      signatureMechanicEnabled: prev?.config.signatureMechanicEnabled ?? true,
      firePitFinale: prev?.config.firePitFinale ?? true,
      winRateHandicapsEnabled: prev?.config.winRateHandicapsEnabled ?? false,
      gossipEnabled: prev?.config.gossipEnabled ?? true,
      dyingDeclarationsEnabled: prev?.config.dyingDeclarationsEnabled ?? true,
      blindEliminations: prev?.config.blindEliminations ?? false,
    });
  }
}

export const localDemoEngine = new LocalDemoEngine();
