import React from 'react';
import { CalendarDays } from 'lucide-react';
import type { ThemeCopy } from '../config/themes';
import { buildGamePlan } from '../services/gamePlan';
import type { GameBundle } from '../types/game';
import { CollapsibleCard } from './CollapsibleCard';

const STEP_STYLE: Record<string, string> = {
  done: 'text-ink-muted line-through decoration-ink-muted/40',
  now: 'text-ink font-semibold',
  next: 'text-ink',
  later: 'text-ink-muted',
};

/** The whole game at a glance: today's steps, the days ahead, and what each side can do. */
export const GamePlanCard: React.FC<{ bundle: GameBundle; copy: ThemeCopy; bare?: boolean }> = ({
  bundle,
  copy,
  bare,
}) => {
  const plan = buildGamePlan(bundle, copy);
  const body = <GamePlanBody plan={plan} />;
  if (bare) return body;
  return (
    <CollapsibleCard
      storageKey={`${bundle.public.gameId}_${bundle.public.day}_plan`}
      className="rounded-xl border border-border bg-surface p-3.5 text-xs"
      title={
        <span className="font-mono text-[11px] uppercase tracking-wider text-accent-2 font-bold">
          <CalendarDays className="inline w-3.5 h-3.5 mr-1 -mt-0.5" />
          Game plan
        </span>
      }
    >
      {body}
    </CollapsibleCard>
  );
};

/** The headline of the plan, for a one-line preview */
export function gamePlanHeadline(bundle: GameBundle, copy: ThemeCopy): string {
  return buildGamePlan(bundle, copy).headline;
}

const GamePlanBody: React.FC<{ plan: ReturnType<typeof buildGamePlan> }> = ({ plan }) => (
      <div className="space-y-3">
        <p className="text-ink">{plan.headline}</p>

        {plan.today.some((s) => s.status !== 'later') && (
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-ink-muted mb-1">Today</p>
            <ul className="space-y-1">
              {plan.today.map((s) => (
                <li key={s.name} className={STEP_STYLE[s.status]}>
                  {s.status === 'now' ? '▶ ' : s.status === 'done' ? '✓ ' : '· '}
                  <strong>{s.name}</strong> <span className="font-mono text-[10px]">{s.when}</span>
                  {s.status === 'now' || s.status === 'next' ? <span className="block pl-4">{s.what}</span> : null}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <p className="font-mono text-[10px] uppercase tracking-wider text-ink-muted mb-1">The game</p>
          <ol className="space-y-1.5">
            {plan.days.map((d) => (
              <li
                key={d.label}
                className={
                  d.status === 'today'
                    ? 'rounded-lg border border-accent-2/60 bg-surface-alt px-2 py-1'
                    : d.status === 'done'
                      ? 'opacity-60 px-2'
                      : 'px-2'
                }
              >
                <strong className="text-ink">
                  {d.status === 'done' ? '✓ ' : d.status === 'today' ? '▶ ' : ''}
                  {d.label}
                  {d.status === 'today' ? ' (now)' : ''}
                </strong>
                <span className="block text-ink-muted">{d.notes.join(' ')}</span>
              </li>
            ))}
          </ol>
        </div>

        <div>
          <p className="font-mono text-[10px] uppercase tracking-wider text-ink-muted mb-1">What players can do</p>
          {plan.options.map((o) => (
            <div key={o.who} className="mb-1.5">
              <strong className="text-ink">{o.who}</strong>
              <ul className="list-disc pl-4 text-ink-muted">
                {o.items.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
);
