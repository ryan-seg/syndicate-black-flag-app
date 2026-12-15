import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Copy, Lightbulb, MessageCircleQuestion, Share2 } from 'lucide-react';
import { THEMES } from '../config/themes';
import { buildClues, spotTips, withArticle } from '../services/clues';
import { GameBundle } from '../types/game';

const TONE = { alert: 'border-danger/40', good: 'border-success/40', normal: 'border-border' } as const;
const DOT = { alert: 'bg-danger', good: 'bg-success', normal: 'bg-ink-muted' } as const;

/** The clues so far in plain words, what each one means, and a question to get the chat going. */
export const WhatWeKnowCard: React.FC<{ bundle: GameBundle; bare?: boolean }> = ({ bundle, bare = false }) => {
  const { public: pub, config } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const [tipsOpen, setTipsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  // Not during the Reveal: the card would give away the result before people watch it
  if (!['MORNING', 'MIDDAY', 'EVENING', 'NIGHT', 'FINALE'].includes(pub.phase)) return null;

  const pack = buildClues(pub, config, copy);

  const shareQuestion = async () => {
    const text = `Question of the day: ${pack.question}`;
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
    <section
      className={bare ? 'space-y-3' : 'rounded-xl border border-border bg-surface p-3.5 space-y-3'}
      aria-label="What we know"
    >
      <div>
        {!bare && (
          <h2 className="font-display text-base font-bold flex items-center gap-1.5">
            <Lightbulb className="w-4 h-4 text-accent" /> What we know
          </h2>
        )}
        <p className="text-xs text-ink-muted mt-0.5">{pack.countLine}</p>
      </div>

      {pack.clues.length === 0 ? (
        <p className="text-sm text-ink-muted">
          No clues yet. The first come when today&apos;s missions close: a sabotaged team means{' '}
          {withArticle(copy.hiddenRank)} was probably on it.
        </p>
      ) : (
        <ul className="space-y-2">
          {pack.clues.map((c) => (
            <li key={c.id} className={`rounded-lg border ${TONE[c.tone]} bg-surface-alt/40 px-3 py-2`}>
              <p className="text-sm font-semibold text-ink flex gap-2">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT[c.tone]}`} aria-hidden />
                <span>{c.fact}</span>
              </p>
              <p className="text-xs text-ink-muted pl-4 mt-0.5">{c.meaning}</p>
            </li>
          ))}
        </ul>
      )}

      {pack.narrowing.length > 0 && (
        <div className="text-xs text-ink-muted space-y-0.5">
          {pack.narrowing.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}

      <div className="rounded-lg bg-accent/10 border border-accent/30 px-3 py-2">
        <p className="text-[11px] font-mono uppercase tracking-wider text-ink-muted flex items-center gap-1">
          <MessageCircleQuestion className="w-3.5 h-3.5" /> Question for the group chat
        </p>
        <p className="text-sm text-ink mt-0.5">{pack.question}</p>
        <button
          type="button"
          onClick={shareQuestion}
          className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-accent"
        >
          {typeof navigator !== 'undefined' && 'share' in navigator ? (
            <>
              <Share2 className="w-3.5 h-3.5" /> Send to the chat
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" /> {copied ? 'Copied!' : 'Copy it'}
            </>
          )}
        </button>
      </div>

      <div>
        <button
          type="button"
          onClick={() => setTipsOpen((v) => !v)}
          aria-expanded={tipsOpen}
          className="w-full flex items-center gap-1 text-xs font-semibold text-ink"
        >
          {tipsOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          How to spot {withArticle(copy.hiddenRank)}
        </button>
        {tipsOpen && (
          <ul className="mt-1.5 pl-5 space-y-1 text-xs text-ink-muted list-disc">
            {spotTips(copy, config).map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
};
