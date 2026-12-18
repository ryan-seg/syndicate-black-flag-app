// Extra mechanics: ghost hauntings, catch-up help for the side that's behind, and the nightly
// kill-or-recruit choice. Pure helpers; the engine and endpoints wire them in.

type Any = Record<string, any>;

/** Rules version these options first appeared in. Older (live) games keep them off by default. */
export const EXTRAS_RULES_VERSION = 3;

/**
 * Host option that is on by default only for games dealt under rules v3 or later, so a game
 * already running keeps its balance unless the host switches it on.
 */
export function newGameOptionOn(config: Any, key: string): boolean {
  if (typeof config?.[key] === 'boolean') return config[key];
  const v = Number(config?.rulesVersion);
  return Number.isFinite(v) && v >= EXTRAS_RULES_VERSION;
}

// ---- Ghost hauntings ----

export const SMALL_COMEBACK_MAX = 6;
export const SMALL_SECOND_WIND_FACTOR = 3;
export const LONE_LAST_STAND_DANGER = 30;

// ---- Kill or recruit ----

/** Recruits allowed in a game: 1, or 2 in games of 13+ players. */
export function recruitCap(totalPlayers: number): number {
  return totalPlayers >= 13 ? 2 : 1;
}

/** Recruiting closes once the danger meter is this high: the Hidden aren't behind any more. */
export const RECRUIT_MAX_DANGER = 60;

/**
 * Recruiting opens once the Hidden have lost someone and are behind (it's their comeback move),
 * from night 2, while the game's recruit allowance lasts.
 */
export function recruitOpen(opts: {
  danger: number;
  day: number;
  totalPlayers: number;
  hiddenTotal: number;
  hiddenAlive: number;
  recruitsUsed: number;
}): boolean {
  return (
    opts.day >= 2 &&
    opts.danger < RECRUIT_MAX_DANGER &&
    opts.totalPlayers >= 6 &&
    opts.hiddenAlive < opts.hiddenTotal &&
    opts.hiddenAlive > 0 &&
    opts.recruitsUsed < recruitCap(opts.totalPlayers)
  );
}

/**
 * The most-voted player still in the game is under the spotlight and can't be recruited that
 * night (no clear leader, nobody is).
 */
export function spotlightUid(ballots: Any[] | null | undefined, inPlay: (uid: string) => boolean): string | null {
  const totals: Record<string, number> = {};
  for (const b of ballots || []) {
    if (!b?.targetUid || b?.nullified || !inPlay(b.targetUid)) continue;
    totals[b.targetUid] = (totals[b.targetUid] || 0) + Number(b.weight || 1);
  }
  const ranked = Object.entries(totals).sort((a, b) => b[1] - a[1]);
  if (!ranked.length || (ranked[1] && ranked[1][1] === ranked[0][1])) return null;
  return ranked[0][0];
}

/** A discussion aid is on unless the host switched it off (works for games already running). */
export function discussionAidOn(config: any, key: 'suspicionBoard' | 'missionChoices'): boolean {
  return config?.[key] !== false;
}

export interface SuspicionEntry {
  uid: string;
  name: string;
  count: number;
}

/**
 * The suspicion board: an anonymous count of last night's private "who do you suspect most" picks.
 * Everyone makes this pick (the Hidden too), so counts say nothing about who is on which side.
 * Only picks of players still in the game count. Top three, most-suspected first.
 */
export function tallySuspicion(
  nightSubs: Record<string, any>,
  players: Record<string, any>,
  stillIn: (uid: string) => boolean
): SuspicionEntry[] {
  const counts: Record<string, number> = {};
  for (const [uid, sub] of Object.entries(nightSubs || {})) {
    const pick = sub?.suspectPick;
    if (!players?.[uid] || typeof pick !== 'string' || pick === uid) continue;
    if (!players[pick] || !stillIn(pick)) continue;
    counts[pick] = (counts[pick] || 0) + 1;
  }
  return Object.entries(counts)
    .map(([uid, count]) => ({ uid, name: String(players[uid]?.displayName || 'Someone'), count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 3);
}
