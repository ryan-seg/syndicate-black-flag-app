import React, { useEffect, useState } from 'react';
import { BellRing, CheckCircle2, Clock, Flame, Users, X } from 'lucide-react';
import { gameService } from '../services/gameService';
import type { GameBundle } from '../types/game';

function formatMmSs(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Live timed "Everyone Ready?" alert modal. Pops up on every player's screen as soon as
 * anyone presses Ready, showing the countdown timer and which players have confirmed.
 * Can be minimized to a compact pulsing bar without losing track of the countdown.
 */
export const ReadyCheckModal: React.FC<{ bundle: GameBundle }> = ({ bundle }) => {
  const { public: pub, myUid, isOrganiser } = bundle;
  const rc = pub.readyCheck ?? null;
  const [now, setNow] = useState(() => Date.now());
  const [minimizedId, setMinimizedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!rc) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [rc?.id]);

  if (!rc || pub.phase === 'LOBBY' || pub.phase === 'DEBRIEF') return null;
  const remainingMs = rc.expiresAt - now;
  if (remainingMs <= 0) return null;

  const required = (rc.requiredUids ?? []).filter((u) => Boolean(pub.players?.[u]));
  const readyMap = rc.readyUids ?? {};
  const readyCount = required.filter((u) => Boolean(readyMap[u])).length;
  const iAmRequired = required.includes(myUid);
  const iAmReady = Boolean(readyMap[myUid]);
  const isFinaleReveal = rc.action === 'resolve_finale';
  const scopeLabel =
    rc.scope === 'actors'
      ? 'living players with actions left'
      : rc.scope === 'all'
        ? 'all players'
        : 'remaining living players';
  const totalMs = Math.max(1000, rc.expiresAt - rc.startedAt);
  const pctLeft = Math.max(0, Math.min(100, (remainingMs / totalMs) * 100));
  const canCancel = isOrganiser || rc.startedByUid === myUid;
  const isMinimized = minimizedId === rc.id;

  const handleConfirm = async () => {
    setBusy(true);
    setErr(null);
    try {
      await gameService.pressReadyCheck(pub.gameId);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not confirm ready.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    setBusy(true);
    setErr(null);
    try {
      await gameService.cancelReadyCheck(pub.gameId);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not cancel ready check.');
    } finally {
      setBusy(false);
    }
  };

  if (isMinimized) {
    return (
      <div className="mb-2.5 rounded-xl border-2 border-accent-2 bg-surface px-3 py-2 flex items-center justify-between gap-2 shadow-lg">
        <button
          type="button"
          onClick={() => setMinimizedId(null)}
          className="flex-1 min-w-0 text-left flex items-center gap-2"
        >
          <BellRing className="w-4 h-4 text-accent-2 shrink-0 animate-pulse" />
          <span className="min-w-0">
            <span className="block text-xs font-bold text-ink truncate">
              {isFinaleReveal ? 'Final Reveal Ready Check' : 'Ready Check Live'} · {readyCount}/{required.length}
            </span>
            <span className="block text-[10.5px] font-mono text-accent-2">
              {formatMmSs(remainingMs)} left · tap to open
            </span>
          </span>
        </button>
        {iAmRequired && !iAmReady && (
          <button
            type="button"
            disabled={busy}
            onClick={handleConfirm}
            className="shrink-0 rounded-lg bg-accent text-white font-semibold px-3 py-1.5 text-xs disabled:opacity-50"
          >
            {busy ? '…' : "I'm Ready"}
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isFinaleReveal ? 'Final Reveal Ready Check' : 'Ready Check'}
      className="fixed inset-0 z-[58] bg-black/80 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-sm rounded-2xl border-2 border-accent-2 bg-surface p-4 space-y-3.5 shadow-2xl">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-accent-2 font-bold">
            {isFinaleReveal ? (
              <Flame className="w-4 h-4 text-danger shrink-0 animate-pulse" />
            ) : (
              <BellRing className="w-4 h-4 text-accent-2 shrink-0 animate-pulse" />
            )}
            <span>{isFinaleReveal ? 'Final Reveal Huddle' : 'Ready Check'}</span>
          </div>
          <button
            type="button"
            onClick={() => setMinimizedId(rc.id)}
            aria-label="Minimize ready check"
            className="rounded-lg px-2 py-0.5 text-[10px] font-mono text-ink-muted hover:text-ink border border-border bg-bg"
          >
            Minimize
          </button>
        </div>

        <div className="space-y-1 text-center">
          <h3 className="font-display text-lg font-bold text-ink">
            {isFinaleReveal ? 'Are you ready for the Final Reveal?' : 'Are you ready to continue?'}
          </h3>
          <p className="text-xs text-ink-muted">
            <strong className="text-ink">{rc.startedByName}</strong> pressed Ready.{' '}
            {isFinaleReveal
              ? `Once all ${scopeLabel} tap Ready before the timer runs out, the Final Reveal launches live!`
              : `Once all ${scopeLabel} tap Ready before the timer runs out, the game continues automatically.`}
          </p>
        </div>

        {/* Live Countdown */}
        <div className="rounded-xl border border-border bg-bg p-3 space-y-2 text-center">
          <div className="inline-flex items-center gap-1.5 font-mono text-2xl font-bold text-accent-2 tracking-wider">
            <Clock className="w-5 h-5" />
            <span>{formatMmSs(remainingMs)}</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-surface overflow-hidden">
            <div
              className="h-full bg-accent-2 transition-all duration-1000"
              style={{ width: `${pctLeft}%` }}
            />
          </div>
          <div className="text-[11px] font-mono text-ink-muted">
            {readyCount} of {required.length} ready ({scopeLabel})
          </div>
        </div>

        {/* Ready Player Roster */}
        <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto">
          {required.map((uid) => {
            const p = pub.players[uid];
            const isReady = Boolean(readyMap[uid]);
            return (
              <div
                key={uid}
                className={`rounded-lg border px-2.5 py-1.5 text-xs flex items-center justify-between gap-1.5 ${
                  isReady
                    ? 'border-success/60 bg-success/10 text-ink'
                    : 'border-border bg-bg text-ink-muted'
                }`}
              >
                <span className="truncate font-medium">
                  {p?.displayName || 'Player'}
                  {uid === myUid ? ' (you)' : ''}
                </span>
                {isReady ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0" />
                ) : (
                  <span className="text-[10px] font-mono shrink-0">…</span>
                )}
              </div>
            );
          })}
        </div>

        {err && <p className="text-xs text-danger text-center">{err}</p>}

        {/* Action Buttons */}
        <div className="space-y-2">
          {!iAmRequired ? (
            <div className="rounded-xl border border-border bg-bg px-3 py-2.5 text-center text-xs text-ink-muted">
              Waiting on {required.length - readyCount} {scopeLabel} to confirm…
            </div>
          ) : iAmReady ? (
            <div className="rounded-xl border border-success/50 bg-success/10 px-3 py-2.5 text-center text-xs text-success font-semibold flex items-center justify-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                You&apos;re Ready! Waiting on {required.length - readyCount} more…
              </span>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={handleConfirm}
              className="w-full rounded-xl bg-accent text-white font-bold py-3 text-sm shadow-lg hover:opacity-95 disabled:opacity-50 transition"
            >
              {busy
                ? 'Confirming…'
                : isFinaleReveal
                  ? "I'm Ready for the Reveal!"
                  : "I'm Ready to Continue!"}
            </button>
          )}

          {canCancel && (
            <button
              type="button"
              disabled={busy}
              onClick={handleCancel}
              className="w-full inline-flex items-center justify-center gap-1 text-[11px] font-mono text-ink-muted hover:text-ink py-1"
            >
              <X className="w-3 h-3" /> Cancel ready check
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

/**
 * Shown on TodayTab when the game is paused (or in Finale with all votes locked) and no
 * Ready Check is running yet, allowing eligible players to ping others with a timed Ready Check.
 */
export const ReadyCheckStartCard: React.FC<{ bundle: GameBundle }> = ({ bundle }) => {
  const { config, public: pub, myUid } = bundle;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const me = pub.players?.[myUid];
  if (!me || me.status === 'AFK_REMOVED') return null;
  if (pub.phase === 'LOBBY' || pub.phase === 'DEBRIEF') return null;
  if (pub.readyCheck && Number(pub.readyCheck.expiresAt) > Date.now()) return null;

  const living = Object.values(pub.players || {}).filter(
    (p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED'
  );
  const finaleAllIn =
    pub.phase === 'FINALE' && living.length > 0 && living.every((p) => Boolean(p.hasSubmittedPhase));

  if (!pub.paused && !finaleAllIn) return null;

  const effectiveScope: 'actors' | 'living' | 'all' = pub.autoPausedForReady
    ? 'actors'
    : config.readyCheckScope || 'living';
  const iAmLiving = me.status === 'ACTIVE' || me.status === 'COMPROMISED';
  const iHaveActionLeft =
    iAmLiving &&
    (pub.phase === 'NIGHT'
      ? !Boolean(bundle.mySubmissions?.nightSubmitted)
      : !Boolean(me.hasSubmittedPhase) && !((me.busyToday || (me.silenced && pub.phase === 'EVENING')) && pub.phase !== 'FINALE'));
  const anyActorRemaining = living.some((p) => !p.hasSubmittedPhase && !((p.busyToday || (p.silenced && pub.phase === 'EVENING')) && pub.phase !== 'FINALE'));
  const iAmEligible =
    effectiveScope === 'all'
      ? true
      : effectiveScope === 'living'
        ? iAmLiving
        : anyActorRemaining
          ? iHaveActionLeft
          : iAmLiving;

  const mins = Number(config.readyCheckMinutes || 30);
  const audienceText =
    effectiveScope === 'actors'
      ? 'living players with actions in this phase'
      : effectiveScope === 'all'
        ? 'all players'
        : 'remaining living players';

  const handleStart = async () => {
    setBusy(true);
    setErr(null);
    try {
      await gameService.pressReadyCheck(pub.gameId);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not start ready check.');
    } finally {
      setBusy(false);
    }
  };

  if (pub.autoPausedForReady) {
    return (
      <div className="rounded-xl border border-accent-2/70 bg-surface px-3 py-2 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-accent-2 font-bold">
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Paused · &lt;1h left in phase</span>
            </div>
            <p className="text-[11px] text-ink-muted leading-tight">
              Started off-schedule; waits until {audienceText} press Ready ({mins}m timer).
            </p>
          </div>
          {iAmEligible ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleStart}
              className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-accent text-white font-semibold py-1.5 px-2.5 text-[11px] shadow-sm hover:opacity-95 disabled:opacity-50 transition"
            >
              <BellRing className="w-3.5 h-3.5 shrink-0" />
              <span>{busy ? 'Pinging…' : "I'm Ready"}</span>
            </button>
          ) : (
            <span className="shrink-0 text-[10px] font-mono text-ink-muted">Waiting…</span>
          )}
        </div>
        {err && <p className="text-[11px] text-danger">{err}</p>}
      </div>
    );
  }

  return (
    <div className="rounded-xl border-2 border-accent-2/70 bg-surface p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-accent-2 font-bold">
          <Users className="w-3.5 h-3.5" />
          {finaleAllIn ? 'Final Reveal Ready Check' : 'Ready to Continue?'}
        </span>
        <span className="text-[10.5px] font-mono text-ink-muted">{mins}m timer</span>
      </div>
      <p className="text-xs text-ink-muted">
        {finaleAllIn
          ? `All final votes are in! Once ${audienceText} press Ready within ${mins} mins, the Final Reveal launches live.`
          : `Once ${audienceText} press Ready within ${mins} mins, the game continues automatically.`}
      </p>
      {err && <p className="text-xs text-danger">{err}</p>}
      {iAmEligible ? (
        <button
          type="button"
          disabled={busy}
          onClick={handleStart}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-accent text-white font-semibold py-2.5 px-3 text-xs shadow-sm hover:opacity-95 disabled:opacity-50 transition"
        >
          <BellRing className="w-4 h-4 shrink-0" />
          <span>
            {busy
              ? 'Alerting players…'
              : finaleAllIn
                ? "I'm Ready — Ping for the Reveal"
                : "I'm Ready — Ping to Continue"}
          </span>
        </button>
      ) : (
        <p className="text-[11px] font-mono text-ink-muted text-center">
          Waiting for {audienceText} to start the Ready Check.
        </p>
      )}
    </div>
  );
};
