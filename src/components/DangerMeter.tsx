import React from 'react';
import { AlertTriangle, Anchor, Coins, Flame, ShieldCheck } from 'lucide-react';
import { THEMES } from '../config/themes';
import { ThemeId, ToneId } from '../types/game';
import { InfoTip } from './InfoTip';

interface DangerMeterProps {
  value: number;
  theme: ThemeId;
  tone: ToneId;
  /** Slim one-row version for the Today screen, with the prize pot alongside */
  compact?: boolean;
  pot?: { amount: number; currency: string } | null;
  /** Rules v10+: only rises, and a full meter earns a Bullet instead of ending the game */
  reloads?: boolean;
}

export const DangerMeter: React.FC<DangerMeterProps> = ({ value, theme, tone, compact, pot, reloads }) => {
  const copy = THEMES[theme].copy[tone];
  const clamped = Math.max(0, Math.min(100, value));
  const isCritical = clamped >= 75;
  const isRising = clamped >= 40 && clamped < 75;
  const levelLabel = isCritical ? 'CRITICAL' : isRising ? 'RISING' : 'LOW';
  const meterHelp = reloads
    ? `Failed missions and nights raise ${copy.dangerMeterName}. A day when every mission passes stops the night's rise. At 100% the ${copy.hiddenFaction.replace(/^the\s+/i, '')} earn a stronger attack that beats shields (Shield-Piercing Bullet), and it drops to 40%.`
    : `${copy.dangerMeterName} tracks how close ${copy.hiddenFaction} are to winning. Missions completed without sabotage (clean missions) lower it; sabotaged missions raise it. If it hits 100%, it stays full and that evening's vote is the last chance: catch the last of ${copy.hiddenFaction} or they win.`;

  if (compact) {
    const color = isCritical ? 'text-danger' : isRising ? 'text-accent-2' : 'text-success';
    return (
      <div
        className={`rounded-xl border border-border bg-surface px-3 py-2 space-y-1 ${
          isCritical ? 'danger-pulse border-danger' : ''
        }`}
      >
        <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider">
          <span className="flex items-center gap-1 text-ink-muted min-w-0">
            {isCritical ? (
              <AlertTriangle className="w-3.5 h-3.5 text-danger shrink-0" />
            ) : isRising ? (
              <Flame className="w-3.5 h-3.5 text-accent-2 shrink-0" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5 text-success shrink-0" />
            )}
            <span className="truncate">{copy.dangerMeterName}</span>
            <InfoTip title={copy.dangerMeterName} text={meterHelp} />
          </span>
          <span className={`font-bold ${color}`}>{clamped}%</span>
          {pot && (
            <span className="ml-auto flex items-center gap-1 text-accent-2 font-bold normal-case tracking-normal">
              <Coins className="w-3.5 h-3.5" />
              {pot.amount} {pot.currency}
              <InfoTip
                title="Prize pot"
                text="Shared by the winners at the end. It can't be spent or bid. Clean missions add 100, sabotage takes 50."
              />
            </span>
          )}
        </div>
        <div className="h-2 w-full rounded-full bg-bg border border-border overflow-hidden">
          <div
            className="h-full transition-all duration-500"
            style={{
              width: `${clamped}%`,
              background: isCritical
                ? 'linear-gradient(90deg, #d4a348 0%, #d63834 100%)'
                : 'linear-gradient(90deg, #8c6b2a 0%, #d4a348 100%)',
            }}
          />
        </div>
      </div>
    );
  }

  if (theme === 'mafia' || theme === 'traitors') {
    return (
      <div
        className={`rounded-xl border border-border bg-surface p-3.5 ${
          isCritical ? 'danger-pulse border-danger' : ''
        }`}
      >
        <div className="flex items-center justify-between text-xs font-mono uppercase tracking-wider mb-2 gap-2">
          <span className="flex items-center gap-1.5 text-ink-muted">
            {isCritical ? (
              <AlertTriangle className="w-4 h-4 text-danger" />
            ) : isRising ? (
              <Flame className="w-4 h-4 text-accent-2" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-success" />
            )}
            <span>{copy.dangerMeterName}</span>
            <InfoTip title={copy.dangerMeterName} text={meterHelp} />
          </span>
          <span className={`font-bold ${isCritical ? 'text-danger' : isRising ? 'text-accent-2' : 'text-success'}`}>
            {clamped}% [{levelLabel}]
          </span>
        </div>
        <div className="h-3.5 w-full rounded-full bg-bg border border-border overflow-hidden">
          <div
            className="h-full transition-all duration-500"
            style={{
              width: `${clamped}%`,
              background: isCritical
                ? 'linear-gradient(90deg, #d4a348 0%, #d63834 100%)'
                : 'linear-gradient(90deg, #8c6b2a 0%, #d4a348 100%)',
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      className={`rounded-xl border border-border bg-surface p-3.5 ${
        isCritical ? 'danger-pulse border-danger' : ''
      }`}
    >
      <div className="flex items-center justify-between text-xs font-mono uppercase tracking-wider mb-2 gap-2">
        <span className="flex items-center gap-1.5 text-ink-muted">
          {isCritical ? (
            <AlertTriangle className="w-4 h-4 text-danger" />
          ) : (
            <Anchor className="w-4 h-4 text-accent" />
          )}
          <span>{copy.dangerMeterName}</span>
          <InfoTip title={copy.dangerMeterName} text={meterHelp} />
        </span>
        <span className={`font-bold ${isCritical ? 'text-danger' : 'text-accent'}`}>
          {clamped}% [{levelLabel}]
        </span>
      </div>
      <div className="relative h-5 w-full rounded-full bg-bg border border-border overflow-hidden flex items-center px-1">
        <div
          className="h-2.5 rounded-full transition-all duration-500 bg-gradient-to-r from-accent-2 via-accent to-danger"
          style={{ width: `${clamped}%` }}
        />
        <span
          className="absolute text-sm transition-all duration-500 select-none"
          style={{ left: `calc(${Math.max(4, Math.min(92, clamped))}% - 10px)` }}
          title="Royal Navy Frigate"
        >
          ⛵
        </span>
      </div>
    </div>
  );
};
