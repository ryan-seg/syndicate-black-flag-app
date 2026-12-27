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
export const SplitCluePiece: React.FC<{
  clue: SplitClueSecret;
  players: number;
  showTruth: boolean;
  hiddenLabel?: string;
}> = ({
  clue,
  players,
  showTruth,
  hiddenLabel = 'Secret',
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
    <div className="p-2 rounded-xl bg-surface-alt border border-accent-2/50 space-y-1">
      <div className="flex items-center justify-between gap-2 text-[11px] leading-tight">
        <span className="font-semibold text-accent-2 truncate">{pack.title}</span>
        <span className="text-[10px] text-ink-muted shrink-0">
          {mayHaveBadTip(players, clue.packId) ? '1 clue may be wrong' : 'All clues true'}
        </span>
      </div>
      <p className="text-[10.5px] text-ink-muted leading-tight">{pack.caseLine}</p>
      <div className="flex items-center gap-1.5 text-[11px] text-ink bg-bg border border-accent-2/40 rounded-lg px-2 py-1">
        <Puzzle className="w-3.5 h-3.5 shrink-0 text-accent-2" />
        <span className="leading-tight">
          Your clue: <strong>{mine.text}</strong>
        </span>
      </div>
      {showTruth && clue.answer && (
        <p className="text-[10px] text-danger bg-danger/10 border border-danger/50 rounded-lg px-2 py-1 leading-tight">
          <strong>{hiddenLabel}:</strong> {splitAnswerLabel(clue.answer, players, clue.packId)}.{' '}
          {clue.sameKind ? `${clue.sameKind} other(s) hold ${kind.label}.` : `Only you hold ${kind.label}.`}
        </p>
      )}
      <div className="flex items-center gap-1.5 pt-0.5">
        <span className="text-[10px] font-semibold text-ink-muted shrink-0">Send:</span>
        <div className="grid grid-cols-3 gap-1 flex-1">
          {kind.options.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => tell(o.text)}
              className="flex items-center justify-center gap-1 px-1.5 py-1 rounded-lg text-[10.5px] font-semibold bg-bg border border-border text-ink hover:bg-surface truncate"
            >
              <Send className="w-2.5 h-2.5 shrink-0 text-accent-2" />
              <span className="truncate">{o.label}</span>
            </button>
          ))}
        </div>
      </div>
      {copied && <p className="text-[10px] text-success">Copied — paste in WhatsApp.</p>}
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
          <div className="w-[4.25rem] shrink-0 text-[10px] font-mono uppercase text-ink-muted leading-tight">
            {k.label}
          </div>
          <div className="grid grid-cols-3 gap-1 flex-1">
            {k.options.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => set(k.id, o.id)}
                className={`px-1.5 py-1.5 rounded-lg text-[11px] font-semibold border truncate transition ${
                  parts[k.id] === o.id
                    ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                    : 'bg-bg border-border text-ink hover:bg-surface-alt'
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
