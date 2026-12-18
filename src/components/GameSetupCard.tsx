import React from 'react';
import {
  PRESET_CARDS,
  resolveGameRules,
  setupStateForPreset,
  type Experience,
  type GamePreset,
  type SetupState,
} from '../config/gameSetup';
import { computeScalingProfile } from '../config/scaling';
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

function dynamicPresetBullets(
  presetId: GamePreset,
  n: number,
  singleSquadWatchtower?: boolean
): string[] {
  const rules = resolveGameRules(presetId, n, { singleSquadWatchtower });
  const scaling = computeScalingProfile(n, { singleSquadWatchtower });
  const bullets: string[] = [];

  if (presetId === 'classic') {
    bullets.push('Direct mission perks (Night Shield, Extra Ballot, Spyglass) + Blurry Intel');
    bullets.push(
      `${scaling.dailySquads === 1 ? '1 Squad + Watchtower' : `${scaling.dailySquads} daily squads`} · ${scaling.targetDays}-day pace · +${scaling.failDangerDelta}% fail Danger`
    );
    bullets.push('No Specialist roles, no Black Market Auction, no Neutral Wildcard');
    return bullets;
  }

  if (presetId === 'tactical') {
    const specCount = scaling.loyalSpecialists;
    bullets.push(
      specCount > 0
        ? `${specCount} Loyal Specialist${specCount === 1 ? '' : 's'} (Comparator, Inspector, Suppressor) + Mark Role Recon`
        : 'Unlocks Loyal Specialists & Mark Role Recon at 7+ players'
    );
    bullets.push(
      rules.dailyMissionLead
        ? 'Daily Mission Lead + Last-Stand Recruit active (8+ players)'
        : 'No Daily Mission Lead or Last-Stand Recruit at 7p (unlocks at 8+ players)'
    );
    bullets.push('Direct mission perks (no Black Market Auction)');
    return bullets;
  }

  // cutthroat
  const specCount = scaling.loyalSpecialists;
  bullets.push(
    `Black Market Auction (Gold economy) + ${specCount} Loyal Specialists + Mark Role Recon`
  );
  bullets.push('Blind Eliminations on final 2 days + 1 Mid-Game Anonymous Ballot Wildcard');
  bullets.push(
    rules.neutralWildcard
      ? 'Neutral Wildcard active (Days 2–4 Solo Bonus Trophy, 10+ players)'
      : 'Neutral Wildcard unlocks at 10+ players (inactive at 8–9p)'
  );
  return bullets;
}

/**
 * Simplified 3-Preset Host Setup Card (Classic / Tactical / Cutthroat)
 * with automatic player-count guardrails and 6–7p Squad Format toggle.
 */
export const GameSetupCard: React.FC<Props> = ({
  players,
  setup,
  preset,
  singleSquadWatchtower,
  onPreset,
  onSingleSquadWatchtower,
  onExperience,
  onSetup,
}) => {
  const n = Math.max(4, players);
  const selectedPreset = inferPreset(setup, preset);
  const resolved = resolveGameRules(selectedPreset, n, { singleSquadWatchtower });
  const effectiveWatchtower = resolved.singleSquadWatchtower;

  const handleSelectPreset = (p: GamePreset) => {
    onPreset?.(p);
    onExperience(p === 'cutthroat' ? 'veteran' : p === 'tactical' ? 'some' : 'new');
    onSetup(setupStateForPreset(p, n));
  };

  return (
    <div className="rounded-lg border border-border bg-bg p-3 space-y-3 text-xs">
      <div className="space-y-1.5">
        <div className="font-mono uppercase text-ink-muted">
          Game Preset ({n} players)
          <InfoTip
            title="3 Game Presets"
            text="All games share the universal 3-phase loop, 8 dilemma missions, Case File log, Cover ID, and Fire-Pit Finale. Pick a preset to add Specialist roles or the Cutthroat Black Market economy."
          />
        </div>
        <div className="space-y-2">
          {PRESET_CARDS.map((card) => {
            const locked = n < card.minPlayers;
            const active = resolved.preset === card.id;
            const bullets = dynamicPresetBullets(card.id, n, singleSquadWatchtower);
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
                  {bullets.map((line, i) => (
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
                !effectiveWatchtower
                  ? 'border-accent-2 bg-surface-alt text-accent-2 font-semibold'
                  : 'border-border bg-surface text-ink-muted'
              }`}
            >
              <div className="text-xs font-bold">
                2 Squads of 3{n === 7 ? ' (Default)' : ''}
              </div>
              <div className="text-[10px] opacity-80">+16% fail Δ (30% cap)</div>
            </button>
            <button
              type="button"
              onClick={() => onSingleSquadWatchtower(true)}
              className={`rounded-lg border p-2 text-left transition ${
                effectiveWatchtower
                  ? 'border-accent-2 bg-surface-alt text-accent-2 font-semibold'
                  : 'border-border bg-surface text-ink-muted'
              }`}
            >
              <div className="text-xs font-bold">
                1 Squad + Watchtower{n === 6 ? ' (Default)' : ''}
              </div>
              <div className="text-[10px] opacity-80">+30% fail Δ (1 squad of 3)</div>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
