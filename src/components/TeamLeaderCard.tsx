import React, { useState } from 'react';
import { Crown } from 'lucide-react';
import { gameService } from '../services/gameService';
import type { GameBundle } from '../types/game';

const inPlay = (s?: string) => s === 'ACTIVE' || s === 'COMPROMISED';

/** Rules v11: tomorrow's leader picks the first team. Everyone sees who it is and who they pick. */
export const TeamLeaderCard: React.FC<{ bundle: GameBundle }> = ({ bundle }) => {
  const { public: pub, myUid } = bundle;
  const lead = pub.teamLeader;
  const picked = lead?.pick ?? null;
  const [draft, setDraft] = useState<string[]>(picked ?? []);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if ((pub.phase !== 'EVENING' && pub.phase !== 'NIGHT') || !lead || lead.forDay !== pub.day + 1) return null;
  const name = (u: string) => (u === myUid ? 'You' : pub.players[u]?.displayName ?? 'Someone');
  const heading = (
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-1.5 text-xs font-mono uppercase font-bold text-accent-2 min-w-0">
        <Crown className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">{lead.uid ? `Tomorrow’s leader: ${name(lead.uid)}` : 'Tomorrow’s mission'}</span>
      </div>
      {lead.uid && (
        <span className="rounded-full border border-border bg-bg px-2 py-0.5 text-[10px] font-mono text-ink-muted shrink-0">
          Team pick
        </span>
      )}
    </div>
  );
  if (!lead.uid) {
    return (
      <div className="rounded-xl border border-border bg-surface p-3.5 space-y-1">
        {heading}
        <p className="text-xs text-ink-muted">Everyone plays together tomorrow, so there is no team to pick.</p>
      </div>
    );
  }
  const mine = lead.uid === myUid && inPlay(pub.players[myUid]?.status);
  const choosing = mine && (!picked || editing);
  const living = Object.values(pub.players).filter((p) => inPlay(p.status));
  const manyTeams = living.length - lead.size >= 3 && !bundle.config.singleSquadWatchtower;
  const chosen = draft.filter((u) => living.some((p) => p.uid === u));
  const toggle = (uid: string) =>
    setDraft(chosen.includes(uid) ? chosen.filter((u) => u !== uid) : chosen.length < lead.size ? [...chosen, uid] : chosen);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await gameService.pickTeam(pub.gameId, chosen);
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2.5">
      {heading}
      {picked && !choosing && (
        <p className="text-sm font-semibold text-ink">
          {mine ? 'You picked ' : 'Picked '}
          {picked.map(name).join(', ')}
        </p>
      )}
      <p className="text-xs text-ink-muted">
        {choosing
          ? `Choose ${lead.size} players for tomorrow’s ${manyTeams ? 'first team' : 'mission'}. You can include yourself. Everyone sees your picks, so be ready to say why.`
          : picked
            ? mine
              ? 'You can change your picks until morning.'
              : 'They can change this until morning. Ask them why they chose these players.'
            : `They choose ${lead.size} players for tomorrow’s ${manyTeams ? 'first team' : 'mission'}, and everyone sees who. If they don’t choose, ${bundle.config.scaling?.nameWheel ? 'the wheel does' : 'it’s random'}.`}
      </p>
      {choosing && (
        <>
          <div className="grid grid-cols-2 gap-2">
            {living.map((p) => {
              const on = chosen.includes(p.uid);
              return (
                <button
                  key={p.uid}
                  type="button"
                  aria-pressed={on}
                  disabled={!on && chosen.length >= lead.size}
                  onClick={() => toggle(p.uid)}
                  className={`rounded-lg border p-2 text-left text-xs disabled:opacity-40 ${
                    on ? 'border-accent-2 bg-surface-alt font-bold text-ink' : 'border-border bg-bg text-ink-muted'
                  }`}
                >
                  {name(p.uid)}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            disabled={busy || chosen.length !== lead.size}
            onClick={() => void save()}
            className="w-full rounded-lg bg-accent text-white font-semibold py-2 text-xs disabled:opacity-50"
          >
            {chosen.length === lead.size ? 'Announce this team' : `Pick ${lead.size - chosen.length} more`}
          </button>
        </>
      )}
      {mine && picked && !editing && (
        <button
          type="button"
          onClick={() => {
            setDraft(picked);
            setEditing(true);
          }}
          className="w-full rounded-lg border border-border bg-bg py-2 text-xs font-semibold text-ink"
        >
          Change the team
        </button>
      )}
      {error && <p className="text-[11px] text-danger">{error}</p>}
    </div>
  );
};
