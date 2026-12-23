import React, { useState } from 'react';
import { Check, NotebookPen } from 'lucide-react';
import { THEMES } from '../config/themes';
import { generatePresetAvatar } from '../services/avatarFilter';
import { GameBundle, LocalSuspectNote } from '../types/game';
import { outLabel } from '../services/wording';

interface RosterTabProps {
  bundle: GameBundle;
}

const NOTES_STORAGE_KEY = 'sbf_suspect_notes_v1';

function loadNotes(): Record<string, LocalSuspectNote> {
  try {
    return JSON.parse(localStorage.getItem(NOTES_STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

export const RosterTab: React.FC<RosterTabProps> = ({ bundle }) => {
  const { config, public: pub } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const [notes, setNotes] = useState<Record<string, LocalSuspectNote>>(loadNotes);
  const [editingUid, setEditingUid] = useState<string | null>(null);

  const saveNote = (uid: string, next: LocalSuspectNote) => {
    const updated = { ...notes, [uid]: next };
    setNotes(updated);
    try {
      localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-3 pb-24">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-bold">Roster & Private Suspect Board</h2>
        <span className="text-[11px] font-mono text-ink-muted">Notes saved locally</span>
      </div>

      <div className="grid grid-cols-1 gap-2.5">
        {Object.values(pub.players).map((p) => {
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
              className="rounded-xl border border-border bg-surface p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img
                    src={p.avatarUrl || generatePresetAvatar(p.displayName, config.theme)}
                    alt={p.displayName}
                    onError={(e) => {
                      const fallback = generatePresetAvatar(p.displayName, config.theme);
                      if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback;
                    }}
                    className={`w-11 h-11 rounded-lg object-cover border border-border ${
                      p.status === 'ELIMINATED' ? 'grayscale opacity-60' : ''
                    }`}
                  />
                  <div>
                    <div className="font-semibold text-sm flex items-center gap-1.5 flex-wrap">
                      <span>{p.displayName}</span>
                      {/* Night check-ins stay private: no per-player ticks at night */}
                      {p.hasSubmittedPhase && pub.phase !== 'NIGHT' && (
                        <span
                          title="Locked move for current phase"
                          className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-success/20 text-success"
                        >
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                      {p.silenced && pub.phase !== 'FINALE' && pub.phase !== 'DEBRIEF' && (
                        <span className="rounded-full border border-danger bg-danger/10 px-2 py-0.5 text-[10px] font-mono text-danger">
                          Silenced today
                        </span>
                      )}
                      {p.standInFor && (
                        <span className="rounded-full border border-border bg-bg px-2 py-0.5 text-[10px] font-mono text-ink-muted">
                          Standing in for {p.standInFor}
                        </span>
                      )}
                      {p.busyToday && (
                        <span className="rounded-full border border-border bg-bg px-2 py-0.5 text-[10px] font-mono text-ink-muted">
                          Away Today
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
                      {p.revealedFaction && <span>• {p.revealedFaction}</span>}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {stamp && <span className="ink-stamp text-danger">{stamp}</span>}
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
                <p className="text-xs text-ink-muted italic pl-14">“{note.note}”</p>
              )}

              {isEditing && (
                <div className="border-t border-border pt-2.5 space-y-2">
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
        })}
      </div>
    </div>
  );
};
