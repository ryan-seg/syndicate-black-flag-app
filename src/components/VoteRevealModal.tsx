import React, { useEffect, useRef, useState } from 'react';
import { FastForward, RotateCcw, X } from 'lucide-react';
import { THEMES } from '../config/themes';
import { isV11 } from '../config/unlocks';
import { blindEliminationsOn } from '../../server/src/setupRules.ts';
import { soundFX } from '../services/soundEffects';
import { factionLabel, themeizeText } from '../services/wording';
import { DayHistory, GameBundle } from '../types/game';
import { PlayerAvatar } from './PlayerAvatar';

interface VoteRevealModalProps {
  open: boolean;
  onClose: () => void;
  bundle: GameBundle;
  dayHistory: DayHistory | undefined;
}

export const VoteRevealModal: React.FC<VoteRevealModalProps> = ({
  open,
  onClose,
  bundle,
  dayHistory,
}) => {
  const [revealedCount, setRevealedCount] = useState(0);
  const [cadenceMs, setCadenceMs] = useState(2500);
  const [remainingMs, setRemainingMs] = useState(600);
  const newestBallotRef = useRef<HTMLDivElement | null>(null);
  const verdictRef = useRef<HTMLDivElement | null>(null);

  const ballots = dayHistory?.voteRevealOrder ?? [];
  const { config, public: pub } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];

  // Reset to 0 when reopened
  useEffect(() => {
    if (open) {
      setRevealedCount(0);
      setRemainingMs(600);
    }
  }, [open]);

  // Keep the latest revealed ballot (and final verdict) scrolled into view
  useEffect(() => {
    if (!open || ballots.length === 0) return;
    if (revealedCount >= ballots.length) {
      verdictRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    } else if (revealedCount > 0) {
      newestBallotRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [open, revealedCount, ballots.length]);

  // Countdown + staggered ballot flip
  useEffect(() => {
    if (!open || ballots.length === 0) return;
    if (revealedCount >= ballots.length) {
      setRemainingMs(0);
      try {
        navigator.vibrate?.(35);
      } catch {
        // ignore unsupported vibrate API
      }
      if (config.theme === 'mafia') soundFX.playGavel();
      else soundFX.playShipBell();
      return;
    }

    const stepDuration = revealedCount === 0 ? 600 : cadenceMs;
    const startedAt = performance.now();
    setRemainingMs(stepDuration);

    const tick = window.setInterval(() => {
      const elapsed = performance.now() - startedAt;
      const left = Math.max(0, stepDuration - elapsed);
      setRemainingMs(left);
      if (left <= 0) {
        window.clearInterval(tick);
        soundFX.playTypewriterClack();
        setRevealedCount((c) => c + 1);
      }
    }, 50);

    return () => window.clearInterval(tick);
  }, [open, revealedCount, ballots.length, cadenceMs, config.theme]);

  if (!open || !dayHistory) return null;

  const isDone = revealedCount >= ballots.length;
  const elimPlayer = dayHistory.eliminatedUid ? pub.players[dayHistory.eliminatedUid] : null;
  const sideAtDawn =
    isV11(config) &&
    pub.phase !== 'FINALE' &&
    pub.phase !== 'DEBRIEF' &&
    Boolean(elimPlayer && !elimPlayer.revealedFaction) &&
    !blindEliminationsOn(config, dayHistory.day);
  const anonymous =
    dayHistory.eventId === 'citywide_blackout' ||
    dayHistory.eventId === 'thick_fog' ||
    dayHistory.eventId === 'candlelit_table';

  // Live running tally from ballots revealed so far
  const revealedSlice = ballots.slice(0, revealedCount);
  const tallyMap = new Map<string, { uid: string; name: string; count: number }>();
  for (const b of revealedSlice) {
    if (b.nullified || !b.targetUid) continue;
    const weight = b.weight || 1;
    const existing = tallyMap.get(b.targetUid);
    if (existing) existing.count += weight;
    else {
      tallyMap.set(b.targetUid, {
        uid: b.targetUid,
        name: b.targetName || pub.players[b.targetUid]?.displayName || 'Player',
        count: weight,
      });
    }
  }
  const liveTally = [...tallyMap.values()].sort((a, b) => b.count - a.count).slice(0, 5);
  const topCount = liveTally[0]?.count ?? 0;

  const currentStepDuration = revealedCount === 0 ? 600 : cadenceMs;
  const pct = isDone
    ? 100
    : Math.min(100, Math.max(0, ((currentStepDuration - remainingMs) / currentStepDuration) * 100));

  return (
    <div className="alibi-backdrop-in fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4">
      <div className="alibi-sheet-in w-full max-w-md rounded-2xl border border-border bg-bg p-4 space-y-3 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-border pb-2.5">
          <div>
            <div className="text-xs font-mono uppercase text-accent-2">Day {dayHistory.day}</div>
            <h2 className="font-display text-xl font-bold">{copy.eveningPhase} Reveal</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reveal"
            className="p-1.5 rounded-lg border border-border bg-surface text-ink-muted active:scale-[0.96] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs font-mono text-ink-muted">
          <span>
            Ballots: {revealedCount} / {ballots.length}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCadenceMs((c) => (c === 2500 ? 800 : 2500))}
              className="px-2 py-1 rounded border border-border bg-surface hover:text-ink active:scale-[0.97] transition"
            >
              {cadenceMs === 2500 ? 'Fast (0.8s)' : 'Normal (2.5s)'}
            </button>
            {!isDone && (
              <button
                type="button"
                onClick={() => setRevealedCount(ballots.length)}
                className="flex items-center gap-1 px-2 py-1 rounded border border-accent-2 text-accent-2 bg-surface active:scale-[0.97] transition"
              >
                <FastForward className="w-3 h-3" /> All
              </button>
            )}
            <button
              type="button"
              onClick={() => setRevealedCount(0)}
              className="flex items-center gap-1 px-2 py-1 rounded border border-border bg-surface hover:text-ink active:scale-[0.97] transition"
            >
              <RotateCcw className="w-3 h-3" /> Replay
            </button>
          </div>
        </div>

        {!isDone && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-mono text-accent-2">
              <span>Flipping ballot #{revealedCount + 1}...</span>
              <span>{(remainingMs / 1000).toFixed(1)}s</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-surface border border-border overflow-hidden">
              <div
                className="h-full bg-accent-2 transition-none"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}

        {liveTally.length > 0 && (
          <div className="rounded-xl border border-border bg-surface p-2.5 space-y-1.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-accent-2 font-bold">
              Live Tally
            </div>
            {liveTally.map((row) => {
              const isLeader = row.count === topCount;
              const widthPct = Math.max(8, Math.round((row.count / Math.max(1, topCount)) * 100));
              return (
                <div key={row.uid} className="flex items-center gap-2 text-xs">
                  <PlayerAvatar player={pub.players[row.uid]} name={row.name} theme={config.theme} size="xs" />
                  <span className={`w-20 truncate font-medium ${isLeader ? 'text-ink font-bold' : 'text-ink-muted'}`}>
                    {row.name}
                  </span>
                  <div className="flex-1 h-2 rounded-full bg-bg border border-border/60 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isLeader ? 'bg-danger' : 'bg-accent-2'
                      }`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <span className={`w-5 text-right font-mono font-bold tabular-nums ${isLeader ? 'text-danger' : 'text-ink-muted'}`}>
                    {row.count}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        <div className="space-y-2 max-h-[38vh] overflow-y-auto pr-1 scroll-smooth">
          {revealedSlice.map((b, i) => {
            const isNewest = i === revealedCount - 1 && !isDone;
            return (
              <div
                key={i}
                ref={i === revealedCount - 1 ? newestBallotRef : null}
                className={`alibi-card-flip rounded-lg border px-3 py-2 text-xs font-mono transition-colors ${
                  isNewest
                    ? 'border-accent-2 bg-surface-alt ring-1 ring-accent-2/50'
                    : 'border-border bg-surface'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-ink-muted min-w-0">
                    {!anonymous && (
                      <PlayerAvatar
                        player={pub.players[b.voterUid]}
                        name={b.voterName}
                        theme={config.theme}
                        size="xs"
                      />
                    )}
                    <span className="truncate">{anonymous ? `Ballot #${i + 1}` : b.voterName}</span>
                  </span>
                  <span className="font-bold text-ink shrink-0">
                    → {b.targetName === 'Abstain' ? 'No vote' : b.targetName} {b.weight > 1 ? `(x${b.weight})` : ''}
                    {b.nullified ? ' [VOID]' : ''}
                  </span>
                </div>
                {b.reason && <p className="mt-1 font-sans text-ink-muted break-words">“{b.reason}”</p>}
              </div>
            );
          })}
        </div>

        {isDone && (
          <div
            ref={verdictRef}
            className="alibi-sealed-pop rounded-xl border border-accent bg-surface-alt p-4 text-center space-y-2"
          >
            <div className="alibi-stamp-slam ink-stamp text-danger">
              {elimPlayer ? copy.eliminatedStamp : 'NO ELIMINATION'}
            </div>
            <p className="text-sm font-semibold">{themeizeText(dayHistory.eliminatedReason, copy)}</p>
            {elimPlayer && elimPlayer.revealedFaction && (
              <p className="text-xs font-mono text-accent-2">
                True Allegiance: {factionLabel(elimPlayer.revealedFaction, copy)}
              </p>
            )}
            {sideAtDawn && <p className="text-xs text-ink-muted">Their side is revealed in the morning.</p>}
          </div>
        )}
      </div>
    </div>
  );
};
