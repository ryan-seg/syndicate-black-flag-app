import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

/**
 * A card players can fold away once read, so the Today screen stays short. The choice is kept
 * on this phone for this game and day: tomorrow's card opens again.
 */
export const CollapsibleCard: React.FC<{
  storageKey: string;
  title: React.ReactNode;
  className: string;
  children: React.ReactNode;
}> = ({ storageKey, title, className, children }) => {
  const key = `alibi_folded_${storageKey}`;
  const [folded, setFolded] = useState(() => {
    try {
      return localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  });
  const toggle = () => {
    const next = !folded;
    setFolded(next);
    try {
      if (next) localStorage.setItem(key, '1');
      else localStorage.removeItem(key);
    } catch {
      // ignore
    }
  };
  return (
    <div className={className}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={!folded}
        className="w-full flex items-center justify-between gap-2 text-left"
      >
        <span className="min-w-0 flex-1">{title}</span>
        <span className="shrink-0 flex items-center gap-0.5 text-[10px] font-mono text-ink-muted">
          {folded ? 'Show' : 'Hide'}
          {folded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
        </span>
      </button>
      {!folded && <div className="mt-2">{children}</div>}
    </div>
  );
};
