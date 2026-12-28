import React, { useEffect, useRef, useState } from 'react';
import { ShieldAlert, Timer, Zap } from 'lucide-react';
import {
  BLIND_STOP_ARM_DELAY_MS,
  BLIND_STOP_BULLSEYE_MS,
  BLIND_STOP_WINDOW_MS,
  DEAD_MANS_AUTO_RELEASE_CHARGE,
  DEAD_MANS_MIN_HOLD_MS,
} from '../../server/src/game/varietyMissions.ts';

interface BlindStopPadProps {
  classic: boolean;
  onStart: () => Promise<{
    startedAt: number;
    targetMs: number;
    delayMs: number;
    serverNow: number;
    alreadyStarted?: boolean;
  }>;
  onCommit: (payload: {
    mode: 'std' | 'bullseye';
    clientMs: number;
  }) => Promise<{ finalMs: number; targetMs: number; hit: boolean }>;
}

export const BlindStopPad: React.FC<BlindStopPadProps> = ({ classic, onStart, onCommit }) => {
  const [mode, setMode] = useState<'std' | 'bullseye'>('std');
  const [phase, setPhase] = useState<'idle' | 'starting' | 'ready' | 'running' | 'committing' | 'done'>('idle');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [targetMs, setTargetMs] = useState(5000);
  const [result, setResult] = useState<{ finalMs: number; targetMs: number; hit: boolean } | null>(null);
  const [error, setError] = useState('');
  const startRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const delayRef = useRef<number | null>(null);
  const committedRef = useRef(false);
  const [unsentMs, setUnsentMs] = useState<number | null>(null);

  useEffect(() => {
    return () => {
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
      if (delayRef.current) window.clearTimeout(delayRef.current);
    };
  }, []);

  const commitStop = async (finalMs: number) => {
    if (committedRef.current) return;
    committedRef.current = true;
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setElapsedMs(finalMs);
    setUnsentMs(null);
    setPhase('committing');
    setError('');
    try {
      const res = await onCommit({ mode, clientMs: finalMs });
      setResult(res);
      setElapsedMs(res.finalMs);
      setTargetMs(res.targetMs);
      setPhase('done');
      try {
        navigator.vibrate?.(res.hit ? [20, 30, 20] : 50);
      } catch {
        // ignore unsupported vibrate API
      }
    } catch (e: unknown) {
      committedRef.current = false;
      setError(e instanceof Error ? e.message : 'Could not save your stop time.');
      // Keep the time they stopped at, so a dropped connection only needs sending again
      setUnsentMs(finalMs);
    }
  };

  const tick = () => {
    const ms = performance.now() - startRef.current;
    setElapsedMs(ms);
    if (ms < 15_000) {
      rafRef.current = window.requestAnimationFrame(tick);
    } else {
      rafRef.current = null;
      void commitStop(15_000);
    }
  };

  const beginRun = (initialElapsed = 0) => {
    startRef.current = performance.now() - initialElapsed;
    setElapsedMs(initialElapsed);
    setPhase('running');
    rafRef.current = window.requestAnimationFrame(tick);
  };

  const handleStart = async () => {
    if (phase !== 'idle') return;
    setPhase('starting');
    setError('');
    try {
      const res = await onStart();
      setTargetMs(res.targetMs);
      const offsetFromStart = res.serverNow - res.startedAt;
      if (res.alreadyStarted && offsetFromStart >= 0) {
        beginRun(Math.min(15_000, offsetFromStart));
        return;
      }
      const waitMs = Math.max(0, res.delayMs);
      setPhase('ready');
      delayRef.current = window.setTimeout(() => {
        delayRef.current = null;
        beginRun(0);
      }, waitMs);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not start timer.');
      setPhase('idle');
    }
  };

  const handleStop = () => {
    if (phase !== 'running') return;
    const finalMs = Math.max(0, Math.min(15_000, Math.round(performance.now() - startRef.current)));
    if (finalMs < BLIND_STOP_ARM_DELAY_MS) return;
    void commitStop(finalMs);
  };

  const hidden = phase === 'running' && elapsedMs >= 2000;
  const winLimit = mode === 'bullseye' ? BLIND_STOP_BULLSEYE_MS : BLIND_STOP_WINDOW_MS;
  const stopArmed = phase === 'running' && elapsedMs >= BLIND_STOP_ARM_DELAY_MS;
  const targetSec = (targetMs / 1000).toFixed(2);
  const lowSec = ((targetMs - winLimit) / 1000).toFixed(2);
  const highSec = ((targetMs + winLimit) / 1000).toFixed(2);

  // Target window visualization range: ±2.00s around targetMs
  const barRangeMs = 2000;
  const safeLeftPct = Math.max(0, Math.min(100, ((barRangeMs - winLimit) / (barRangeMs * 2)) * 100));
  const safeWidthPct = Math.max(4, Math.min(100, ((winLimit * 2) / (barRangeMs * 2)) * 100));
  const stopPct = result
    ? Math.max(2, Math.min(98, ((result.finalMs - (targetMs - barRangeMs)) / (barRangeMs * 2)) * 100))
    : 50;

  return (
    <div className="space-y-3">
      {phase === 'idle' && (
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-ink">1. Pick your risk window before starting:</div>
          <div className="grid grid-cols-1 gap-1.5">
            <button
              type="button"
              onClick={() => setMode('std')}
              className={`w-full p-2.5 rounded-xl border text-left active:scale-[0.98] transition ${
                mode === 'std'
                  ? 'bg-success/15 border-success text-ink ring-1 ring-success/40'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Standard Run (±0.75s)</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  Safe window
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5">
                Helps the room pass. Closest time gets an Extra Ballot if nobody hits Bullseye.
              </div>
            </button>
            <button
              type="button"
              onClick={() => setMode('bullseye')}
              className={`w-full p-2.5 rounded-xl border text-left active:scale-[0.98] transition ${
                mode === 'bullseye'
                  ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Bullseye Bet (±0.30s)</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  Tight window
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5">
                Nail it for {classic ? 'a Night Shield' : 'a Night Shield or The Audit'}!
              </div>
            </button>
          </div>
        </div>
      )}

      <div
        className={`rounded-xl border p-4 text-center space-y-3 transition-colors ${
          phase === 'done' && result
            ? result.hit
              ? 'border-success bg-success/10'
              : 'border-danger bg-danger/10 alibi-shake'
            : 'border-border bg-surface-alt'
        }`}
      >
        <div className="flex items-center justify-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-ink-muted">
          <Timer className="w-3.5 h-3.5 text-accent-2" />
          {phase === 'idle' || phase === 'starting'
            ? 'One shot — target revealed when you start'
            : `Target: ${targetSec}s (${lowSec}s–${highSec}s)`}
        </div>
        <div className="relative inline-flex items-center justify-center px-6 py-3 rounded-2xl">
          {phase === 'running' && (
            <span
              aria-hidden="true"
              className={`absolute inset-0 rounded-2xl border-2 border-accent-2 pointer-events-none transition-opacity duration-300 ${
                hidden ? 'opacity-0' : 'alibi-pulse-ring'
              }`}
            />
          )}
          <div className="font-mono text-4xl font-bold tracking-tight text-ink tabular-nums relative z-10">
            {phase === 'ready'
              ? 'READY…'
              : hidden
                ? '?.??s'
                : `${(elapsedMs / 1000).toFixed(2)}s`}
          </div>
        </div>
        {hidden && (
          <div>
            <span className="inline-block text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-full border border-accent-2/50 bg-accent-2/10 text-accent-2 font-bold">
              Blind — count in your head
            </span>
          </div>
        )}
        {phase === 'idle' && (
          <button
            type="button"
            onClick={() => void handleStart()}
            className="w-full py-3 rounded-xl bg-accent text-white font-bold text-sm tracking-wide hover:opacity-95 active:scale-[0.98] transition"
          >
            Start One-Shot Timer
          </button>
        )}
        {phase === 'starting' && (
          <div className="text-xs font-mono text-ink-muted py-2">Connecting…</div>
        )}
        {phase === 'ready' && (
          <div className="text-xs font-semibold text-accent-2 py-2">
            Get ready — aim for {targetSec}s! Clock starts in a moment…
          </div>
        )}
        {phase === 'running' && (
          <button
            type="button"
            disabled={!stopArmed}
            onClick={handleStop}
            className="w-full py-3 rounded-xl bg-danger text-white font-bold text-sm tracking-wide hover:opacity-95 active:scale-[0.97] transition disabled:opacity-50"
          >
            {stopArmed ? `STOP AT ${targetSec}s!` : 'WATCH THE CLOCK…'}
          </button>
        )}
        {phase === 'committing' && unsentMs !== null && (
          <button
            type="button"
            onClick={() => void commitStop(unsentMs)}
            className="w-full py-3 rounded-xl bg-accent text-white font-bold text-sm active:scale-[0.98] transition"
          >
            Send my time again
          </button>
        )}
        {phase === 'committing' && unsentMs === null && (
          <div className="text-xs font-mono text-ink-muted py-2">Locking your stop time…</div>
        )}
        {phase === 'done' && result && (
          <div className={`space-y-2 ${result.hit ? 'alibi-sealed-pop' : ''}`}>
            <div className="space-y-1">
              <div className="relative h-3.5 w-full rounded-full bg-bg border border-border overflow-visible">
                <div
                  className="absolute top-0 bottom-0 rounded-full bg-success/30 border border-success/60"
                  style={{ left: `${safeLeftPct}%`, width: `${safeWidthPct}%` }}
                />
                <div
                  className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-ink/70"
                  style={{ left: '50%' }}
                />
                <div
                  className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full border-2 border-bg shadow ${
                    result.hit ? 'bg-success' : 'bg-danger'
                  }`}
                  style={{ left: `${stopPct}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] font-mono text-ink-muted">
                <span>{((targetMs - barRangeMs) / 1000).toFixed(1)}s</span>
                <span className="text-ink font-semibold">Target {targetSec}s</span>
                <span>{((targetMs + barRangeMs) / 1000).toFixed(1)}s</span>
              </div>
            </div>
            <p className={`text-xs font-semibold ${result.hit ? 'text-success' : 'text-danger'}`}>
              {result.hit
                ? `Locked ${(result.finalMs / 1000).toFixed(2)}s vs ${targetSec}s — inside your window!`
                : `Locked ${(result.finalMs / 1000).toFixed(2)}s vs ${targetSec}s — just outside ±${(winLimit / 1000).toFixed(2)}s.`}
            </p>
          </div>
        )}
        {error && <p className="text-xs text-danger">{error}</p>}
      </div>
    </div>
  );
};

interface DeadMansSwitchPadProps {
  showHiddenOptions: boolean;
  target: number;
  classic: boolean;
  onCommit: (payload: {
    rawCharge: number;
    shortCircuit: boolean;
  }) => Promise<{ outcome: 'bank' | 'bust' | 'short_circuit'; pts: number }>;
}

export const DeadMansSwitchPad: React.FC<DeadMansSwitchPadProps> = ({
  showHiddenOptions,
  target,
  classic,
  onCommit,
}) => {
  const [shortCircuit, setShortCircuit] = useState(false);
  const [holding, setHolding] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [tapHint, setTapHint] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ outcome: 'bank' | 'bust' | 'short_circuit'; pts: number } | null>(null);
  const [charge, setCharge] = useState(0);
  const startRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const chargeRef = useRef(0);
  const committedRef = useRef(false);

  useEffect(() => {
    return () => {
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const commitHold = async (rawCharge: number) => {
    if (committedRef.current) return;
    committedRef.current = true;
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setHolding(false);
    setTapHint(false);
    setCommitting(true);
    setError('');
    try {
      const res = await onCommit({
        rawCharge,
        shortCircuit: shortCircuit && showHiddenOptions,
      });
      setDone(res);
      try {
        navigator.vibrate?.(res.outcome === 'bank' ? [20, 25, 35] : [70, 30, 70]);
      } catch {
        // ignore unsupported vibrate API
      }
    } catch (e: unknown) {
      committedRef.current = false;
      setCharge(0);
      chargeRef.current = 0;
      setError(e instanceof Error ? e.message : 'Could not lock in your vault run.');
    } finally {
      setCommitting(false);
    }
  };

  const step = () => {
    const sec = (performance.now() - startRef.current) / 1000;
    const val = Math.min(DEAD_MANS_AUTO_RELEASE_CHARGE, sec * 2); // 0 -> 9 in 4.5s
    chargeRef.current = val;
    setCharge(val);
    if (val >= DEAD_MANS_AUTO_RELEASE_CHARGE) {
      void commitHold(val);
      return;
    }
    rafRef.current = window.requestAnimationFrame(step);
  };

  const handleDown = () => {
    if (done || holding || committing || committedRef.current) return;
    setError('');
    setTapHint(false);
    setHolding(true);
    startRef.current = performance.now();
    chargeRef.current = 0;
    setCharge(0);
    rafRef.current = window.requestAnimationFrame(step);
  };

  const handleUp = () => {
    if (!holding || done || committing || committedRef.current) return;
    const heldMs = performance.now() - startRef.current;
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setHolding(false);
    // Accidental quick-tap grace: let players retry if they tapped instead of holding
    if (heldMs < DEAD_MANS_MIN_HOLD_MS) {
      setCharge(0);
      chargeRef.current = 0;
      setTapHint(true);
      return;
    }
    void commitHold(chargeRef.current);
  };

  const isHot = charge >= 7;
  const isWarm = holding && charge >= 5.2 && !isHot;
  const cardStateClass = done
    ? done.outcome === 'bank'
      ? 'border-success bg-success/10 alibi-sealed-pop'
      : 'border-danger bg-danger/10 alibi-shake'
    : holding && isHot
      ? 'border-danger bg-surface-alt shadow-[0_0_16px_rgba(214,56,52,0.4)] alibi-tremor'
      : isWarm
        ? 'border-accent-2 bg-surface-alt alibi-tremor'
        : 'border-border bg-surface-alt';

  return (
    <div className="space-y-3">
      <div className={`rounded-xl border p-3.5 space-y-2.5 text-center transition-colors ${cardStateClass}`}>
        <div className="flex items-center justify-center gap-1.5 text-[11px] font-mono text-ink-muted">
          <Zap className="w-3.5 h-3.5 text-accent-2" />
          Squad needs <strong className="text-ink">{target}</strong> total pts · top score 6+ wins{' '}
          {classic ? 'a Shield' : 'Shield/Ledger'}
        </div>

        <p className="text-[11px] text-ink-muted leading-snug">
          Press &amp; <strong className="text-ink">HOLD</strong> to charge, then release. 4 points is
          always safe; it can overload any time from 5 — one shot only! (Quick taps under 0.5s won&apos;t burn your turn.)
        </p>

        <div className="h-4 w-full rounded-full bg-bg border border-border overflow-hidden">
          <div
            className={`h-full transition-none ${
              done && done.outcome !== 'bank'
                ? 'bg-danger'
                : isHot
                  ? 'bg-danger animate-pulse'
                  : charge >= 5
                    ? 'bg-accent-2'
                    : 'bg-success'
            }`}
            style={{ width: `${Math.min(100, (charge / DEAD_MANS_AUTO_RELEASE_CHARGE) * 100)}%` }}
          />
        </div>

        <div
          className={`font-mono text-2xl font-bold tabular-nums ${
            done
              ? done.outcome === 'bank'
                ? 'text-success'
                : 'text-danger'
              : isHot
                ? 'text-danger'
                : 'text-ink'
          }`}
        >
          {committing
            ? 'CHECKING…'
            : done && done.outcome !== 'bank'
              ? 'OVERLOADED (0)'
              : done
                ? `BANKED ${done.pts} PTS`
                : `${Math.floor(charge)} pts`}
        </div>

        {tapHint && !holding && !done && (
          <p className="text-xs font-semibold text-accent-2 bg-accent-2/10 border border-accent-2/40 rounded-lg px-2.5 py-1.5">
            Hold the button down — don&apos;t just tap! Press and hold to charge, then let go to bank.
          </p>
        )}

        {!done ? (
          <button
            type="button"
            disabled={committing}
            onPointerDown={handleDown}
            onPointerUp={handleUp}
            onPointerLeave={handleUp}
            onPointerCancel={handleUp}
            onKeyDown={(e) => {
              if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
                e.preventDefault();
                handleDown();
              }
            }}
            onKeyUp={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                handleUp();
              }
            }}
            style={{ touchAction: 'none' }}
            className="w-full py-3.5 rounded-xl bg-accent text-white font-bold text-sm select-none active:scale-[0.98] transition disabled:opacity-50"
          >
            {committing
              ? 'Locking in…'
              : holding
                ? 'HOLDING… release to bank!'
                : 'Press & Hold to Charge Vault'}
          </button>
        ) : (
          <p
            className={`text-xs font-semibold ${
              done.outcome === 'bank' ? 'text-success' : 'text-danger'
            }`}
          >
            {done.outcome === 'short_circuit'
              ? 'Locked in as Overloaded (0) — sabotage sealed.'
              : done.outcome === 'bust'
                ? 'Overloaded before release (0 pts) — locked in.'
                : `Banked ${done.pts} pts safely — locked in!`}
          </p>
        )}
        {error && <p className="text-xs text-danger">{error}</p>}
      </div>

      {showHiddenOptions && !done && !committing && (
        <label className="flex items-start gap-2 rounded-xl border border-danger/60 bg-danger/10 p-2.5 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={shortCircuit}
            onChange={(e) => setShortCircuit(e.target.checked)}
            className="mt-0.5"
          />
          <span className="space-y-0.5">
            <span className="flex items-center gap-1.5 font-bold text-ink">
              <ShieldAlert className="w-3.5 h-3.5 text-danger" />
              Short-Circuit (Sabotage)
            </span>
            <span className="block text-[11px] text-ink-muted">
              Hold as usual, then force a clean-looking Overloaded (0) result.
            </span>
          </span>
        </label>
      )}
    </div>
  );
};
