import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

export interface InfoItem {
  id: string;
  icon: React.ReactNode;
  title: string;
  /** One short line shown while the row is closed: the key fact, so most people never need to open it */
  preview?: React.ReactNode;
  tone?: 'normal' | 'alert' | 'good';
  /** The full detail, shown when the row is opened */
  children?: React.ReactNode;
  /** A row that does something when tapped (e.g. share) instead of opening */
  onClick?: () => void;
  defaultOpen?: boolean;
}

const TONE: Record<NonNullable<InfoItem['tone']>, string> = {
  normal: 'text-ink',
  alert: 'text-danger',
  good: 'text-success',
};

const Row: React.FC<{ item: InfoItem }> = ({ item }) => {
  const [open, setOpen] = useState(Boolean(item.defaultOpen));
  const expandable = Boolean(item.children) && !item.onClick;
  return (
    <li>
      <button
        type="button"
        onClick={() => (item.onClick ? item.onClick() : expandable && setOpen((v) => !v))}
        aria-expanded={expandable ? open : undefined}
        className="w-full flex items-start gap-2.5 px-3.5 py-2.5 text-left hover:bg-surface-alt/60 transition"
      >
        <span className={`shrink-0 mt-0.5 ${TONE[item.tone ?? 'normal']}`}>{item.icon}</span>
        <span className="min-w-0 flex-1">
          <span className={`block text-xs font-semibold ${TONE[item.tone ?? 'normal']}`}>{item.title}</span>
          {item.preview && !open && (
            <span className="block text-xs text-ink-muted line-clamp-2">{item.preview}</span>
          )}
        </span>
        {(expandable || item.onClick) && (
          <span className="shrink-0 mt-0.5 text-ink-muted">
            {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </span>
        )}
      </button>
      {open && expandable && <div className="px-3.5 pb-3 pl-10 text-xs text-ink-muted space-y-1.5">{item.children}</div>}
    </li>
  );
};

/** A tidy list of one-line rows that open for detail, in place of a stack of cards. */
export const InfoList: React.FC<{ heading?: string; items: InfoItem[] }> = ({ heading, items }) => {
  if (items.length === 0) return null;
  return (
    <section className="rounded-xl border border-border bg-surface overflow-hidden">
      {heading && (
        <h3 className="px-3.5 pt-2.5 pb-1 font-mono text-[10px] uppercase tracking-wider text-ink-muted">{heading}</h3>
      )}
      <ul className="divide-y divide-border/70">
        {items.map((item) => (
          <Row key={item.id} item={item} />
        ))}
      </ul>
    </section>
  );
};
