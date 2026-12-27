import React, { useEffect, useState } from 'react';
import { Check, NotebookPen } from 'lucide-react';
import { THEMES } from '../config/themes';
import { generatePresetAvatar } from '../services/avatarFilter';
import {
  loadSuspectNotes,
  saveSuspectNotes,
  subscribeSuspectNotes,
  type SuspectNoteEntry,
} from '../services/suspectNotes';
import { GameBundle } from '../types/game';
import { factionLabel, outLabel } from '../services/wording';

interface RosterTabProps {
  bundle: GameBundle;
}

export const RosterTab: React.FC<RosterTabProps> = ({ bundle }) => {
  const { config, public: pub } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const [notes, setNotes] = useState<Record<string, SuspectNoteEntry>>(() =>
    loadSuspectNotes(pub.gameId)
  );
  const [editingUid, setEditingUid] = useState<string | null>(null);

  useEffect(() => {
    setNotes(loadSuspectNotes(pub.gameId));
    return subscribeSuspectNotes(pub.gameId, () => setNotes(loadSuspectNotes(pub.gameId)));
  }, [pub.gameId]);

  const saveNote = (uid: string, next: SuspectNoteEntry) => {
    const updated = { ...notes, [uid]: next };
    setNotes(updated);
    saveSuspectNotes(pub.gameId, updated);
  };

  const allPlayers = Object.values(pub.players);
  const livingPlayers = allPlayers.filter(
    (p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED'
  );
  const outPlayers = allPlayers.filter(
    (p) => p.status === 'ELIMINATED' || p.status === 'AFK_REMOVED'
  );

  const renderPlayerCard = (p: (typeof allPlayers)[number]) => {
    const note = notes[p.uid] ?? { tag: null, note: '' };
    const isEditing = editingUid === p.uid;
    const stamp =
      p.status === 'ELIMINATED'
        ? outLabel(pub, p.uid, p.eliminatedBy)
        : p.status === 'COMPROMISED'
        ? copy.compromisedStamp
        : p.status === 'AFK_REMOVED'
        ? 'AFK'
        : p.warnedDay
        ? 'WARNED'
        : null;

    return (
      <div
        key={p.uid}
        className="rounded-xl border border-border bg-surface p-2.5 space-y-2"
      >
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={p.avatarUrl || generatePresetAvatar(p.displayName, config.theme)}
              alt={p.displayName}
              onError={(e) => {
                const fallback = generatePresetAvatar(p.displayName, config.theme);
                if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback;
              }}
              className={`w-10 h-10 rounded-lg object-cover border border-border shrink-0 ${
                p.status === 'ELIMINATED' || p.status === 'AFK_REMOVED' ? 'grayscale opacity-60' : ''
              }`}
            />
            <div className="min-w-0">
              <div className="font-semibold text-sm flex items-center gap-1.5 flex-wrap">
                <span className="truncate">{p.displayName}</span>
                {/* Night check-ins stay private: no per-player ticks at night */}
                {p.hasSubmittedPhase && pub.phase !== 'NIGHT' && (
                  <span
                    title="Locked move for current phase"
                    className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-success/20 text-success shrink-0"
                  >
                    <Check className="w-3 h-3" />
                  </span>
                )}
                {p.silenced && pub.phase !== 'FINALE' && pub.phase !== 'DEBRIEF' && (
                  <span className="rounded-full border border-danger bg-danger/10 px-1.5 py-px text-[10px] font-mono text-danger">
                    Silenced
                  </span>
                )}
                {p.standInFor && (
                  <span className="rounded-full border border-border bg-bg px-1.5 py-px text-[10px] font-mono text-ink-muted">
                    Sub: {p.standInFor}
                  </span>
                )}
                {p.busyToday && (
                  <span className="rounded-full border border-border bg-bg px-1.5 py-px text-[10px] font-mono text-ink-muted">
                    Away
                  </span>
                )}
              </div>
              <div className="text-[11px] font-mono text-ink-muted flex items-center gap-2">
                {note.tag && (
                  <span
                    className={
                      note.tag === 'TRUST'
                        ? 'text-success'
                        : note.tag === 'SUSPECT'
                        ? 'text-danger'
                        : 'text-accent-2'
                    }
                  >
                    [{note.tag === 'TRUST' ? '✓ TRUST' : note.tag === 'SUSPECT' ? '! SUSPECT' : '~ SHIFTY'}]
                  </span>
                )}
                {p.revealedFaction && <span>• {factionLabel(p.revealedFaction, copy)}</span>}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {stamp && <span className="ink-stamp text-danger text-[10px]">{stamp}</span>}
            <button
              type="button"
              onClick={() => setEditingUid(isEditing ? null : p.uid)}
              className="p-2 rounded-lg border border-border bg-bg text-ink-muted hover:text-ink"
              aria-label={`Edit suspect note for ${p.displayName}`}
            >
              <NotebookPen className="w-4 h-4" />
            </button>
          </div>
        </div>

        {note.note && !isEditing && (
          <p className="text-xs text-ink-muted italic pl-12">“{note.note}”</p>
        )}

        {isEditing && (
          <div className="border-t border-border pt-2 space-y-2">
            <div className="flex gap-1.5">
              {(['TRUST', 'SHIFTY', 'SUSPECT'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => saveNote(p.uid, { ...note, tag: note.tag === t ? null : t })}
                  className={`flex-1 py-1 rounded text-[11px] font-mono border ${
                    note.tag === t
                      ? 'border-accent-2 bg-surface-alt font-bold text-accent-2'
                      : 'border-border bg-bg text-ink-muted'
                  }`}
                >
                  {t === 'TRUST' ? '✓ TRUST' : t === 'SUSPECT' ? '! SUSPECT' : '~ SHIFTY'}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={note.note}
              onChange={(e) => saveNote(p.uid, { ...note, note: e.target.value })}
              placeholder="1-line private note..."
              className="w-full rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs text-ink"
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3 pb-24">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold leading-tight">
            Roster <span className="font-mono text-xs text-accent-2 font-normal">{livingPlayers.length} alive</span>
          </h2>
          <p className="text-[11px] text-ink-muted">Tap the note icon to tag suspects privately</p>
        </div>
        <span className="text-[10px] font-mono text-ink-muted shrink-0">Private notes</span>
      </div>

      <div className="grid grid-cols-1 gap-2">
        {livingPlayers.map(renderPlayerCard)}
      </div>

      {outPlayers.length > 0 && (
        <details className="rounded-xl border border-border bg-surface/60 p-2.5">
          <summary className="cursor-pointer font-mono text-[11px] uppercase text-ink-muted px-1 py-0.5">
            Eliminated &amp; Out ({outPlayers.length})
          </summary>
          <div className="grid grid-cols-1 gap-2 pt-2.5">
            {outPlayers.map(renderPlayerCard)}
          </div>
        </details>
      )}
    </div>
  );
};
