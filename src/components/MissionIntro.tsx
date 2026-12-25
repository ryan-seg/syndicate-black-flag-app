import React, { useEffect, useState } from 'react';
import { BookOpen, LoaderPinwheel } from 'lucide-react';
import type { GameBundle } from '../types/game';
import { missionGuide, missionTitle, type MissionGuide } from '../services/missionGuide';
import {
  HOLD_MS,
  MISSION_SPIN_MS,
  introSeen,
  markIntroSeen,
  markSpinSeen,
  missionSlices,
  missionSpinOf,
  spinOf,
  spinSeen,
} from '../services/wheel';
import { NameWheel } from './NameWheel';

const GuideLines: React.FC<{ guide: MissionGuide }> = ({ guide }) => (
  <dl className="space-y-1.5 text-xs text-ink">
    {(
      [
        ['Do', guide.play],
        ['Pass', guide.pass],
        ['Win', guide.win],
        ['Watch out', guide.watchOut],
        ['If it fails', guide.fail],
      ] as const
    ).map(([label, text]) => (
      <div key={label}>
        <dt className="inline font-bold text-accent-2">{label}: </dt>
        <dd className="inline">{text.charAt(0).toUpperCase() + text.slice(1)}</dd>
      </div>
    ))}
  </dl>
);

const button = 'w-full rounded-lg bg-accent text-white font-semibold py-2.5 text-sm';

/** Whether this phone still has today's introduction to go through, before the mission itself. */
export function introWaiting(bundle: GameBundle): boolean {
  const { public: pub } = bundle;
  const id = pub.currentSquads?.[0]?.missionId;
  return Boolean(id && missionTitle(id) && !bundle.mySubmissions.missionSubmitted && !introSeen(pub.gameId, pub.day, id));
}

/**
 * Shown before today's mission: the wheel picks it, a short card explains it, and then any name draw
 * it needs. Afterwards the mission shows, with the explanation a tap away.
 */
export const MissionIntro: React.FC<{ bundle: GameBundle; onSeen: () => void; children: React.ReactNode }> = ({
  bundle,
  onSeen,
  children,
}) => {
  const { public: pub, myUid } = bundle;
  const squad = pub.currentSquads.find((s) => s.memberUids.includes(myUid)) ?? pub.currentSquads[0];
  const missionId = String(squad?.missionId ?? '');
  const guide = missionGuide(missionId, squad?.memberUids.length ?? 0, bundle);
  const spin = missionSpinOf(bundle);
  const [step, setStep] = useState<'start' | 'spin' | 'landed' | 'guide' | 'names'>(spin ? 'start' : 'guide');
  const [named, setNamed] = useState(false);
  useEffect(() => {
    if (step !== 'landed') return;
    const t = window.setTimeout(() => setStep('guide'), HOLD_MS);
    return () => window.clearTimeout(t);
  }, [step]);

  if (!guide) return <>{children}</>;
  if (!introWaiting(bundle)) {
    return (
      <>
        <details className="rounded-xl border border-border bg-surface px-3 py-2">
          <summary className="cursor-pointer text-xs font-semibold text-ink-muted">How {guide.title} works</summary>
          <div className="pt-2">
            <GuideLines guide={guide} />
          </div>
        </details>
        {children}
      </>
    );
  }

  const waiting = [spinOf(pub, pub.day, 'hotspot'), spinOf(pub, pub.day, 'team')].find((s) => s && !spinSeen(pub.gameId, s));
  // Kept on screen after it lands, when it no longer counts as waiting
  const names = waiting ?? (step === 'names' ? spinOf(pub, pub.day, 'hotspot') ?? spinOf(pub, pub.day, 'team') : null);
  const finish = () => {
    markIntroSeen(pub.gameId, pub.day, missionId);
    onSeen();
  };
  return (
    <section className="rounded-xl border border-accent-2 bg-surface p-4 space-y-3" aria-label="Today’s mission">
      <div className="flex items-center gap-2 text-xs font-mono uppercase font-bold text-accent-2">
        {step === 'guide' ? <BookOpen className="w-4 h-4" /> : <LoaderPinwheel className="w-4 h-4" />}
        {step === 'names' ? (names?.kind === 'hotspot' ? 'Who’s on the spot?' : 'Today’s team') : 'Today’s mission'}
      </div>
      {step === 'start' && (
        <>
          <p className="text-sm text-ink">The wheel decides what you play today. Everyone sees the same spin.</p>
          <button type="button" className={button} onClick={() => setStep('spin')}>
            Spin the wheel
          </button>
        </>
      )}
      {spin && (step === 'spin' || step === 'landed') && (
        <NameWheel
          spin={missionSlices(spin)}
          nameOf={(slice) => (missionTitle(slice.split('#')[0]) ?? 'Mission').replace(/^The /, '')}
          onDone={() => setStep('landed')}
          ms={MISSION_SPIN_MS}
          maxChars={14}
        />
      )}
      {step === 'guide' && (
        <>
          <h3 className="font-display text-lg font-bold text-ink">{guide.title}</h3>
          <GuideLines guide={guide} />
          <button type="button" className={button} onClick={() => (names ? setStep('names') : finish())}>
            {names ? (names.kind === 'hotspot' ? 'See who’s on the spot' : 'See who’s on the team') : 'Got it'}
          </button>
        </>
      )}
      {step === 'names' && names && (
        <>
          <NameWheel
            spin={names}
            nameOf={(u) => (u === myUid ? 'You' : pub.players[u]?.displayName ?? 'Someone')}
            onDone={() => {
              markSpinSeen(pub.gameId, names);
              setNamed(true);
            }}
          />
          {named && (
            <button type="button" className={button} onClick={finish}>
              Go to the mission
            </button>
          )}
        </>
      )}
    </section>
  );
};
