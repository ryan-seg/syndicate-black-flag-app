import React, { useEffect, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { THEMES } from '../config/themes';
import { soundFX } from '../services/soundEffects';
import { DayHistory, GameBundle } from '../types/game';

interface VoteRevealModalProps {
  open: boolean;
  onClose: () => void;
  bundle: GameBundle;
  dayHistory: DayHistory | undefined;
}

export const VoteRevealModal: React.FC<VoteRevealModalProps> = ({
  open,
  onClose,
  bundle,
  dayHistory,
}) => {
  const [revealedCount, setRevealedCount] = useState(0);
  const [cadenceMs, setCadenceMs] = useState(5000);

  const ballots = dayHistory?.voteRevealOrder ?? [];
  const { config, public: pub } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];

  useEffect(() => {
    if (!open || ballots.length === 0) return;
    if (revealedCount >= ballots.length) {
      if (config.theme === 'mafia') soundFX.playGavel();
      else soundFX.playShipBell();
      return;
    }

    const timer = window.setTimeout(() => {
      soundFX.playTypewriterClack();
      setRevealedCount((c) => c + 1);
    }, cadenceMs);

    return () => window.clearTimeout(timer);
  }, [open, revealedCount, ballots.length, cadenceMs, config.theme]);

  if (!open || !dayHistory) return null;

  const isDone = revealedCount >= ballots.length;
  const elimPlayer = dayHistory.eliminatedUid ? pub.players[dayHistory.eliminatedUid] : null;
  const anonymous =
    dayHistory.eventId === 'citywide_blackout' || dayHistory.eventId === 'thick_fog';

  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-bg p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div>
            <div className="text-xs font-mono uppercase text-accent-2">Day {dayHistory.day}</div>
            <h2 className="font-display text-xl font-bold">{copy.eveningPhase} Reveal</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg border border-border bg-surface text-ink-muted"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-between text-xs font-mono text-ink-muted">
          <span>
            Ballots: {revealedCount} / {ballots.length}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCadenceMs((c) => (c === 5000 ? 1200 : 5000))}
              className="px-2 py-1 rounded border border-border bg-surface hover:text-ink"
            >
              {cadenceMs === 5000 ? 'Speed Up' : '5s Cadence'}
            </button>
            <button
              type="button"
              onClick={() => setRevealedCount(0)}
              className="flex items-center gap-1 px-2 py-1 rounded border border-border bg-surface hover:text-ink"
            >
              <RotateCcw className="w-3 h-3" /> Replay
            </button>
          </div>
        </div>

        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
          {ballots.slice(0, revealedCount).map((b, i) => (
            <div
              key={i}
              className="flex items-center justify-between rounded-lg border border-border bg-surface px-3 py-2 text-xs font-mono"
            >
              <span className="text-ink-muted">
                {anonymous ? `Ballot #${i + 1}` : b.voterName}
              </span>
              <span className="font-bold text-ink">
                → {b.targetName} {b.weight > 1 ? `(x${b.weight})` : ''}
              </span>
            </div>
          ))}
        </div>

        {isDone && (
          <div className="rounded-xl border border-accent bg-surface-alt p-4 text-center space-y-2">
            <div className="ink-stamp text-danger">
              {elimPlayer ? copy.eliminatedStamp : 'NO ELIMINATION'}
            </div>
            <p className="text-sm font-semibold">{dayHistory.eliminatedReason}</p>
            {elimPlayer && !config.blindEliminations && elimPlayer.revealedFaction && (
              <p className="text-xs font-mono text-accent-2">
                True Allegiance: {elimPlayer.revealedFaction}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
