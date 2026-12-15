import React from 'react';
import { FileText } from 'lucide-react';
import { buildCaseFile } from '../services/caseFile';
import type { PublicGameState } from '../types/game';

/** Day-by-day timeline of everything public so far (host option: Evidence helpers). */
export const CaseFile: React.FC<{ pub: PublicGameState; nightName: string }> = ({
  pub,
  nightName,
}) => {
  const days = buildCaseFile(pub);
  if (days.length === 0) return null;
  return (
    <div className="rounded-xl border border-border bg-surface p-3.5 space-y-3">
      <div className="flex items-center gap-1.5 text-xs font-mono uppercase text-accent-2 font-bold">
        <FileText className="w-4 h-4" />
        Case file: the game so far
      </div>
      <ol className="space-y-3">
        {days.map((d) => (
          <li key={d.day} className="border-l-2 border-accent-2/50 pl-3 space-y-1.5 text-xs">
            <div className="font-display font-bold text-sm">Day {d.day}</div>
            {d.squads.map((sq, i) => (
              <div key={i}>
                <span
                  className={
                    sq.outcome === 'SABOTAGED'
                      ? 'text-danger font-semibold'
                      : sq.outcome === 'CLEAN'
                        ? 'text-success font-semibold'
                        : 'text-ink font-semibold'
                  }
                >
                  {sq.name}
                  {sq.outcome === 'SABOTAGED'
                    ? sq.missedGoal
                      ? ' (missed goal)'
                      : sq.tempted
                        ? ' (dirty)'
                        : ' (sabotaged)'
                    : sq.outcome === 'CLEAN'
                      ? ' (clean)'
                      : ''}
                  :
                </span>{' '}
                <span className="text-ink-muted">{sq.members.join(', ')}</span>
              </div>
            ))}
            {d.vote && (
              <div>
                <span className="text-ink font-semibold">Vote:</span>{' '}
                <span className="text-ink-muted">{d.vote}</span>
              </div>
            )}
            {d.ballots === null ? (
              <div className="text-ink-muted">Ballots were anonymous this day.</div>
            ) : (
              d.ballots.length > 0 && (
                <div className="text-ink-muted">
                  <span className="text-ink font-semibold">Ballots:</span> {d.ballots.join(' · ')}
                </div>
              )
            )}
            {d.night && (
              <div>
                <span className="text-ink font-semibold">{nightName}:</span>{' '}
                <span className="text-ink-muted">{d.night}</span>
              </div>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
};
