import { isOneVoteFinale, namesPerBallot } from '../../server/src/game/finalVote.ts';
import React, { useEffect, useState } from 'react';
import { BookOpen, Coins, X } from 'lucide-react';
import { THEMES } from '../config/themes';
import { hasDangerMeter, isV10, isV11 } from '../config/unlocks';
import { phaseEntrySeenKey } from '../../server/src/game/hybridEndgame.ts';
import { GameBundle, GamePhase } from '../types/game';

interface PhaseTutorialCardProps {
  bundle: GameBundle;
  /** Manually opened from the "Guide" button on the main screen */
  forceOpen?: boolean;
  /** Suppress auto-show (e.g., while the first-start welcome intro is visible) */
  suppressAuto?: boolean;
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
  suppressAuto = false,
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
  const isV8 = (config.rulesVersion ?? 0) >= 8;
  const hasShortlist = isV8 && Array.isArray(pub.shortlistUids) && pub.shortlistUids.length > 0;
  const hasReloadWarning = isV8 && Boolean(pub.piercingBulletReady);
  // Rules v8 persists seen flags per ${gameId}:d${day}:${phase}
  const phaseKey = isV8
    ? phaseEntrySeenKey(pub.gameId, Number(pub.day || 0), phase)
    : `${myUid}:${phase}`;
  const isFirstVisitForPhase = isV8
    ? !state.dismissedPhases[phaseKey] &&
      (!state.dismissedPhases[`${myUid}:${phase}`] ||
        (phase === 'MIDDAY' && pub.day === 2 && hasShortlist) ||
        hasReloadWarning ||
        phase === 'FINALE')
    : !state.dismissedPhases[phaseKey];
  const autoShow = !suppressAuto && !state.dismissedAll && isFirstVisitForPhase;
  // Never on its own at the end: it would cover the final reveal
  if (!forceOpen && (!autoShow || phase === 'DEBRIEF')) return null;

  const usesGoldBid = Boolean(config.signatureMechanicEnabled) && config.theme !== 'pirates';
  const usesHelm = Boolean(config.signatureMechanicEnabled) && config.theme === 'pirates';
  const usesShieldDraw = !isV8 && !usesGoldBid && Boolean(config.missionStakes);
  const hasMissionSquad = Boolean(config.missionSquad);
  const rewardLabel = usesGoldBid
    ? copy.currencyName
    : usesHelm
      ? copy.signatureMechanicName
      : isV8
        ? 'Rewards'
        : usesShieldDraw
          ? `Shield & ${copy.dangerMeterName}`
          : copy.dangerMeterName;

  const content: Record<
    Exclude<GamePhase, 'LOBBY'>,
    { title: string; summary: string; purpose: string; economyNote: string }
  > = {
    DAY_0: {
      title: 'Day 0 • Quick Setup',
      summary: 'Upload a selfie and answer 2 quick zero-recall prompts.',
      purpose: 'Your answers become anonymous Question + Answer cards in early missions.',
      economyNote: isV8
        ? 'Missions can win you secret one-use rewards (Tools), such as a shield or a double vote.'
        : usesGoldBid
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
          : isV8
            ? hasDangerMeter(config)
              ? `Failed missions push ${copy.dangerMeterName} up. At 100%, they earn an attack that beats shields (Shield-Piercing Bullet).`
              : 'A failed mission adds a name to the list of players who can be attacked (Shortlist).'
            : usesShieldDraw
              ? `Winning today’s mission cools ${copy.dangerMeterName} and enters your squad into tonight’s Shield draw.`
              : `Clean missions cool ${copy.dangerMeterName}; sabotaged missions push it up.`,
    },
    MIDDAY: {
      title:
        hasReloadWarning
          ? 'Warning • A Stronger Attack'
          : isV8 && pub.day === 2 && hasShortlist
            ? 'Who Can Be Attacked (Shortlist)'
            : `${copy.middayPhase} • Team Mission`,
      summary: hasReloadWarning
        ? `${copy.dangerMeterName} hit 100% and reset to 40%, so they have an attack that shields can’t stop (Shield-Piercing Bullet).`
        : isV8 && pub.day === 2 && hasShortlist
          ? `${copy.hiddenFaction} can only attack players on this public list (Shortlist) tonight. They chose the names, and one may be one of their own as cover.`
          : hasMissionSquad
            ? `Squad members answer today’s challenge (${copy.hiddenFaction} can quietly sabotage). Anyone not picked watches (Observer) and predicts how it goes (Watchtower)${isV11(config) ? '' : ', and vote in tomorrow’s Draft'}.`
            : `Answer today’s challenge. ${copy.loyalFaction} try to hit the goal; ${copy.hiddenFaction} can quietly throw or sabotage it.`,
      purpose: isV8
        ? 'Every mission choice button shows the exact pass requirement and consequence.'
        : config.missionChoices !== false
          ? 'Mission answers are shown afterwards — great ammo for WhatsApp!'
          : 'Squad results narrow down who could have sabotaged.',
      economyNote: isV8
        ? hasDangerMeter(config)
          ? `${copy.dangerMeterName} only moves up. Passing can earn a private clue (Blurry Intel) and one-use rewards (Tools).`
          : 'Passing can earn a private clue (Blurry Intel) and one-use rewards (Tools). A failure adds a name to the list of players who can be attacked (Shortlist).'
        : usesGoldBid
          ? `Clean wins pay ${copy.currencyName} for tonight’s ${copy.signatureMechanicName}.`
          : usesShieldDraw
            ? `Clean wins cool ${copy.dangerMeterName} and secretly draw 1 Night Shield per night.`
            : `Clean wins cool ${copy.dangerMeterName}; sabotage pushes it toward 100%.`,
    },
    EVENING: {
      title: `${copy.eveningPhase} • Blind Vote`,
      summary:
        isV8 && pub.day === 1
          ? 'Day 1 requires a strict >50% majority of living players to banish someone. If nobody hits majority, no one leaves. Every ballot is revealed afterwards.'
          : isV11(config)
            ? 'Debate in WhatsApp, then cast your secret vote. A tie goes to a one-hour revote, and sides are revealed in the morning.'
            : 'Debate in WhatsApp, then cast your secret vote.',
      purpose: `Eliminate ${copy.hiddenFaction} before they outnumber you or reach the Finale.`,
      economyNote: usesGoldBid
        ? `Any extra-vote perk won with ${copy.currencyName} applies automatically.`
        : config.evidenceAids
          ? 'Evidence mode is ON: check each player’s track record on the ballot and the Case File in Records.'
          : 'Check Who Picked What and any private clue (Blurry Intel) before locking in your vote.',
    },
    REVEAL: {
      title: 'Vote Reveal',
      summary: 'Watch the ballots flip to see who is out.',
      purpose: 'Spot voting patterns to use tomorrow.',
      economyNote: `Next up: ${copy.nightPhase} check-in.`,
    },
    NIGHT: {
      title: `${copy.nightPhase} • Private Check-In`,
      summary: isV11(config)
        ? 'One five-second tap before you put your phone down: guess what the night will bring.'
        : 'Everyone checks in at once and marks their top suspect privately.',
      purpose: 'Everyone taps at night so nobody can spot secret night roles.',
      economyNote: isV8
        ? pub.day <= 1
          ? 'No attacks on Night 1. Tonight only decides who can be attacked tomorrow (Shortlist).'
          : 'If you hold an investigating reward, use it before morning.'
        : usesGoldBid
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
      title:
        isOneVoteFinale(config)
          ? 'Finale • One Last Vote'
          : pub.endgameMode === 'final_dossier'
          ? 'Finale • The Final Dossier'
          : pub.endgameMode === 'fire_pit'
            ? Number(pub.firePitStep || 1) >= 2
              ? 'Finale • Trust the Room or Banish'
              : 'Finale • 2-Step Fire Pit'
            : 'The Finale',
      summary:
        isOneVoteFinale(config)
          ? `Name ${namesPerBallot(pub) === 1 ? 'one suspect' : `${namesPerBallot(pub)} suspects`}. The most-named go, then sides are revealed one at a time.`
          : pub.endgameMode === 'final_dossier'
          ? `Name ${Math.max(1, Number(pub.dossierTargetCount || 2))} suspects — the Top ${
              pub.dossierArrestCount ||
              (Math.max(1, Number(pub.dossierTargetCount || 2)) >= 3
                ? Math.max(1, Number(pub.dossierTargetCount || 2)) + 1
                : Math.max(1, Number(pub.dossierTargetCount || 2)))
            } are arrested simultaneously.`
          : pub.endgameMode === 'fire_pit'
            ? Number(pub.firePitStep || 1) >= 2
              ? isV10(config)
                ? 'Trust the Room if you think they are all gone, or banish one more. Banishing an innocent player when they are all gone loses.'
                : 'Choose Trust the Room (>50% reveals immediately) or name 1 Final Suspect before roles reveal.'
              : isV10(config)
                ? 'Banish one player. If 3+ remain, their side stays secret and you decide: trust the room, or banish again.'
                : 'One final banishment vote (with tie runoff). If 3+ remain afterwards, you move to Trust the Room vs. 1 Final Suspect.'
            : config.firePitFinale
              ? 'Vote to banish another suspect or end the game if you think every traitor is gone.'
              : 'Cast your final vote to banish a suspect.',
      purpose: `Catch every remaining ${copy.hiddenRank} to win — miss even one and ${copy.hiddenFaction} take it.`,
      economyNote: 'All roles and Debrief awards unlock right after this vote.',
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
