import React from 'react';
import { CheckCircle2, Clock } from 'lucide-react';
import { THEMES } from '../config/themes';
import { useCountdown } from '../hooks/useCountdown';
import { GameBundle } from '../types/game';

interface TopActionBannerProps {
  bundle: GameBundle;
  onPrimaryAction: () => void;
}

export const TopActionBanner: React.FC<TopActionBannerProps> = ({ bundle, onPrimaryAction }) => {
  const { config, public: pub, myUid } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const countdown = useCountdown(pub.phaseEndsAt, pub.paused);
  const me = pub.players[myUid];

  const nextTime = new Date(pub.phaseEndsAt).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  const phaseLabelMap: Record<string, string> = {
    LOBBY: 'Staging Lobby',
    DAY_0: 'Day 0 Intake',
    MORNING: copy.morningPhase,
    MIDDAY: copy.middayPhase,
    EVENING: copy.eveningPhase,
    REVEAL: 'Vote Reveal',
    NIGHT: copy.nightPhase,
    FINALE: 'Final Tribunal',
    DEBRIEF: 'Post-Game Debrief',
  };

  const ctaLabelMap: Record<string, string> = {
    DAY_0: 'Complete Intake',
    MORNING: 'Review Briefing',
    MIDDAY: 'Open Mission',
    EVENING: 'Cast Ballot',
    REVEAL: 'Watch Vote Reveal',
    NIGHT: 'Night Check-In',
    FINALE: 'Final Verdict',
  };

  const hasDone = Boolean(me?.hasSubmittedPhase);
  const cta = ctaLabelMap[pub.phase];

  if (pub.phase === 'LOBBY' || pub.phase === 'DEBRIEF') return null;

  return (
    <div
      className={`rounded-xl border p-3.5 transition ${
        hasDone
          ? 'border-success/50 bg-surface'
          : 'border-accent bg-surface-alt shadow-lg'
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-xs font-mono uppercase tracking-wider text-accent-2 font-bold">
          {phaseLabelMap[pub.phase] ?? pub.phase}
        </span>
        <span className="flex items-center gap-1 text-xs font-mono text-ink-muted">
          <Clock className="w-3.5 h-3.5" />
          {countdown}
        </span>
      </div>

      {hasDone && pub.phase !== 'REVEAL' ? (
        <div className="flex items-center gap-2 text-sm text-success font-medium py-1">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>All set — next update at {nextTime}</span>
        </div>
      ) : cta ? (
        <button
          type="button"
          onClick={onPrimaryAction}
          className="w-full rounded-lg bg-accent hover:opacity-95 text-white font-semibold py-2.5 px-4 text-sm transition active:scale-[0.99]"
        >
          {cta}
        </button>
      ) : null}
    </div>
  );
};
