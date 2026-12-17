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
  if (phase === 'DAY_0' && !forceOpen) return null;
  const phaseKey = `${myUid}:${phase}`;
  const autoShow = !state.dismissedAll && !state.dismissedPhases[phaseKey];
  if (!forceOpen && !autoShow) return null;

  const usesGoldBid = Boolean(config.signatureMechanicEnabled) && config.theme !== 'pirates';
  const usesHelm = Boolean(config.signatureMechanicEnabled) && config.theme === 'pirates';
  const usesShieldDraw = !usesGoldBid && Boolean(config.missionStakes);
  const hasMissionSquad = Boolean(config.missionSquad);
  const rewardLabel = usesGoldBid
    ? copy.currencyName
    : usesHelm
      ? copy.signatureMechanicName
      : usesShieldDraw
        ? 'Shield & Danger'
        : copy.dangerMeterName;

  const content: Record<
    Exclude<GamePhase, 'LOBBY'>,
    { title: string; summary: string; purpose: string; economyNote: string }
  > = {
    DAY_0: {
      title: 'Day 0 • Quick Setup',
      summary: 'Upload a selfie and answer a few fun prompts about yourself.',
      purpose: 'Your answers become anonymous clues in missions once Day 1 starts.',
      economyNote: usesGoldBid
        ? `Clean missions earn ${copy.currencyName} to bid on perks in ${copy.signatureMechanicName}.`
        : usesShieldDraw
          ? `Winning missions cools ${copy.dangerMeterName} and draws 1 secret Night Shield per night.`
          : `Winning missions cleanly cools ${copy.dangerMeterName} and keeps ${copy.hiddenFaction} from hitting 100%.`,
    },
    MORNING: {
      title: `${copy.morningPhase} • Briefing`,
      summary: 'Check who survived the night and see today’s teams.',
      purpose: 'Share theories in WhatsApp before today’s mission opens.',
      economyNote: usesGoldBid
        ? `Earn ${copy.currencyName} from clean missions for tonight’s ${copy.signatureMechanicName}.`
        : usesHelm
          ? 'The rotating Captain sets today’s squads and breaks tied votes.'
          : usesShieldDraw
            ? `Winning today’s mission cools ${copy.dangerMeterName} and enters your squad into tonight’s Shield draw.`
            : `Clean missions cool ${copy.dangerMeterName}; sabotaged missions push it up.`,
    },
    MIDDAY: {
      title: `${copy.middayPhase} • Team Mission`,
      summary: hasMissionSquad
        ? `Squad members answer today’s challenge (${copy.hiddenFaction} can quietly sabotage). Any Observers watch from the Watchtower, can play along, and vote in tomorrow’s Draft.`
        : `Answer today’s challenge. ${copy.loyalFaction} try to hit the goal; ${copy.hiddenFaction} can quietly throw or sabotage it.`,
      purpose:
        config.missionChoices !== false
          ? 'Mission answers are shown afterwards — great ammo for WhatsApp!'
          : 'Squad results narrow down who could have sabotaged.',
      economyNote: usesGoldBid
        ? `Clean wins pay ${copy.currencyName} for tonight’s ${copy.signatureMechanicName}.`
        : usesShieldDraw
          ? `Clean wins cool ${copy.dangerMeterName} and secretly draw 1 Night Shield per night.`
          : `Clean wins cool ${copy.dangerMeterName}; sabotage pushes it toward 100%.`,
    },
    EVENING: {
      title: `${copy.eveningPhase} • Blind Vote`,
      summary: 'Debate in WhatsApp, then cast your secret vote.',
      purpose: `Eliminate ${copy.hiddenFaction} before they outnumber you or fill ${copy.dangerMeterName}.`,
      economyNote: usesGoldBid
        ? `Any extra-vote perk won with ${copy.currencyName} applies automatically.`
        : config.evidenceAids
          ? 'Evidence mode is ON: check each player’s track record on the ballot and the Case File in Records.'
          : 'Check the Clues & News popups before locking in your vote.',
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
      economyNote: usesGoldBid
        ? `Bid ${copy.currencyName} in ${copy.signatureMechanicName} for a Shield, Extra Vote, or Peek.`
        : usesShieldDraw
          ? 'If you won tonight’s Night Shield from a clean mission, it blocks any attack automatically.'
          : config.specialistsEnabled
            ? 'Specialists can also use their one-off power during check-in.'
            : config.suspicionBoard !== false
              ? 'Everyone’s private suspect picks feed tomorrow’s anonymous Suspicion Board.'
              : 'Your private suspect pick is saved to your personal Ledger.',
    },
    FINALE: {
      title: 'The Finale',
      summary: config.firePitFinale
        ? 'Vote to banish another suspect or end the game if you think every traitor is gone.'
        : 'Cast your final vote to banish a suspect.',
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
