import { wordList } from '../services/plainWords';
import React, { useState } from 'react';
import { Bot, ChevronDown, Copy, Share2, Smartphone, X } from 'lucide-react';
import { THEMES } from '../config/themes';
import { CURRENT_APP_VERSION } from '../hooks/useVersionCheck';
import { gameService } from '../services/gameService';
import { GameBundle } from '../types/game';
import { hasDangerMeter, isV11, isV8 } from '../config/unlocks';
import { resultsAtDawnOn } from '../services/options';
import {
  describeActiveGameSettings,
  getActiveRolesForGame,
  squadFormatLabel,
} from '../services/activeSettingsSummary';

import type { DisplayMode } from './HeaderBar';

interface RulesDrawerProps {
  open: boolean;
  onClose: () => void;
  bundle: GameBundle;
  isDemoMode?: boolean;
  displayMode?: DisplayMode;
  onChangeDisplayMode?: (mode: DisplayMode) => void;
  updateAvailable?: boolean;
  latestVersion?: string | null;
  checkingUpdate?: boolean;
  checkMessage?: string | null;
  onCheckUpdate?: () => void;
  onApplyUpdate?: () => void;
  onLaunchPracticeSandbox?: () => void;
}

const AccordionSection: React.FC<{ title: string; children: React.ReactNode }> = ({
  title,
  children,
}) => (
  <details className="group rounded-lg border border-border bg-surface">
    <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2.5 font-mono text-xs uppercase tracking-wider text-accent-2">
      <span>{title}</span>
      <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
    </summary>
    <div className="border-t border-border px-3 py-3 text-xs text-ink-muted space-y-2">
      {children}
    </div>
  </details>
);

export const RulesDrawer: React.FC<RulesDrawerProps> = ({
  open,
  onClose,
  bundle,
  isDemoMode,
  displayMode = 'theme',
  onChangeDisplayMode,
  updateAvailable,
  latestVersion,
  checkingUpdate,
  checkMessage,
  onCheckUpdate,
  onApplyUpdate,
  onLaunchPracticeSandbox,
}) => {
  const [transferUrl, setTransferUrl] = useState<string | null>(null);
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferErr, setTransferErr] = useState<string | null>(null);
  const [transferCopied, setTransferCopied] = useState(false);

  if (!open) return null;
  const { config, public: pub } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const playerCount = Object.keys(pub.players || {}).length;
  const activeRoles = getActiveRolesForGame(config, playerCount);
  const settingsSummary = describeActiveGameSettings(config, pub, copy);
  const specialistsOn =
    Boolean(config.specialistsEnabled) && Number(config.scaling?.loyalSpecialists || 0) > 0;
  const v8 = isV8(config);
  const v11 = isV11(config);
  const resultsAtDawn = resultsAtDawnOn(config, playerCount);
  const hasDanger = hasDangerMeter(config);

  const handleGenerateTransfer = async () => {
    setTransferBusy(true);
    setTransferErr(null);
    setTransferCopied(false);
    try {
      const res = await gameService.createSeatTransfer(pub.gameId);
      setTransferUrl(res.url);
    } catch (err) {
      setTransferErr(
        err instanceof Error ? err.message : 'Could not create transfer link.'
      );
    } finally {
      setTransferBusy(false);
    }
  };

  const handleCopyTransfer = async () => {
    if (!transferUrl) return;
    await navigator.clipboard?.writeText(transferUrl).catch(() => undefined);
    setTransferCopied(true);
    setTimeout(() => setTransferCopied(false), 2000);
  };

  const handleShareTransfer = async () => {
    if (!transferUrl || !navigator.share) return;
    try {
      await navigator.share({
        title: `${pub.title || 'Alibi'} — Personal Seat Transfer`,
        text: 'Private one-time link to move my Alibi seat to another browser/device (do not share with others):',
        url: transferUrl,
      });
    } catch {
      // user cancelled
    }
  };

  const rulesList = [...settingsSummary.rhythm, ...settingsSummary.activeRules];

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex justify-end">
      <div className="w-full max-w-md bg-bg border-l border-border h-full overflow-y-auto p-4 space-y-4">
        <div className="flex items-center justify-between border-b border-border pb-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="font-display text-xl font-bold">Field Manual</h2>
            <span className="rounded-full border border-accent-2/50 bg-surface px-2 py-0.5 text-[10px] font-mono text-accent-2 shrink-0">
              {settingsSummary.modeLabel}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Field Manual"
            className="p-1.5 rounded-lg border border-border bg-surface text-ink-muted hover:text-ink"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 3-step quick loop */}
        <section className="grid grid-cols-3 gap-1.5 text-center text-[11px]">
          <div className="rounded-lg border border-border bg-surface px-2 py-2">
            <div className="font-mono font-bold text-accent-2">1. Mission</div>
            <div className="text-ink-muted leading-tight mt-0.5">Daytime challenge &amp; clues</div>
          </div>
          <div className="rounded-lg border border-border bg-surface px-2 py-2">
            <div className="font-mono font-bold text-accent-2">2. Vote</div>
            <div className="text-ink-muted leading-tight mt-0.5">
              {v11 ? 'Blind ballot · 1h tie revote' : 'Talk in chat, then vote'}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-surface px-2 py-2">
            <div className="font-mono font-bold text-accent-2">3. Night</div>
            <div className="text-ink-muted leading-tight mt-0.5">Quick check-in &amp; actions</div>
          </div>
        </section>

        {/* How you win — 2 crisp bullets */}
        <section className="space-y-1.5 rounded-lg border border-border bg-surface p-3 text-xs">
          <h3 className="font-mono text-[11px] uppercase tracking-wider text-accent-2">
            How You Win
          </h3>
          <p className="text-ink-muted">
            <strong className="text-ink">{copy.loyalFaction}:</strong> Eliminate every{' '}
            {copy.hiddenRank} before they match your numbers, or catch the last at the finale.
            {!v8 && hasDanger && ` If ${copy.dangerMeterName} hits 100%, that evening’s vote is your last chance.`}
          </p>
          <p className="text-ink-muted">
            <strong className="text-ink">{copy.hiddenFaction}:</strong> Match {copy.loyalFaction} in
            number, or have at least one survive the finale.
            {v8 && hasDanger
              ? ` Hitting 100% ${copy.dangerMeterName} grants an attack that beats shields (Shield-Piercing Bullet).`
              : !v8 && hasDanger
                ? ` Or survive the vote at 100% ${copy.dangerMeterName}.`
                : ''}
          </p>
        </section>

        {/* Compact At a Glance grid */}
        <section className="space-y-1.5">
          <h3 className="font-mono text-[11px] uppercase tracking-wider text-accent-2">
            At a Glance ({config.scaling.bracketLabel})
          </h3>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-lg border border-border bg-surface p-3 text-xs">
            <div>
              <span className="text-ink-muted">{copy.hiddenFaction}:</span>{' '}
              <strong className="font-mono text-ink">{config.scaling.hiddenCount}</strong>
            </div>
            <div>
              <span className="text-ink-muted">Teams:</span>{' '}
              <strong className="font-mono text-ink">{squadFormatLabel(config, playerCount)}</strong>
            </div>
            <div>
              <span className="text-ink-muted">Days:</span>{' '}
              <strong className="font-mono text-ink">{config.scaling.targetDays}</strong>
            </div>
            <div>
              <span className="text-ink-muted">Fail cost:</span>{' '}
              <strong className="font-mono text-ink">
                {hasDanger ? `+${config.scaling.sabotageDelta}%` : '+1 Shortlist'}
              </strong>
            </div>
            <div>
              <span className="text-ink-muted">Attacks:</span>{' '}
              <strong className="font-mono text-ink">
                {v8
                  ? `${config.scaling.startingBullets ?? 0} start`
                  : config.scaling.nightMode === 'paced'
                    ? 'Alternating'
                    : '1/night (N2+)'}
              </strong>
            </div>
            <div>
              <span className="text-ink-muted">Night 1:</span>{' '}
              <strong className="font-mono text-ink">
                {v8 ? 'List only' : config.scaling.day1Mercy ? 'Mark only' : 'Normal'}
              </strong>
            </div>
            {specialistsOn && (
              <div className="col-span-2">
                <span className="text-ink-muted">Specialists:</span>{' '}
                <strong className="font-mono text-ink">{config.scaling.loyalSpecialists}</strong>
              </div>
            )}
          </div>
        </section>

        {/* Active rules only — stated once */}
        <section className="space-y-1.5">
          <h3 className="font-mono text-[11px] uppercase tracking-wider text-accent-2">
            Rules in This Game
          </h3>
          <ul className="space-y-1.5 rounded-lg border border-border bg-surface p-3 text-xs">
            {rulesList.map((item) => (
              <li key={item.key} className="text-ink-muted leading-snug">
                <strong className="text-ink">{item.label}:</strong> {item.detail}
              </li>
            ))}
            {!v8 && (
              <li className="text-ink-muted leading-snug">
                <strong className="text-ink">Tie vote:</strong>{' '}
                {config.theme === 'pirates' && config.signatureMechanicEnabled
                  ? 'Captain breaks the tie (unless tied themselves: no one leaves, +10% danger).'
                  : 'No elimination and +10% danger.'}
              </li>
            )}
            {resultsAtDawn && (
              <li className="text-ink-muted leading-snug">
                <strong className="text-ink">Dawn details:</strong>{' '}
                {copy.dangerMeterName} updates immediately; team breakdown arrives next morning.
              </li>
            )}
          </ul>
        </section>

        {/* Reference accordions tucked away so core rules stay scannable */}
        <div className="space-y-2">
          {v8 && (
            <AccordionSection title="Key Words">
              <ul className="space-y-1">
                {wordList(config, playerCount).map((w) => (
                  <li key={w.name}>
                    <strong className="text-ink">{w.name}:</strong> {w.meaning}
                  </li>
                ))}
              </ul>
            </AccordionSection>
          )}

          <AccordionSection title="Roles in This Game">
            <div className="space-y-2">
              {activeRoles.map((r) => (
                <div key={r.id} className="rounded border border-border bg-bg p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink">{r.name}</span>
                    <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-surface-alt text-ink-muted">
                      {r.faction}
                    </span>
                  </div>
                  <p className="mt-1 leading-snug">{r.abilityText}</p>
                </div>
              ))}
            </div>
          </AccordionSection>

          <AccordionSection title="Privacy & Cover ID">
            <p>
              Tap the logo at the top-left anytime to turn on <strong className="text-ink">Cover ID</strong>.
              It hides private role details while keeping shared clues visible — safe for every player.
            </p>
            <p className="italic">{copy.omertaReminder}</p>
          </AccordionSection>

          <AccordionSection title="Display, Device & Updates">
            {onChangeDisplayMode && (
              <div className="space-y-1.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-ink">
                  Display Theme
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'theme', label: 'Game Theme' },
                      { id: 'light', label: 'Black/White' },
                      { id: 'high_contrast', label: 'High Contrast' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeDisplayMode(opt.id)}
                      className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                        displayMode === opt.id
                          ? 'border-accent bg-accent text-white'
                          : 'border-border bg-bg text-ink hover:bg-surface-alt'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {!isDemoMode && (
              <div className="space-y-2 border-t border-border pt-2.5">
                <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-ink">
                  <Smartphone className="w-3.5 h-3.5 text-accent-2 shrink-0" />
                  Move Seat to Another Device
                </div>
                <p>
                  Create a private one-time link (24h) to move your seat and secret role to another
                  browser or installed Home Screen app.
                </p>
                {transferErr && <div className="text-danger">{transferErr}</div>}
                {!transferUrl ? (
                  <button
                    type="button"
                    disabled={transferBusy}
                    onClick={handleGenerateTransfer}
                    className="w-full rounded-lg border border-border bg-bg py-2 px-3 text-xs font-semibold text-ink hover:bg-surface-alt disabled:opacity-50"
                  >
                    {transferBusy ? 'Generating link...' : 'Generate Transfer Link'}
                  </button>
                ) : (
                  <div className="space-y-2">
                    <div className="rounded bg-bg border border-border p-2 font-mono text-[10px] break-all select-all">
                      {transferUrl}
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleCopyTransfer}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-accent text-white py-2 px-3 text-xs font-semibold"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        {transferCopied ? 'Copied!' : 'Copy Link'}
                      </button>
                      {typeof navigator !== 'undefined' && 'share' in navigator && (
                        <button
                          type="button"
                          onClick={handleShareTransfer}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-bg py-2 px-3 text-xs font-semibold text-ink"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          Share
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {onLaunchPracticeSandbox && (
              <div className="space-y-2 border-t border-border pt-2.5">
                <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-ink">
                  <Bot className="w-3.5 h-3.5 text-accent-2 shrink-0" />
                  Practice Sandbox
                </div>
                <p>Local bot game — won&apos;t affect your live match.</p>
                <button
                  type="button"
                  onClick={onLaunchPracticeSandbox}
                  className="w-full rounded-lg border border-accent-2 bg-surface-alt px-3 py-2 text-xs font-semibold text-accent-2 hover:bg-bg transition"
                >
                  Launch Practice Sandbox
                </button>
              </div>
            )}

            <div className="space-y-2 border-t border-border pt-2.5 text-center">
              <div className="font-mono text-[11px]">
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
          </AccordionSection>
        </div>
      </div>
    </div>
  );
};
