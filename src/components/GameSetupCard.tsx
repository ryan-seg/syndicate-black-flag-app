import React, { useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, Sparkles } from 'lucide-react';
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

/** Lobby card: who's playing, clean First Game core default, and optional extras tucked away until needed. */
export const GameSetupCard: React.FC<Props> = ({ theme, players, experience, setup, onExperience, onSetup }) => {
  const [showExtras, setShowExtras] = useState(false);
  const n = Math.max(4, players);
  const recommended = recommendSetup(n, experience);
  const firstGameSetup: SetupState = {
    ...baseGameSetup(),
    evidenceAids: true,
    dyingDeclarationsEnabled: true,
    firePitFinale: theme === 'traitors',
  };
  const usingFirstGame = sameSetup(setup, firstGameSetup);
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
            text="Start with First Game (Core) so everyone learns the main loop fast. You can add extras back in anytime once your group knows the ropes."
          />
        </div>
        <div className="grid grid-cols-3 gap-2">
          {EXPERIENCE_OPTIONS.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => {
                onExperience(o.id);
                if (o.id === 'new') onSetup(firstGameSetup);
              }}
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
          onClick={() => {
            onExperience('new');
            onSetup(firstGameSetup);
          }}
          className={`rounded-lg border py-2 px-2 text-center ${
            usingFirstGame || usingBase
              ? 'border-accent-2 bg-surface-alt text-accent-2'
              : 'border-border bg-surface text-ink-muted'
          }`}
        >
          <div className="font-mono uppercase font-bold">First Game (Core)</div>
          <div className="text-[10px] opacity-80">Missions, votes, nights + clues</div>
        </button>
        <button
          type="button"
          onClick={() => onSetup(recommended)}
          className={`rounded-lg border py-2 px-2 text-center ${
            usingRecommended && !usingFirstGame
              ? 'border-accent-2 bg-surface-alt text-accent-2'
              : 'border-border bg-surface text-ink-muted'
          }`}
        >
          <div className="font-mono uppercase font-bold flex items-center justify-center gap-1">
            <Sparkles className="w-3 h-3" /> Group Preset
          </div>
          <div className="text-[10px] opacity-80">For {n} players</div>
        </button>
      </div>

      <p className="text-[11px] text-ink-muted">
        {usingFirstGame || usingBase
          ? 'Core game: 3-phase days (Mission → Vote → Night), real mission stakes with Night Shield rewards, and plain-English clues. Zero clutter.'
          : `Core game + ${extrasOn} optional extra${extrasOn === 1 ? '' : 's'}${usingRecommended ? ' (preset)' : ''}.`}
      </p>

      <div className="border-t border-border pt-2">
        <button
          type="button"
          onClick={() => setShowExtras((v) => !v)}
          aria-expanded={showExtras}
          className="w-full flex items-center justify-between text-xs font-mono uppercase text-ink-muted hover:text-ink py-0.5"
        >
          <span className="flex items-center gap-1">
            {showExtras ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            Optional extras for experienced groups ({extrasOn} on)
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
