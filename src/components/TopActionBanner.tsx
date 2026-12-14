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
    MORNING: 'See today’s squads',
    MIDDAY: 'Go to my mission',
    EVENING: 'Go to my vote',
    REVEAL: 'Go to the reveal',
    NIGHT: 'Go to my night check-in',
    FINALE: 'Go to the final vote',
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
        `Check the Ledger tab to view your secret role (and remember: ${copy.hiddenFaction} can tap the top-left logo to toggle Cover ID).`,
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
        `Pick a player below (or skip the vote, or mark yourself away today if you can't take part).`,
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

  const alive = me?.status === 'ACTIVE' || me?.status === 'COMPROMISED';
  const inSquad = pub.currentSquads?.some((sq) => sq.memberUids.includes(myUid));
  const canVote =
    me?.status === 'ACTIVE' ||
    (me?.status === 'COMPROMISED' &&
      (pub.phase === 'FINALE' ||
        Object.keys(pub.players).length <= 7 ||
        Object.values(pub.players).filter((p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED')
          .length <= 3));
  // Does this player have something to lock in right now?
  const actionPhase =
    pub.phase === 'DAY_0' ||
    (pub.phase === 'MIDDAY' && alive && inSquad) ||
    ((pub.phase === 'EVENING' || pub.phase === 'FINALE') && canVote && !me?.busyToday) ||
    (pub.phase === 'NIGHT' && alive);
  const needsAction = actionPhase && !hasDone && !pub.paused;

  // Plain-language status line: what this player should do now
  let headline: string;
  if (pub.paused) headline = 'The game is paused. Nothing to do until the organiser resumes it.';
  else if (!alive && pub.phase !== 'DAY_0')
    headline = `You're out of the game. You can still follow along and chat in ${copy.eliminatedZone}.`;
  else if (hasDone && actionPhase) {
    headline =
      pub.phase === 'EVENING' || pub.phase === 'FINALE'
        ? `Your vote is in: ${
            bundle.mySubmissions?.voteTargetUid
              ? pub.players[bundle.mySubmissions.voteTargetUid]?.displayName
              : pub.phase === 'FINALE' && config.firePitFinale
              ? 'End Game'
              : 'no one (skipped)'
          }. You can change it until ${nextTime}.`
        : pub.phase === 'NIGHT'
        ? `Check-in locked. ${copy.morningPhase} comes at ${nextTime}.`
        : `Locked in. Results at ${nextTime}.`;
  } else if (pub.phase === 'MORNING')
    headline = `Nothing to lock in yet. Read the news and check your squad. ${copy.middayPhase} opens at ${nextTime}.`;
  else if (pub.phase === 'REVEAL') headline = `Votes are in. Watch the reveal below. ${copy.nightPhase} starts at ${nextTime}.`;
  else if (pub.phase === 'MIDDAY' && !inSquad) headline = `You're not in a squad today. Nothing to do until ${copy.eveningPhase} at ${nextTime}.`;
  else if ((pub.phase === 'EVENING' || pub.phase === 'FINALE') && me?.busyToday)
    headline = "You're marked away today, so your vote is skipped.";
  else if ((pub.phase === 'EVENING' || pub.phase === 'FINALE') && !canVote)
    headline = "Compromised players can't vote today. Follow the discussion instead.";
  else headline = guide?.summary ?? '';

  const deadlineLabel =
    pub.phase === 'MORNING' || pub.phase === 'REVEAL' ? `Next phase ${nextTime}` : `Closes ${nextTime}`;

  return (
    <div
      className={`rounded-xl border p-3.5 transition ${
        needsAction
          ? 'border-accent bg-surface-alt shadow-lg'
          : hasDone && actionPhase
          ? 'border-success/50 bg-surface'
          : 'border-border bg-surface'
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="text-xs font-mono uppercase tracking-wider text-accent-2 font-bold">
          {phaseLabelMap[pub.phase] ?? pub.phase}
        </span>
        <span className="flex items-center gap-1 text-xs font-mono text-ink-muted">
          <Clock className="w-3.5 h-3.5" />
          {pub.paused ? 'PAUSED' : `${deadlineLabel} · ${countdown} left`}
        </span>
      </div>

      <div className="flex items-start gap-2 text-sm">
        {hasDone && actionPhase ? (
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-success" />
        ) : (
          <Info className={`w-4 h-4 shrink-0 mt-0.5 ${needsAction ? 'text-accent' : 'text-ink-muted'}`} />
        )}
        <p className={needsAction ? 'text-ink font-semibold' : 'text-ink'}>{headline}</p>
      </div>

      {(needsAction || pub.phase === 'REVEAL') && cta && pub.phase !== 'DAY_0' && (
        <button
          type="button"
          onClick={onPrimaryAction}
          className={`mt-3 w-full rounded-lg font-semibold py-2.5 px-4 text-sm transition active:scale-[0.99] flex items-center justify-center gap-2 ${
            needsAction ? 'bg-accent text-white' : 'border border-accent-2/70 text-accent-2'
          }`}
        >
          <ArrowDown className="w-4 h-4" />
          {cta}
        </button>
      )}

      {guide && (
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          aria-expanded={expanded}
          className="mt-2 text-[11px] font-mono text-ink-muted hover:text-ink flex items-center gap-1"
        >
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          {expanded ? 'Hide how this phase works' : 'How this phase works'}
        </button>
      )}

      {expanded && guide && (
        <div className="mt-2 pt-2 border-t border-border/70 space-y-2 text-xs">
          <p className="text-ink font-medium">{guide.summary}</p>
          <ul className="space-y-1.5 text-ink-muted list-disc pl-4">
            {guide.steps.map((step, idx) => (
              <li key={idx} className="leading-relaxed">
                {step}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
