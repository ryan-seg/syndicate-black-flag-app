import React, { useState } from 'react';
import { MISSIONS } from '../config/missions';
import { THEMES } from '../config/themes';
import { gameService } from '../services/gameService';
import { GameBundle, SquadAssignment } from '../types/game';
import { PressHoldButton } from './PressHoldButton';

interface MissionRunnerProps {
  bundle: GameBundle;
  squad: SquadAssignment;
  coverIdActive: boolean;
}

export const MissionRunner: React.FC<MissionRunnerProps> = ({
  bundle,
  squad,
  coverIdActive,
}) => {
  const { config, public: pub, secret, myUid, mySubmissions } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const mission = MISSIONS.find((m) => m.id === squad.missionId) ?? MISSIONS[0];
  const canSabotage = secret?.faction === 'HIDDEN' && !coverIdActive;

  const dynamicOptions =
    squad.triviaClue && squad.triviaClue.candidateNames.length > 0
      ? squad.triviaClue.candidateNames
      : mission.options ?? ['Complete Cleanly'];

  const [choice, setChoice] = useState<string>(dynamicOptions[0] ?? 'Execute');
  const [sabotage, setSabotage] = useState(false);

  if (mySubmissions.missionSubmitted) {
    return (
      <div className="rounded-xl border border-success/50 bg-surface p-4 text-sm text-success">
        Mission action locked for {squad.name}. Results batch-compute when {copy.middayPhase} closes.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-mono uppercase text-accent-2">{squad.name}</span>
        <span className="text-xs font-mono text-ink-muted">
          +{mission.cleanRewardCash} {config.theme === 'traitors' ? 'Gold' : 'Cash'}
        </span>
      </div>
      <h3 className="font-display text-lg font-bold">{mission.title}</h3>
      <p className="text-sm text-ink-muted">{mission.brief}</p>

      {squad.triviaClue && (
        <div className="rounded-lg border border-accent-2/50 bg-bg p-3 space-y-1">
          <div className="text-[11px] font-mono uppercase text-accent-2">
            Group Day-0 Clue: {squad.triviaClue.prompt}
          </div>
          <p className="text-sm italic text-ink">“{squad.triviaClue.answer}”</p>
        </div>
      )}

      <div className="space-y-2 pt-1">
        <div className="text-xs font-mono uppercase text-ink-muted">
          {squad.triviaClue ? 'Who wrote this answer?' : mission.promptLabel}
        </div>
        {dynamicOptions.map((opt) => (
          <button
            key={opt}
            type="button"
            onClick={() => setChoice(opt)}
            className={`w-full text-left rounded-lg border px-3 py-2.5 text-sm transition ${
              choice === opt
                ? 'border-accent-2 bg-surface-alt font-semibold'
                : 'border-border bg-bg text-ink-muted'
            }`}
          >
            {opt}
          </button>
        ))}
      </div>

      {canSabotage && (
        <div className="rounded-lg border border-danger/60 bg-danger/10 p-3 space-y-2">
          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-xs font-mono uppercase text-danger font-bold">
              Covert Sabotage (+{config.scaling.sabotageDelta}% {copy.dangerMeterName})
            </span>
            <input
              type="checkbox"
              checked={sabotage}
              onChange={(e) => setSabotage(e.target.checked)}
              className="w-4 h-4 accent-[var(--color-danger)]"
            />
          </label>
          <p className="text-[11px] text-ink-muted">
            Batched at phase close — no timing tells.
          </p>
        </div>
      )}

      <PressHoldButton
        label={sabotage ? 'Lock Sabotage Action' : `Lock ${copy.middayPhase} Action`}
        variant={sabotage ? 'danger' : 'accent'}
        onConfirm={() => gameService.submitMission(pub.gameId, pub.day, myUid, choice, sabotage)}
        className="w-full"
      />
    </div>
  );
};
