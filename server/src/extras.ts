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

export const HAUNT_MAX_CHARS = 60;

export type HauntCheck = { ok: true; text: string } | { ok: false; error: string };

/** One anonymous message per eliminated player per game, shown in the next morning's news. */
export function checkHaunt(phase: string, status: string, alreadyUsed: boolean, raw: unknown): HauntCheck {
  if (phase === 'LOBBY' || phase === 'DAY_0' || phase === 'DEBRIEF')
    return { ok: false, error: 'Hauntings can only be sent during the game.' };
  if (status !== 'ELIMINATED') return { ok: false, error: 'Only players who are out can haunt.' };
  if (alreadyUsed) return { ok: false, error: "You've already used your haunting." };
  const text = String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return { ok: false, error: 'Write a message first.' };
  if (text.length > HAUNT_MAX_CHARS) return { ok: false, error: `Keep it to ${HAUNT_MAX_CHARS} characters.` };
  return { ok: true, text };
}

/** Move waiting hauntings into the new day's news, shuffled so the order says nothing. */
export function publishHaunts(
  pending: Record<string, string> | null | undefined,
  day: number,
  rand: () => number = Math.random
): Record<string, any> {
  const texts = Object.values(pending || {}).filter((t) => typeof t === 'string' && t);
  if (!texts.length) return {};
  for (let i = texts.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [texts[i], texts[j]] = [texts[j], texts[i]];
  }
  return {
    [`public/history/days/${day}/haunts`]: texts,
    'serverMeta/pendingHaunts': null,
  };
}

// ---- Catch-up help ----

export const SECOND_WIND_DANGER = 70;
export const LAST_STAND_MULTIPLIER = 1.5;

/**
 * Decided each morning, at most once per game for each side:
 * - Second Wind (Allies behind): the danger meter has reached 70%. Clean missions cool it twice
 *   as much today.
 * - Last Stand (Hidden behind): at least half the Hidden have been caught and some are left.
 *   Sabotage counts 1.5x today.
 * Both are announced to everyone; neither says who is on which side.
 */
export function comebackForDay(opts: {
  danger: number;
  hiddenTotal: number;
  hiddenAlive: number;
  secondWindUsed: boolean;
  lastStandUsed: boolean;
  /** Day the help would apply to, and the game's size (small games get their own triggers) */
  day?: number;
  totalPlayers?: number;
}): { secondWind: boolean; lastStand: boolean; secondWindFactor?: number; reason?: 'caught' | 'cold' } {
  const caught = opts.hiddenTotal - opts.hiddenAlive;
  const small = Number(opts.totalPlayers || 99) <= SMALL_COMEBACK_MAX;
  const halfCaught = opts.hiddenAlive > 0 && caught > 0 && caught * 2 >= opts.hiddenTotal;
  // A lone Hidden can never have "half caught" and still play, so in small games they get their
  // Last Stand when the danger meter has gone cold instead (announced the same way to everyone).
  const loneCold =
    small &&
    opts.hiddenTotal === 1 &&
    opts.hiddenAlive === 1 &&
    // From Day 3: on Day 2 a lone Hidden could skip Day 1's sabotage just to trigger it
    Number(opts.day || 0) >= 3 &&
    opts.danger <= LONE_LAST_STAND_DANGER;
  const secondWind = !opts.secondWindUsed && opts.danger >= SECOND_WIND_DANGER;
  const lastStand = !opts.lastStandUsed && (halfCaught || loneCold);
  return {
    secondWind,
    lastStand,
    ...(secondWind ? { secondWindFactor: small ? SMALL_SECOND_WIND_FACTOR : 2 } : {}),
    ...(lastStand ? { reason: halfCaught ? 'caught' : 'cold' } : {}),
  };
}

// ---- The Tide (catch-up help from rules v6) ----

/** How many times each side can get the Tide in one game. */
export const TIDE_MAX_PER_SIDE = 2;

export type TideDecision = {
  side: 'LOYAL' | 'HIDDEN';
  level: 1 | 2;
  reason: 'meter' | 'numbers' | 'caught' | 'cold';
  /** Clean missions cool the meter this many times as much (Allies' tide) */
  secondWindFactor?: number;
  /** Tonight the Hidden can't strike or recruit (Allies' tide when they're close to losing on numbers) */
  calmNight?: boolean;
  /** Sabotage counts this many times as much (Hidden tide) */
  sabotageFactor?: number;
  /** Today's mission results are held until dawn (Hidden tide: cover) */
  fog?: boolean;
};

/**
 * Decided each morning from public facts only (the meter, the day, how many are still in, and
 * Hidden players whose side was revealed when they were voted out), so it never says anything
 * about who is who.
 * Allies behind:
 * - the meter is at 60%: clean missions cool it 2x today (3x from 80%);
 * - one more loss would leave the Hidden level on numbers (counting the Hidden not yet caught):
 *   a calm night, the Hidden can't strike or recruit tonight.
 * Hidden behind: half of them have been caught, or from Day 3 the meter has gone cold (30% or
 * less with a single Hidden, 20% otherwise). Fog: today's mission results are held until dawn,
 * and sabotage counts 1.25x (1.5x when both apply).
 * Not on Day 1. If both sides qualify, the one further behind gets it; a tie means no tide.
 * Each side gets it at most twice per game.
 */
export function tideForDay(opts: {
  danger: number;
  day: number;
  hiddenCount: number;
  hiddenCaught: number;
  /** Players still in (active or injured) */
  alive?: number;
  uses?: { LOYAL?: number; HIDDEN?: number } | null;
}): TideDecision | null {
  if (opts.day < 2) return null;
  const d = Number(opts.danger || 0);
  const total = Math.max(1, Number(opts.hiddenCount || 1));
  const caught = Math.max(0, Number(opts.hiddenCaught || 0));
  const uses = opts.uses || {};

  let loyal: TideDecision | null = null;
  if (Number(uses.LOYAL || 0) < TIDE_MAX_PER_SIDE) {
    const atLarge = Math.max(0, total - caught);
    const alive = Number(opts.alive || 0);
    const closeOnNumbers = alive > 0 && atLarge > 0 && alive - atLarge - atLarge <= 1;
    const meterLevel = d >= 80 ? 2 : d >= 60 ? 1 : 0;
    if (closeOnNumbers || meterLevel) {
      const level = (closeOnNumbers ? 2 : meterLevel) as 1 | 2;
      loyal = {
        side: 'LOYAL',
        level,
        reason: closeOnNumbers ? 'numbers' : 'meter',
        ...(meterLevel ? { secondWindFactor: meterLevel + 1 } : {}),
        ...(closeOnNumbers ? { calmNight: true } : {}),
      };
    }
  }

  let hidden: TideDecision | null = null;
  const halfCaught = caught > 0 && caught < total && caught * 2 >= total;
  const cold = opts.day >= 3 && d <= (total === 1 ? 30 : 20);
  const hiddenLevel = halfCaught && cold ? 2 : halfCaught || cold ? 1 : 0;
  if (hiddenLevel && caught < total && Number(uses.HIDDEN || 0) < TIDE_MAX_PER_SIDE) {
    hidden = {
      side: 'HIDDEN',
      level: hiddenLevel as 1 | 2,
      reason: halfCaught ? 'caught' : 'cold',
      fog: true,
      sabotageFactor: hiddenLevel === 2 ? 1.5 : 1.25,
    };
  }

  if (loyal && hidden) {
    if (loyal.level === hidden.level) return null;
    return loyal.level > hidden.level ? loyal : hidden;
  }
  return loyal || hidden;
}

/** Small games (6 or fewer): stronger Second Wind, and a Last Stand for a lone Hidden. */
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
