import React, { useState } from 'react';
import { Puzzle, Send } from 'lucide-react';
import {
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
  const kind = splitClueKinds(players, clue.packId).find((k) => k.id === clue.kind);
  const mine = kind?.options.find((o) => o.id === clue.value);
  if (!kind || !mine) return null;

  const tell = async (text: string) => {
    const message = `My piece of today's puzzle: ${text}. What's yours?`;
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
    <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-600/40 space-y-2">
      <div className="flex items-start gap-2 text-sm text-amber-100">
        <Puzzle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
        <span>
          Your piece: <strong>{mine.text}</strong>.
        </span>
      </div>
      <p className="text-[11px] text-slate-300">
        {mayHaveBadTip(players, clue.packId)
          ? 'One piece in the group may be wrong through nobody’s fault, so a clash doesn’t prove a lie.'
          : 'Every piece dealt today is right. If two people clash, one of them isn’t telling the truth.'}
      </p>
      {showTruth && clue.answer && (
        <p className="text-[11px] text-rose-200 bg-rose-950/40 border border-rose-800/60 rounded-lg px-2.5 py-2">
          <strong>Only your side sees this.</strong> The real answer: {splitAnswerLabel(clue.answer, players, clue.packId)}.{' '}
          {clue.sameKind
            ? `${clue.sameKind} other player${clue.sameKind === 1 ? ' knows' : 's know'} the “${kind.label}” part, so a lie could be spotted.`
            : `Nobody else knows the “${kind.label}” part.`}{' '}
          If the room still solves it, the answer is shown and a lie is exposed.
        </p>
      )}
      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold text-slate-300">Tell the group (you can bluff):</div>
        <div className="grid grid-cols-3 gap-1.5">
          {kind.options.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => tell(o.text)}
              className="flex items-center justify-center gap-1 px-2 py-2 rounded-lg text-xs font-semibold bg-slate-900/60 border border-slate-700 text-slate-200"
            >
              <Send className="w-3 h-3" />
              {o.label}
            </button>
          ))}
        </div>
        {copied && <p className="text-[11px] text-emerald-300">Copied. Paste it in your WhatsApp group.</p>}
      </div>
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
    <div className="space-y-3">
      <div className="text-xs font-semibold text-slate-300">
        Your answer (everyone sees it when the vote opens):
      </div>
      {kinds.map((k) => (
        <div key={k.id}>
          <div className="text-[11px] text-slate-400 mb-1">{k.label}</div>
          <div className="grid grid-cols-3 gap-1.5">
            {k.options.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => set(k.id, o.id)}
                className={`px-2 py-2.5 rounded-xl text-xs font-semibold border ${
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
