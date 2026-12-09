import React from 'react';
import { FastForward, Pause, Play, ShieldAlert } from 'lucide-react';
import { gameService } from '../services/gameService';
import { GameBundle } from '../types/game';

interface OrganiserPanelProps {
  bundle: GameBundle;
}

export const OrganiserPanel: React.FC<OrganiserPanelProps> = ({ bundle }) => {
  if (!bundle.isOrganiser) return null;
  const { public: pub } = bundle;

  return (
    <div className="rounded-xl border border-accent-2/50 bg-surface p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-mono uppercase text-accent-2 font-bold">
          <ShieldAlert className="w-4 h-4" />
          Blind Organiser Controls
        </div>
        <span className="text-[10px] font-mono text-ink-muted">Zero role/ballot visibility</span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => gameService.advancePhase(pub.gameId)}
          className="flex items-center justify-center gap-1.5 rounded-lg bg-accent-2 text-bg font-semibold py-2 px-3 text-xs"
        >
          <FastForward className="w-3.5 h-3.5" />
          Advance Phase
        </button>
        <button
          type="button"
          onClick={() => gameService.togglePause(pub.gameId)}
          className="flex items-center justify-center gap-1.5 rounded-lg border border-border bg-bg text-ink font-semibold py-2 px-3 text-xs"
        >
          {pub.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          {pub.paused ? 'Resume Clock' : 'Pause Clock'}
        </button>
      </div>
    </div>
  );
};
