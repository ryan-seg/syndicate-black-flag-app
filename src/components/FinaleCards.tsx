import React, { useState } from 'react';
import { CalendarClock, MessageSquareQuote } from 'lucide-react';
import { THEMES } from '../config/themes';
import { PLEA_LEAD_MS, finaleTimeOpen, isOneVoteFinale } from '../../server/src/game/finalVote.ts';
import { VOTE_REASON_MAX, cleanVoteReason } from '../../server/src/game/voteReasons.ts';
import { side } from '../services/clues.ts';
import { gameService } from '../services/gameService';
import type { GameBundle } from '../types/game';

const inPlay = (s?: string) => s === 'ACTIVE' || s === 'COMPROMISED';
/** In each phone's own time zone, with the day because the finale can be days away */
const when = (ms: number) =>
  new Date(ms).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });
/** The value a datetime-local box needs, in this phone's time zone */
const boxValue = (ms: number) => new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

/** When the finale closes, and everyone's one-line plea. */
export const FinaleCard: React.FC<{ bundle: GameBundle }> = ({ bundle }) => {
  const { config, public: pub, secret, myUid } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const saved = secret?.finalPlea ?? '';
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!isOneVoteFinale(config)) return null;

  if (pub.phase !== 'FINALE') {
    if (!pub.finaleAt || !finaleTimeOpen(config, pub)) return null;
    return (
      <div className="rounded-xl border border-accent-2/50 bg-surface p-3.5 text-xs text-ink">
        <CalendarClock className="inline w-3.5 h-3.5 mr-1 -mt-0.5 text-accent-2" />
        <strong>If the game reaches the finale, be there live: {when(pub.finaleAt)}.</strong> Voting closes and the
        reveal starts then.
      </div>
    );
  }

  const left = Math.max(1, Number(pub.dossierTargetCount || 1));
  const text = draft ?? saved;
  const out = Boolean(pub.finalPleasOutAt);
  const pleas = Object.entries(pub.finalPleas ?? {}).filter(([uid]) => pub.players[uid]);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await gameService.submitFinalPlea(pub.gameId, text);
      setDraft(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Your plea wasn’t saved. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
      <div className="space-y-1">
        <h2 className="font-display text-lg font-bold">
          {left === 1 ? `1 ${copy.hiddenRank} is left` : `${left} ${side(copy)} are left`}
        </h2>
        <p className="text-xs text-ink-muted">
          {pub.paused ? 'The clock is paused. When voting closes' : `Voting closes ${when(pub.phaseEndsAt)}, then`}{pub.paused ? ', ' : ' '}
          the sides are revealed one at a time.
          {pub.finaleAt && !pub.finaleRunoff && !pub.paused ? ' The host picked this time so you can all be there live.' : ''}
        </p>
      </div>
      {out ? (
        <div className="space-y-2">
          <div className="text-xs font-mono uppercase font-bold text-accent-2 flex items-center gap-1.5">
            <MessageSquareQuote className="w-3.5 h-3.5" /> Final pleas
          </div>
          {pleas.length === 0 && <p className="text-xs text-ink-muted">Nobody wrote a plea.</p>}
          <ul className="space-y-1.5 text-xs">
            {pleas.map(([uid, line]) => (
              <li key={uid} className="rounded-lg border border-border bg-bg px-2.5 py-2 break-words">
                <span className="font-semibold text-ink">{uid === myUid ? 'You' : pub.players[uid].displayName}</span>
                <span className="block text-ink-muted">“{line}”</span>
              </li>
            ))}
          </ul>
        </div>
      ) : inPlay(pub.players[myUid]?.status) ? (
        <div className="space-y-2">
          <label className="block space-y-1">
            <span className="flex items-center justify-between text-xs">
              <span className="font-semibold text-ink">Your final plea (optional)</span>
              <span className="font-mono text-[11px] text-ink-muted">
                {[...text].length}/{VOTE_REASON_MAX}
              </span>
            </span>
            <input
              type="text"
              value={text}
              onChange={(e) => setDraft([...e.target.value].slice(0, VOTE_REASON_MAX).join(''))}
              placeholder="Why should they trust you?"
              className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
            />
          </label>
          <button
            type="button"
            disabled={busy || cleanVoteReason(text) === saved}
            onClick={() => void save()}
            className="w-full rounded-lg bg-accent text-white font-semibold py-2 text-xs disabled:opacity-40"
          >
            {saved && cleanVoteReason(text) === saved ? 'Plea saved' : 'Save my plea'}
          </button>
          <p className="text-[11px] text-ink-muted">
            Everyone&apos;s pleas appear together{' '}
            {pub.paused ? 'an hour before voting closes' : `at about ${when(Math.max(Date.now(), pub.phaseEndsAt - PLEA_LEAD_MS))}`}.
          </p>
          {error && <p className="text-[11px] text-danger">{error}</p>}
        </div>
      ) : (
        <p className="text-xs text-ink-muted">The final pleas appear here an hour before voting closes.</p>
      )}
    </div>
  );
};

/** Host: pick when the finale closes, so the group can be on a call together. */
export const FinaleTimeForm: React.FC<{ bundle: GameBundle }> = ({ bundle }) => {
  const { config, public: pub } = bundle;
  const [value, setValue] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  if (!finaleTimeOpen(config, pub)) return null;
  const shown = value ?? (pub.finaleAt ? boxValue(pub.finaleAt) : '');
  const save = async (at: number | null) => {
    setBusy(true);
    setNote(null);
    try {
      await gameService.setFinaleTime(pub.gameId, at);
      setValue(null);
      setNote({ ok: true, text: at ? `Finale set for ${when(at)}.` : 'Back to the usual evening time.' });
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : 'The time wasn’t saved. Try again.' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="pt-2 border-t border-border space-y-2">
      <div className="text-[10px] font-mono uppercase text-ink-muted flex items-center gap-1">
        <CalendarClock className="w-3 h-3" />
        Live finale
      </div>
      <p className="text-[11px] text-ink-muted">
        Pick when the finale vote closes, so you can all be on a call for the reveal. Without a time, it closes at the
        usual evening time.
      </p>
      <input
        type="datetime-local"
        aria-label="When the finale closes"
        value={shown}
        onChange={(e) => setValue(e.target.value)}
        className="w-full rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs text-ink"
      />
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy || !value}
          onClick={() => value && void save(new Date(value).getTime())}
          className="flex-1 rounded-lg bg-accent text-white font-semibold py-2 text-xs disabled:opacity-40"
        >
          Set time
        </button>
        {pub.finaleAt && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void save(null)}
            className="flex-1 rounded-lg border border-border bg-bg text-ink font-semibold py-2 text-xs disabled:opacity-40"
          >
            Use the usual time
          </button>
        )}
      </div>
      {note && <p className={`text-[11px] ${note.ok ? 'text-success' : 'text-danger'}`}>{note.text}</p>}
    </div>
  );
};
