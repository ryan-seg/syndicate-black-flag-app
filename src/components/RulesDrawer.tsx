import React from 'react';
import { X } from 'lucide-react';
import { ROLES } from '../config/roles';
import { THEMES } from '../config/themes';
import { CURRENT_APP_VERSION } from '../hooks/useVersionCheck';
import { GameBundle } from '../types/game';

interface RulesDrawerProps {
  open: boolean;
  onClose: () => void;
  bundle: GameBundle;
  updateAvailable?: boolean;
  latestVersion?: string | null;
  checkingUpdate?: boolean;
  checkMessage?: string | null;
  onCheckUpdate?: () => void;
  onApplyUpdate?: () => void;
}

export const RulesDrawer: React.FC<RulesDrawerProps> = ({
  open,
  onClose,
  bundle,
  updateAvailable,
  latestVersion,
  checkingUpdate,
  checkMessage,
  onCheckUpdate,
  onApplyUpdate,
}) => {
  if (!open) return null;
  const { config } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const themeRoles = Object.values(ROLES).filter((r) => r.theme === config.theme);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex justify-end">
      <div className="w-full max-w-md bg-bg border-l border-border h-full overflow-y-auto p-5 space-y-5">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <h2 className="font-display text-xl font-bold">Field Manual & Roles</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg border border-border bg-surface text-ink-muted hover:text-ink"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <section className="space-y-2 text-sm">
          <h3 className="font-mono text-xs uppercase tracking-wider text-accent-2">Win Conditions</h3>
          <p className="text-ink-muted">
            <strong className="text-ink">{copy.loyalFaction}:</strong> Eliminate all {copy.hiddenFaction}{' '}
            before {copy.dangerMeterName} hits 100% or parity is reached.
          </p>
          <p className="text-ink-muted">
            <strong className="text-ink">{copy.hiddenFaction}:</strong> Push {copy.dangerMeterName} to 100%,
            reach numerical parity, or survive the Final Tribunal.
          </p>
        </section>

        <section className="space-y-2 text-sm">
          <h3 className="font-mono text-xs uppercase tracking-wider text-accent-2">
            Tie-Breakers & Signature Mechanic
          </h3>
          <p className="text-ink-muted">
            {config.theme === 'pirates'
              ? 'At The Parley, the current Captain breaks any tied vote (if the Captain is tied, no one walks the plank and Navy Pursuit rises +10%).'
              : config.theme === 'traitors'
              ? 'At The Round Table, ties result in a Deadlocked Table (no banishment + +10% Castle Suspicion) or a 30-min runoff.'
              : 'At The Sit-Down, ties result in a Hung Sit-Down (no elimination + +10% FBI Heat) or a 30-min runoff.'}
          </p>
          <p className="text-ink-muted">
            <strong className="text-ink">{copy.signatureMechanicName}:</strong> {copy.signatureMechanicDesc}
          </p>
        </section>

        <section className="space-y-2.5">
          <h3 className="font-mono text-xs uppercase tracking-wider text-accent-2">
            Active Bracket ({config.scaling.bracketLabel})
          </h3>
          <div className="grid grid-cols-2 gap-2 text-xs font-mono bg-surface p-3 rounded-lg border border-border">
            <div>Hidden: {config.scaling.hiddenCount}</div>
            <div>Specialists: {config.scaling.loyalSpecialists}</div>
            <div>Target Days: {config.scaling.targetDays}</div>
            <div>Sabotage: +{config.scaling.sabotageDelta}%</div>
            <div>Night: {config.scaling.nightMode}</div>
            <div>Day-1 Mercy: {config.scaling.day1Mercy ? 'ON' : 'OFF'}</div>
          </div>
          <p className="text-xs text-ink-muted">{config.scaling.safetyNetNote}</p>
        </section>

        <section className="space-y-2.5">
          <h3 className="font-mono text-xs uppercase tracking-wider text-accent-2">Role Manifest</h3>
          <div className="space-y-2">
            {themeRoles.map((r) => (
              <div key={r.id} className="rounded-lg border border-border bg-surface p-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-sm">{r.name}</span>
                  <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-surface-alt text-ink-muted">
                    {r.faction}
                  </span>
                </div>
                <p className="text-xs text-ink-muted mt-1">{r.abilityText}</p>
              </div>
            ))}
          </div>
        </section>

        <div className="rounded-lg border border-border bg-surface-alt p-3 text-xs text-ink-muted">
          {copy.omertaReminder}
        </div>

        <div className="rounded-lg border border-border bg-surface p-3 space-y-2 text-center">
          <div className="text-[11px] font-mono text-ink-muted">
            Alibi v{CURRENT_APP_VERSION}
            {latestVersion && latestVersion !== CURRENT_APP_VERSION
              ? ` → v${latestVersion} available`
              : ''}
          </div>
          {checkMessage && <div className="text-[11px] text-accent-2">{checkMessage}</div>}
          <div className="flex justify-center gap-2">
            {onCheckUpdate && (
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={onCheckUpdate}
                className="rounded-lg border border-border bg-bg px-3 py-1.5 text-[11px] font-mono text-ink hover:bg-surface-alt disabled:opacity-50"
              >
                {checkingUpdate ? 'Checking...' : 'Check for Updates'}
              </button>
            )}
            {updateAvailable && onApplyUpdate && (
              <button
                type="button"
                onClick={onApplyUpdate}
                className="rounded-lg bg-accent-2 text-bg px-3 py-1.5 text-[11px] font-mono font-bold"
              >
                Update Now
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
