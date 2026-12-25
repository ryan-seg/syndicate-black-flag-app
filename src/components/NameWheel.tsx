import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { WheelSpin } from '../../server/src/game/wheel.ts';
import { HOLD_MS, SPIN_MS, landingAngle, spinTurns } from '../services/wheel';
import { soundFX } from '../services/soundEffects';

const R = 100;
const FILLS = [
  { fill: 'var(--color-accent)', opacity: 0.55 },
  { fill: 'var(--color-accent-2)', opacity: 0.35 },
  { fill: 'var(--color-surface-alt)', opacity: 1 },
];
const point = (deg: number, r: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;
};
const prefersStill = () =>
  typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

const Dial: React.FC<{ names: string[]; angle: number; still: boolean; winner: number | null; ms: number; maxChars?: number }> = ({
  names,
  angle,
  still,
  winner,
  ms,
  maxChars,
}) => {
  // Starts at rest, then turns: the browser animates the change
  const [turn, setTurn] = useState(still ? angle : 0);
  useEffect(() => {
    if (still) {
      setTurn(angle);
      return;
    }
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setTurn(angle));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [angle, still]);
  const n = names.length;
  const slice = 360 / n;
  const size = maxChars ? 11 : n <= 6 ? 13 : n <= 10 ? 11 : n <= 16 ? 9 : 7;
  const max = maxChars ?? (n <= 10 ? 10 : 11);
  return (
    <svg viewBox="-108 -114 216 222" className="w-full max-w-[260px] mx-auto" aria-hidden="true">
      <g
        style={{
          transform: `rotate(${turn}deg)`,
          transformOrigin: '0px 0px',
          transition: still ? 'none' : `transform ${ms}ms cubic-bezier(0.12, 0.7, 0.1, 1)`,
        }}
      >
        <circle r={R} fill="var(--color-bg)" />
        {names.map((name, i) => {
          // The last slice sits beside the first, so it never shares its colour
          const look = FILLS[i === n - 1 && i % 3 === 0 ? 1 : i % 3];
          const chars = [...name];
          return (
            <g key={i} opacity={winner !== null && winner !== i ? 0.4 : 1}>
              <path
                d={`M0 0 L${point(i * slice, R)} A${R} ${R} 0 0 1 ${point((i + 1) * slice, R)} Z`}
                fill={look.fill}
                fillOpacity={look.opacity}
                stroke="var(--color-border)"
                strokeWidth={0.8}
              />
              <text
                transform={`rotate(${(i + 0.5) * slice - 90})`}
                x={R - 7}
                textAnchor="end"
                dominantBaseline="central"
                fontSize={size}
                fontWeight={700}
                fill="var(--color-ink)"
              >
                {chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : name}
              </text>
            </g>
          );
        })}
      </g>
      <circle r={R} fill="none" stroke="var(--color-accent-2)" strokeWidth={4} />
      <circle r={9} fill="var(--color-accent-2)" />
      <path d="M-9 -112 L9 -112 L0 -90 Z" fill="var(--color-ink)" stroke="var(--color-bg)" strokeWidth={1.5} />
    </svg>
  );
};

/**
 * Plays a draw the server has already made. Every phone lands on the same name. With reduced motion,
 * or once skipped, it shows where the wheel stopped.
 */
export const NameWheel: React.FC<{
  spin: WheelSpin;
  nameOf: (uid: string) => string;
  onDone?: () => void;
  /** Follow the clock with nothing to press, as in the live finale */
  noSkip?: boolean;
  /** Length of each turn */
  ms?: number;
  /** Longest label before it's cut short, in smaller type */
  maxChars?: number;
}> = ({ spin, nameOf, onDone, noSkip, ms = SPIN_MS, maxChars }) => {
  const turns = useMemo(() => spinTurns(spin), [spin]);
  const [still, setStill] = useState(prefersStill);
  const [index, setIndex] = useState(() => (prefersStill() ? turns.length - 1 : 0));
  const [landed, setLanded] = useState(() => prefersStill());
  const done = useRef(onDone);
  done.current = onDone;
  const finished = landed && index === turns.length - 1;

  useEffect(() => {
    if (still) return;
    if (!landed) {
      const t = window.setTimeout(() => {
        soundFX.playShipBell();
        setLanded(true);
      }, ms);
      return () => window.clearTimeout(t);
    }
    if (index < turns.length - 1) {
      const t = window.setTimeout(() => {
        setLanded(false);
        setIndex(index + 1);
      }, HOLD_MS);
      return () => window.clearTimeout(t);
    }
  }, [still, landed, index, turns.length, ms]);
  useEffect(() => {
    if (finished) done.current?.();
  }, [finished]);

  const now = turns[index];
  const names = spin.winners.slice(0, index + (landed ? 1 : 0)).map(nameOf);
  return (
    <div className="space-y-2 text-center">
      <Dial
        key={index}
        names={now.uids.map(nameOf)}
        angle={landingAngle(now.uids, now.winner, spin.at + index)}
        still={still}
        winner={landed ? now.uids.indexOf(now.winner) : null}
        ms={ms}
        maxChars={maxChars}
      />
      <p className="min-h-[1.75rem] font-display text-lg font-bold text-ink break-words" aria-live="polite">
        {names.length > 0 ? names.join(', ') : 'Spinning…'}
      </p>
      {!finished && !noSkip && (
        <button
          type="button"
          onClick={() => {
            setStill(true);
            setIndex(turns.length - 1);
            setLanded(true);
          }}
          className="rounded-lg border border-border bg-bg px-3 py-1.5 text-xs font-semibold text-ink-muted"
        >
          Skip the spin
        </button>
      )}
    </div>
  );
};
