// Private meetings (rules v11): very limited 1-on-1 WhatsApp chats. One player asks, the other
// says yes, and then everyone sees who met, never what was said. Requests stay private
// (`secrets/{uid}`) until accepted. Nothing here depends on anyone's side.
import { dayOneLean, isV11Rules } from './rulesV11.ts';

export interface Meetings {
  day: number;
  pairs: string[][];
}

type Result = { updates: Record<string, unknown> } | { error: string };

const inPlay = (p: any) => p?.status === 'ACTIVE' || p?.status === 'COMPROMISED';

/**
 * Free daily meeting cap. In games with `scaling.earnedMeetings`, free meetings stay very limited
 * so the main WhatsApp group stays lively (0 at 4–7p, 1 at 8–11p, 2 at 12+p); extra meetings come
 * from earning a Meeting Pass perk on a passed mission.
 */
export function meetingCap(living: number, config?: any): number {
  if (config?.scaling?.earnedMeetings) {
    if (living <= 7) return 0;
    if (living <= 11) return 1;
    return 2;
  }
  if (config?.scaling?.gentleStart && living <= 5) return 1;
  return Math.max(1, Math.min(4, Math.floor((living + 1) / 3)));
}

export function hasMeetingPass(secret: any): boolean {
  return Boolean(secret?.activePerks?.meetingPass);
}

export function pairsToday(pub: any): string[][] {
  const m = pub?.meetings;
  return m && Number(m.day) === Number(pub?.day) ? Object.values<any>(m.pairs || {}).map((p) => Object.values<string>(p)) : [];
}

/** Open from the start of the mission until the vote closes. The same answer for everyone. */
export function meetingsOpen(config: any, pub: any): boolean {
  return isV11Rules(config) && !dayOneLean(config, pub?.day) && ['MORNING', 'MIDDAY', 'EVENING'].includes(String(pub?.phase)) && !pub?.eveningRunoffUids;
}

function blocked(game: any, uid: string, other: unknown, allowPass = false): string | null {
  const pub = game?.public || {};
  if (dayOneLean(game?.config, pub.day)) return 'Private meetings start on Day 2';
  if (!meetingsOpen(game?.config, pub)) return 'Meetings are closed right now';
  if (!inPlay(pub.players?.[uid])) return 'Only players still in the game can meet';
  if (typeof other !== 'string' || other === uid || !inPlay(pub.players?.[other])) return 'Pick another player still in the game';
  const pairs = pairsToday(pub);
  if (pairs.some((p) => p.includes(uid))) return "You've already had your meeting today";
  if (pairs.some((p) => p.includes(other))) return 'They have already had their meeting today';
  const living = Object.values<any>(pub.players || {}).filter(inPlay).length;
  if (pairs.length >= meetingCap(living, game?.config) && !allowPass) {
    return game?.config?.scaling?.earnedMeetings
      ? 'No free meetings left today — earn a Meeting Pass from a passed mission'
      : "All of today's meetings are taken";
  }
  return null;
}

/** Ask someone to meet. A new request replaces your last one. */
export function askToMeet(game: any, uid: string, other: unknown): Result {
  const error = blocked(game, uid, other, hasMeetingPass(game?.secrets?.[uid]));
  if (error) return { error };
  const day = Number(game.public.day);
  const last = game.secrets?.[uid]?.meetingAsked;
  return {
    updates: {
      ...(last?.to && last.to !== other ? { [`secrets/${last.to}/meetingRequests/${uid}`]: null } : {}),
      [`secrets/${uid}/meetingAsked`]: { day, to: other },
      [`secrets/${other}/meetingRequests/${uid}`]: day,
    },
  };
}

/** Answer someone's request. Saying yes makes the pair public (consuming a Meeting Pass if past cap). */
export function answerMeeting(game: any, uid: string, from: unknown, accept: boolean): Result {
  const day = Number(game?.public?.day || 0);
  if (typeof from !== 'string' || Number(game?.secrets?.[uid]?.meetingRequests?.[from]) !== day) {
    return { error: 'That request is no longer open' };
  }
  const clear = { [`secrets/${uid}/meetingRequests/${from}`]: null, [`secrets/${from}/meetingAsked`]: null };
  if (!accept) return { updates: clear };
  const fromHasPass = hasMeetingPass(game?.secrets?.[from]);
  const uidHasPass = hasMeetingPass(game?.secrets?.[uid]);
  const error = blocked(game, uid, from, fromHasPass || uidHasPass);
  if (error) return { error };
  const pairs = [...pairsToday(game.public), [from, uid]];
  const living = Object.values<any>(game.public?.players || {}).filter(inPlay).length;
  const overCap = pairs.length > meetingCap(living, game?.config);
  const passSpend = overCap
    ? fromHasPass
      ? { [`secrets/${from}/activePerks/meetingPass`]: false }
      : { [`secrets/${uid}/activePerks/meetingPass`]: false }
    : {};
  return {
    updates: { ...clear, ...passSpend, 'public/meetings': { day, pairs }, [`public/history/days/${day}/meetings`]: pairs },
  };
}
