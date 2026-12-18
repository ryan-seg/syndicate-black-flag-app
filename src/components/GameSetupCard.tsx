import React from 'react';
import {
  PRESET_CARDS,
  resolveGameRules,
  setupStateForPreset,
  type Experience,
  type GamePreset,
  type SetupState,
} from '../config/gameSetup';
import type { ThemeId } from '../types/game';
import { InfoTip } from './InfoTip';

interface Props {
  theme: ThemeId;
  players: number;
  experience: Experience;
  setup: SetupState;
  preset?: GamePreset;
  singleSquadWatchtower?: boolean;
  onPreset?: (p: GamePreset) => void;
  onSingleSquadWatchtower?: (on: boolean) => void;
  onExperience: (e: Experience) => void;
  onSetup: (s: SetupState) => void;
}

function inferPreset(setup: SetupState, preset?: GamePreset): GamePreset {
  if (preset) return preset;
  if (setup.signatureMechanicEnabled || setup.blindEliminations) return 'cutthroat';
  if (setup.specialistsEnabled) return 'tactical';
  return 'classic';
}

/**
 * Simplified 3-Preset Host Setup Card (Classic / Tactical / Cutthroat)
 * with automatic player-count guardrails and 6–7p Squad Format toggle.
 */
export const GameSetupCard: React.FC<Props> = ({
  players,
  setup,
  preset,
  singleSquadWatchtower = false,
  onPreset,
  onSingleSquadWatchtower,
  onExperience,
  onSetup,
}) => {
  const n = Math.max(4, players);
  const selectedPreset = inferPreset(setup, preset);
  const resolved = resolveGameRules(selectedPreset, n, { singleSquadWatchtower });

  const handleSelectPreset = (p: GamePreset) => {
    onPreset?.(p);
    onExperience(p === 'cutthroat' ? 'veteran' : p === 'tactical' ? 'some' : 'new');
    onSetup(setupStateForPreset(p, n));
  };

  return (
    <div className="rounded-lg border border-border bg-bg p-3 space-y-3 text-xs">
      <div className="space-y-1.5">
        <div className="font-mono uppercase text-ink-muted">
          Game Preset
          <InfoTip
            title="3 Game Presets"
            text="All games share the universal 3-phase loop, 8 dilemma missions, Case File log, Cover ID, and Fire-Pit Finale. Pick a preset to add Specialist roles or the Cutthroat Black Market economy."
          />
        </div>
        <div className="space-y-2">
          {PRESET_CARDS.map((card) => {
            const locked = n < card.minPlayers;
            const active = resolved.preset === card.id;
            return (
              <button
                key={card.id}
                type="button"
                disabled={locked}
                onClick={() => handleSelectPreset(card.id)}
                className={`w-full rounded-lg border p-2.5 text-left transition ${
                  active
                    ? 'border-accent-2 bg-surface-alt'
                    : locked
                      ? 'border-border bg-surface opacity-50 cursor-not-allowed'
                      : 'border-border bg-surface hover:border-accent-2/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-mono uppercase font-bold text-xs ${
                      active ? 'text-accent-2' : 'text-ink'
                    }`}
                  >
                    {card.label}
                    {card.id === 'classic' ? ' (Default)' : ''}
                  </span>
                  <span className="text-[10px] font-mono text-ink-muted">
                    {locked ? `Requires ${card.minPlayers}+ players` : `${card.minPlayers}–30 players`}
                  </span>
                </div>
                <ul className="mt-1 space-y-0.5 text-[11px] text-ink-muted leading-snug list-disc pl-4">
                  {card.bullets.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </button>
            );
          })}
        </div>
      </div>

      {/* Squad Format selector (6–7 players only) */}
      {n >= 6 && n <= 7 && onSingleSquadWatchtower && (
        <div className="border-t border-border pt-2.5 space-y-1.5">
          <div className="font-mono uppercase text-ink-muted text-[11px]">
            Squad Format ({n} players)
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onSingleSquadWatchtower(false)}
              className={`rounded-lg border p-2 text-left transition ${
                !singleSquadWatchtower
                  ? 'border-accent-2 bg-surface-alt text-accent-2 font-semibold'
                  : 'border-border bg-surface text-ink-muted'
              }`}
            >
              <div className="text-xs font-bold">2 Squads of 3</div>
              <div className="text-[10px] opacity-80">+16% fail Δ (30% cap)</div>
            </button>
            <button
              type="button"
              onClick={() => onSingleSquadWatchtower(true)}
              className={`rounded-lg border p-2 text-left transition ${
                singleSquadWatchtower
                  ? 'border-accent-2 bg-surface-alt text-accent-2 font-semibold'
                  : 'border-border bg-surface text-ink-muted'
              }`}
            >
              <div className="text-xs font-bold">1 Squad + Watchtower</div>
              <div className="text-[10px] opacity-80">+30% fail Δ (1 squad of 3)</div>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
