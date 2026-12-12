import React, { useState } from 'react';
import { KeyRound, X } from 'lucide-react';
import { validateHardenedPin } from '../config/pinSecurity';
import { gameService } from '../services/gameService';

interface PinPromptModalProps {
  open: boolean;
  gameId: string;
  playerName: string;
  onSaved: () => void;
  onDismiss: () => void;
}

export const PinPromptModal: React.FC<PinPromptModalProps> = ({
  open,
  gameId,
  playerName,
  onSaved,
  onDismiss,
}) => {
  const [pin, setPin] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateHardenedPin(pin);
    if (!check.valid) {
      setError(check.reason || 'Choose a stronger 4-digit PIN.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await gameService.setPlayerPin(gameId, pin);
      setPin('');
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save PIN.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-5 space-y-4 shadow-xl">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-accent-2 shrink-0" />
            <h2 className="font-display text-lg font-bold leading-tight">
              Set Your 4-Digit PIN
            </h2>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close"
            className="p-1 rounded-lg border border-border bg-bg text-ink-muted hover:text-ink"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-ink-muted leading-relaxed">
          Hi <strong className="text-ink">{playerName}</strong> — set a quick 4-digit PIN for your
          seat. If you ever open Alibi in a different browser (like switching from WhatsApp to
          Chrome/Safari or the installed Home Screen app), you can tap{' '}
          <strong className="text-ink">Already Joined?</strong> and enter this PIN to jump straight
          back in.
        </p>

        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            type="password"
            inputMode="numeric"
            autoFocus
            maxLength={4}
            value={pin}
            onChange={(e) => {
              setPin(e.target.value.replace(/\D/g, '').slice(0, 4));
              setError(null);
            }}
            placeholder="••••"
            className="w-full rounded-lg border border-border bg-bg px-3 py-2.5 text-center text-lg font-mono tracking-[0.5em] text-ink"
          />

          {error && <div className="text-xs text-danger font-medium">{error}</div>}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-lg border border-border bg-bg py-2.5 px-3 text-xs font-semibold text-ink-muted hover:text-ink"
            >
              Later
            </button>
            <button
              type="submit"
              disabled={saving || pin.length !== 4}
              className="rounded-lg bg-accent text-white py-2.5 px-3 text-xs font-semibold hover:opacity-95 disabled:opacity-45"
            >
              {saving ? 'Saving...' : 'Save PIN'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
