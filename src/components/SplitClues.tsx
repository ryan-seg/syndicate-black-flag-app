import React, { useState } from 'react';
import { Puzzle, Send } from 'lucide-react';
import {
  getSplitCluePack,
  mayHaveBadTip,
  splitAnswerLabel,
  splitClueKinds,
  type SplitClueSecret,
} from '../../server/src/game/splitClues.ts';

/**
 * My piece of the answer, with buttons that write a WhatsApp message claiming any of the options.
 * Everyone gets the same buttons, so nobody's screen shows whether they mean to tell the truth.
 */
export const SplitCluePiece: React.FC<{ clue: SplitClueSecret; players: number; showTruth: boolean }> = ({
  clue,
  players,
  showTruth,
}) => {
  const [copied, setCopied] = useState(false);
  const pack = getSplitCluePack(clue.packId);
  const kind = splitClueKinds(players, clue.packId).find((k) => k.id === clue.kind);
  const mine = kind?.options.find((o) => o.id === clue.value);
  if (!kind || !mine) return null;

  const tell = async (text: string) => {
    const message = `${pack.title} — my clue: ${text}. What's yours?`;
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
    <div className="p-2 rounded-xl bg-amber-950/35 border border-amber-600/40 space-y-1">
      <div className="flex items-center justify-between gap-2 text-[11px] leading-tight">
        <span className="font-semibold text-amber-300 truncate">{pack.title}</span>
        <span className="text-[10px] text-slate-300 shrink-0">
          {mayHaveBadTip(players, clue.packId) ? '1 clue may be wrong' : 'All clues true'}
        </span>
      </div>
      <p className="text-[10.5px] text-slate-300 leading-tight">{pack.caseLine}</p>
      <div className="flex items-center gap-1.5 text-[11px] text-amber-100 bg-slate-950/40 border border-amber-600/30 rounded-lg px-2 py-1">
        <Puzzle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
        <span className="leading-tight">
          Your clue: <strong>{mine.text}</strong>
        </span>
      </div>
      {showTruth && clue.answer && (
        <p className="text-[10px] text-rose-200 bg-rose-950/40 border border-rose-800/60 rounded-lg px-2 py-1 leading-tight">
          <strong>Hidden:</strong> {splitAnswerLabel(clue.answer, players, clue.packId)}.{' '}
          {clue.sameKind ? `${clue.sameKind} other(s) hold ${kind.label}.` : `Only you hold ${kind.label}.`}
        </p>
      )}
      <div className="flex items-center gap-1.5 pt-0.5">
        <span className="text-[10px] font-semibold text-slate-400 shrink-0">Send:</span>
        <div className="grid grid-cols-3 gap-1 flex-1">
          {kind.options.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => tell(o.text)}
              className="flex items-center justify-center gap-1 px-1.5 py-1 rounded-lg text-[10.5px] font-semibold bg-slate-900/60 border border-slate-700 text-slate-200 truncate"
            >
              <Send className="w-2.5 h-2.5 shrink-0" />
              <span className="truncate">{o.label}</span>
            </button>
          ))}
        </div>
      </div>
      {copied && <p className="text-[10px] text-emerald-300">Copied — paste in WhatsApp.</p>}
    </div>
  );
};

export const SplitCluesPicker: React.FC<{
  players: number;
  packId?: string | null;
  onChange: (answer: string) => void;
}> = ({ players, packId, onChange }) => {
  const kinds = splitClueKinds(players, packId);
  const [parts, setParts] = useState<Record<string, string>>({});
  const set = (kindId: string, optionId: string) => {
    const next = { ...parts, [kindId]: optionId };
    setParts(next);
    onChange(kinds.every((k) => next[k.id]) ? kinds.map((k) => next[k.id]).join('_') : '');
  };
  return (
    <div className="space-y-1.5">
      {kinds.map((k) => (
        <div key={k.id} className="flex items-center gap-1.5">
          <div className="w-[4.25rem] shrink-0 text-[10px] font-mono uppercase text-slate-400 leading-tight">
            {k.label}
          </div>
          <div className="grid grid-cols-3 gap-1 flex-1">
            {k.options.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => set(k.id, o.id)}
                className={`px-1.5 py-1.5 rounded-lg text-[11px] font-semibold border truncate ${
                  parts[k.id] === o.id
                    ? 'bg-amber-600/25 border-amber-500 text-amber-100'
                    : 'bg-slate-900/60 border-slate-700 text-slate-200'
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};
