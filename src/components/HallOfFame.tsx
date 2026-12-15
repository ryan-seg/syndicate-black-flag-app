import React, { useEffect, useState } from 'react';
import { Medal, Trophy } from 'lucide-react';
import { THEMES } from '../config/themes';
import { gameService, type HallEntry } from '../services/gameService';
import type { GameBundle } from '../types/game';

const RANK_COLOUR = ['text-accent-2', 'text-ink', 'text-ink-muted'];

/**
 * The boards for one team size: teams ranked by their total Gold, and the best individual
 * scores. Only groups of the same size are compared, so it stays fair.
 */
export const HallOfFameBoard: React.FC<{
  initialSize: number;
  highlightGameId?: string;
  currency?: string;
}> = ({ initialSize, highlightGameId, currency = 'Gold' }) => {
  const [size, setSize] = useState(Math.min(30, Math.max(4, initialSize || 5)));
  const [entries, setEntries] = useState<HallEntry[] | null>(null);
  useEffect(() => {
    setEntries(null);
    return gameService.subscribeHallOfFame(size, setEntries);
  }, [size]);

  const individuals = (entries ?? [])
    .flatMap((e) => (e.scores ?? []).map((sc) => ({ ...sc, team: e.teamName, gameId: e.gameId })))
    .sort((x, y) => y.gold - x.gold)
    .slice(0, 10);

  return (
    <div className="space-y-3">
      <label className="flex items-center justify-between gap-2 text-xs text-ink-muted">
        Team size
        <select
          value={size}
          onChange={(e) => setSize(Number(e.target.value))}
          className="rounded-lg border border-border bg-bg px-2 py-1 text-sm text-ink"
        >
          {Array.from({ length: 27 }, (_, i) => i + 4).map((n) => (
            <option key={n} value={n}>
              {n} players
            </option>
          ))}
        </select>
      </label>
      {entries === null ? (
        <p className="text-xs text-ink-muted">Loading…</p>
      ) : entries.length === 0 ? (
        <p className="text-xs text-ink-muted">No {size}-player scores yet. Be the first!</p>
      ) : (
        <>
          <div className="text-[11px] font-mono uppercase text-accent-2">Teams</div>
          <ol className="space-y-1.5">
            {entries.slice(0, 10).map((e, i) => (
              <li
                key={e.gameId}
                className={`rounded-lg border p-2.5 text-xs ${
                  e.gameId === highlightGameId ? 'border-accent-2 bg-surface-alt' : 'border-border bg-bg'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm flex items-center gap-1.5 min-w-0">
                    <span className={`font-mono ${RANK_COLOUR[i] ?? 'text-ink-muted'}`}>#{i + 1}</span>
                    <span className="truncate">{e.teamName}</span>
                  </span>
                  <span className="font-mono text-accent-2 shrink-0">
                    {e.totalGold} {currency}
                  </span>
                </div>
                <div className="text-ink-muted mt-0.5">
                  {e.players.join(', ')} · {e.days} {e.days === 1 ? 'day' : 'days'}
                </div>
              </li>
            ))}
          </ol>
          <div className="text-[11px] font-mono uppercase text-accent-2 pt-1">Individuals</div>
          <ol className="space-y-1">
            {individuals.map((p, i) => (
              <li
                key={`${p.gameId}-${p.name}-${i}`}
                className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                  p.gameId === highlightGameId ? 'border-accent-2 bg-surface-alt' : 'border-border bg-bg'
                }`}
              >
                <span className="min-w-0 truncate">
                  <span className={`font-mono mr-1.5 ${RANK_COLOUR[i] ?? 'text-ink-muted'}`}>#{i + 1}</span>
                  <strong>{p.name}</strong> <span className="text-ink-muted">({p.team})</span>
                </span>
                <span className="font-mono text-accent-2 shrink-0">
                  {p.gold} {currency}
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
};

/** End screen: the host names the team and posts the score; everyone sees the board. */
export const HallOfFameCard: React.FC<{ bundle: GameBundle }> = ({ bundle }) => {
  const { public: pub, config, myUid, isOrganiser } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const isHost = isOrganiser || pub.hostUid === myUid;
  const posted = pub.hallOfFame ?? null;
  const players = Object.values(pub.players);
  const total = players.reduce((s, p) => s + Math.max(0, p.dirtyCash || 0), 0);
  const each = players.length ? Math.round(total / players.length) : 0;
  const [name, setName] = useState(posted?.teamName ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (remove = false) => {
    setBusy(true);
    setError(null);
    try {
      await gameService.postHallOfFame(pub.gameId, remove ? null : name);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not post that');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Trophy className="w-5 h-5 text-accent-2" />
        <h2 className="font-display text-lg font-bold">Hall of Fame</h2>
      </div>
      <p className="text-sm">
        Your group earned <strong className="text-accent-2">{total} {copy.currencyName}</strong>{' '}
        together ({each} each on average). Clean missions earn it, sabotage costs it. You're
        ranked against other {players.length}-player teams, and everyone's own score goes on the
        individual board.
      </p>
      {posted ? (
        <p className="text-xs text-success">
          <Medal className="inline w-3.5 h-3.5 mr-1 -mt-0.5" />
          Posted as <strong>{posted.teamName}</strong>. Can anyone beat it?
        </p>
      ) : (
        !isHost && <p className="text-xs text-ink-muted">Agree a team name in the chat; the host can post your score.</p>
      )}
      {isHost && (
        <div className="space-y-2">
          <label className="block text-xs text-ink-muted">
            Team name (agree it in the chat)
            <input
              value={name}
              maxLength={30}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. The Castle Crew"
              className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            />
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy || name.trim().length < 2}
              onClick={() => send()}
              className="flex-1 rounded-lg bg-accent text-bg font-semibold py-2 text-sm disabled:opacity-50"
            >
              {posted ? 'Update' : 'Post our score'}
            </button>
            {posted && (
              <button
                type="button"
                disabled={busy}
                onClick={() => send(true)}
                className="rounded-lg border border-border px-3 py-2 text-sm"
              >
                Take it down
              </button>
            )}
          </div>
          <p className="text-[11px] text-ink-muted">
            Posting shows your team name, everyone's first names and your Gold to anyone who plays.
          </p>
          {error && <p className="text-xs text-danger">{error}</p>}
        </div>
      )}
      <details open={Boolean(posted)} className="group">
        <summary className="cursor-pointer text-sm font-semibold">Top scores</summary>
        <div className="pt-2">
          <HallOfFameBoard initialSize={players.length} highlightGameId={pub.gameId} currency={copy.currencyName} />
        </div>
      </details>
    </div>
  );
};
