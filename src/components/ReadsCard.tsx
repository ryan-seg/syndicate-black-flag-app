import React, { useState } from 'react';
import { Megaphone } from 'lucide-react';
import { gameService } from '../services/gameService';
import type { GameBundle } from '../types/game';

/**
 * Rules v10: everyone names who they trust and who they suspect during the day. The picks stay
 * private until the vote opens, then all appear at once, and stay up beside how each person voted.
 */
export const ReadsCard: React.FC<{ bundle: GameBundle }> = ({ bundle }) => {
  const { public: pub, secret, myUid } = bundle;
  const saved = secret?.reads?.[`day_${pub.day}`];
  const [trust, setTrust] = useState(saved?.trust ?? '');
  const [suspect, setSuspect] = useState(saved?.suspect ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inPlay = (s?: string) => s === 'ACTIVE' || s === 'COMPROMISED';
  const name = (u: string) => (u === myUid ? 'You' : pub.players[u]?.displayName ?? 'Someone');
  const open = pub.phase === 'MORNING' || pub.phase === 'MIDDAY';
  const heading = (
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-1.5 text-xs font-mono uppercase font-bold text-accent-2">
        <Megaphone className="w-3.5 h-3.5" />
        {open ? 'Who do you trust?' : 'What everyone said today'}
      </div>
      {open && (
        <span className="rounded-full border border-border bg-bg px-2 py-0.5 text-[10px] font-mono text-ink-muted shrink-0">
          Optional
        </span>
      )}
    </div>
  );

  if (!open) {
    const day = pub.history.days[String(pub.day)];
    const reads = day?.reads;
    if (!reads) return null;
    const votes = Object.fromEntries((day.voteRevealOrder ?? []).map((v) => [v.voterUid, v.targetUid]));
    const reasons = Object.fromEntries((day.voteRevealOrder ?? []).map((v) => [v.voterUid, v.reason]));
    const quiet = Object.values(pub.players).filter((p) => inPlay(p.status) && !reads[p.uid]);
    return (
      <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2">
        {heading}
        <ul className="space-y-1.5 text-xs">
          {Object.entries(reads).map(([uid, r]) => {
            const voted = votes[uid];
            return (
              <li key={uid} className="rounded-lg border border-border bg-bg px-2.5 py-2">
                <span className="font-semibold text-ink">{name(uid)}</span>
                <span className="text-ink-muted">{uid === myUid ? ' trust ' : ' trusts '}</span>
                <span className="text-success">{name(r.trust)}</span>
                <span className="text-ink-muted">{uid === myUid ? ', suspect ' : ', suspects '}</span>
                <span className="text-danger">{name(r.suspect)}</span>
                {voted && voted !== r.suspect && (
                  <span className="block text-[11px] text-accent-2">
                    {voted === r.trust ? 'Then voted for the player they said they trust.' : `Then voted for ${name(voted)}.`}
                  </span>
                )}
                {reasons[uid] && (
                  <span className="block text-[11px] text-ink-muted break-words">Vote reason: “{reasons[uid]}”</span>
                )}
              </li>
            );
          })}
        </ul>
        {quiet.length > 0 && (
          <p className="text-[11px] text-ink-muted">Didn&apos;t say: {quiet.map((p) => name(p.uid)).join(', ')}.</p>
        )}
      </div>
    );
  }

  const others = Object.values(pub.players).filter((p) => p.uid !== myUid && inPlay(p.status));
  if (!inPlay(pub.players[myUid]?.status) || others.length < 2) return null;
  const same = trust === (saved?.trust ?? '') && suspect === (saved?.suspect ?? '');
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await gameService.submitReads(pub.gameId, { trust, suspect });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that');
    } finally {
      setBusy(false);
    }
  };
  const picker = (label: string, value: string, set: (v: string) => void, other: string) => (
    <label className="block space-y-1">
      <span className="text-[11px] font-semibold">{label}</span>
      <select
        value={value}
        onChange={(e) => set(e.target.value)}
        className="w-full rounded-lg border border-border bg-bg px-2.5 py-2 text-xs"
      >
        <option value="">Pick a player...</option>
        {others
          .filter((p) => p.uid !== other)
          .map((p) => (
            <option key={p.uid} value={p.uid}>
              {p.displayName}
            </option>
          ))}
      </select>
    </label>
  );

  return (
    <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2.5">
      {heading}
      <p className="text-[11px] text-ink-muted leading-snug">
        Private until voting opens — then shown together to spark chat. You can bluff.
      </p>
      <div className="grid grid-cols-2 gap-2">
        {picker('I trust', trust, setTrust, suspect)}
        {picker('I suspect', suspect, setSuspect, trust)}
      </div>
      <button
        type="button"
        disabled={busy || !trust || !suspect || same}
        onClick={save}
        className="w-full rounded-lg bg-accent text-white font-semibold py-2 text-xs disabled:opacity-50"
      >
        {saved ? (same ? 'Saved. Change it any time before the vote' : 'Change my picks') : 'Lock in my picks'}
      </button>
      {error && <p className="text-[11px] text-danger">{error}</p>}
    </div>
  );
};
