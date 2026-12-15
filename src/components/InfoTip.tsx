import React, { useState } from 'react';
import { Info, X } from 'lucide-react';

interface InfoTipProps {
  title?: string;
  text: string;
}

export const InfoTip: React.FC<InfoTipProps> = ({ title, text }) => {
  const [open, setOpen] = useState(false);

  return (
    <span className="inline-flex items-center align-middle relative">
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label={title ? `Info about ${title}` : 'More info'}
        className="ml-1 inline-flex items-center justify-center w-4 h-4 rounded-full text-ink-muted hover:text-accent-2 focus:outline-none"
      >
        <Info className="w-3.5 h-3.5" />
      </button>

      {open && (
        <span
          onClick={(e) => {
            e.stopPropagation();
            setOpen(false);
          }}
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <span
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-xl border border-accent-2/60 bg-surface p-4 shadow-2xl text-left space-y-2"
          >
            <span className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono uppercase text-accent-2 font-bold">
                {title || 'What is this?'}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded border border-border bg-bg text-ink-muted hover:text-ink"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </span>
            <span className="block text-xs text-ink leading-relaxed font-normal normal-case tracking-normal">
              {text}
            </span>
          </span>
        </span>
      )}
    </span>
  );
};
