import React, { useState } from 'react';
import { Send } from 'lucide-react';
import {
  CHEST_CARDS,
  chestCard,
  chestCardLabel,
  chestChoice,
  readChestChoice,
  type ChestCard,
  type ChestHand,
} from '../../server/src/game/chest.ts';

const LOOK: Record<ChestCard, string> = {
  treasure: 'bg-accent-2/15 border-accent-2 text-ink',
  dud: 'bg-surface-alt border-border text-ink',
  curse: 'bg-danger/15 border-danger text-ink',
};

/** Three private cards, then what to tell the group. The same for both sides. */
export const ChestPicker: React.FC<{ hand: ChestHand; onChange: (choice: string) => void }> = ({ hand, onChange }) => {
  const [slot, setSlot] = useState<number | null>(null);
  const [claim, setClaim] = useState<ChestCard | null>(null);
  const update = (nextSlot: number | null, nextClaim: ChestCard | null) => {
    setSlot(nextSlot);
    setClaim(nextClaim);
    onChange(nextSlot !== null && nextClaim ? chestChoice(hand.cards[nextSlot], nextClaim) : '');
  };
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <div className="text-xs font-semibold text-ink">1. Secretly add one of your cards:</div>
        <div className="grid grid-cols-3 gap-2">
          {hand.cards.map((id, i) => {
            const card = chestCard(id)!;
            return (
              <button
                key={i}
                type="button"
                aria-pressed={slot === i}
                onClick={() => update(i, claim)}
                className={`py-4 rounded-xl border-2 text-center transition ${LOOK[id]} ${
                  slot === i ? 'ring-2 ring-accent-2' : 'opacity-80 hover:opacity-100'
                }`}
              >
                <div className="text-2xl font-bold">{card.text}</div>
                <div className="text-xs font-semibold mt-1">{card.label}</div>
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-ink-muted leading-snug">
          Hands are dealt by chance. Anyone can be stuck with bad cards, so a bad card doesn’t prove a side.
        </p>
      </div>
      <div className="space-y-1.5">
        <div className="text-xs font-semibold text-ink">2. Claim what you added (you can bluff):</div>
        <div className="grid grid-cols-3 gap-2">
          {CHEST_CARDS.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={claim === c.id}
              onClick={() => update(slot, c.id)}
              className={`px-2 py-2 rounded-xl text-xs font-semibold border transition ${
                claim === c.id
                  ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              {c.label} ({c.text})
            </button>
          ))}
        </div>
        <p className="text-[11px] text-ink-muted">Everyone’s claims appear together when the vote opens.</p>
      </div>
    </div>
  );
};

/** After locking in: only the claim is shown, never the card. */
export const ChestClaim: React.FC<{ choice: string }> = ({ choice }) => {
  const [copied, setCopied] = useState(false);
  const claim = chestCardLabel(readChestChoice(choice)?.claim);
  if (!claim) return null;
  const tell = async () => {
    const message = `I put a ${claim} in the chest. Who’s claiming the rest?`;
    try {
      if (navigator.share) {
        await navigator.share({ text: message });
        return;
      }
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* share sheet closed */
    }
  };
  return (
    <div className="space-y-1.5">
      <p className="text-xs text-ink">
        You’re telling the group: <strong>{claim}</strong>.
      </p>
      <button
        type="button"
        onClick={tell}
        className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-bg border border-border text-ink hover:bg-surface-alt"
      >
        <Send className="w-3 h-3 text-accent-2" /> Say it in WhatsApp now
      </button>
      {copied && <p className="text-[11px] text-success">Copied. Paste it in your WhatsApp group.</p>}
    </div>
  );
};
