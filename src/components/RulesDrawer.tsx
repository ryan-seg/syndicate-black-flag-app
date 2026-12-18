import React, { useState } from 'react';
import { Bot, Copy, Share2, Smartphone, X } from 'lucide-react';
import { THEMES } from '../config/themes';
import { CURRENT_APP_VERSION } from '../hooks/useVersionCheck';
import { gameService } from '../services/gameService';
import { GameBundle } from '../types/game';
import { extraOptionOn, highTideOn, resultsAtDawnOn, discussionAidOn } from '../services/options';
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
  const resultsAtDawn = resultsAtDawnOn(config, playerCount);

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

        {onChangeDisplayMode && (
          <section className="space-y-2 text-sm">
            <h3 className="font-mono text-xs uppercase tracking-wider text-accent-2">
              Display Theme
            </h3>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'theme', label: 'Game Theme' },
                  { id: 'light', label: 'Black on White' },
                  { id: 'high_contrast', label: 'High Contrast' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeDisplayMode(opt.id)}
                  className={`rounded-lg border px-2 py-2 text-xs font-semibold transition ${
                    displayMode === opt.id
                      ? 'border-accent bg-accent text-white'
                      : 'border-border bg-surface text-ink hover:bg-surface-alt'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="space-y-2.5 text-sm">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-mono text-xs uppercase tracking-wider text-accent-2">
              Active Rules in This Game
            </h3>
            <span className="rounded-full border border-accent-2/50 bg-surface px-2 py-0.5 text-[10px] font-mono text-accent-2">
              {settingsSummary.modeLabel}
            </span>
          </div>
          <div className="space-y-1.5 rounded-lg border border-border bg-surface p-3 text-xs">
            {settingsSummary.rhythm.map((item) => (
              <p key={item.key} className="text-ink-muted">
                <strong className="text-ink">{item.label}:</strong> {item.detail}
              </p>
            ))}
          </div>
          {settingsSummary.activeRules.length > 0 ? (
            <ul className="space-y-1.5 rounded-lg border border-border bg-surface p-3 text-xs">
              {settingsSummary.activeRules.map((rule) => (
                <li key={rule.key} className="text-ink-muted">
                  <strong className="text-ink">{rule.label}:</strong> {rule.detail}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-ink-muted">
              Core game only — no extra modules are switched on for this game.
            </p>
          )}
        </section>

        <section className="space-y-2 text-sm">
          <h3 className="font-mono text-xs uppercase tracking-wider text-accent-2">Win Conditions</h3>
          <p className="text-ink-muted">
            <strong className="text-ink">{copy.loyalFaction}:</strong> Eliminate all {copy.hiddenFaction}{' '}
            before parity is reached. If {copy.dangerMeterName} hits 100%, it stays full and that
            evening&apos;s vote is your last chance to catch the last of them.
          </p>
          <p className="text-ink-muted">
            <strong className="text-ink">{copy.hiddenFaction}:</strong> Fill {copy.dangerMeterName} to 100% and
            survive that evening&apos;s vote, reach numerical parity, or survive the Final Tribunal.
          </p>
        </section>

        <section className="space-y-2 text-sm">
          <h3 className="font-mono text-xs uppercase tracking-wider text-accent-2">
            {config.signatureMechanicEnabled ? 'Tie-Breakers & Signature Mechanic' : 'Tie-Breakers'}
          </h3>
          <p className="text-ink-muted">
            {config.theme === 'pirates' && config.signatureMechanicEnabled
              ? 'At The Parley, the current Captain breaks any tied vote (if the Captain is tied, no one walks the plank and Navy Pursuit rises +10%).'
              : config.theme === 'pirates'
              ? 'At The Parley, ties result in no elimination and Navy Pursuit rises +10%.'
              : config.theme === 'traitors'
              ? 'At The Round Table, ties result in a Deadlocked Table (no banishment and +10% Castle Suspicion).'
              : 'At The Sit-Down, ties result in a Hung Sit-Down (no elimination and +10% FBI Heat).'}
          </p>
          {config.signatureMechanicEnabled && (
            <p className="text-ink-muted">
              <strong className="text-ink">{copy.signatureMechanicName}:</strong> {copy.signatureMechanicDesc}
            </p>
          )}
        </section>

        {config.moleTasks !== false && playerCount >= 5 && (
          <section className="space-y-2 text-sm">
            <h3 className="font-mono text-xs uppercase tracking-wider text-accent-2">
              Secret Tasks & Call-Outs (optional)
            </h3>
            <p className="text-ink-muted">
              Each day the {copy.hiddenFaction} get a small secret task, like a dare, to sneak into real
              life or the group chat. It has nothing to do with the mission.
            </p>
            <p className="text-ink-muted">
              If someone seems to be steering things strangely, anyone can use a call-out (two per game,
              one a day). A correct call-out makes their task fail. Nobody is told who called whom or
              whether it worked. Ignoring call-outs completely is fine.
            </p>
          </section>
        )}

        <section className="space-y-2 text-sm">
          <h3 className="font-mono text-xs uppercase tracking-wider text-accent-2">Cover ID</h3>
          <p className="text-ink-muted">
            Cover ID is a universal privacy mask for <strong>all</strong> players — Specialists,
            Marked players, and {copy.hiddenFaction} alike. Tap the logo at the top-left whenever
            someone might glance at your phone to hide sensitive role details while keeping shared
            Blurry Intel visible.
          </p>
        </section>

        <section className="space-y-2.5">
          <h3 className="font-mono text-xs uppercase tracking-wider text-accent-2">
            Active Bracket ({config.scaling.bracketLabel})
          </h3>
          <div className="grid grid-cols-2 gap-2 text-xs font-mono bg-surface p-3 rounded-lg border border-border">
            <div>Hidden: {config.scaling.hiddenCount}</div>
            <div>Squads: {squadFormatLabel(config, playerCount)}</div>
            <div>Target Days: {config.scaling.targetDays}</div>
            <div>Sabotage: +{config.scaling.sabotageDelta}%</div>
            <div>Night: {config.scaling.nightMode}</div>
            <div>Day-1 Mercy: {config.scaling.day1Mercy ? 'ON' : 'OFF'}</div>
            {specialistsOn && <div>Specialists: {config.scaling.loyalSpecialists}</div>}
          </div>
          <p className="text-xs text-ink-muted">{config.scaling.safetyNetNote}</p>
          <p className="text-xs text-ink-muted">
            <strong>Injured:</strong> a player who was attacked at night and survived. Only they are
            told. A second attack takes them out.
          </p>
        </section>

        {(highTideOn(config) || extraOptionOn(config, pub.phase, 'comebacks')) && (
          <section className="space-y-2">
            <h3 className="font-mono text-xs uppercase tracking-wider text-accent-2">The Tide</h3>
            {extraOptionOn(config, pub.phase, 'comebacks') && (
              <p className="text-xs text-ink-muted">
                When one side falls behind, the tide turns for them for a day, announced to everyone each
                morning. For the {copy.loyalFaction}: at 60% {copy.dangerMeterName.toLowerCase()} or more,
                clean missions cool it twice as much (three times from 80%); and if one more loss would leave
                them level with the {copy.hiddenFaction}, that night is calm, with no strike or recruit. For
                the {copy.hiddenFaction} (half caught, or a cold meter from Day 3): fog, so that day&apos;s
                mission results stay hidden until dawn, and sabotage counts a quarter more (half as much
                again when both). Up to twice per game for each side.
              </p>
            )}
            {highTideOn(config) && (
              <p className="text-xs text-ink-muted">
                <strong className="text-ink">High Tide:</strong> on the last day before the final vote,
                missions count double in both directions.
              </p>
            )}
          </section>
        )}

        {(discussionAidOn(config, 'suspicionBoard') || discussionAidOn(config, 'missionChoices')) && (
          <section className="space-y-2">
            <h3 className="font-mono text-xs uppercase tracking-wider text-accent-2">Clues to talk about</h3>
            {discussionAidOn(config, 'suspicionBoard') && (
              <p className="text-xs text-ink-muted">
                <strong className="text-ink">Suspicion board:</strong> each night everyone privately picks who
                seems most suspicious, {copy.hiddenFaction} included. Next morning you see how many picks each
                name got, never who picked whom.
              </p>
            )}
            {discussionAidOn(config, 'missionChoices') && (
              <p className="text-xs text-ink-muted">
                <strong className="text-ink">Who picked what:</strong> once a team&apos;s mission results are out,
                everyone sees what each member answered. Sabotage is separate and never shown, so an odd answer is
                a reason to ask questions, not proof.
              </p>
            )}
          </section>
        )}

        {resultsAtDawn && (
          <section className="space-y-2">
            <h3 className="font-mono text-xs uppercase tracking-wider text-accent-2">Results at dawn</h3>
            <p className="text-xs text-ink-muted">
              When missions close, {copy.dangerMeterName} moves straight away, so you know that evening if
              someone sabotaged. Which team it was
              {config.signatureMechanicEnabled ? `, ${copy.currencyName.toLowerCase()} pay` : ''} and healing
              are only revealed in the next morning briefing. That evening&apos;s vote uses what you already know.
            </p>
          </section>
        )}

        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-mono text-xs uppercase tracking-wider text-accent-2">
              Active Roles in This Game
            </h3>
            {!specialistsOn && (
              <span className="text-[10px] font-mono text-ink-muted">Specialists OFF</span>
            )}
          </div>
          <div className="space-y-2">
            {activeRoles.map((r) => (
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

        {!isDemoMode && (
          <section className="rounded-lg border border-border bg-surface p-3.5 space-y-2.5">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-accent-2 shrink-0" />
              <h3 className="font-mono text-xs uppercase tracking-wider text-accent-2">
                Move to Another Browser / Device
              </h3>
            </div>
            <p className="text-xs text-ink-muted">
              Switching from WhatsApp&apos;s browser to Chrome/Safari, moving into the installed
              Home Screen app, or switching devices? Generate a private one-time link to move your
              seat and secret role over.
            </p>
            {transferErr && <div className="text-xs text-danger">{transferErr}</div>}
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
                <div className="rounded bg-bg border border-border p-2 font-mono text-[10px] text-ink-muted break-all select-all">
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
                <p className="text-[11px] text-ink-muted">
                  Keep this private — it works once and expires in 24 hours.
                </p>
              </div>
            )}
          </section>
        )}

        {onLaunchPracticeSandbox && (
          <section className="rounded-xl border border-accent-2/40 bg-surface p-3.5 space-y-2">
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-accent-2 shrink-0" />
              <div className="text-xs font-bold text-ink">Practice Sandbox</div>
            </div>
            <p className="text-[11px] text-ink-muted">
              Local Sandbox — won&apos;t affect your live match. Test missions, voting, and roles against bots anytime.
            </p>
            <button
              type="button"
              onClick={onLaunchPracticeSandbox}
              className="w-full rounded-lg border border-accent-2 bg-surface-alt px-3 py-2 text-xs font-semibold text-accent-2 hover:bg-bg transition"
            >
              Launch Practice Sandbox
            </button>
          </section>
        )}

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
