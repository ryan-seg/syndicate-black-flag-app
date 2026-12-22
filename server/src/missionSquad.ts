// "Mission squad of 3" for small games. 4–5 players: one squad of 3, the rest watch as
// Observers. 6 players: two squads of 3. 7 players: two squads of 3 and one Observer. At 6–7 the
// host can pick one squad plus Observers (Watchtower) instead. A
// sabotage then narrows the suspects to 3 and clears everyone else, without exposing anyone.
// Observers make a Watchtower call (clean or sabotaged?), can play along with the prompt, and
// everyone drafts one player they want tested on tomorrow's mission.

export const SQUAD_SIZE = 3;
/** Paid to an Observer whose Watchtower call was right (games before rules v9, or with an auction) */
export const WATCH_GOLD = 50;
/** Rules v9: chance that one of the day's right callers wins an Extra Ballot. */
export const WATCH_BALLOT_CHANCE = 0.5;

export function missionSquadOn(config: any): boolean {
  return config?.missionSquad === true;
}

/**
 * How many squads of 3 to run for this many players; null outside 4–7.
 * `singleSquad` is the 6–7 player Watchtower format: one squad, everyone else observes.
 */
export function missionSquadPlan(
  players: number,
  singleSquad = false
): { squads: number; observers: number } | null {
  if (singleSquad && players >= 4 && players <= 7) return { squads: 1, observers: players - SQUAD_SIZE };
  if (players >= 4 && players <= 5) return { squads: 1, observers: players - SQUAD_SIZE };
  if (players >= 6 && players <= 7) return { squads: 2, observers: players - 2 * SQUAD_SIZE };
  return null;
}

/**
 * Choose who goes on today's missions. Players drafted yesterday go first (most drafts first),
 * but at least one place is always left to chance so the draft can't fully decide the squad.
 */
export function pickOnMission(
  activeUids: string[],
  drafts: Record<string, string | null | undefined>,
  places: number,
  rand: () => number = Math.random
): { onMission: string[]; observers: string[] } {
  const active = new Set(activeUids);
  const counts: Record<string, number> = {};
  for (const [voter, target] of Object.entries(drafts || {})) {
    if (!active.has(voter) || !target || !active.has(target) || target === voter) continue;
    counts[target] = (counts[target] || 0) + 1;
  }
  const tiebreak: Record<string, number> = {};
  activeUids.forEach((u) => (tiebreak[u] = rand()));
  const drafted = Object.keys(counts).sort((a, b) => counts[b] - counts[a] || tiebreak[a] - tiebreak[b]);
  const guaranteed = drafted.slice(0, Math.max(0, Math.min(places - 1, drafted.length)));
  const rest = activeUids.filter((u) => !guaranteed.includes(u)).sort((a, b) => tiebreak[a] - tiebreak[b]);
  const onMission = [...guaranteed, ...rest.slice(0, places - guaranteed.length)];
  return { onMission, observers: activeUids.filter((u) => !onMission.includes(u)) };
}

/** An Observer's call from their submission ('WATCH:CLEAN' / 'WATCH:DIRTY'), or null. */
export function parseWatchCall(choice: unknown): 'CLEAN' | 'DIRTY' | null {
  if (choice === 'WATCH:CLEAN') return 'CLEAN';
  if (choice === 'WATCH:DIRTY') return 'DIRTY';
  return null;
}
