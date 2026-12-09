import React from 'react';
import { FastForward, Pause, Play, RotateCcw, ShieldAlert } from 'lucide-react';
import { gameService } from '../services/gameService';
import { GameBundle } from '../types/game';
import { InfoTip } from './InfoTip';

interface OrganiserPanelProps {
  bundle: GameBundle;
}

export const OrganiserPanel: React.FC<OrganiserPanelProps> = ({ bundle }) => {
  if (!bundle.isOrganiser) return null;
  const { public: pub } = bundle;

  return (
    <div className="rounded-xl border border-accent-2/50 bg-surface p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-mono uppercase text-accent-2 font-bold">
          <ShieldAlert className="w-4 h-4" />
          <span>Blind Organiser Controls</span>
          <InfoTip
            title="Blind Organiser Controls"
            text="Lets you run the game clock, advance phases, or restart the lobby without seeing anyone's secret role or vote—so you can play fairly too."
          />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => gameService.advancePhase(pub.gameId)}
          className="flex items-center justify-center gap-1 rounded-lg bg-accent-2 text-bg font-semibold py-2 px-2 text-xs"
        >
          <FastForward className="w-3.5 h-3.5" />
          Advance
        </button>
        <button
          type="button"
          onClick={() => gameService.togglePause(pub.gameId)}
          className="flex items-center justify-center gap-1 rounded-lg border border-border bg-bg text-ink font-semibold py-2 px-2 text-xs"
        >
          {pub.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          {pub.paused ? 'Resume' : 'Pause'}
        </button>
        <button
          type="button"
          onClick={() => gameService.resetToLobby()}
          className="flex items-center justify-center gap-1 rounded-lg border border-danger/60 bg-bg text-danger font-semibold py-2 px-2 text-xs"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset
        </button>
      </div>
    </div>
  );
};
