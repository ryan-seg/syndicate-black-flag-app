import React from 'react';
import { AlertTriangle, Sparkles } from 'lucide-react';
import {
  EXPERIENCE_OPTIONS,
  SETUP_GROUPS,
  baseGameSetup,
  isBaseGame,
  recommendSetup,
  ruleFor,
  sameSetup,
  setupHelp,
  setupLabel,
  setupWarnings,
  type Experience,
  type SetupKey,
  type SetupState,
} from '../config/gameSetup';
import type { ThemeId } from '../types/game';
import { InfoTip } from './InfoTip';

interface Props {
  theme: ThemeId;
  players: number;
  experience: Experience;
  setup: SetupState;
  onExperience: (e: Experience) => void;
  onSetup: (s: SetupState) => void;
}

/** Lobby card: who's playing, base game or recommended, and the extras grouped by how much they add. */
export const GameSetupCard: React.FC<Props> = ({ theme, players, experience, setup, onExperience, onSetup }) => {
  const n = Math.max(4, players);
  const recommended = recommendSetup(n, experience);
  const usingRecommended = sameSetup(setup, recommended);
  const usingBase = isBaseGame(setup);
  const extrasOn = SETUP_GROUPS.flatMap((g) => g.keys).filter((k) => setup[k] && n >= ruleFor(k).minPlayers).length;
  const warnings = setupWarnings(setup, n, experience);

  const toggle = (key: SetupKey, on: boolean) => onSetup({ ...setup, [key]: on });

  const row = (key: SetupKey) => {
    const rule = ruleFor(key);
    const tooSmall = n < rule.minPlayers;
    return (
      <label key={key} className="flex items-start justify-between gap-2 cursor-pointer py-1">
        <span className={tooSmall ? 'opacity-60' : ''}>
          <span className="text-ink">{setupLabel(key, theme)}</span>
          {recommended[key] && (
            <span className="ml-1.5 rounded bg-surface-alt px-1 py-px text-[9px] font-mono uppercase text-accent-2">
              Recommended
            </span>
          )}
          {rule.minPlayers > 4 && (
            <span className="ml-1.5 text-[10px] font-mono text-ink-muted">{rule.minPlayers}+ players</span>
          )}
          <span className="block text-[11px] text-ink-muted leading-snug">{setupHelp(key, theme)}</span>
        </span>
        <input
          type="checkbox"
          checked={setup[key]}
          onChange={(e) => toggle(key, e.target.checked)}
          className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--color-accent)]"
        />
      </label>
    );
  };

  return (
    <div className="rounded-lg border border-border bg-bg p-3 space-y-3 text-xs">
      <div className="space-y-1.5">
        <div className="font-mono uppercase text-ink-muted">
          Who's playing?
          <InfoTip
            title="Experience"
            text="Recommendations depend on how many people have joined and how used to the game they are. You can still switch any extra on or off."
          />
        </div>
        <div className="grid grid-cols-3 gap-2">
          {EXPERIENCE_OPTIONS.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => onExperience(o.id)}
              className={`rounded-lg border py-1.5 px-1 text-center transition ${
                experience === o.id ? 'border-accent-2 bg-surface-alt text-accent-2' : 'border-border bg-surface text-ink-muted'
              }`}
            >
              <div className="font-mono uppercase font-bold">{o.label}</div>
              <div className="text-[10px] opacity-80">{o.hint}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onSetup(baseGameSetup())}
          className={`rounded-lg border py-2 px-2 text-center ${
            usingBase ? 'border-accent-2 bg-surface-alt text-accent-2' : 'border-border bg-surface text-ink-muted'
          }`}
        >
          <div className="font-mono uppercase font-bold">Base game</div>
          <div className="text-[10px] opacity-80">Missions, votes, nights</div>
        </button>
        <button
          type="button"
          onClick={() => onSetup(recommended)}
          className={`rounded-lg border py-2 px-2 text-center ${
            usingRecommended ? 'border-accent-2 bg-surface-alt text-accent-2' : 'border-border bg-surface text-ink-muted'
          }`}
        >
          <div className="font-mono uppercase font-bold flex items-center justify-center gap-1">
            <Sparkles className="w-3 h-3" /> Recommended
          </div>
          <div className="text-[10px] opacity-80">For {n} players</div>
        </button>
      </div>

      <p className="text-[11px] text-ink-muted">
        {usingBase
          ? 'Base game: daily missions, a vote each evening, a night move for the Traitors, and the danger meter. Nothing else to learn.'
          : `Base game + ${extrasOn} extra${extrasOn === 1 ? '' : 's'}${usingRecommended ? ' (recommended)' : ''}.`}
      </p>

      <div className="border-t border-border pt-2">{row('progressiveUnlocks')}</div>

      {SETUP_GROUPS.map((g) => (
        <div key={g.id} className="space-y-0.5 border-t border-border pt-2">
          <div className="font-mono uppercase text-accent-2 font-bold">{g.title}</div>
          <div className="text-[11px] text-ink-muted">{g.hint}</div>
          {g.keys.map(row)}
        </div>
      ))}

      {warnings.length > 0 && (
        <div className="rounded-lg border border-accent-2/60 bg-surface p-2 space-y-1 text-[11px] text-accent-2">
          {warnings.map((w) => (
            <div key={w} className="flex gap-1.5">
              <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
