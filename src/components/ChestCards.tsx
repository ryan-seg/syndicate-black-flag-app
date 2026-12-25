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
  treasure: 'bg-amber-950/50 border-amber-500/70 text-amber-100',
  dud: 'bg-slate-800/70 border-slate-500/70 text-slate-100',
  curse: 'bg-rose-950/50 border-rose-500/70 text-rose-100',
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
    <div className="space-y-4">
      <div className="space-y-1.5">
        <div className="text-xs font-semibold text-slate-300">1. Secretly add one of your cards:</div>
        <div className="grid grid-cols-3 gap-2">
          {hand.cards.map((id, i) => {
            const card = chestCard(id)!;
            return (
              <button
                key={i}
                type="button"
                aria-pressed={slot === i}
                onClick={() => update(i, claim)}
                className={`py-5 rounded-xl border-2 text-center transition ${LOOK[id]} ${
                  slot === i ? 'ring-2 ring-amber-300' : 'opacity-75'
                }`}
              >
                <div className="text-2xl font-bold">{card.text}</div>
                <div className="text-xs font-semibold mt-1">{card.label}</div>
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-slate-400">
          Hands are dealt by chance. Anyone can be stuck with bad cards, so a bad card doesn’t prove a side.
        </p>
      </div>
      <div className="space-y-1.5">
        <div className="text-xs font-semibold text-slate-300">2. Tell the group it was (you can bluff):</div>
        <div className="grid grid-cols-3 gap-2">
          {CHEST_CARDS.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={claim === c.id}
              onClick={() => update(slot, c.id)}
              className={`px-2 py-2.5 rounded-xl text-xs font-semibold border ${
                claim === c.id
                  ? 'bg-amber-600/25 border-amber-500 text-amber-100'
                  : 'bg-slate-900/60 border-slate-700 text-slate-200'
              }`}
            >
              {c.label} ({c.text})
            </button>
          ))}
        </div>
        <p className="text-[11px] text-slate-400">Everyone’s claims appear together when the vote opens.</p>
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
      <p className="text-xs text-slate-200">
        You’re telling the group: <strong>{claim}</strong>.
      </p>
      <button
        type="button"
        onClick={tell}
        className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-slate-900/60 border border-slate-700 text-slate-200"
      >
        <Send className="w-3 h-3" /> Say it in WhatsApp now
      </button>
      {copied && <p className="text-[11px] text-emerald-300">Copied. Paste it in your WhatsApp group.</p>}
    </div>
  );
};
