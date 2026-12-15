import React, { useEffect, useState } from 'react';
import { BookOpen, Coins, X } from 'lucide-react';
import { THEMES } from '../config/themes';
import { GameBundle, GamePhase } from '../types/game';

interface PhaseTutorialCardProps {
  bundle: GameBundle;
  /** Manually opened from the "Guide" button on the main screen */
  forceOpen?: boolean;
  onClose?: () => void;
}

const STORAGE_KEY = 'alibi_tutorial_dismissed_v1';

interface TutorialState {
  dismissedPhases: Record<string, boolean>;
  dismissedAll?: boolean;
}

function loadTutorialState(): TutorialState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { dismissedPhases: {} };
    const parsed = JSON.parse(raw) as TutorialState;
    return {
      dismissedPhases: parsed.dismissedPhases ?? {},
      dismissedAll: Boolean(parsed.dismissedAll),
    };
  } catch {
    return { dismissedPhases: {} };
  }
}

function saveTutorialState(state: TutorialState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export const PhaseTutorialCard: React.FC<PhaseTutorialCardProps> = ({
  bundle,
  forceOpen = false,
  onClose,
}) => {
  const { config, public: pub, myUid } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const phase: GamePhase = pub.phase;
  const [state, setState] = useState<TutorialState>(loadTutorialState);

  useEffect(() => {
    setState(loadTutorialState());
  }, [myUid]);

  if (phase === 'LOBBY') return null;
  const phaseKey = `${myUid}:${phase}`;
  const autoShow = !state.dismissedAll && !state.dismissedPhases[phaseKey];
  if (!forceOpen && !autoShow) return null;

  const usesGold = Boolean(config.signatureMechanicEnabled);
  const rewardLabel = usesGold ? copy.currencyName : 'Shield & Danger';

  const content: Record<
    Exclude<GamePhase, 'LOBBY'>,
    { title: string; summary: string; purpose: string; economyNote: string }
  > = {
    DAY_0: {
      title: 'Day 0 • Quick Setup',
      summary: 'Upload a selfie and answer a few fun prompts about yourself.',
      purpose: 'Your answers become anonymous clues in missions once Day 1 starts.',
      economyNote: usesGold
        ? `Clean missions earn ${copy.currencyName} to bid on perks at night.`
        : 'Winning missions cools Danger and gives 1 teammate a secret Night Shield.',
    },
    MORNING: {
      title: `${copy.morningPhase} • Briefing`,
      summary: 'Check who survived the night and see today’s teams.',
      purpose: 'Share theories in WhatsApp before today’s mission opens.',
      economyNote: usesGold
        ? `Earn ${copy.currencyName} from clean missions for tonight’s ${copy.signatureMechanicName}.`
        : 'Winning today’s mission cools Danger and enters you into tonight’s Shield draw.',
    },
    MIDDAY: {
      title: `${copy.middayPhase} • Team Mission`,
      summary: `Answer today’s challenge. ${copy.loyalFaction} try to hit the goal; ${copy.hiddenFaction} can quietly throw or sabotage it.`,
      purpose: 'Mission answers are shown afterwards — great ammo for WhatsApp!',
      economyNote: usesGold
        ? `Clean wins pay ${copy.currencyName} for tonight’s ${copy.signatureMechanicName}.`
        : 'Clean wins drop Danger by 10% and secretly give 1 teammate tonight’s Shield.',
    },
    EVENING: {
      title: `${copy.eveningPhase} • Blind Vote`,
      summary: 'Debate in WhatsApp, then cast your secret vote.',
      purpose: `Eliminate ${copy.hiddenFaction} before they outnumber you or fill the Danger Meter.`,
      economyNote: usesGold
        ? `Any extra-vote perk won with ${copy.currencyName} applies automatically.`
        : 'Check the Clues & News popups to see who picked what before voting.',
    },
    REVEAL: {
      title: 'Vote Reveal',
      summary: 'Watch the ballots flip to see who is out.',
      purpose: 'Spot voting patterns to use tomorrow.',
      economyNote: `Next up: ${copy.nightPhase} check-in.`,
    },
    NIGHT: {
      title: `${copy.nightPhase} • Private Check-In`,
      summary: 'Everyone checks in at once and marks their top suspect privately.',
      purpose: 'Everyone taps at night so nobody can spot secret night roles.',
      economyNote: usesGold
        ? `Bid ${copy.currencyName} in ${copy.signatureMechanicName} for a Shield, Extra Vote, or Peek.`
        : 'If you won tonight’s Shield from the mission, it blocks any attack automatically.',
    },
    FINALE: {
      title: 'The Finale',
      summary: 'Cast your final vote to banish a suspect or end the game.',
      purpose: `If any ${copy.hiddenFaction} remain at the end, they win.`,
      economyNote: 'All roles and awards unlock right after this vote.',
    },
    DEBRIEF: {
      title: 'Game Over • Debrief',
      summary: 'All secret roles, sabotages, and awards are now revealed.',
      purpose: 'See who fooled whom and vote to play again.',
      economyNote: 'Start a fresh game anytime from the Lobby.',
    },
  };

  const info = content[phase];
  if (!info) return null;

  const dismissPhase = () => {
    const next: TutorialState = {
      ...state,
      dismissedPhases: { ...state.dismissedPhases, [phaseKey]: true },
    };
    setState(next);
    saveTutorialState(next);
    onClose?.();
  };

  const dismissAll = () => {
    const next: TutorialState = {
      ...state,
      dismissedAll: true,
    };
    setState(next);
    saveTutorialState(next);
    onClose?.();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={info.title}
      onClick={dismissPhase}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-accent-2/60 bg-surface p-4 space-y-3 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-accent-2 font-bold">
            <BookOpen className="w-4 h-4 shrink-0" />
            <span>{info.title}</span>
          </div>
          <button
            type="button"
            onClick={dismissPhase}
            aria-label="Close phase guide"
            className="rounded-lg p-1 text-ink-muted hover:text-ink hover:bg-bg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ul className="space-y-2 text-xs leading-relaxed">
          <li className="text-ink">
            <strong>Do this:</strong> {info.summary}
          </li>
          <li className="text-ink-muted">
            <strong className="text-ink">Why:</strong> {info.purpose}
          </li>
          <li className="text-ink-muted flex items-start gap-1.5">
            <Coins className="w-3.5 h-3.5 text-accent-2 shrink-0 mt-0.5" />
            <span>
              <strong className="text-ink">{rewardLabel}:</strong> {info.economyNote}
            </span>
          </li>
        </ul>

        <div className="flex items-center justify-between pt-1">
          {!state.dismissedAll ? (
            <button
              type="button"
              onClick={dismissAll}
              className="text-[11px] font-mono text-ink-muted underline hover:text-ink"
            >
              Don&apos;t auto-show guides
            </button>
          ) : (
            <span className="text-[11px] text-ink-muted">Tap Guide anytime</span>
          )}
          <button
            type="button"
            onClick={dismissPhase}
            className="rounded-lg bg-accent text-white px-4 py-1.5 text-xs font-semibold"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
