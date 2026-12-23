import React, { useState } from 'react';
import { Telescope } from 'lucide-react';
import { THEMES } from '../config/themes';
import { gameService } from '../services/gameService';
import type { GameBundle } from '../types/game';

const NOBODY = 'NOBODY';

/** Rules v10: players who are out call each day's mission results and vote. Never affects the game. */
export const PredictionCard: React.FC<{ bundle: GameBundle }> = ({ bundle }) => {
  const { config, public: pub, secret, myUid } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const [error, setError] = useState<string | null>(null);
  const today = secret?.predictions?.[`day_${pub.day}`] ?? {};
  const standings = bundle.predictionStandings ?? [];
  const missionsOpen = pub.phase === 'MORNING' || pub.phase === 'MIDDAY';
  const voteOpen = missionsOpen || (pub.phase === 'EVENING' && !pub.eveningRunoffUids);
  const living = Object.values(pub.players).filter((p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED');

  const send = async (call: { missions?: 'CLEAN' | 'DIRTY'; vote?: string }) => {
    setError(null);
    try {
      await gameService.submitPrediction(pub.gameId, call);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your prediction.');
    }
  };
  const mark = (right?: boolean) => (right === undefined ? '' : right ? ' ✓ right' : ' ✗ wrong');

  return (
    <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2.5">
      <div className="flex items-center justify-between text-xs font-mono">
        <span className="text-accent-2 uppercase font-bold flex items-center gap-1.5">
          <Telescope className="w-3.5 h-3.5" />
          Day {pub.day} predictions
        </span>
        <span className="text-ink-muted">{secret?.predictionScore?.points ?? 0} pts</span>
      </div>
      <p className="text-[11px] text-ink-muted">
        Call each result before it comes in. Missions score 1 point, the vote scores 2. The best score wins
        The Oracle award. It never affects the game, so keep your calls out of the group chat.
      </p>

      <div className="space-y-1">
        <div className="text-[11px] font-semibold">Today&apos;s missions{mark(today.missionsRight)}</div>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ['CLEAN', 'All pass'],
              ['DIRTY', 'At least one fails'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              disabled={!missionsOpen}
              aria-pressed={today.missions === id}
              onClick={() => send({ missions: id })}
              className={`rounded-lg border px-2 py-2 text-xs disabled:opacity-60 ${
                today.missions === id ? 'border-accent-2 bg-surface-alt font-bold' : 'border-border bg-bg'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <label className="block space-y-1">
        <span className="text-[11px] font-semibold">
          Voted out this evening{mark(today.voteRight)}
        </span>
        <select
          value={today.vote ?? ''}
          disabled={!voteOpen}
          onChange={(e) => e.target.value && send({ vote: e.target.value })}
          className="w-full rounded-lg border border-border bg-bg px-2.5 py-2 text-xs disabled:opacity-60"
        >
          <option value="">Pick who goes...</option>
          <option value={NOBODY}>Nobody</option>
          {today.vote && today.vote !== NOBODY && !living.some((p) => p.uid === today.vote) && (
            <option value={today.vote}>{pub.players[today.vote]?.displayName ?? 'Player'}</option>
          )}
          {living.map((p) => (
            <option key={p.uid} value={p.uid}>
              {p.displayName}
            </option>
          ))}
        </select>
      </label>
      {!voteOpen && <p className="text-[11px] text-ink-muted">Predictions open again when the next day starts.</p>}
      {error && <p className="text-[11px] text-danger">{error}</p>}

      {standings.length > 0 && (
        <ol className="border-t border-border pt-2 space-y-1 text-[11px]">
          {standings.slice(0, 5).map((s, i) => (
            <li key={s.uid} className={`flex justify-between ${s.uid === myUid ? 'font-bold' : 'text-ink-muted'}`}>
              <span>
                {i + 1}. {s.name}
              </span>
              <span>
                {s.points} pts · {s.right}/{s.calls} right
              </span>
            </li>
          ))}
        </ol>
      )}
      <p className="text-[10px] text-ink-muted">Only players in {copy.eliminatedZone} see these standings.</p>
    </div>
  );
};
