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
  const scaling = computeScalingProfile(n, { singleSquadWatchtower });
  const bullets: string[] = [];

  if (presetId === 'classic') {
    bullets.push('Missions can win a shield (Night Shield), a double vote (Extra Ballot) or a private clue (Blurry Intel)');
    bullets.push(
      `${scaling.dailySquads === 1 ? '1 team, the rest watch and predict (Watchtower)' : `${scaling.dailySquads} squads`} · ${scaling.targetDays}-day pace · ${scaling.startingBullets} night attack${scaling.startingBullets === 1 ? '' : 's'} (Bullet${scaling.startingBullets === 1 ? '' : 's'}) · ${scaling.dangerMeter === false ? 'no Danger meter' : `failed missions add ${scaling.failDangerDelta}% Danger`}`
    );
    bullets.push('Sides revealed each morning · no twists');
    return bullets;
  }

  if (presetId === 'tactical') {
    bullets.push('Adds two investigating rewards: compare two players (The Audit), or see a vote or count a team (The Ledger)');
    bullets.push(
      `${scaling.startingBullets} night attack${scaling.startingBullets === 1 ? '' : 's'} (Bullet${scaling.startingBullets === 1 ? '' : 's'}) · ${scaling.targetDays}-day pace`
    );
    bullets.push('You can hold one investigating reward at a time · sides never change');
    return bullets;
  }

  // cutthroat
  bullets.push(
    `All four one-use rewards (Tools) · ${scaling.startingBullets} night attack${scaling.startingBullets === 1 ? '' : 's'} (Bullet${scaling.startingBullets === 1 ? '' : 's'})`
  );
  bullets.push('Blind Eliminations on final 2 days + a balanced set of 1-day Twists');
  bullets.push(`${scaling.targetDays}-day pace · no recruiting: sides never change`);
  return bullets;
}

/**
 * Simplified 3-Decision Host Setup Card (Rules v8.1):
 * Theme/Tone · Preset (Classic / Tactical / Cutthroat) · 3-Phase Clock (+ 6–7p Watchtower toggle).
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
    onSetup(setupStateForPreset(p, n, { singleSquadWatchtower }));
  };

  return (
    <div className="rounded-lg border border-border bg-bg p-3 space-y-3 text-xs">
      <div className="space-y-1.5">
        <div className="font-mono uppercase text-ink-muted">
          2. Choose Preset ({n} players)
          <InfoTip
            title="3 Decisions Only"
            text="Pick Theme/Tone, Preset, and your 3-Phase Clock. The core rules are the same in every game. They lock permanently when Day 1 begins."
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
                2 Squads of 3{n === 7 ? ' + 1 Observer' : ''} (Default)
              </div>
              <div className="text-[10px] opacity-80">Almost everyone plays each day</div>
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
                1 team, the rest predict (Watchtower)
              </div>
              <div className="text-[10px] opacity-80">1 squad of 3 plays and the rest watch</div>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
