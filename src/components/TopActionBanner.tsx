import React from 'react';
import { CheckCircle2, Clock, HelpCircle, Info } from 'lucide-react';
import { THEMES } from '../config/themes';
import { useCountdown } from '../hooks/useCountdown';
import { GameBundle } from '../types/game';

interface TopActionBannerProps {
  bundle: GameBundle;
  /** Extra lines inside the card, e.g. who's still to go */
  children?: React.ReactNode;
  /** Optional handler to open the concise phase guide popup */
  onOpenGuide?: () => void;
}

export const TopActionBanner: React.FC<TopActionBannerProps> = ({
  bundle,
  children,
  onOpenGuide,
}) => {
  const { config, public: pub, myUid } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const countdown = useCountdown(pub.phaseEndsAt, pub.paused);
  const me = pub.players[myUid];

  const nextTime = new Date(pub.phaseEndsAt).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  const phaseLabelMap: Record<string, string> = {
    LOBBY: 'Lobby',
    DAY_0: 'Day 0 Setup',
    MORNING: copy.morningPhase,
    MIDDAY: copy.middayPhase,
    EVENING: copy.eveningPhase,
    REVEAL: 'Vote Reveal',
    NIGHT: copy.nightPhase,
    FINALE: 'Finale',
    DEBRIEF: 'Debrief',
  };

  // Night check-ins aren't on the public player record, so use this device's own submission
  const hasDone =
    pub.phase === 'NIGHT'
      ? Boolean(bundle.mySubmissions?.nightSubmitted)
      : Boolean(me?.hasSubmittedPhase);

  if (pub.phase === 'LOBBY' || pub.phase === 'DEBRIEF') return null;

  const alive = me?.status === 'ACTIVE' || me?.status === 'COMPROMISED';
  const inSquad = pub.currentSquads?.some((sq) => sq.memberUids.includes(myUid));
  const watching = !inSquad && (pub.currentObservers || []).includes(myUid);
  const canVote =
    me?.status === 'ACTIVE' ||
    (me?.status === 'COMPROMISED' &&
      (pub.phase === 'FINALE' ||
        Object.keys(pub.players).length <= 7 ||
        Object.values(pub.players).filter((p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED')
          .length <= 3));
  const actionPhase =
    pub.phase === 'DAY_0' ||
    (pub.phase === 'MIDDAY' && alive && (inSquad || watching)) ||
    ((pub.phase === 'EVENING' || pub.phase === 'FINALE') && canVote && !me?.busyToday && !(pub.phase === 'EVENING' && me?.silenced)) ||
    (pub.phase === 'NIGHT' && alive);
  const needsAction = actionPhase && !hasDone && !pub.paused;

  // Concise one-line status prompt
  let headline: string;
  if (pub.paused) headline = 'Paused by organiser.';
  else if (!alive && pub.phase !== 'DAY_0')
    headline = `You're out — follow along in ${copy.eliminatedZone}.`;
  else if (hasDone && actionPhase) {
    headline =
      pub.phase === 'EVENING' || pub.phase === 'FINALE'
        ? `Voted: ${
            bundle.mySubmissions?.voteTargetUid
              ? pub.players[bundle.mySubmissions.voteTargetUid]?.displayName
              : pub.phase === 'FINALE' && config.firePitFinale
              ? 'End Game'
              : 'Skipped'
          } (editable until ${nextTime})`
        : pub.phase === 'NIGHT'
        ? `Night check-in locked (editable until ${nextTime})`
        : watching
        ? `Prediction in (editable until ${nextTime})`
        : `Mission locked in (editable until ${nextTime})`;
  } else if (pub.phase === 'MORNING') headline = `Check News & Clues · Mission opens ${nextTime}.`;
  else if (pub.phase === 'MIDDAY' && watching) headline = "You're watching today: make your prediction below.";
  else if (pub.phase === 'MIDDAY' && !inSquad) headline = `Resting today · Vote opens ${nextTime}.`;
  else if (pub.phase === 'MIDDAY') headline = 'Lock in your mission below.';
  else if (pub.phase === 'EVENING' && me?.silenced) headline = 'You’re silenced: no vote this evening. Make your case in WhatsApp.';
  else if (pub.phase === 'EVENING' && (pub.eveningRunoffUids?.length ?? 0) > 1)
    headline = 'Runoff: nobody had a majority. Vote again below.';
  else if (pub.phase === 'EVENING') headline = 'Cast your secret vote below.';
  else if (pub.phase === 'REVEAL') headline = `Ballots are in · ${copy.nightPhase} at ${nextTime}.`;
  else if (pub.phase === 'NIGHT') headline = 'Lock your quick night check-in below.';
  else if (pub.phase === 'FINALE') {
    const runoff =
      config.firePitFinale && Array.isArray(pub.firePitRunoffUids) && pub.firePitRunoffUids.length > 1
        ? pub.firePitRunoffUids
        : null;
    headline = runoff
      ? `Fire-Pit revote runoff: pick between ${runoff.map((u) => pub.players[u]?.displayName || 'Player').join(' & ')}.`
      : 'Cast your final vote below.';
  }
  else headline = 'Complete your Day 0 setup below.';

  const phaseMoodClass =
    pub.phase === 'MORNING' || pub.phase === 'MIDDAY'
      ? 'border-t-[3px] border-t-accent-2 bg-gradient-to-b from-accent-2/10 to-transparent'
      : pub.phase === 'EVENING' || pub.phase === 'REVEAL' || pub.phase === 'FINALE'
        ? 'border-t-[3px] border-t-accent bg-gradient-to-b from-accent/10 to-transparent'
        : pub.phase === 'NIGHT'
          ? 'border-t-[3px] border-t-indigo-400/70 bg-gradient-to-b from-indigo-500/10 to-transparent'
          : 'border-t-[3px] border-t-border';

  return (
    <div
      className={`rounded-xl border px-3 py-2 transition ${phaseMoodClass} ${
        needsAction
          ? 'border-accent bg-surface-alt'
          : hasDone && actionPhase
          ? 'border-success/50 bg-surface'
          : 'border-border bg-surface'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-mono uppercase tracking-wider text-accent-2 font-bold">
          {phaseLabelMap[pub.phase] ?? pub.phase}
        </span>
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1 text-[11px] font-mono text-ink-muted">
            <Clock className="w-3 h-3" />
            {pub.paused ? 'PAUSED' : `${countdown} · ${nextTime}`}
          </span>
          {onOpenGuide && (
            <button
              type="button"
              onClick={onOpenGuide}
              aria-label="How this phase works"
              className="text-ink-muted hover:text-accent-2 active:scale-[0.94] transition"
            >
              <HelpCircle className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 text-xs mt-1">
        {hasDone && actionPhase ? (
          <CheckCircle2 className="alibi-sealed-pop w-3.5 h-3.5 shrink-0 text-success" />
        ) : (
          <Info className={`w-3.5 h-3.5 shrink-0 ${needsAction ? 'text-accent' : 'text-ink-muted'}`} />
        )}
        <p className={`truncate ${needsAction ? 'text-ink font-semibold' : 'text-ink-muted'}`}>{headline}</p>
      </div>

      {children && <div className="mt-1.5 pt-1.5 border-t border-border/60">{children}</div>}
    </div>
  );
};
