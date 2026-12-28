import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

/** Clean, mobile-friendly popup sheet so extra info stays 1 tap away without cluttering the main page. */
export const ModalSheet: React.FC<ModalSheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      className="alibi-backdrop-in fixed inset-0 z-50 bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-3"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="alibi-sheet-in w-full max-w-md rounded-2xl border border-border bg-surface shadow-2xl flex flex-col max-h-[85vh] overflow-hidden"
      >
        <div className="flex items-start justify-between gap-2 px-4 py-3 border-b border-border shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-ink leading-tight">{title}</h2>
            {subtitle && <p className="text-[11px] text-ink-muted mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="shrink-0 p-1.5 rounded-lg border border-border bg-bg text-ink-muted hover:text-ink active:scale-[0.95] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-3.5 overflow-y-auto space-y-3">{children}</div>
      </div>
    </div>
  );
};
