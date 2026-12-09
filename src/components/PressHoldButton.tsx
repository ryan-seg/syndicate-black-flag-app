import React, { useRef, useState } from 'react';

interface PressHoldButtonProps {
  label: string;
  onConfirm: () => void;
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
  const timerRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);

  const stopHold = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setProgress(0);
  };

  const startHold = () => {
    if (disabled || timerRef.current) return;
    startRef.current = performance.now();
    timerRef.current = window.setInterval(() => {
      const elapsed = performance.now() - startRef.current;
      const pct = Math.min(100, (elapsed / durationMs) * 100);
      setProgress(pct);
      if (pct >= 100) {
        stopHold();
        if (navigator.vibrate) navigator.vibrate([30, 20, 40]);
        onConfirm();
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
    <button
      type="button"
      disabled={disabled}
      onPointerDown={startHold}
      onPointerUp={stopHold}
      onPointerLeave={stopHold}
      onPointerCancel={stopHold}
      className={`relative overflow-hidden select-none rounded-lg border px-4 py-3 font-semibold text-sm tracking-wide transition active:scale-[0.98] disabled:opacity-45 disabled:pointer-events-none ${bgClass} ${className}`}
    >
      <span
        className="absolute inset-y-0 left-0 bg-white/25 transition-none pointer-events-none"
        style={{ width: `${progress}%` }}
      />
      <span className="relative z-10 flex items-center justify-center gap-2">
        <span>{label}</span>
        <span className="text-[11px] font-mono opacity-80">(Hold 1.5s)</span>
      </span>
    </button>
  );
};
