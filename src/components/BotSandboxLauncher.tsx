import React, { useState } from 'react';
import { Bot, ChevronDown, ChevronUp, Play } from 'lucide-react';
import { gameService } from '../services/gameService';
import type { ThemeId } from '../types/game';

interface BotSandboxLauncherProps {
  defaultTheme: ThemeId;
  defaultName?: string;
}

export const BotSandboxLauncher: React.FC<BotSandboxLauncherProps> = ({
  defaultTheme,
  defaultName,
}) => {
  const [open, setOpen] = useState(false);
  const [playerCount, setPlayerCount] = useState(5);
  const [theme, setTheme] = useState<ThemeId>(defaultTheme);
  const [simpleMode, setSimpleMode] = useState(true);
  const [role, setRole] = useState<'RANDOM' | 'LOYAL' | 'HIDDEN'>('RANDOM');
  const [skipDay0, setSkipDay0] = useState(true);

  const handleLaunch = () => {
    gameService.startBotSandbox({
      theme,
      playerCount,
      simpleMode,
      forcedHumanFaction: role,
      skipDay0,
      organiserName: defaultName?.trim() || 'You',
    });
  };

  return (
    <div className="rounded-xl border border-border bg-surface p-3.5 space-y-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 text-left"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Bot className="w-4 h-4 text-accent-2 shrink-0" />
          <div className="min-w-0">
            <div className="font-display text-sm font-bold text-ink">
              Play Solo vs Bots (Test Mode)
            </div>
            <div className="text-[11px] text-ink-muted truncate">
              Simulate a full game locally with bots to test phases, roles &amp; settings
            </div>
          </div>
        </div>
        {open ? (
          <ChevronUp className="w-4 h-4 text-ink-muted shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-ink-muted shrink-0" />
        )}
      </button>

      {open && (
        <div className="space-y-3 pt-2 border-t border-border text-xs">
          <div className="space-y-1.5">
            <div className="font-mono text-[10px] uppercase text-ink-muted">
              Players (You + {playerCount - 1} bots)
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {[4, 5, 6, 8, 12].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setPlayerCount(n)}
                  className={`rounded-lg border px-2.5 py-1 font-mono text-xs transition ${
                    playerCount === n
                      ? 'border-accent-2 bg-surface-alt text-accent-2 font-bold'
                      : 'border-border bg-bg text-ink-muted hover:text-ink'
                  }`}
                >
                  {n}p
                </button>
              ))}
              <input
                type="number"
                min={4}
                max={30}
                value={playerCount}
                onChange={(e) =>
                  setPlayerCount(Math.max(4, Math.min(30, Number(e.target.value) || 5)))
                }
                aria-label="Custom player count"
                className="w-16 rounded-lg border border-border bg-bg px-2 py-1 font-mono text-xs text-ink"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'traitors', label: 'The Castle' },
                { id: 'mafia', label: 'Syndicate' },
                { id: 'pirates', label: 'Black Flag' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTheme(t.id)}
                className={`rounded-lg border px-2 py-1.5 text-xs font-semibold transition ${
                  theme === t.id
                    ? 'border-accent-2 bg-surface-alt text-accent-2'
                    : 'border-border bg-bg text-ink-muted hover:text-ink'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <div className="font-mono text-[10px] uppercase text-ink-muted">Your Role</div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'RANDOM', label: 'Random' },
                  { id: 'LOYAL', label: theme === 'traitors' ? 'Faithful' : 'Loyal' },
                  {
                    id: 'HIDDEN',
                    label:
                      theme === 'traitors'
                        ? 'Traitor'
                        : theme === 'pirates'
                          ? 'Mutineer'
                          : 'Mole',
                  },
                ] as const
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRole(r.id)}
                  className={`rounded-lg border px-2 py-1.5 text-xs font-semibold transition ${
                    role === r.id
                      ? 'border-accent bg-accent text-white'
                      : 'border-border bg-bg text-ink-muted hover:text-ink'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex items-center gap-2 rounded-lg border border-border bg-bg px-2.5 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={simpleMode}
                onChange={(e) => setSimpleMode(e.target.checked)}
                className="accent-accent"
              />
              <span className="text-xs font-medium text-ink">Simple Mode</span>
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-border bg-bg px-2.5 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={skipDay0}
                onChange={(e) => setSkipDay0(e.target.checked)}
                className="accent-accent"
              />
              <span className="text-xs font-medium text-ink">Skip to Day 1</span>
            </label>
          </div>

          <button
            type="button"
            onClick={handleLaunch}
            className="w-full rounded-xl bg-accent text-white font-semibold py-2.5 text-xs flex items-center justify-center gap-1.5 hover:opacity-95"
          >
            <Play className="w-3.5 h-3.5" />
            Launch {playerCount}-Player Bot Game
          </button>
          <p className="text-[11px] text-ink-muted">
            Runs 100% locally on your device — never affects live games. Use the top Bot Sandbox bar to advance phases, peek roles, or switch to any bot&apos;s phone view.
          </p>
        </div>
      )}
    </div>
  );
};
