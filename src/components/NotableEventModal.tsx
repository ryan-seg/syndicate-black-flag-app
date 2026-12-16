import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, Megaphone, Share2, X } from 'lucide-react';
import { THEMES } from '../config/themes';
import { buildNotableEvent } from '../services/notableEvents';
import type { GameBundle } from '../types/game';

const STORAGE_KEY = 'alibi_seen_notable_events_v1';

function loadSeen(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function saveSeen(set: Set<string>): void {
  try {
    const recent = [...set].slice(-60);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(recent));
  } catch {
    // ignore storage errors
  }
}

interface NotableEventModalProps {
  bundle: GameBundle;
  onWatchReveal?: () => void;
  onShareDispatch?: () => void;
}

/**
 * Pops up as the first thing players see whenever something notable happens
 * (banishment/elimination, overnight attack, mission sabotage/clean sweep, or Finale).
 * Each player sees each event once until dismissed.
 */
export const NotableEventModal: React.FC<NotableEventModalProps> = ({
  bundle,
  onWatchReveal,
  onShareDispatch,
}) => {
  const { config, public: pub } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const [seen, setSeen] = useState<Set<string>>(loadSeen);

  const event = useMemo(() => buildNotableEvent(pub, config, copy), [pub, config, copy]);
  if (!event || seen.has(event.id)) return null;

  const dismiss = () => {
    const next = new Set(seen);
    next.add(event.id);
    setSeen(next);
    saveSeen(next);
  };

  const borderClass =
    event.tone === 'danger'
      ? 'border-danger/70'
      : event.tone === 'good'
        ? 'border-success/70'
        : 'border-accent-2/70';

  const Icon =
    event.tone === 'danger' ? AlertTriangle : event.tone === 'good' ? CheckCircle2 : Megaphone;
  const iconColor =
    event.tone === 'danger' ? 'text-danger' : event.tone === 'good' ? 'text-success' : 'text-accent-2';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={event.title}
      onClick={dismiss}
      className="fixed inset-0 z-[55] bg-black/80 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-sm rounded-2xl border-2 ${borderClass} bg-surface p-4 space-y-3 shadow-2xl`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className={`flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider font-bold ${iconColor}`}>
            <Icon className="w-4 h-4 shrink-0" />
            <span>{event.eyebrow}</span>
          </div>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Close update"
            className="rounded-lg p-1 text-ink-muted hover:text-ink hover:bg-bg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <h3 className="font-display text-lg font-bold leading-snug text-ink">{event.title}</h3>

        {event.lines.length > 0 && (
          <div className="space-y-1.5 text-xs text-ink-muted leading-relaxed">
            {event.lines.map((line, i) => (
              <p key={i} className={i === 0 ? 'text-ink' : undefined}>
                {line}
              </p>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-2 pt-1">
          {event.canWatchReveal && onWatchReveal && (
            <button
              type="button"
              onClick={() => {
                dismiss();
                onWatchReveal();
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-accent text-white py-2.5 text-xs font-semibold"
            >
              <Eye className="w-4 h-4" />
              Watch Vote Reveal
            </button>
          )}
          <div className="flex gap-2">
            {event.canShareDispatch && onShareDispatch && (
              <button
                type="button"
                onClick={() => {
                  dismiss();
                  onShareDispatch();
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-accent-2/70 bg-bg px-3 py-2 text-xs font-semibold text-accent-2 hover:bg-surface-alt"
              >
                <Share2 className="w-3.5 h-3.5" />
                Share to WhatsApp
              </button>
            )}
            <button
              type="button"
              onClick={dismiss}
              className={`rounded-lg py-2 px-4 text-xs font-semibold ${
                event.canWatchReveal && onWatchReveal
                  ? 'border border-border bg-bg text-ink hover:bg-surface-alt'
                  : 'flex-1 bg-accent text-white'
              }`}
            >
              Got it
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
