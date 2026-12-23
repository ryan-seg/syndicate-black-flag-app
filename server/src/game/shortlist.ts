// Rules v8: Pure Shortlist, Bullet Economy, and Danger Reload helpers (no Firebase dependency).
import { rulesVersionOf, shuffle } from './core.ts';

export const V8_RELOAD_RESET_TO = 40;
export const V8_RULES_VERSION = 8;

/** True when a game uses Rules v8+ mechanics (Shortlist, Bullets, Danger Reload, Day 1 majority). */
export function isV8Rules(config: any): boolean {
  return rulesVersionOf(config) >= V8_RULES_VERSION;
}

/** Public Shortlist size: 2 when <= 5 living players remain, otherwise 3. */
export function shortlistSizeFor(livingCount: number): number {
  return livingCount <= 5 ? 2 : 3;
}

export interface DangerReloadResult {
  danger: number;
  reloads: number;
  piercingEarned: number;
  finalDayTraitorEdge: boolean;
}

/**
 * Adds Danger under Rules v8's Reload & Reset loop:
 * - Each time Danger hits 100%, reset to 40%.
 * - If nights remain (!isFinalDay), Traitors gain +1 Shield-Piercing Bullet.
 * - If Danger hits 100% on the Final Day (no nights remain), Traitors gain the Final Vote / tiebreak edge.
 */
export function applyDangerReload(
  currentDanger: number,
  delta: number,
  isFinalDay: boolean,
  resetTo = V8_RELOAD_RESET_TO
): DangerReloadResult {
  let danger = Math.max(0, Number(currentDanger || 0)) + Math.max(0, Number(delta || 0));
  let reloads = 0;
  let piercingEarned = 0;
  let finalDayTraitorEdge = false;
  while (danger >= 100) {
    reloads++;
    danger = resetTo;
    if (isFinalDay) finalDayTraitorEdge = true;
    else piercingEarned++;
  }
  return { danger, reloads, piercingEarned, finalDayTraitorEdge };
}

/**
 * How many Bullets Traitors may fire tonight under Rules v8:
 * - Night 1: always 0 (nominate opening Shortlist only).
 * - Nights 2+: 1 per night, or up to maxBulletsPerNight starting at doubleBulletFromNight (N4+ at 19–30p).
 */
export function maxShotsTonightFor(
  day: number,
  scaling: { maxBulletsPerNight?: number; doubleBulletFromNight?: number } | undefined
): number {
  if (day <= 1) return 0;
  const maxN = Number(scaling?.maxBulletsPerNight ?? 1);
  const dblFrom = Number(scaling?.doubleBulletFromNight ?? 4);
  if (maxN >= 2 && day >= dblFrom) return maxN;
  return 1;
}

export interface ShortlistRefreshInput {
  livingUids: string[];
  hiddenUids: string[];
  submittedLists: Array<string[] | undefined>;
  desiredSize?: number;
}

/**
 * Resolves the next public Shortlist of living players (2 when <=5 remain, else 3).
 * Allows at most 1 living Traitor to be nominated as cover. Fills missing slots cleanly
 * from remaining living non-Hidden players (falling back to Hidden only if needed).
 */
export function resolveShortlistRefresh(input: ShortlistRefreshInput): string[] {
  const livingSet = new Set(input.livingUids);
  const hiddenSet = new Set(input.hiddenUids);
  const targetSize = Math.min(
    input.livingUids.length,
    Math.max(1, input.desiredSize ?? shortlistSizeFor(input.livingUids.length))
  );

  // Tally proposed names across acting Traitors
  const votes: Record<string, number> = {};
  for (const list of input.submittedLists) {
    if (!Array.isArray(list)) continue;
    const unique = new Set(list.filter((u) => typeof u === 'string' && livingSet.has(u)));
    for (const uid of unique) {
      votes[uid] = (votes[uid] || 0) + 1;
    }
  }

  const ranked = shuffle(Object.entries(votes)).sort((a, b) => b[1] - a[1]);
  const picked: string[] = [];
  let hiddenIncluded = 0;

  for (const [uid] of ranked) {
    if (picked.length >= targetSize) break;
    if (hiddenSet.has(uid)) {
      if (hiddenIncluded >= 1) continue; // At most 1 Traitor as cover
      hiddenIncluded++;
    }
    picked.push(uid);
  }

  // Fill any missing slots randomly from unpicked living Allies first
  const pickedSet = new Set(picked);
  const fallbackLoyals = shuffle(
    input.livingUids.filter((u) => !pickedSet.has(u) && !hiddenSet.has(u))
  );
  for (const u of fallbackLoyals) {
    if (picked.length >= targetSize) break;
    picked.push(u);
    pickedSet.add(u);
  }
  const fallbackHidden = shuffle(
    input.livingUids.filter((u) => !pickedSet.has(u) && hiddenSet.has(u))
  );
  for (const u of fallbackHidden) {
    if (picked.length >= targetSize) break;
    if (hiddenIncluded >= 1 && picked.length < input.livingUids.length) continue;
    picked.push(u);
    pickedSet.add(u);
    hiddenIncluded++;
  }

  return picked;
}

export interface BulletShotOutcome {
  targetUid: string;
  ammoKind: 'piercing' | 'standard';
  result: 'eliminated' | 'blocked' | 'silenced';
}

export interface ResolveBulletShotsInput {
  day: number;
  bullets: number;
  piercingBullets: number;
  maxShots: number;
  shortlistUids: string[];
  livingUids: string[];
  hiddenUids: string[];
  /** Each acting Traitor's shot vote (undefined / null = hold fire) */
  shotVotes: Array<{ targetUid?: string | null; secondTargetUid?: string | null; fireBullet?: boolean }>;
  isShielded: (uid: string) => boolean;
  /**
   * Rules v10, 4-11 players: a normal Bullet silences on the first hit and eliminates on the
   * second. Traitors may silence one of their own as a bluff (a first hit, with a normal Bullet),
   * so being silenced never proves anyone innocent.
   */
  silencing?: boolean;
  wasHit?: (uid: string) => boolean;
}

export interface ResolveBulletShotsResult {
  bulletsLeft: number;
  piercingLeft: number;
  outcomes: BulletShotOutcome[];
}

/**
 * Resolves Traitor Bullet shots against the public Shortlist:
 * - Night 1 (maxShots === 0): never fires.
 * - Requires a majority of acting Traitors to fire (fireBullet !== false with a Shortlisted target).
 * - Only living non-Hidden players currently on the Shortlist may be shot.
 * - Spends Shield-Piercing Bullets first (bypasses Night Shield).
 * - Standard Bullets are blocked by Night Shield, consuming the Bullet either way.
 */
export function resolveBulletShots(input: ResolveBulletShotsInput): ResolveBulletShotsResult {
  let bulletsLeft = Math.max(0, Number(input.bullets || 0));
  let piercingLeft = Math.max(0, Number(input.piercingBullets || 0));
  const outcomes: BulletShotOutcome[] = [];

  if (input.day <= 1 || input.maxShots <= 0 || bulletsLeft + piercingLeft <= 0) {
    return { bulletsLeft, piercingLeft, outcomes };
  }

  const livingSet = new Set(input.livingUids);
  const hiddenSet = new Set(input.hiddenUids);
  const shortlistSet = new Set(input.shortlistUids);

  const tally: Record<string, number> = {};
  let fireVotes = 0;
  let holdVotes = 0;

  for (const sub of input.shotVotes) {
    if (sub?.fireBullet === false) {
      holdVotes++;
      continue;
    }
    const candidates = [sub?.targetUid, input.maxShots >= 2 ? sub?.secondTargetUid : null];
    let castAny = false;
    for (const c of candidates) {
      const allowed =
        typeof c === 'string' &&
        (!hiddenSet.has(c) || Boolean(input.silencing && bulletsLeft > 0 && !input.wasHit?.(c)));
      if (allowed && livingSet.has(c!) && shortlistSet.has(c!)) {
        tally[c!] = (tally[c!] || 0) + 1;
        castAny = true;
      }
    }
    if (castAny) fireVotes++;
  }

  if (fireVotes === 0 || holdVotes > fireVotes) {
    return { bulletsLeft, piercingLeft, outcomes };
  }

  const targets = shuffle(Object.entries(tally))
    .sort((a, b) => b[1] - a[1])
    .map(([uid]) => uid)
    .slice(0, input.maxShots);

  for (const targetUid of targets) {
    const bluff = hiddenSet.has(targetUid);
    if (piercingLeft > 0 && !bluff) {
      piercingLeft--;
      outcomes.push({ targetUid, ammoKind: 'piercing', result: 'eliminated' });
    } else if (bulletsLeft > 0) {
      bulletsLeft--;
      const blocked = input.isShielded(targetUid);
      outcomes.push({
        targetUid,
        ammoKind: 'standard',
        result: blocked ? 'blocked' : input.silencing && !input.wasHit?.(targetUid) ? 'silenced' : 'eliminated',
      });
    } else if (!bluff) {
      break;
    }
  }

  return { bulletsLeft, piercingLeft, outcomes };
}
