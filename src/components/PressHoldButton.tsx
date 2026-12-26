import React, { useRef, useState } from 'react';

interface PressHoldButtonProps {
  label: string;
  onConfirm: () => void | Promise<unknown>;
  disabled?: boolean;
  variant?: 'accent' | 'danger' | 'neutral';
  durationMs?: number;
  className?: string;
}

export const PressHoldButton: React.FC<PressHoldButtonProps> = ({
  label,
  onConfirm,
  disabled = false,
  variant = 'accent',
  durationMs = 1500,
  className = '',
}) => {
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);

  const stopHold = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setProgress(0);
  };

  const runConfirm = () => {
    setBusy(true);
    setError(null);
    Promise.resolve()
      .then(() => onConfirm())
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Could not save that. Please try again.');
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const startHold = () => {
    if (disabled || busy || timerRef.current) return;
    setError(null);
    startRef.current = performance.now();
    timerRef.current = window.setInterval(() => {
      const elapsed = performance.now() - startRef.current;
      const pct = Math.min(100, (elapsed / durationMs) * 100);
      setProgress(pct);
      if (pct >= 100) {
        stopHold();
        if (navigator.vibrate) navigator.vibrate([30, 20, 40]);
        runConfirm();
      }
    }, 30);
  };

  const bgClass =
    variant === 'danger'
      ? 'bg-danger text-white border-danger'
      : variant === 'neutral'
      ? 'bg-surface-alt text-ink border-border'
      : 'bg-accent text-white border-accent';

  return (
    <div className={className}>
      <button
        type="button"
        disabled={disabled || busy}
        onPointerDown={startHold}
        onPointerUp={stopHold}
        onPointerLeave={stopHold}
        onPointerCancel={stopHold}
        className={`relative w-full overflow-hidden select-none rounded-lg border px-4 py-3 font-semibold text-sm tracking-wide transition active:scale-[0.98] disabled:opacity-45 disabled:pointer-events-none ${bgClass}`}
      >
        <span
          className="absolute inset-y-0 left-0 bg-white/25 transition-none pointer-events-none"
          style={{ width: `${progress}%` }}
        />
        <span className="relative z-10 flex items-center justify-center gap-2">
          <span>{busy ? 'Saving…' : label}</span>
          {!busy && <span className="text-[11px] font-mono opacity-80">(Hold 1.5s)</span>}
        </span>
      </button>
      {error && (
        <p role="alert" className="text-[11px] text-danger mt-1 text-center leading-snug">
          {error}
        </p>
      )}
    </div>
  );
};
