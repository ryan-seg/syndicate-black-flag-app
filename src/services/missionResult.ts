import { DILEMMA_MISSIONS } from '../../server/src/dilemmaMissions.ts';
import { V8_MISSION_META } from '../../server/src/game/socialMissions.ts';
import type { SquadResult } from '../types/game';

const titles = new Map<string, string>(
  [...DILEMMA_MISSIONS, ...V8_MISSION_META].map((m) => [m.id, m.title])
);

/** The mission's name, for the missions where a failure can be honest or sabotage. */
const choiceMissionTitle = (r: Pick<SquadResult, 'missionId'>): string | undefined => titles.get(r.missionId);

/** A failed mission whose cause the game never tells: it must not be called sabotage. */
export const causeUnknown = (r: Pick<SquadResult, 'missionId'>): boolean => titles.has(r.missionId);

/** "Team 1 failed Watch Duty", or "Team 1 and Team 2 failed their missions". */
export function failureHeadline(failed: Array<Pick<SquadResult, 'missionId' | 'name'>>, names: string): string {
  const title = failed.length === 1 ? choiceMissionTitle(failed[0]) : undefined;
  return title ? `${names} failed ${title}` : `${names} failed their missions`;
}
