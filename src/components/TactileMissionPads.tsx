import React, { useEffect, useRef, useState } from 'react';
import { ShieldAlert, Timer, Zap } from 'lucide-react';
import {
  BLIND_STOP_BULLSEYE_MS,
  BLIND_STOP_TARGET_MS,
  BLIND_STOP_WINDOW_MS,
  DEAD_MANS_MAX_POINTS,
} from '../../server/src/game/varietyMissions.ts';

interface BlindStopPadProps {
  onChange: (choice: string) => void;
  classic: boolean;
}

export const BlindStopPad: React.FC<BlindStopPadProps> = ({ onChange, classic }) => {
  const [mode, setMode] = useState<'std' | 'bullseye'>('std');
  const [phase, setPhase] = useState<'idle' | 'running' | 'done'>('idle');
  const [elapsedMs, setElapsedMs] = useState(0);
  const startRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const tick = () => {
    const ms = performance.now() - startRef.current;
    setElapsedMs(ms);
    if (ms < 15_000) {
      rafRef.current = window.requestAnimationFrame(tick);
    } else {
      rafRef.current = null;
      setPhase('done');
      onChange(`${mode}:15000`);
    }
  };

  const handleStart = () => {
    if (phase !== 'idle') return;
    startRef.current = performance.now();
    setElapsedMs(0);
    setPhase('running');
    rafRef.current = window.requestAnimationFrame(tick);
  };

  const handleStop = () => {
    if (phase !== 'running') return;
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const finalMs = Math.max(0, Math.min(15_000, Math.round(performance.now() - startRef.current)));
    setElapsedMs(finalMs);
    setPhase('done');
    onChange(`${mode}:${finalMs}`);
  };

  const hidden = phase === 'running' && elapsedMs >= 2000;
  const winLimit = mode === 'bullseye' ? BLIND_STOP_BULLSEYE_MS : BLIND_STOP_WINDOW_MS;
  const hit = phase === 'done' && Math.abs(elapsedMs - BLIND_STOP_TARGET_MS) <= winLimit;

  return (
    <div className="space-y-3">
      {phase === 'idle' && (
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-ink">1. Pick your risk window before starting:</div>
          <div className="grid grid-cols-1 gap-1.5">
            <button
              type="button"
              onClick={() => setMode('std')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                mode === 'std'
                  ? 'bg-success/15 border-success text-ink ring-1 ring-success/40'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Standard Run (±0.75s)</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  4.25s–5.75s
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5">
                Safe window to help the room pass. Closest time gets an Extra Ballot if nobody hits Bullseye.
              </div>
            </button>
            <button
              type="button"
              onClick={() => setMode('bullseye')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                mode === 'bullseye'
                  ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Bullseye Bet (±0.30s)</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  4.70s–5.30s
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5">
                Tighter window — nail it for {classic ? 'a Night Shield' : 'a Night Shield or The Audit'}!
              </div>
            </button>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-border bg-surface-alt p-4 text-center space-y-3">
        <div className="flex items-center justify-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-ink-muted">
          <Timer className="w-3.5 h-3.5 text-accent-2" />
          Target: 5.00s (one try only)
        </div>
        <div className="font-mono text-4xl font-bold tracking-tight text-ink tabular-nums">
          {hidden ? '?.??s' : `${(elapsedMs / 1000).toFixed(2)}s`}
        </div>
        {phase === 'idle' && (
          <button
            type="button"
            onClick={handleStart}
            className="w-full py-3 rounded-xl bg-accent text-white font-bold text-sm tracking-wide hover:opacity-95"
          >
            Start Timer
          </button>
        )}
        {phase === 'running' && (
          <button
            type="button"
            onClick={handleStop}
            className="w-full py-3 rounded-xl bg-danger text-white font-bold text-sm tracking-wide hover:opacity-95"
          >
            STOP AT 5.00s!
          </button>
        )}
        {phase === 'done' && (
          <p className={`text-xs font-semibold ${hit ? 'text-success' : 'text-danger'}`}>
            {hit
              ? `Locked ${(elapsedMs / 1000).toFixed(2)}s — inside your ${mode === 'bullseye' ? 'Bullseye' : 'Standard'} window! Now press Lock In below.`
              : `Locked ${(elapsedMs / 1000).toFixed(2)}s — just outside ±${(winLimit / 1000).toFixed(2)}s. Now press Lock In below.`}
          </p>
        )}
      </div>
    </div>
  );
};

interface DeadMansSwitchPadProps {
  showHiddenOptions: boolean;
  onChange: (choice: string) => void;
  target: number;
  classic: boolean;
}

export const DeadMansSwitchPad: React.FC<DeadMansSwitchPadProps> = ({
  showHiddenOptions,
  onChange,
  target,
  classic,
}) => {
  const [overloadAt] = useState<number>(() => 7 + Math.floor(Math.random() * 3)); // 7, 8, or 9
  const [shortCircuit, setShortCircuit] = useState(false);
  const [holding, setHolding] = useState(false);
  const [done, setDone] = useState<{ kind: 'bank' | 'bust'; pts: number } | null>(null);
  const [charge, setCharge] = useState(0);
  const startRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const chargeRef = useRef(0);

  useEffect(() => {
    return () => {
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const finish = (result: { kind: 'bank' | 'bust'; pts: number }) => {
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setHolding(false);
    setDone(result);
    if (shortCircuit && showHiddenOptions) {
      onChange('short_circuit');
    } else if (result.kind === 'bust') {
      onChange('bust');
    } else {
      onChange(`bank:${result.pts}`);
    }
  };

  const step = () => {
    const sec = (performance.now() - startRef.current) / 1000;
    const val = Math.min(10, sec * 2); // 0 -> 10 in 5 seconds
    chargeRef.current = val;
    setCharge(val);
    if (val >= overloadAt) {
      finish({ kind: 'bust', pts: 0 });
      return;
    }
    rafRef.current = window.requestAnimationFrame(step);
  };

  const handleDown = () => {
    if (done || holding) return;
    setHolding(true);
    startRef.current = performance.now();
    chargeRef.current = 0;
    setCharge(0);
    rafRef.current = window.requestAnimationFrame(step);
  };

  const handleUp = () => {
    if (!holding || done) return;
    const banked = Math.max(1, Math.min(DEAD_MANS_MAX_POINTS, Math.floor(chargeRef.current)));
    finish({ kind: 'bank', pts: banked });
  };

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-border bg-surface-alt p-3.5 space-y-2.5 text-center">
        <div className="flex items-center justify-center gap-1.5 text-[11px] font-mono text-ink-muted">
          <Zap className="w-3.5 h-3.5 text-accent-2" />
          Squad needs <strong className="text-ink">{target}</strong> total pts · top score 6+ wins{' '}
          {classic ? 'a Shield' : 'Shield/Ledger'}
        </div>

        <div className="h-4 w-full rounded-full bg-bg border border-border overflow-hidden">
          <div
            className={`h-full transition-none ${
              done?.kind === 'bust'
                ? 'bg-danger'
                : charge >= 6
                  ? 'bg-accent-2'
                  : 'bg-success'
            }`}
            style={{ width: `${Math.min(100, (charge / 10) * 100)}%` }}
          />
        </div>

        <div className="font-mono text-2xl font-bold text-ink tabular-nums">
          {done?.kind === 'bust'
            ? 'OVERLOADED (0)'
            : done
              ? `BANKED ${done.pts} PTS`
              : `${Math.floor(charge)} pts`}
        </div>

        {!done ? (
          <button
            type="button"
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
            className="w-full py-3.5 rounded-xl bg-accent text-white font-bold text-sm select-none active:scale-[0.98] transition"
          >
            {holding ? 'HOLDING… release to bank!' : 'Hold to Charge Vault'}
          </button>
        ) : (
          <p className={`text-xs font-semibold ${done.kind === 'bust' ? 'text-danger' : 'text-success'}`}>
            {shortCircuit && showHiddenOptions
              ? 'Ready to lock in as Overloaded (0) — press Lock In below.'
              : done.kind === 'bust'
                ? 'Overloaded before release (0 pts). Press Lock In below.'
                : `Banked ${done.pts} pts safely! Press Lock In below.`}
          </p>
        )}
      </div>

      {showHiddenOptions && !done && (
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
