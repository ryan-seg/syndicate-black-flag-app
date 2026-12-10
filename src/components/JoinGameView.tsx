import React, { useState } from 'react';
import { Clock, UserPlus } from 'lucide-react';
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
  onJoined,
}) => {
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const countdown = useCountdown(joinClosesAt ?? Date.now(), !joinClosesAt);
  const deadlinePassed = Boolean(joinClosesAt && Date.now() >= joinClosesAt);
  const closed = isClosed || deadlinePassed;

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || closed) return;
    setSubmitting(true);
    setError(null);
    const res = await gameService.joinOpenGame(gameId, joinCode, name.trim());
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Could not join this game.');
      return;
    }
    onJoined(gameId);
  };

  return (
    <div className="min-h-[75vh] flex items-center justify-center px-2">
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

        {joinedNames.length > 0 && (
          <div className="rounded-lg border border-border bg-bg p-3 space-y-1.5">
            <div className="text-[11px] font-mono uppercase text-ink-muted">
              Already Joined ({joinedNames.length})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {joinedNames.map((n, i) => (
                <span
                  key={`${n}_${i}`}
                  className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-xs text-ink"
                >
                  {n}
                </span>
              ))}
            </div>
          </div>
        )}

        {joinClosesAt && !closed && (
          <div className="rounded-lg border border-border bg-bg px-3 py-2 flex items-center justify-between text-xs font-mono">
            <span className="text-ink-muted flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-accent-2" />
              Signups close in
            </span>
            <span className="font-bold text-accent-2">{countdown}</span>
          </div>
        )}

        {closed ? (
          <div className="rounded-xl border border-danger/60 bg-danger/10 p-4 text-center space-y-1.5">
            <div className="text-sm font-bold text-danger">Signups Closed</div>
            <p className="text-xs text-ink-muted">
              The join deadline for this game has passed or the game has already started.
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

            {error && <div className="text-xs text-danger font-medium">{error}</div>}

            <button
              type="submit"
              disabled={submitting || !name.trim()}
              className="w-full rounded-lg bg-accent text-white font-semibold py-2.5 px-4 text-sm flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <UserPlus className="w-4 h-4" />
              {submitting ? 'Joining...' : 'Join Game'}
            </button>
            <p className="text-[11px] text-ink-muted text-center">
              Your seat will lock to this device. Once the timer closes, roles and rules scale automatically to everyone who joined.
            </p>
          </form>
        ) : null}
      </div>
    </div>
  );
};
