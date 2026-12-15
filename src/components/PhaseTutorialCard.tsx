import React, { useEffect, useState } from 'react';
import { BookOpen, Coins, X } from 'lucide-react';
import { THEMES } from '../config/themes';
import { GameBundle, GamePhase } from '../types/game';

interface PhaseTutorialCardProps {
  bundle: GameBundle;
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

export const PhaseTutorialCard: React.FC<PhaseTutorialCardProps> = ({ bundle }) => {
  const { config, public: pub, myUid } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const phase: GamePhase = pub.phase;
  const [state, setState] = useState<TutorialState>(loadTutorialState);

  useEffect(() => {
    setState(loadTutorialState());
  }, [myUid]);

  if (phase === 'LOBBY') return null;
  const phaseKey = `${myUid}:${phase}`;
  if (state.dismissedAll || state.dismissedPhases[phaseKey]) return null;

  const usesGold = Boolean(config.signatureMechanicEnabled);
  const rewardLabel = usesGold ? copy.currencyName : 'Mission Rewards & Shields';

  const content: Record<
    Exclude<GamePhase, 'LOBBY'>,
    { title: string; summary: string; purpose: string; economyNote: string }
  > = {
    DAY_0: {
      title: 'Welcome to Day 0 • Pre-Game Dossier',
      summary:
        'Upload your selfie, set your role preference, and answer a few quick ice-breaker prompts.',
      purpose:
        'Your answers become clues in upcoming social missions and help deal balanced secret roles before Day 1 begins.',
      economyNote: usesGold
        ? `Once Day 1 starts, clean missions earn ${copy.currencyName} that you can spend at Nightfall on shields, extra votes, or intel.`
        : 'Once Day 1 starts, winning missions cools the Danger Meter and secretly awards 1 teammate tonight’s Night Shield.',
    },
    MORNING: {
      title: `${copy.morningPhase} • Overnight Report`,
      summary:
        'See who survived the night, today’s teams, and any clues from yesterday.',
      purpose:
        'Read the briefing and drop theories in your WhatsApp group before the daily mission opens.',
      economyNote: usesGold
        ? `Check your ${copy.currencyName} balance in the header—clean missions add to your stash for tonight’s ${copy.signatureMechanicName}.`
        : 'Winning today’s mission cools the Danger Meter and enters your team into tonight’s secret Shield draw.',
    },
    MIDDAY: {
      title: `${copy.middayPhase} • Team Mission`,
      summary:
        `Complete today’s quick challenge with your team. ${copy.loyalFaction} want to hit the mission goal; ${copy.hiddenFaction} can subtly throw it or sabotage it.`,
      purpose:
        'Winning cools the Danger Meter and reveals who picked what so you have real clues to discuss in WhatsApp.',
      economyNote: usesGold
        ? `Every clean mission earns you ${copy.currencyName}. Save it for ${copy.nightPhase} to bid on Shields, +1 Vote daggers, or peeks.`
        : 'When your team wins cleanly, Danger drops by 10% and one teammate secretly receives a Shield that blocks tonight’s attack.',
    },
    EVENING: {
      title: `${copy.eveningPhase} • Blind Elimination Vote`,
      summary:
        'Debate in WhatsApp using today’s mission answers and "What we know", then cast your secret ballot.',
      purpose:
        `Eliminate ${copy.hiddenFaction} before they outnumber you or push the Danger Meter to 100%.`,
      economyNote: usesGold
        ? `If you won an extra-vote perk with ${copy.currencyName} last night, it boosts your ballot weight automatically.`
        : 'Review who picked what in today’s mission — did someone deliberately answer wrong to make the team fail?',
    },
    REVEAL: {
      title: 'Vote Reveal • Live Ballot Flip',
      summary:
        'Watch the ballots flip and find out who was eliminated—and whether they were friend or foe.',
      purpose:
        'Note who voted for whom in Records & Vote-Audit to spot alliances and bluffs tomorrow.',
      economyNote: usesGold
        ? `Survive the vote and get ready to spend your ${copy.currencyName} in ${copy.nightPhase}.`
        : `Survive the vote and head into ${copy.nightPhase} for your 10-second private check-in.`,
    },
    NIGHT: {
      title: `${copy.nightPhase} • Private Check-In`,
      summary:
        'Every active player checks in at the same time (mark who you suspect most privately).',
      purpose:
        'Everyone submits at night so nobody can tell who has a secret night role.',
      economyNote: usesGold
        ? `Spend your ${copy.currencyName} in ${copy.signatureMechanicName} to bid for a Night Shield, Extra Vote, or Intel Peek.`
        : 'If you secretly won tonight’s Shield from the mission, it automatically protects you from any attack tonight!',
    },
    FINALE: {
      title: 'The Finale • Final Reckoning',
      summary:
        'Only a few players remain. Cast your decisive vote to banish a final suspect or end the game.',
      purpose:
        `If any ${copy.hiddenFaction} survive to the end, they steal the victory!`,
      economyNote: 'All secret roles, clues, and detective picks unlock at Debrief.',
    },
    DEBRIEF: {
      title: 'Game Over • Full Debrief',
      summary:
        'All secret roles, sabotages, night actions, and awards are now unlocked.',
      purpose:
        'Review the timeline, see who fooled whom, and check your Detective & Win-Rate stats in Records.',
      economyNote: 'Thanks for playing! Vote to play again or start a rematch from the Lobby anytime.',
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
  };

  const dismissAll = () => {
    const next: TutorialState = {
      ...state,
      dismissedAll: true,
    };
    setState(next);
    saveTutorialState(next);
  };

  return (
    <div className="rounded-xl border border-accent-2/60 bg-surface-alt/90 p-3.5 space-y-2 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-accent-2 font-bold">
          <BookOpen className="w-4 h-4 shrink-0" />
          <span>First-Time Phase Guide • {info.title}</span>
        </div>
        <button
          type="button"
          onClick={dismissPhase}
          aria-label="Dismiss phase tutorial"
          className="rounded p-1 text-ink-muted hover:text-ink hover:bg-bg"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <p className="text-xs text-ink leading-relaxed">
        <strong>What happens:</strong> {info.summary}
      </p>
      <p className="text-xs text-ink-muted leading-relaxed">
        <strong className="text-ink">Goal:</strong> {info.purpose}
      </p>
      <p className="text-xs text-ink-muted leading-relaxed flex items-start gap-1.5">
        <Coins className="w-3.5 h-3.5 text-accent-2 shrink-0 mt-0.5" />
        <span>
          <strong className="text-ink">{rewardLabel}:</strong> {info.economyNote}
        </span>
      </p>

      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          onClick={dismissAll}
          className="text-[11px] font-mono text-ink-muted underline hover:text-ink"
        >
          Skip all tutorials
        </button>
        <button
          type="button"
          onClick={dismissPhase}
          className="rounded-lg bg-accent text-white px-3 py-1 text-xs font-semibold"
        >
          Got it
        </button>
      </div>
    </div>
  );
};
