// What each squad's mission is about: nominees, spotlight pair and Safehouse hints. Worked out
// when the day starts, and again for the two squads a Mission Lead swap touches.
import {
  generateSafehouseCoverHint,
  generateSafehouseHints,
  generateSafehouseLayout,
} from '../dilemmaMissions.ts';
import { shuffle } from './core.ts';

export interface SquadTargets {
  dilemmaNominees: string[] | null;
  dilemmaSpotlight: [string, string] | null;
  /** Server-only layout for The Safehouse Drop. */
  safehouseLayout: Record<string, any> | null;
  /** Private hints, by player, for The Safehouse Drop. */
  safehouseHints: Record<string, { day: number; text: string; coverText?: string }>;
}

export function buildSquadTargets(
  missionId: string,
  memberUids: string[],
  livingUids: string[],
  factions: Record<string, 'LOYAL' | 'HIDDEN' | 'NEUTRAL'>,
  day: number
): SquadTargets {
  const out: SquadTargets = {
    dilemmaNominees: null,
    dilemmaSpotlight: null,
    safehouseLayout: null,
    safehouseHints: {},
  };
  const outsiders = shuffle(livingUids.filter((u) => !memberUids.includes(u)));
  const nomineePool = outsiders.length >= 4 ? outsiders : [...outsiders, ...shuffle(memberUids)];
  if (missionId === 'alibi_lineup') {
    out.dilemmaNominees = nomineePool.slice(0, Math.min(4, livingUids.length));
  } else if (missionId === 'pecking_order') {
    const pool3 = outsiders.length >= 3 ? outsiders : nomineePool;
    out.dilemmaNominees = pool3.slice(0, Math.min(3, livingUids.length));
  } else if (missionId === 'blackmail_file') {
    const pool = outsiders.length >= 2 ? outsiders : nomineePool;
    if (pool.length >= 2) out.dilemmaSpotlight = [pool[0], pool[1]];
  } else if (missionId === 'safehouse_drop') {
    const layout = generateSafehouseLayout();
    out.safehouseLayout = layout;
    const coverText = generateSafehouseCoverHint(layout);
    for (const [uid, text] of Object.entries(generateSafehouseHints(memberUids, factions, layout))) {
      out.safehouseHints[uid] = { day, text, ...(factions[uid] === 'HIDDEN' ? { coverText } : {}) };
    }
  }
  return out;
}
