import React, { useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight } from 'lucide-react';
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

/** Lobby card: 4-stage experience ladder (First games -> Veteran) with tailored size recommendations. */
export const GameSetupCard: React.FC<Props> = ({ theme, players, experience, setup, onExperience, onSetup }) => {
  const [showExtras, setShowExtras] = useState(false);
  const n = Math.max(4, players);
  const recommended = recommendSetup(n, experience);
  const usingRecommended = sameSetup(setup, recommended);
  const usingBase = isBaseGame(setup);
  const extrasOn = SETUP_GROUPS.flatMap((g) => g.keys).filter((k) => {
    const r = ruleFor(k);
    return setup[k] && n >= r.minPlayers && (r.maxPlayers === undefined || n <= r.maxPlayers);
  }).length;
  const warnings = setupWarnings(setup, n, experience);

  const toggle = (key: SetupKey, on: boolean) => onSetup({ ...setup, [key]: on });

  const row = (key: SetupKey) => {
    const rule = ruleFor(key);
    const outOfRange = n < rule.minPlayers || (rule.maxPlayers !== undefined && n > rule.maxPlayers);
    const rangeBadge =
      rule.maxPlayers !== undefined
        ? `${rule.minPlayers}–${rule.maxPlayers} players`
        : rule.minPlayers > 4
          ? `${rule.minPlayers}+ players`
          : null;
    return (
      <label key={key} className="flex items-start justify-between gap-2 cursor-pointer py-1">
        <span className={outOfRange ? 'opacity-60' : ''}>
          <span className="text-ink">{setupLabel(key, theme)}</span>
          {recommended[key] && (
            <span className="ml-1.5 rounded bg-surface-alt px-1 py-px text-[9px] font-mono uppercase text-accent-2">
              Recommended
            </span>
          )}
          {rangeBadge && (
            <span className="ml-1.5 text-[10px] font-mono text-ink-muted">{rangeBadge}</span>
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
          Who&apos;s playing?
          <InfoTip
            title="Experience Stage"
            text="Start on First games (core loop + clues), then move up one stage every couple of games to unlock comebacks, powers, Gold, and advanced twists—auto-tuned for your group size."
          />
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {EXPERIENCE_OPTIONS.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => onExperience(o.id)}
              className={`rounded-lg border py-1.5 px-2 text-left transition ${
                experience === o.id
                  ? 'border-accent-2 bg-surface-alt text-accent-2'
                  : 'border-border bg-surface text-ink-muted hover:text-ink'
              }`}
            >
              <div className="font-mono uppercase font-bold text-[11px]">{o.label}</div>
              <div className="text-[10px] opacity-80 leading-tight mt-0.5">{o.hint}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
        <span>
          {usingBase
            ? 'Pure base game: missions, votes, nights and the danger meter only.'
            : `Core game + ${extrasOn} option${extrasOn === 1 ? '' : 's'} for ${n} players${usingRecommended ? ' (recommended)' : ' (custom)'}.`}
        </span>
        {!usingRecommended && (
          <button
            type="button"
            onClick={() => onSetup(recommended)}
            className="shrink-0 font-mono text-[10px] uppercase text-accent-2 underline"
          >
            Use recommended
          </button>
        )}
      </div>

      <div className="border-t border-border pt-2">
        <button
          type="button"
          onClick={() => setShowExtras((v) => !v)}
          aria-expanded={showExtras}
          className="w-full flex items-center justify-between text-xs font-mono uppercase text-ink-muted hover:text-ink py-0.5"
        >
          <span className="flex items-center gap-1">
            {showExtras ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            Customize options ({extrasOn} on)
          </span>
        </button>
      </div>

      {showExtras && (
        <div className="space-y-2.5 pt-1">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => onSetup(baseGameSetup())}
              className="text-[11px] font-mono text-ink-muted underline hover:text-ink"
            >
              Switch all extras off
            </button>
          </div>
          <div className="border-t border-border pt-2">{row('progressiveUnlocks')}</div>
          {SETUP_GROUPS.map((g) => (
            <div key={g.id} className="space-y-0.5 border-t border-border pt-2">
              <div className="font-mono uppercase text-accent-2 font-bold">{g.title}</div>
              <div className="text-[11px] text-ink-muted">{g.hint}</div>
              {g.keys.map(row)}
            </div>
          ))}
        </div>
      )}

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
