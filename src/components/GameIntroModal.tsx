import React, { useEffect, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Sparkles, X } from 'lucide-react';
import { NEW_GAME_SCHEDULE_TIMES } from '../../server/src/game/schedule.ts';
import { THEMES } from '../config/themes';
import { isV8 } from '../config/unlocks';
import type { GameBundle } from '../types/game';

const STORAGE_KEY = 'alibi_game_intro_v1';

interface IntroPrefs {
  dismissedGames: Record<string, boolean>;
  neverShow?: boolean;
}

function loadIntroPrefs(): IntroPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { dismissedGames: {} };
    const parsed = JSON.parse(raw) as IntroPrefs;
    return {
      dismissedGames: parsed.dismissedGames ?? {},
      neverShow: Boolean(parsed.neverShow),
    };
  } catch {
    return { dismissedGames: {} };
  }
}

function saveIntroPrefs(prefs: IntroPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

interface GameIntroModalProps {
  bundle: GameBundle;
  forceOpen?: boolean;
  onClose?: () => void;
  onVisibilityChange?: (visible: boolean) => void;
}

export const GameIntroModal: React.FC<GameIntroModalProps> = ({
  bundle,
  forceOpen = false,
  onClose,
  onVisibilityChange,
}) => {
  const { config, public: pub } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const [prefs, setPrefs] = useState<IntroPrefs>(loadIntroPrefs);
  const [step, setStep] = useState(0);

  useEffect(() => {
    setPrefs(loadIntroPrefs());
  }, [pub.gameId]);

  useEffect(() => {
    if (forceOpen) setStep(0);
  }, [forceOpen]);

  const inActivePlay = pub.phase !== 'LOBBY' && pub.phase !== 'DAY_0' && pub.phase !== 'DEBRIEF';
  const autoShow = inActivePlay && !prefs.neverShow && !prefs.dismissedGames[pub.gameId];
  const visible = forceOpen || autoShow;

  useEffect(() => {
    onVisibilityChange?.(visible);
  }, [visible, onVisibilityChange]);

  if (!visible) return null;

  const totalPlayers = Object.keys(pub.players || {}).length;
  const hiddenCount = Math.max(0, Number(config.scaling?.hiddenCount ?? 0));
  const loyalCount = Math.max(0, totalPlayers - hiddenCount);
  const v8 = isV8(config);
  const sch = (config.schedule || {}) as unknown as Record<string, unknown>;
  const t = (k: string, fb: string) => (typeof sch[k] === 'string' && sch[k] ? String(sch[k]) : fb);
  const morningT = t('morning', NEW_GAME_SCHEDULE_TIMES.morning);
  const eveningT = t('evening', v8 ? NEW_GAME_SCHEDULE_TIMES.evening : '13:30');
  const nightT = t('night', v8 ? NEW_GAME_SCHEDULE_TIMES.night : '19:30');

  const dismiss = () => {
    const next: IntroPrefs = {
      ...prefs,
      dismissedGames: { ...prefs.dismissedGames, [pub.gameId]: true },
    };
    setPrefs(next);
    saveIntroPrefs(next);
    onClose?.();
  };

  const dontShowAgain = () => {
    const next: IntroPrefs = {
      ...prefs,
      neverShow: true,
      dismissedGames: { ...prefs.dismissedGames, [pub.gameId]: true },
    };
    setPrefs(next);
    saveIntroPrefs(next);
    onClose?.();
  };

  const steps = [
    {
      label: '1 of 3 · Welcome',
      title: `Welcome to ${pub.title || 'Alibi'}`,
      body: (
        <div className="space-y-3 text-xs">
          <p className="text-ink-muted leading-relaxed">
            A multi-day social deduction game played alongside your WhatsApp group. Most players are{' '}
            <strong className="text-ink">{copy.loyalFaction}</strong>, while a secret minority are{' '}
            <strong className="text-ink">{copy.hiddenFaction}</strong> trying to blend in.
          </p>
          {totalPlayers > 0 && (
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl border border-border bg-bg p-2.5">
                <div className="font-mono text-xl font-bold text-ink">{loyalCount}</div>
                <div className="text-[11px] font-semibold text-accent-2">{copy.loyalFaction}</div>
              </div>
              <div className="rounded-xl border border-border bg-bg p-2.5">
                <div className="font-mono text-xl font-bold text-ink">{hiddenCount}</div>
                <div className="text-[11px] font-semibold text-danger">{copy.hiddenFaction}</div>
              </div>
            </div>
          )}
          <p className="text-[11px] text-ink-muted text-center font-mono">
            {totalPlayers} players · ~{config.scaling?.targetDays ?? 5} days · keep your role secret
          </p>
        </div>
      ),
    },
    {
      label: '2 of 3 · Typical Day',
      title: 'How Each Day Runs',
      body: (
        <div className="space-y-2 text-xs">
          <div className="rounded-xl border border-border bg-bg p-2.5 space-y-0.5">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-ink">1. {copy.middayPhase}</strong>
              <span className="font-mono text-[10px] text-accent-2">{morningT}–{eveningT}</span>
            </div>
            <p className="text-ink-muted leading-snug">
              Play today&apos;s quick mission and compare clues in WhatsApp.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-bg p-2.5 space-y-0.5">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-ink">2. {copy.eveningPhase}</strong>
              <span className="font-mono text-[10px] text-accent-2">{eveningT}–{nightT}</span>
            </div>
            <p className="text-ink-muted leading-snug">
              Discuss suspects and cast a blind vote to send one player out.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-bg p-2.5 space-y-0.5">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-ink">3. {copy.nightPhase}</strong>
              <span className="font-mono text-[10px] text-accent-2">{nightT}–{morningT}</span>
            </div>
            <p className="text-ink-muted leading-snug">
              Everyone completes a quick private check-in before morning.
            </p>
          </div>
          {config.earlyAutoAdvance && (
            <p className="text-[11px] text-ink-muted leading-snug">
              Daytime moves on early once everyone locks in; Night always waits until morning.
            </p>
          )}
        </div>
      ),
    },
    {
      label: '3 of 3 · Winning & Help',
      title: 'How to Win & Need Help?',
      body: (
        <div className="space-y-3 text-xs">
          <div className="space-y-1.5 rounded-xl border border-border bg-bg p-3">
            <p className="text-ink-muted leading-snug">
              <strong className="text-ink">{copy.loyalFaction}:</strong> Vote out every{' '}
              {copy.hiddenRank} before they match your numbers (or catch them at the Finale).
            </p>
            <p className="text-ink-muted leading-snug">
              <strong className="text-ink">{copy.hiddenFaction}:</strong> Survive until you match{' '}
              {copy.loyalFaction} in number, or outlast the Finale.
            </p>
          </div>
          <div className="space-y-1 rounded-xl border border-accent-2/40 bg-surface-alt p-3 text-[11px] text-ink-muted leading-snug">
            <div className="flex items-center gap-1.5 font-semibold text-ink">
              <BookOpen className="w-3.5 h-3.5 text-accent-2 shrink-0" />
              Where to find answers
            </div>
            <p>
              Tap the <strong className="text-ink">book icon</strong> (top-right) for the Field Manual,
              or <strong className="text-ink">Guide</strong> on Today for help with the current step.
            </p>
            <p>
              To see this intro again anytime: <strong className="text-ink">Field Manual → Replay Intro</strong>.
            </p>
          </div>
        </div>
      ),
    },
  ];

  const current = steps[step] ?? steps[0];
  const isLast = step === steps.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={current.title}
      onClick={dismiss}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-accent-2/60 bg-surface p-4 space-y-3 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-accent-2 font-bold">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>{current.label}</span>
            </div>
            <h2 className="font-display text-lg font-bold text-ink leading-tight">{current.title}</h2>
          </div>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Dismiss intro"
            className="rounded-lg p-1 text-ink-muted hover:text-ink hover:bg-bg shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {current.body}

        <div className="flex justify-center gap-1.5 pt-0.5">
          {steps.map((s, idx) => (
            <button
              key={s.label}
              type="button"
              aria-label={`Go to ${s.label}`}
              onClick={() => setStep(idx)}
              className={`h-1.5 rounded-full transition-all ${
                idx === step ? 'w-5 bg-accent-2' : 'w-1.5 bg-border hover:bg-ink-muted'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1 border-t border-border">
          <button
            type="button"
            onClick={dontShowAgain}
            className="text-[11px] font-mono text-ink-muted underline hover:text-ink"
          >
            Don&apos;t show again
          </button>
          <div className="flex items-center gap-1.5">
            {step > 0 && (
              <button
                type="button"
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs font-semibold text-ink hover:bg-surface-alt"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Back
              </button>
            )}
            <button
              type="button"
              onClick={isLast ? dismiss : () => setStep((s) => Math.min(steps.length - 1, s + 1))}
              className="inline-flex items-center gap-0.5 rounded-lg bg-accent text-white px-3.5 py-1.5 text-xs font-semibold hover:opacity-95"
            >
              <span>{isLast ? "Let's play" : 'Next'}</span>
              {!isLast && <ChevronRight className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
