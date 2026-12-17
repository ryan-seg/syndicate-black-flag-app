import React, { useState } from 'react';
import { Bot, Eye, EyeOff, FastForward, RotateCcw } from 'lucide-react';
import { gameService } from '../services/gameService';
import type { GameBundle } from '../types/game';

interface BotSandboxBarProps {
  bundle: GameBundle;
  onSwitchPerspective: (uid: string) => void;
  onExitSandbox: () => void;
}

export const BotSandboxBar: React.FC<BotSandboxBarProps> = ({
  bundle,
  onSwitchPerspective,
  onExitSandbox,
}) => {
  const [showRoles, setShowRoles] = useState(false);
  const { public: pub, myUid } = bundle;
  const debugRoles = showRoles ? gameService.getDemoDebugRoles() : [];

  return (
    <div className="mb-2.5 rounded-xl border border-accent-2/60 bg-surface p-2.5 space-y-2 text-xs">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold text-accent-2">
          <Bot className="w-4 h-4 shrink-0" />
          <span>BOT SANDBOX</span>
          <span className="text-ink-muted font-normal">
            · Day {pub.day} {pub.phase}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {pub.phase !== 'DEBRIEF' && (
            <button
              type="button"
              onClick={() => gameService.advancePhase(pub.gameId, { phase: pub.phase, day: pub.day })}
              className="inline-flex items-center gap-1 rounded-lg bg-accent text-white px-2.5 py-1 text-[11px] font-semibold hover:opacity-95"
            >
              <FastForward className="w-3 h-3" />
              Next Phase
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowRoles((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg px-2 py-1 text-[11px] font-mono text-ink-muted hover:text-ink"
          >
            {showRoles ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
            {showRoles ? 'Hide Roles' : 'Peek Roles'}
          </button>
          <button
            type="button"
            onClick={onExitSandbox}
            title="Exit Bot Sandbox"
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg px-2 py-1 text-[11px] font-mono text-ink-muted hover:text-ink"
          >
            <RotateCcw className="w-3 h-3" />
            New
          </button>
        </div>
      </div>

      {showRoles && debugRoles.length > 0 && (
        <div className="pt-1.5 border-t border-border/70 space-y-1">
          <div className="text-[10px] font-mono text-ink-muted">
            Tap any player to view their phone screen:
          </div>
          <div className="flex flex-wrap gap-1">
            {debugRoles.map((r) => {
              const isMe = r.uid === myUid;
              const isHidden = r.faction === 'HIDDEN';
              const isOut = r.status === 'ELIMINATED';
              return (
                <button
                  key={r.uid}
                  type="button"
                  onClick={() => onSwitchPerspective(r.uid)}
                  className={`rounded-md border px-2 py-0.5 text-[10px] font-mono transition ${
                    isMe
                      ? 'border-accent-2 bg-surface-alt font-bold text-ink'
                      : 'border-border bg-bg text-ink-muted hover:text-ink'
                  } ${isOut ? 'opacity-50 line-through' : ''}`}
                >
                  {r.displayName}:{' '}
                  <span className={isHidden ? 'text-danger font-bold' : 'text-success'}>
                    {isHidden ? 'HIDDEN' : r.faction}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
