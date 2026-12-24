// The team leader (rules v11): each evening before a team mission, one player is named to choose
// tomorrow's first team in public. Everything here is visible to everyone and ignores sides.
import { computeActiveSquads } from '../scaling.ts';
import { missionSquadPlan, SQUAD_SIZE } from '../missionSquad.ts';
import { shuffle } from './core.ts';
import { isV11Rules } from './rulesV11.ts';
import { dealtGroupDay, isWholeGroupDay } from './socialMissions.ts';
import { nameWheelOn, spinPath, wheelSpin } from './wheel.ts';

export interface TeamLeader {
  /** Null when tomorrow's mission is for the whole group, so there is no team to pick. */
  uid: string | null;
  forDay: number;
  size: number;
  pick?: string[] | null;
}

const inPlay = (p: any) => p?.status === 'ACTIVE' || p?.status === 'COMPROMISED';
const livingOf = (pub: any): string[] =>
  Object.values<any>(pub?.players || {}).filter(inPlay).map((p) => p.uid as string);

/** Team 1's size with this many players left. */
export function leaderTeamSize(config: any, startingPlayers: number, living: number): number {
  const single = Boolean(config?.singleSquadWatchtower) && (startingPlayers === 6 || startingPlayers === 7);
  if (startingPlayers <= 7) return missionSquadPlan(living, single) ? SQUAD_SIZE : living;
  const squads = computeActiveSquads(Number(config?.scaling?.baseSquads ?? 1), living);
  return Math.ceil(living / squads);
}

/** Names tomorrow's leader: someone still in who hasn't led yet, if there is anyone. */
export function nameTeamLeader(config: any, pub: any, leaving: string[] = []): TeamLeader | null {
  return drawTeamLeader(config, pub, leaving).leader;
}

/** Updates that announce tomorrow's leader, with the wheel spin that chose them. */
export function teamLeaderUpdates(config: any, pub: any, now: number, leaving: string[] = []): Record<string, unknown> {
  const { leader, pool } = drawTeamLeader(config, pub, leaving);
  return {
    'public/teamLeader': leader,
    ...(nameWheelOn(config)
      ? { [spinPath(Number(pub?.day || 0), 'leader')]: leader?.uid ? wheelSpin('leader', pool, [leader.uid], now) : null }
      : {}),
  };
}

function drawTeamLeader(config: any, pub: any, leaving: string[]): { leader: TeamLeader | null; pool: string[] } {
  const day = Number(pub?.day || 0);
  if (!isV11Rules(config) || day >= Number(config?.scaling?.targetDays || 5)) return { leader: null, pool: [] };
  const starting = Object.keys(pub?.players || {}).length;
  const living = livingOf(pub).filter((u) => !leaving.includes(u));
  const forDay = day + 1;
  const size = leaderTeamSize(config, starting, living.length);
  // With everyone on the team there is nothing to choose
  if (isWholeGroupDay(forDay, starting, dealtGroupDay(config?.scaling)) || size >= living.length) return { leader: { uid: null, forDay, size: 0 }, pool: [] };
  const past = Object.values<any>(pub?.history?.days || {}).map((d) => d?.leaderUid);
  const fresh = living.filter((u) => !past.includes(u));
  const pool = fresh.length > 0 ? fresh : living;
  return { leader: { uid: shuffle(pool)[0] ?? null, forDay, size, pick: null }, pool };
}

/** Checks the leader's choice. Returns database updates relative to the game, or an error to show. */
export function teamPickUpdates(
  game: any,
  uid: string,
  memberUids: unknown
): { updates: Record<string, unknown> } | { error: string } {
  const pub = game?.public || {};
  const leader = pub.teamLeader as TeamLeader | null | undefined;
  if (!isV11Rules(game?.config) || !leader?.uid) return { error: "There's no team to pick right now" };
  if ((pub.phase !== 'EVENING' && pub.phase !== 'NIGHT') || leader.forDay !== Number(pub.day || 0) + 1) {
    return { error: 'The team can only be picked between the vote opening and the morning' };
  }
  if (leader.uid !== uid) return { error: "Only tomorrow's leader can pick the team" };
  if (!inPlay(pub.players?.[uid])) return { error: 'Only a player still in the game can pick the team' };
  const picks = Array.isArray(memberUids) ? [...new Set(memberUids)] : [];
  if (picks.length !== leader.size) return { error: `Pick exactly ${leader.size} players` };
  if (!picks.every((u) => typeof u === 'string' && inPlay(pub.players?.[u]))) {
    return { error: 'Pick players still in the game' };
  }
  return { updates: { 'public/teamLeader/pick': picks } };
}

/**
 * The order to seat today's players in: the leader's team first, then everyone else at random.
 * Anyone picked who is now out is replaced by chance.
 */
export function seatLeaderTeam(leader: TeamLeader | null | undefined, day: number, activeUids: string[], size: number): {
  team: string[];
  rest: string[];
  /** Team places filled by chance, and everyone who could have had one */
  drawn: string[];
  pool: string[];
} {
  const picked =
    leader?.forDay === day && Array.isArray(leader.pick) ? leader.pick.filter((u) => activeUids.includes(u)) : [];
  const others = shuffle(activeUids.filter((u) => !picked.includes(u)));
  const team = [...picked, ...others].slice(0, size);
  return { team, drawn: team.filter((u) => !picked.includes(u)), pool: others, rest: others.filter((u) => !team.includes(u)).concat(picked.filter((u) => !team.includes(u))) };
}
