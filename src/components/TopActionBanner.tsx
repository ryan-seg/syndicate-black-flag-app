import React, { useState } from 'react';
import { ArrowDown, CheckCircle2, ChevronDown, ChevronUp, Clock, Info } from 'lucide-react';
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
  const [expanded, setExpanded] = useState(false);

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

  const guideMap: Record<string, { summary: string; steps: string[] }> = {
    DAY_0: {
      summary: 'Set up your profile before roles are dealt for Day 1.',
      steps: [
        'Swipe through the 3 short onboarding slides.',
        'Optionally upload a selfie and set whether you would like to be a ' + copy.hiddenRank + '.',
        'Answer the personal trivia prompts—they will appear anonymously in future missions.',
      ],
    },
    MORNING: {
      summary: `Read who survived the night, check today’s squads, and discuss clues in WhatsApp.`,
      steps: [
        `Check the overnight summary and any active Daily Wildcard twist below.`,
        `See which squad you are paired with for today’s ${copy.middayPhase}.`,
        `Check the Backroom tab to view your secret role (and remember: ${copy.hiddenFaction} can tap the top-left logo to toggle Cover ID).`,
      ],
    },
    MIDDAY: {
      summary: `Complete today’s ${copy.middayPhase} with your squad before the timer ends.`,
      steps: [
        `Read the mission brief below and select your move.`,
        `${copy.loyalFaction} try to complete the mission cleanly (without sabotage) to lower ${copy.dangerMeterName} and earn rewards.`,
        `${copy.hiddenFaction} may secretly toggle Sabotage to spike ${copy.dangerMeterName}—results are only revealed once the phase closes.`,
      ],
    },
    EVENING: {
      summary: `Vote secretly at ${copy.eveningPhase} to eliminate who you suspect most.`,
      steps: [
        `Discuss mission outcomes and alibis in your WhatsApp group.`,
        `Pick a player below (or Abstain / Mark Busy Today if you cannot participate).`,
        `Press and hold for 1.5 seconds to lock your ballot—nobody sees votes until Reveal.`,
      ],
    },
    REVEAL: {
      summary: `All ballots are in—watch the staggered reveal to see who is eliminated.`,
      steps: [
        `Tap "Open Staggered Vote Reveal" below to watch ballots flip one by one.`,
        `Share the WhatsApp Visual Dispatch card to your group chat after the verdict.`,
      ],
    },
    NIGHT: {
      summary: `Every surviving player completes a quick private check-in during ${copy.nightPhase}.`,
      steps: [
        `${copy.loyalFaction}: pick the player you suspect most for your private ledger (plus optional 1x specialist power if unlocked).`,
        `${copy.hiddenFaction}: coordinate in the Backroom tab and lock in tonight’s target.`,
        `Press and hold to lock your Night Check-In before the deadline.`,
      ],
    },
    FINALE: {
      summary: `Final verdict—decide whether any ${copy.hiddenFaction} still remain.`,
      steps: [
        config.firePitFinale
          ? `Choose "End Game" if you believe all ${copy.hiddenFaction} are gone, or pick a player to Banish Again.`
          : `Cast your final vote to eliminate the last suspected ${copy.hiddenRank}.`,
        `Press and hold to lock your final verdict.`,
      ],
    },
  };

  // Night check-ins aren't on the public player record, so use this device's own submission
  const hasDone =
    pub.phase === 'NIGHT'
      ? Boolean(bundle.mySubmissions?.nightSubmitted)
      : Boolean(me?.hasSubmittedPhase);
  const cta = ctaLabelMap[pub.phase];
  const guide = guideMap[pub.phase];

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
        <div className="flex items-center justify-between gap-2 py-1">
          <div className="flex items-center gap-2 text-sm text-success font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>All set — next update at {nextTime}</span>
          </div>
          {guide && (
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              className="text-[11px] font-mono text-ink-muted hover:text-ink flex items-center gap-1 shrink-0"
            >
              <Info className="w-3.5 h-3.5" />
              {expanded ? 'Hide' : 'Guide'}
            </button>
          )}
        </div>
      ) : cta ? (
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          aria-expanded={expanded}
          className="w-full rounded-lg bg-accent hover:opacity-95 text-white font-semibold py-2.5 px-4 text-sm transition active:scale-[0.99] flex items-center justify-between gap-2"
        >
          <span className="flex items-center gap-2">
            <Info className="w-4 h-4 shrink-0 opacity-90" />
            <span>{cta}</span>
          </span>
          <span className="flex items-center gap-1 text-[11px] font-mono opacity-90">
            <span>{expanded ? 'Hide guide' : 'What to do'}</span>
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>
      ) : null}

      {expanded && guide && (
        <div className="mt-3 pt-3 border-t border-border/70 space-y-2.5 text-xs">
          <p className="text-ink font-medium">{guide.summary}</p>
          <ul className="space-y-1.5 text-ink-muted list-disc pl-4">
            {guide.steps.map((step, idx) => (
              <li key={idx} className="leading-relaxed">
                {step}
              </li>
            ))}
          </ul>
          {pub.phase !== 'DAY_0' && (
            <button
              type="button"
              onClick={() => {
                setExpanded(false);
                onPrimaryAction();
              }}
              className="w-full rounded-lg border border-accent-2/70 bg-bg py-2 px-3 text-xs font-semibold text-accent-2 flex items-center justify-center gap-1.5 hover:bg-surface"
            >
              <ArrowDown className="w-3.5 h-3.5" />
              Go to {cta}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
