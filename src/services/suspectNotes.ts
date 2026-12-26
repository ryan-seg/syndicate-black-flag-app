// Unified per-game private suspect notes & tags (local to this device).
// Shared between RosterTab and BackroomTab (Ledger) so players maintain one list per game.

export type SuspectTag = 'TRUST' | 'SHIFTY' | 'SUSPECT';

export interface SuspectNoteEntry {
  tag: SuspectTag | null;
  note: string;
}

const NOTE_EVENT = 'alibi-suspect-notes';

function storageKey(gameId: string): string {
  return `alibi_suspect_notes_${gameId}`;
}

function legacyKey(gameId: string): string {
  return `sbf_suspect_notes_${gameId}`;
}

function mapLegacyTag(raw: unknown): SuspectTag | null {
  if (raw === 'TRUST' || raw === 'SHIFTY' || raw === 'SUSPECT') return raw;
  if (raw === 'trusted' || raw === 'cleared') return 'TRUST';
  if (raw === 'suspect') return 'SUSPECT';
  return null;
}

export function loadSuspectNotes(gameId: string): Record<string, SuspectNoteEntry> {
  if (typeof localStorage === 'undefined' || !gameId) return {};
  try {
    const raw = localStorage.getItem(storageKey(gameId));
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, Partial<SuspectNoteEntry>>;
      const out: Record<string, SuspectNoteEntry> = {};
      for (const [uid, entry] of Object.entries(parsed || {})) {
        out[uid] = {
          tag: mapLegacyTag(entry?.tag),
          note: typeof entry?.note === 'string' ? entry.note : '',
        };
      }
      return out;
    }
    // Migrate older per-game Ledger notes if present
    const oldRaw = localStorage.getItem(legacyKey(gameId));
    if (oldRaw) {
      const oldParsed = JSON.parse(oldRaw) as Record<string, { tag?: unknown; note?: unknown }>;
      const migrated: Record<string, SuspectNoteEntry> = {};
      for (const [uid, entry] of Object.entries(oldParsed || {})) {
        const tag = mapLegacyTag(entry?.tag);
        const note = typeof entry?.note === 'string' ? entry.note : '';
        if (tag || note) {
          migrated[uid] = { tag, note };
        }
      }
      localStorage.setItem(storageKey(gameId), JSON.stringify(migrated));
      return migrated;
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

export function saveSuspectNotes(
  gameId: string,
  notes: Record<string, SuspectNoteEntry>
): void {
  if (typeof localStorage === 'undefined' || !gameId) return;
  try {
    localStorage.setItem(storageKey(gameId), JSON.stringify(notes));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(NOTE_EVENT, { detail: gameId }));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function subscribeSuspectNotes(gameId: string, onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const handler = (ev: Event) => {
    const detail = (ev as CustomEvent<string>).detail;
    if (!detail || detail === gameId) onChange();
  };
  window.addEventListener(NOTE_EVENT, handler);
  return () => window.removeEventListener(NOTE_EVENT, handler);
}
