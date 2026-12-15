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
