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
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-display font-bold text-sm">Day {d.day}</span>
              {d.eventTitle && (
                <span className="rounded bg-surface-alt border border-border px-1.5 py-0.5 text-[10px] font-mono text-accent-2">
                  Twist: {d.eventTitle}
                </span>
              )}
              {d.captain && (
                <span className="text-[11px] text-ink-muted">Captain: {d.captain}</span>
              )}
            </div>
            {d.tideNote && (
              <div className="text-accent-2 font-medium">{d.tideNote}</div>
            )}
            {d.resultsPending && (
              <div className="text-ink-muted">{d.resultsPending}</div>
            )}
            {d.squads.map((sq, i) => (
              <div key={i} className="space-y-0.5">
                <div>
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
                      ? sq.causeUnknown
                        ? ' (failed)'
                        : sq.missedGoal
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
                  {sq.shieldAwarded && (
                    <span className="ml-1.5 text-[10px] font-mono text-success">• Shield drawn</span>
                  )}
                </div>
                {sq.question && (
                  <div className="text-ink pl-2">Mission: {sq.question}</div>
                )}
                {sq.handoff && (
                  <div className="text-ink-muted pl-2">
                    Handoff: {sq.handoff.courier} → {sq.handoff.receiver} played a{' '}
                    <span className={sq.handoff.card === 'dirty' ? 'text-danger font-semibold' : 'text-success font-semibold'}>
                      {sq.handoff.card}
                    </span>{' '}
                    card{sq.handoff.random ? ' (auto-picked)' : ''}.
                  </div>
                )}
                {sq.choices && sq.choices.length > 0 && (
                  <div className="text-ink-muted pl-2">Answers: {sq.choices.join(' · ')}</div>
                )}
              </div>
            ))}
            {d.mysteryPrize && (
              <div>
                <span className="text-ink font-semibold">Mystery Prize:</span>{' '}
                <span className="text-ink-muted">{d.mysteryPrize} won it on the wheel</span>
              </div>
            )}
            {d.observers && d.observers.length > 0 && (
              <div>
                <span className="text-ink font-semibold">Watching (Observers):</span>{' '}
                <span className="text-ink-muted">{d.observers.join(', ')}</span>
              </div>
            )}
            {d.watch && d.watch.length > 0 && (
              <div>
                <span className="text-ink font-semibold">Predictions (Watchtower):</span>{' '}
                <span className="text-ink-muted">
                  {d.watch
                    .map((w) => `${w.name} called ${w.call === 'CLEAN' ? 'clean' : 'sabotaged'} ${w.right ? '✓' : '✗'}`)
                    .join(' · ')}
                </span>
              </div>
            )}
            {d.observerAnswers && d.observerAnswers.length > 0 && (
              <div className="text-ink-muted">
                <span className="text-ink font-semibold">Watchers played along:</span>{' '}
                {d.observerAnswers.join(' · ')}
              </div>
            )}
            {d.moleTasks && (
              <div>
                <span className="text-ink font-semibold">Secret tasks:</span>{' '}
                <span className="text-ink-muted">{d.moleTasks}</span>
              </div>
            )}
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
            {d.suspicion && d.suspicion.length > 0 && (
              <div>
                <span className="text-ink font-semibold">Overnight suspicion:</span>{' '}
                <span className="text-ink-muted">{d.suspicion.join(', ')}</span>
              </div>
            )}
            {d.haunts && d.haunts.length > 0 && (
              <div>
                <span className="text-ink font-semibold">Hauntings:</span>{' '}
                <span className="text-ink-muted italic">{d.haunts.map((h) => `“${h}”`).join(' · ')}</span>
              </div>
            )}
            {d.gossip && d.gossip.length > 0 && (
              <div>
                <span className="text-ink font-semibold">Whispers:</span>{' '}
                <span className="text-ink-muted italic">{d.gossip.map((g) => `“${g}”`).join(' · ')}</span>
              </div>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
};
