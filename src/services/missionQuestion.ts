// Resolves the human-readable mission question/prompt for a completed squad mission
// so News & Details, Records, and Case File remind players what the question was
// right above "who picked what".
import { MISSIONS } from '../config/missions.ts';
import type { SquadAssignment, SquadResult } from '../types/game';

/**
 * Returns a concise "Mission Title: question" string for a squad result, or null if unknown.
 * Uses only public mission definitions and public squad clues/answer reveals.
 */
export function missionQuestionText(
  result: Pick<SquadResult, 'missionId' | 'answerReveal'>,
  squad?: Pick<SquadAssignment, 'missionId' | 'triviaClue' | 'twoTruthsClue'>
): string | null {
  const missionId = result.missionId || squad?.missionId;
  const mission = missionId ? MISSIONS.find((m) => m.id === missionId) : undefined;
  const title = mission?.title;

  if (result.answerReveal?.kind === 'quiz' && result.answerReveal.prompt) {
    return title
      ? `${title}: “${result.answerReveal.prompt}”`
      : `“${result.answerReveal.prompt}”`;
  }
  if (squad?.triviaClue?.prompt) {
    return title
      ? `${title}: “${squad.triviaClue.prompt}”`
      : `“${squad.triviaClue.prompt}”`;
  }
  if (result.answerReveal?.kind === 'two_truths') {
    const label = `Spot ${result.answerReveal.playerName}'s lie`;
    return title ? `${title}: ${label}` : label;
  }
  if (squad?.twoTruthsClue?.playerName) {
    const label = `Spot ${squad.twoTruthsClue.playerName}'s lie`;
    return title ? `${title}: ${label}` : label;
  }
  if (!mission) return null;

  if (mission.estimationQuestion?.question) {
    return `${mission.title}: ${mission.estimationQuestion.question}`;
  }
  if (mission.consensusPrompt) {
    return `${mission.title}: ${mission.consensusPrompt}`;
  }
  if (mission.emojiClue) {
    return `${mission.title}: ${mission.emojiClue.emojis} — ${mission.emojiClue.prompt}`;
  }
  if (mission.cipherPuzzle?.clue) {
    return `${mission.title}: ${mission.cipherPuzzle.clue}`;
  }
  if (mission.gameKind === 'handoff') {
    return `${mission.title}: Courier passes 2 of 3 cards; Receiver plays 1.`;
  }
  if (mission.promptLabel) {
    const cleanPrompt = mission.promptLabel.replace(/:\s*$/, '');
    return `${mission.title} — ${cleanPrompt}`;
  }
  return mission.title;
}
