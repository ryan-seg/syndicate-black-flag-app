import { wordList } from '../services/plainWords';
import React, { useState } from 'react';
import { Bot, ChevronDown, Copy, RotateCcw, Share2, Smartphone, X } from 'lucide-react';
import { NEW_GAME_SCHEDULE_TIMES } from '../../server/src/game/schedule.ts';
import { THEMES } from '../config/themes';
import { CURRENT_APP_VERSION } from '../hooks/useVersionCheck';
import { gameService } from '../services/gameService';
import { GameBundle } from '../types/game';
import { hasDangerMeter, isV8 } from '../config/unlocks';
import { resultsAtDawnOn } from '../services/options';
import {
  describeActiveGameSettings,
  getActiveRolesForGame,
  squadFormatLabel,
  type SettingSummaryItem,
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
  onReplayIntro?: () => void;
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

const EXTRAS_ORDER = [
  'missionSquad',
  'missionStakes',
  'teamLeader',
  'splitClues',
  'theChest',
  'hotSpot',
  'varietyMissions',
  'meetings',
  'reads',
  'voteReasons',
  'missionChoices',
  'suspicionBoard',
  'nightGuess',
  'predictions',
  'dyingDeclarationsEnabled',
  'standIn',
  'wildcardsEnabled',
  'specialistsEnabled',
  'signatureMechanicEnabled',
  'nightChoice',
  'blindEliminations',
  'neutralEnabled',
  'prizePot',
  'progressiveUnlocks',
  'slowDanger',
];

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
  onReplayIntro,
}) => {
  const [transferUrl, setTransferUrl] = useState<string | null>(null);
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferErr, setTransferErr] = useState<string | null>(null);
  const [transferCopied, setTransferCopied] = useState(false);

  if (!open) return null;
  const { config, public: pub } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const playerCount = Object.keys(pub.players || {}).length;
  const hiddenCount = Math.max(0, Number(config.scaling?.hiddenCount ?? 0));
  const loyalCount = Math.max(0, playerCount - hiddenCount);
  const activeRoles = getActiveRolesForGame(config, playerCount);
  const settingsSummary = describeActiveGameSettings(config, pub, copy);
  const specialistsOn =
    Boolean(config.specialistsEnabled) && Number(config.scaling?.loyalSpecialists || 0) > 0;
  const v8 = isV8(config);
  const hasDanger = hasDangerMeter(config);
  const resultsAtDawn = resultsAtDawnOn(config, playerCount);

  const sch = (config.schedule || {}) as unknown as Record<string, unknown>;
  const t = (k: string, fb: string) => (typeof sch[k] === 'string' && sch[k] ? String(sch[k]) : fb);
  const morningT = t('morning', NEW_GAME_SCHEDULE_TIMES.morning);
  const eveningT = t('evening', v8 ? NEW_GAME_SCHEDULE_TIMES.evening : '13:30');
  const nightT = t('night', v8 ? NEW_GAME_SCHEDULE_TIMES.night : '19:30');

  // Index summary items by key so every rule appears ONCE in its logical section
  const byKey = new Map<string, SettingSummaryItem>();
  for (const item of [...settingsSummary.rhythm, ...settingsSummary.activeRules]) {
    byKey.set(item.key, item);
  }
  const placedKeys = new Set([
    'threePhaseDay',
    'standardDay',
    'earlyAutoAdvance',
    'fixedTimetable',
    'nightMode',
    'danger',
    'longerShortlist',
    'day1Majority',
    'revealTimes',
    'hybridEndgame',
    'firePitFinale',
    'resultsAtDawn',
  ]);
  const extras: SettingSummaryItem[] = [];
  for (const k of EXTRAS_ORDER) {
    const item = byKey.get(k);
    if (item && !placedKeys.has(k)) {
      extras.push(item);
      placedKeys.add(k);
    }
  }
  for (const item of [...settingsSummary.rhythm, ...settingsSummary.activeRules]) {
    if (!placedKeys.has(item.key)) extras.push(item);
  }

  const nightItem = byKey.get('nightMode');
  const dangerItem = byKey.get('danger') ?? byKey.get('longerShortlist');
  const voteItem = byKey.get('day1Majority');
  const revealItem = byKey.get('revealTimes');
  const finaleItem = byKey.get('hybridEndgame') ?? byKey.get('firePitFinale');
  const timingNote = config.earlyAutoAdvance
    ? 'Daytime advances 5–15 min after everyone locks in; Night waits until morning.'
    : 'Each phase runs to its scheduled deadline.';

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

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex justify-end">
      <div className="w-full max-w-md bg-bg border-l border-border h-full overflow-y-auto p-4 space-y-3.5">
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

        {/* 1. At a Glance — numbers only */}
        <section className="space-y-1.5">
          <h3 className="font-mono text-[11px] uppercase tracking-wider text-accent-2">
            At a Glance
          </h3>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-lg border border-border bg-surface p-3 text-xs">
            <div className="col-span-2">
              <span className="text-ink-muted">Sides:</span>{' '}
              <strong className="font-mono text-ink">
                {loyalCount} {copy.loyalFaction} vs {hiddenCount} {copy.hiddenFaction}
              </strong>
            </div>
            <div>
              <span className="text-ink-muted">Teams:</span>{' '}
              <strong className="font-mono text-ink">{squadFormatLabel(config, playerCount)}</strong>
            </div>
            <div>
              <span className="text-ink-muted">Length:</span>{' '}
              <strong className="font-mono text-ink">~{config.scaling.targetDays} days</strong>
            </div>
            {specialistsOn && (
              <div className="col-span-2">
                <span className="text-ink-muted">Specialists:</span>{' '}
                <strong className="font-mono text-ink">{config.scaling.loyalSpecialists}</strong>
              </div>
            )}
          </div>
        </section>

        {/* 2. How You Win — crisp, zero extras */}
        <section className="space-y-1.5 rounded-lg border border-border bg-surface p-3 text-xs">
          <h3 className="font-mono text-[11px] uppercase tracking-wider text-accent-2">
            How You Win
          </h3>
          <p className="text-ink-muted leading-snug">
            <strong className="text-ink">{copy.loyalFaction}:</strong> Vote out every{' '}
            {copy.hiddenRank} before they match your numbers (or catch them at the Finale).
          </p>
          <p className="text-ink-muted leading-snug">
            <strong className="text-ink">{copy.hiddenFaction}:</strong> Match {copy.loyalFaction} in
            number, or have at least one survive the Finale
            {!v8 && hasDanger ? `, or survive the vote at 100% ${copy.dangerMeterName}` : ''}.
          </p>
        </section>

        {/* 3. A Typical Day — chronological order, each rule stated once */}
        <section className="space-y-1.5">
          <h3 className="font-mono text-[11px] uppercase tracking-wider text-accent-2">
            A Typical Day
          </h3>
          <ol className="space-y-2 rounded-lg border border-border bg-surface p-3 text-xs">
            <li className="space-y-0.5">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-ink">1. {copy.middayPhase}</strong>
                <span className="font-mono text-[10px] text-accent-2">
                  {config.threePhaseDay === true
                    ? `${morningT}–${eveningT}`
                    : `${t('midday', '08:00')}–${eveningT}`}
                </span>
              </div>
              <p className="text-ink-muted leading-snug">
                Read overnight news, play today&apos;s mission, and compare clues in WhatsApp.
                {resultsAtDawn ? ` (${copy.dangerMeterName} moves right away; team breakdown follows next morning.)` : ''}
              </p>
            </li>

            <li className="space-y-0.5 border-t border-border pt-2">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-ink">2. {copy.eveningPhase}</strong>
                <span className="font-mono text-[10px] text-accent-2">{eveningT}–{nightT}</span>
              </div>
              <p className="text-ink-muted leading-snug">
                {voteItem
                  ? voteItem.detail
                  : config.theme === 'pirates' && config.signatureMechanicEnabled
                    ? 'Blind vote. The Captain breaks ties (unless tied themselves: no one leaves, +10% danger).'
                    : 'Blind vote. Ties mean no elimination and +10% danger.'}
                {revealItem ? ` ${revealItem.detail}` : ''}
              </p>
            </li>

            <li className="space-y-0.5 border-t border-border pt-2">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-ink">3. {copy.nightPhase}</strong>
                <span className="font-mono text-[10px] text-accent-2">{nightT}–{morningT}</span>
              </div>
              <p className="text-ink-muted leading-snug">
                {nightItem ? nightItem.detail : 'Everyone completes a quick check-in before morning.'}
              </p>
              {dangerItem && (
                <p className="text-ink-muted leading-snug pt-0.5">
                  <strong className="text-ink">{dangerItem.label}:</strong> {dangerItem.detail}
                </p>
              )}
            </li>
          </ol>
          <p className="text-[11px] text-ink-muted px-0.5">{timingNote}</p>
        </section>

        {/* 4. The Finale — stated once */}
        {finaleItem && (
          <section className="space-y-1 rounded-lg border border-border bg-surface p-3 text-xs">
            <h3 className="font-mono text-[11px] uppercase tracking-wider text-accent-2">
              The Finale
            </h3>
            <p className="text-ink-muted leading-snug">{finaleItem.detail}</p>
          </section>
        )}

        {/* 5. Organized reference accordions */}
        <div className="space-y-2">
          {extras.length > 0 && (
            <AccordionSection title="Missions & Extras">
              <ul className="space-y-2">
                {extras.map((item) => (
                  <li key={item.key} className="leading-snug">
                    <strong className="text-ink">{item.label}:</strong> {item.detail}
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

          <AccordionSection title="Intro, Privacy & Cover ID">
            {onReplayIntro && (
              <button
                type="button"
                onClick={onReplayIntro}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-accent-2/60 bg-bg py-2 px-3 text-xs font-semibold text-accent-2 hover:bg-surface-alt transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Replay Welcome Intro
              </button>
            )}
            <p className="leading-snug">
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
