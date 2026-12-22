import React, { useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { gameService } from '../services/gameService';
import type { GameBundle } from '../types/game';
import { PressHoldButton } from './PressHoldButton';

/** Today's Mission Lead: everyone sees who it is; only they get the swap controls. */
export const MissionLeadCard: React.FC<{ bundle: GameBundle }> = ({ bundle }) => {
  const { public: pub, myUid } = bundle;
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [error, setError] = useState<string | null>(null);
  const lead = pub.missionLead;
  if (!lead || lead.day !== pub.day || pub.phase !== 'MIDDAY') return null;
  const name = (u: string) => pub.players[u]?.displayName ?? 'Someone';
  const squadOf = (u: string) => pub.currentSquads.find((s) => s.memberUids.includes(u));
  const mine = lead.uid === myUid;
  const alive = ['ACTIVE', 'COMPROMISED'].includes(String(pub.players[lead.uid]?.status));
  const select = 'w-full rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs';

  const swap = async () => {
    setError(null);
    try {
      await gameService.missionLeadSwap(pub.gameId, first, second);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not swap them');
    }
  };

  return (
    <div className="rounded-xl border border-border bg-surface p-3 space-y-2">
      <div className="flex items-center gap-1.5 text-xs font-mono uppercase font-bold text-accent-2">
        <ArrowLeftRight className="w-3.5 h-3.5" />
        Mission Lead: {mine ? 'You' : name(lead.uid)}
      </div>
      {lead.swapped ? (
        <p className="text-xs text-ink">
          {mine ? 'You' : name(lead.uid)} swapped {name(lead.swapped[0])} and {name(lead.swapped[1])}. Both squads
          answer again.
        </p>
      ) : !mine || !alive ? (
        <p className="text-xs text-ink-muted">
          They can swap two players between squads once today, while there is still time to answer again.
        </p>
      ) : (
        <>
          <p className="text-xs text-ink-muted">
            You can swap two players between squads, once. Both squads get a fresh mission setup and must answer again,
            so do it early. Everyone sees who you moved.
          </p>
          <select
            aria-label="First player to swap"
            value={first}
            onChange={(e) => {
              setFirst(e.target.value);
              setSecond('');
            }}
            className={select}
          >
            <option value="">Move...</option>
            {pub.currentSquads.map((sq) => (
              <optgroup key={sq.squadId} label={sq.name}>
                {sq.memberUids.map((u) => (
                  <option key={u} value={u}>
                    {name(u)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {first && (
            <select
              aria-label="Second player to swap"
              value={second}
              onChange={(e) => setSecond(e.target.value)}
              className={select}
            >
              <option value="">Swap with...</option>
              {pub.currentSquads
                .filter((sq) => sq.squadId !== squadOf(first)?.squadId)
                .map((sq) => (
                  <optgroup key={sq.squadId} label={sq.name}>
                    {sq.memberUids.map((u) => (
                      <option key={u} value={u}>
                        {name(u)}
                      </option>
                    ))}
                  </optgroup>
                ))}
            </select>
          )}
          <PressHoldButton label="Hold to swap them" disabled={!first || !second} onConfirm={swap} className="w-full" />
          {error && <p className="text-xs text-danger">{error}</p>}
        </>
      )}
    </div>
  );
};
