import React, { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { canHaveStandIn } from '../../server/src/game/rulesV11.ts';
import { gameService } from '../services/gameService';
import type { GameBundle } from '../types/game';

/** Host: hand the seat of someone who has missed two votes in a row to a stand-in (rules v11). */
export const StandInForm: React.FC<{ bundle: GameBundle }> = ({ bundle }) => {
  const { public: pub, config } = bundle;
  const missing = Object.values(pub.players).filter((p) => p.uid !== pub.hostUid && canHaveStandIn(config, pub, p.uid));
  const [uid, setUid] = useState('');
  const [name, setName] = useState('');
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (missing.length === 0) return null;
  const target = missing.find((p) => p.uid === uid) ?? missing[0];
  const make = async () => {
    setBusy(true);
    setError(null);
    try {
      setLink(await gameService.createStandInLink(pub.gameId, target.uid, name));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not make the link');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="pt-2 border-t border-border space-y-2">
      <div className="text-[10px] font-mono uppercase text-ink-muted flex items-center gap-1">
        <UserPlus className="w-3 h-3" />
        Bring in a stand-in
      </div>
      <p className="text-[11px] text-ink-muted">
        {target.displayName} has missed {target.afkMisses} votes in a row. Someone new can take over the seat and its
        secret side. One more missed vote removes the player.
      </p>
      {link ? (
        <>
          <p className="break-all rounded-lg border border-border bg-bg p-2 text-[11px] font-mono text-ink">{link}</p>
          <button
            type="button"
            onClick={() => void navigator.clipboard?.writeText(link).then(() => setCopied(true)).catch(() => undefined)}
            className="w-full rounded-lg bg-accent text-white font-semibold py-2 text-xs"
          >
            {copied ? 'Copied' : 'Copy link'}
          </button>
          <p className="text-[11px] text-ink-muted">
            Send it only to {name}. It works once, for 24 hours. Don&apos;t open it yourself: it shows their secret side.
          </p>
        </>
      ) : (
        <>
          {missing.length > 1 && (
            <select
              aria-label="Whose seat"
              value={target.uid}
              onChange={(e) => setUid(e.target.value)}
              className="w-full rounded-lg border border-border bg-bg px-2.5 py-2 text-xs"
            >
              {missing.map((p) => (
                <option key={p.uid} value={p.uid}>
                  {p.displayName}
                </option>
              ))}
            </select>
          )}
          <div className="flex gap-2">
            <input
              aria-label="Stand-in's name"
              value={name}
              maxLength={24}
              placeholder="Stand-in's name"
              onChange={(e) => setName(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-border bg-bg px-2.5 py-2 text-base sm:text-xs text-ink"
            />
            <button
              type="button"
              disabled={busy || !name.trim()}
              onClick={() => void make()}
              className="shrink-0 rounded-lg bg-accent text-white font-semibold px-3 text-xs disabled:opacity-50"
            >
              Make link
            </button>
          </div>
        </>
      )}
      {error && <p className="text-[11px] text-danger">{error}</p>}
    </div>
  );
};
