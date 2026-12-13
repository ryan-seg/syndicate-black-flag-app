// Shared game fixture for the server-engine tests: 8 players, u1/u2 Hidden, everyone else a
// plain Loyal, casual preset (no specialists/wildcards/auctions) unless a test overrides it.
export const GAME_ID = 'game_test_0001';
export const UIDS = ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8'];
export const HIDDEN = new Set(['u1', 'u2']);

export type Status = 'ACTIVE' | 'COMPROMISED' | 'ELIMINATED' | 'AFK_REMOVED';

export function makeGame(opts: {
  phase: string;
  day: number;
  statuses?: Partial<Record<string, Status>>;
  submissions?: Record<string, any>;
  extra?: (game: any) => void;
  /** How many of u1..u8 are in the game (default 8). u1 and u2 are Hidden when present. */
  playerCount?: number;
  /** Rules version stored on the game; null = a game dealt before versions existed. */
  rulesVersion?: number | null;
}): any {
  const players: Record<string, any> = {};
  const secrets: Record<string, any> = {};
  UIDS.slice(0, opts.playerCount ?? UIDS.length).forEach((uid, i) => {
    players[uid] = {
      uid,
      displayName: `Player ${i + 1}`,
      status: opts.statuses?.[uid] ?? 'ACTIVE',
      dirtyCash: 100,
      hasSubmittedPhase: false,
    };
    secrets[uid] = {
      faction: HIDDEN.has(uid) ? 'HIDDEN' : 'LOYAL',
      roleId: HIDDEN.has(uid) ? 'undercover' : 'soldier',
      powerUsed: false,
      powerResults: [],
      isRecruited: false,
    };
  });
  const game: any = {
    config: {
      theme: 'mafia',
      // casual: no specialists / wildcards / auctions, so outcomes are deterministic
      preset: 'casual',
      scaling: {
        hiddenCount: 2,
        targetDays: 5,
        dailySquads: 1,
        sabotageDelta: 20,
        sabotageCapPerDay: 2,
        day1Mercy: false,
        nightMode: 'STANDARD',
        passiveNightDanger: 5,
        eliminatedCollectiveVoteWeight: 1,
      },
      schedule: { timezone: 'UTC' },
      ...(opts.rulesVersion === null ? {} : { rulesVersion: opts.rulesVersion ?? 2 }),
    },
    public: {
      gameId: GAME_ID,
      phase: opts.phase,
      day: opts.day,
      phaseEndsAt: Date.now() - 1000,
      dangerMeter: 20,
      players,
      currentSquads: [],
      history: { days: { [String(opts.day)]: { day: opts.day } } },
    },
    secrets,
    serverMeta: {},
    submissions: opts.submissions ?? {},
  };
  opts.extra?.(game);
  return game;
}

