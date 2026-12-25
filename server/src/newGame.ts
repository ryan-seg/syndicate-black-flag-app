// Building a new game's database record and the host options that can be switched in the lobby.
// Shared by the server's createGame endpoint and the offline demo, so both start games the same way.
import { NEW_GAME_SCHEDULE_TIMES } from './game/schedule.ts';
import { computeServerScaling } from './scaling.ts';
import { clampReadyCheckMinutes, normalizeReadyCheckScope } from './readyCheck.ts';

/** Host options that can be switched on or off before Day 1 (lobby setup card and Host Controls). */
export const LIVE_OPTIONS = new Set([
  'prizePot',
  'nightChoice',
  'earlyAutoAdvance',
  'missionSquad',
  'missionWheel',
]);

/** The extras that can also change mid-game, sent from the lobby's setup card as explicit on/off. */
export function setupExtrasUpdates(extras: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (!extras || typeof extras !== 'object') return out;
  for (const key of LIVE_OPTIONS) {
    const v = (extras as Record<string, unknown>)[key];
    if (typeof v === 'boolean') out[`config/${key}`] = v;
  }
  return out;
}

export interface NewGameContext {
  uid: string;
  gameId: string;
  joinCode: string;
  startingCash: number;
}

/** The full `games/{gameId}` record for a new lobby, from the createGame request body. */
export function buildNewGameRecord(input: any, ctx: NewGameContext): { record: any; joinClosesAt: number; invites: Record<string, any> } {
  const { uid, gameId, joinCode } = ctx;
  const {
    title,
    theme,
    preset,
    tone,
    organiserName,
    joinClosesAt,
    seatNames,
    customPrompts,
    day0Prompts,
    progressiveUnlocks,
    specialistsEnabled,
    wildcardsEnabled,
    signatureMechanicEnabled,
    firePitFinale,
    dyingDeclarationsEnabled,
    blindEliminations,
    winRateHandicapsEnabled,
    day0Hours,
    allowedMissionBuckets,
    schedule,
    experience,
    neutralEnabled,
    extras,
    readyCheckMinutes,
    readyCheckScope,
    singleSquadWatchtower,
  } = input;
  const validBuckets = new Set(['SOCIAL', 'PUZZLE', 'STRATEGY']);
  const resolvedAllowedBuckets = Array.isArray(allowedMissionBuckets)
    ? allowedMissionBuckets.filter((b: any) => validBuckets.has(b))
    : ['SOCIAL', 'PUZZLE', 'STRATEGY'];
  const finalAllowedBuckets =
    resolvedAllowedBuckets.length > 0 ? resolvedAllowedBuckets : ['SOCIAL', 'PUZZLE', 'STRATEGY'];
  const resolvedDay0Hours = Math.max(1, Math.min(48, Number(day0Hours ?? schedule?.day0Hours ?? 24) || 24));
  const cleanHm = (val: any, fb: string) =>
    typeof val === 'string' && /^\d{1,2}:\d{2}$/.test(val.trim()) ? val.trim() : fb;
  const resolvedSchedule = {
    morning: cleanHm(schedule?.morning, NEW_GAME_SCHEDULE_TIMES.morning),
    midday: cleanHm(schedule?.midday, NEW_GAME_SCHEDULE_TIMES.midday),
    evening: cleanHm(schedule?.evening, NEW_GAME_SCHEDULE_TIMES.evening),
    night: cleanHm(schedule?.night, NEW_GAME_SCHEDULE_TIMES.night),
    day0Hours: resolvedDay0Hours,
    ...(typeof schedule?.timezone === 'string' && schedule.timezone
      ? { timezone: schedule.timezone.slice(0, 64) }
      : {}),
    ...(typeof schedule?.utcOffsetMinutes === 'number' && Number.isFinite(schedule.utcOffsetMinutes)
      ? { utcOffsetMinutes: schedule.utcOffsetMinutes }
      : {}),
  };
  const resolvedTheme = theme === 'pirates' || theme === 'traitors' ? theme : 'mafia';
  const hostName = String(organiserName || seatNames?.[0] || 'Host').trim().slice(0, 24);
  const scaling = computeServerScaling(Math.max(4, seatNames?.length || 4));
  const deadlineMs =
    typeof joinClosesAt === 'number' && joinClosesAt > Date.now()
      ? joinClosesAt
      : Date.now() + 24 * 3600_000;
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

  const record = {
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
      gossipEnabled: false,
      dyingDeclarationsEnabled: dyingDeclarationsEnabled ?? preset !== 'casual',
      winRateHandicapsEnabled: Boolean(winRateHandicapsEnabled),
      neutralEnabled: typeof neutralEnabled === 'boolean' ? neutralEnabled : preset === 'hardcore',
      ...(experience === 'new' || experience === 'settling' || experience === 'some' || experience === 'veteran'
        ? { experience }
        : {}),
      ...Object.fromEntries(
        Object.entries(setupExtrasUpdates(extras)).map(([k, v]) => [k.replace('config/', ''), v])
      ),
      tieBreakerMode: 'hung_or_captain',
      earlyAutoAdvance: extras?.earlyAutoAdvance !== false,
      threePhaseDay: true,
      ...(typeof singleSquadWatchtower === 'boolean' ? { singleSquadWatchtower } : {}),
      missionStakes: extras?.missionStakes !== false,
      missionSquad: extras?.missionSquad !== false,
      readyCheckMinutes: clampReadyCheckMinutes(readyCheckMinutes),
      readyCheckScope: normalizeReadyCheckScope(readyCheckScope),
      allowedMissionBuckets: finalAllowedBuckets,
      customPrompts: Array.isArray(customPrompts) ? customPrompts.slice(0, 5) : [],
      day0Prompts: Array.isArray(day0Prompts) ? day0Prompts.slice(0, 6) : [],
      schedule: resolvedSchedule,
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
      phaseEndsAt: deadlineMs,
      joinCode,
      joinClosesAt: deadlineMs,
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
      hostUid: uid,
      players: {
        [uid]: {
          uid,
          displayName: hostName,
          avatarUrl: '',
          status: 'ACTIVE',
          eliminatedDay: null,
          revealedFaction: null,
          hasSubmittedPhase: false,
          busyToday: false,
          dirtyCash: ctx.startingCash,
          afkMisses: 0,
          day0Completed: false,
        },
      },
      history: { days: {} },
    },
    organisers: { [uid]: true },
    invites,
  };
  return { record, joinClosesAt: deadlineMs, invites };
}
