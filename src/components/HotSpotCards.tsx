import React, { useState } from 'react';
import { Flame, Send } from 'lucide-react';
import type { HotSpotCall, HotSpotCard, HotSpotSeat } from '../../server/src/game/hotSpot.ts';

/** The question, and what this player has to do about it. */
export const HotSpotPanel: React.FC<{
  seat: HotSpotSeat;
  card?: HotSpotCard | null;
  myUid: string;
  name: string;
  /** The player on the spot has marked their answer as sent */
  answered: boolean;
  /** This player's own call so far */
  call?: string;
}> = ({ seat, card, myUid, name, answered, call }) => {
  const [copied, setCopied] = useState(false);
  const mine = seat.uid === myUid;
  // Once they've answered and you've made a call, the button says so instead of asking again
  const myCall = !mine && answered && (call === 'doubt' || call === 'believe') ? call : null;
  const send = async () => {
    const text = mine
      ? `I’m on the Hot Spot. ${seat.question} Here’s my answer…`
      : myCall === 'doubt'
        ? `I’m calling bluff on ${name}. Prove it!`
        : myCall === 'believe'
          ? `I believe ${name}. Who thinks they’re bluffing?`
          : `${name}, you’re on the Hot Spot! ${seat.question} Tell us, and we’ll decide if it’s true.`;
    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* share sheet closed */
    }
  };
  return (
    <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-600/40 space-y-2">
      <div className="flex items-start gap-2 text-sm text-amber-100">
        <Flame className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
        <span>
          {mine ? 'You’re on the Hot Spot' : `${name} is on the Hot Spot`}: <strong>{seat.question}</strong>
        </span>
      </div>
      {mine && card && (
        <div className="rounded-lg border border-amber-500/60 bg-slate-900/70 p-3 text-center space-y-1">
          <div className="text-lg font-bold text-amber-100">{card.bluff ? 'Bluff' : 'Truth'}</div>
          <p className="text-xs text-slate-200">
            {card.bluff ? 'Make up an answer and sell it.' : 'Give a real answer, however odd it sounds.'}
          </p>
          <p className="text-[11px] text-slate-400">
            Only you see this card, and it was dealt by chance. Don’t tell anyone what it says.
          </p>
        </div>
      )}
      {!mine && (
        <p className="text-[11px] text-slate-300">
          A secret card told them to tell the truth or to bluff.{' '}
          {answered
            ? 'They say they’ve answered, so check WhatsApp.'
            : 'They haven’t marked their answer as sent yet. You can call it now and change it later.'}
        </p>
      )}
      <button
        type="button"
        onClick={send}
        className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-slate-900/60 border border-slate-700 text-slate-200"
      >
        <Send className="w-3 h-3" /> {mine ? 'Answer in WhatsApp' : myCall ? 'Say so in WhatsApp' : 'Ask them in WhatsApp'}
      </button>
      {copied && <p className="text-[11px] text-emerald-300">Copied. Paste it in your WhatsApp group.</p>}
    </div>
  );
};

const CALLS: Array<{ id: HotSpotCall; label: string; note: string }> = [
  { id: 'believe', label: 'True story', note: 'They had the Truth card' },
  { id: 'doubt', label: 'Bluffing', note: 'They made it up' },
];

export const HotSpotPicker: React.FC<{ mine: boolean; choice: string; onChange: (choice: string) => void }> = ({
  mine,
  choice,
  onChange,
}) =>
  mine ? (
    <button
      type="button"
      aria-pressed={choice === 'answered'}
      onClick={() => onChange('answered')}
      className={`w-full p-3 rounded-xl border text-left text-xs font-bold ${
        choice === 'answered'
          ? 'bg-amber-600/25 border-amber-500 text-amber-100'
          : 'bg-slate-900/60 border-slate-700 text-slate-200'
      }`}
    >
      I’ve answered in WhatsApp
      <div className="text-[11px] font-normal text-slate-400 mt-0.5">
        If too few read you right, you win a secret reward. The team only passes if they do.
      </div>
    </button>
  ) : (
    <div className="space-y-1.5">
      <div className="text-xs font-semibold text-slate-300">Your call (everyone sees it when the vote opens):</div>
      <div className="grid grid-cols-2 gap-2">
        {CALLS.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={choice === c.id}
            onClick={() => onChange(c.id)}
            className={`p-3 rounded-xl border text-left ${
              choice === c.id
                ? 'bg-amber-600/25 border-amber-500 text-amber-100'
                : 'bg-slate-900/60 border-slate-700 text-slate-200'
            }`}
          >
            <div className="text-xs font-bold">{c.label}</div>
            <div className="text-[11px] text-slate-400">{c.note}</div>
          </button>
        ))}
      </div>
    </div>
  );
