import React, { useState } from 'react';
import { Clock, KeyRound, Smartphone, UserPlus } from 'lucide-react';
import { useCountdown } from '../hooks/useCountdown';
import { gameService } from '../services/gameService';

interface JoinGameViewProps {
  gameId: string;
  joinCode: string;
  gameTitle?: string;
  hostName?: string;
  joinedNames?: string[];
  joinClosesAt?: number | null;
  isClosed?: boolean;
  isDemoLink?: boolean;
  defaultMode?: 'join' | 'reclaim';
  onJoined: (gameId: string) => void;
}

export const JoinGameView: React.FC<JoinGameViewProps> = ({
  gameId,
  joinCode,
  gameTitle,
  hostName,
  joinedNames = [],
  joinClosesAt,
  isClosed = false,
  isDemoLink = false,
  defaultMode = 'join',
  onJoined,
}) => {
  const [mode, setMode] = useState<'join' | 'reclaim'>(defaultMode);
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const countdown = useCountdown(joinClosesAt ?? Date.now(), !joinClosesAt);
  const deadlinePassed = Boolean(joinClosesAt && Date.now() >= joinClosesAt);
  const closed = isClosed || deadlinePassed;

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || closed) return;
    if (pin.trim() && !/^\d{4}$/.test(pin.trim())) {
      setError('PIN must be 4 digits (or leave blank).');
      return;
    }
    setSubmitting(true);
    setError(null);
    const res = await gameService.joinOpenGame(
      gameId,
      joinCode,
      name.trim(),
      pin.trim() || undefined
    );
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Could not join this game.');
      return;
    }
    onJoined(gameId);
  };

  const handleReclaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !/^\d{4}$/.test(pin.trim())) {
      setError('Select or enter your name and your 4-digit PIN.');
      return;
    }
    setSubmitting(true);
    setError(null);
    const res = await gameService.reclaimSeatByPin(gameId, name.trim(), pin.trim());
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Could not switch seat to this browser.');
      return;
    }
    onJoined(gameId);
  };

  return (
    <div className="min-h-[75vh] flex items-center justify-center px-2 py-6">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-5 space-y-4">
        <div className="flex items-center gap-3">
          <img
            src="./icons/alibi-192.png"
            alt="Alibi"
            className="w-12 h-12 rounded-xl border border-border object-cover shrink-0"
          />
          <div>
            <h1 className="font-display text-2xl font-bold leading-none">Alibi</h1>
            <div className="text-xs font-mono text-accent-2 mt-1">
              {gameTitle || 'You’ve been invited to play'}
            </div>
            {hostName && (
              <div className="text-[11px] font-mono text-ink-muted">Hosted by {hostName}</div>
            )}
          </div>
        </div>

        {isDemoLink && (
          <div className="rounded-xl border border-danger/60 bg-danger/10 p-3 text-xs text-danger space-y-1">
            <div className="font-bold">Local Demo Link</div>
            <p className="text-ink-muted">
              This link points to a local staging preview that only exists on the host’s device. Ask the host to tap <strong>Create Live Game &amp; Get Link</strong> and share the new link.
            </p>
          </div>
        )}

        {!isDemoLink && (
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-bg p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setMode('join');
                setError(null);
              }}
              className={`rounded-md py-1.5 px-2 transition ${
                mode === 'join'
                  ? 'bg-accent text-white'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              New Player
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('reclaim');
                setError(null);
              }}
              className={`rounded-md py-1.5 px-2 transition ${
                mode === 'reclaim'
                  ? 'bg-accent-2 text-bg'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Already Joined?
            </button>
          </div>
        )}

        {joinedNames.length > 0 && (
          <div className="rounded-lg border border-border bg-bg p-3 space-y-1.5">
            <div className="text-[11px] font-mono uppercase text-ink-muted">
              Already Joined ({joinedNames.length})
              {mode === 'reclaim' && ' — tap your name'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {joinedNames.map((n, i) => (
                <button
                  key={`${n}_${i}`}
                  type="button"
                  onClick={() => {
                    if (mode === 'reclaim') setName(n);
                  }}
                  className={`rounded-full border px-2.5 py-0.5 text-xs ${
                    mode === 'reclaim' && name.toLowerCase() === n.toLowerCase()
                      ? 'border-accent-2 bg-surface-alt text-accent-2 font-semibold'
                      : 'border-border bg-surface text-ink'
                  } ${mode === 'reclaim' ? 'cursor-pointer hover:border-accent-2' : 'cursor-default'}`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        )}

        {joinClosesAt && !closed && mode === 'join' && (
          <div className="rounded-lg border border-border bg-bg px-3 py-2 flex items-center justify-between text-xs font-mono">
            <span className="text-ink-muted flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-accent-2" />
              Signups close in
            </span>
            <span className="font-bold text-accent-2">{countdown}</span>
          </div>
        )}

        {!isDemoLink && mode === 'reclaim' ? (
          <form onSubmit={handleReclaim} className="space-y-3">
            <p className="text-xs text-ink-muted">
              Opened the game in a different browser (e.g. Chrome/Safari or the installed app)? Enter your name and 4-digit PIN to move your existing seat here.
            </p>
            <div className="space-y-1">
              <label className="text-xs font-mono uppercase text-ink-muted block">
                Your Name
              </label>
              <input
                type="text"
                maxLength={24}
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Tap your name above or type it"
                className="w-full rounded-lg border border-border bg-bg px-3 py-2.5 text-sm text-ink"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-mono uppercase text-ink-muted block">
                4-Digit PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                required
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                className="w-full rounded-lg border border-border bg-bg px-3 py-2.5 text-sm font-mono tracking-widest text-ink"
              />
            </div>

            {error && <div className="text-xs text-danger font-medium">{error}</div>}

            <button
              type="submit"
              disabled={submitting || !name.trim() || pin.length !== 4}
              className="w-full rounded-lg bg-accent-2 text-bg font-semibold py-2.5 px-4 text-sm flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Smartphone className="w-4 h-4" />
              {submitting ? 'Switching Browser...' : 'Reconnect My Seat Here'}
            </button>
          </form>
        ) : closed ? (
          <div className="rounded-xl border border-danger/60 bg-danger/10 p-4 text-center space-y-1.5">
            <div className="text-sm font-bold text-danger">Signups Closed</div>
            <p className="text-xs text-ink-muted">
              The join deadline for this game has passed or the game has already started. If you already joined in another browser, tap <strong>Already Joined?</strong> above.
            </p>
          </div>
        ) : !isDemoLink ? (
          <form onSubmit={handleJoin} className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-mono uppercase text-ink-muted block">
                Enter your name
              </label>
              <input
                type="text"
                maxLength={24}
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Alex"
                className="w-full rounded-lg border border-border bg-bg px-3 py-2.5 text-sm text-ink"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-mono uppercase text-ink-muted flex items-center gap-1">
                <KeyRound className="w-3 h-3 text-accent-2" />
                4-Digit PIN (recommended)
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="e.g. 1234 — lets you switch browsers"
                className="w-full rounded-lg border border-border bg-bg px-3 py-2.5 text-sm font-mono tracking-widest text-ink"
              />
              <p className="text-[11px] text-ink-muted">
                Lets you switch from WhatsApp&apos;s browser to Chrome/Safari or the installed app anytime without creating a duplicate.
              </p>
            </div>

            {error && <div className="text-xs text-danger font-medium">{error}</div>}

            <button
              type="submit"
              disabled={submitting || !name.trim()}
              className="w-full rounded-lg bg-accent text-white font-semibold py-2.5 px-4 text-sm flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <UserPlus className="w-4 h-4" />
              {submitting ? 'Joining...' : 'Join Game'}
            </button>
          </form>
        ) : null}
      </div>
    </div>
  );
};
