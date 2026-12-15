import React from 'react';
import { CheckCircle2, Moon, Users } from 'lucide-react';
import { checkInStatus } from '../services/checkIns';
import type { PublicGameState } from '../types/game';

/** "Who's still to go" for the current phase. Night shows only whether everyone's in. */
export const CheckInProgress: React.FC<{
  pub: PublicGameState;
  nightName: string;
  early?: boolean;
  /** Short version shown inside the "what to do now" card */
  compact?: boolean;
}> = ({ pub, nightName, early = true, compact }) => {
  if (pub.phase === 'DAY_0') return null; // the Day 0 screen has its own tracker
  const status = checkInStatus(pub);
  if (status.kind === 'none') return null;
  const extended = pub.graceFor === `${pub.day}_${pub.phase}`;
  const graceNote = extended ? (
    <div className="text-accent-2 font-medium">
      Deadline extended by 30 minutes: too few moves were in. It won't be extended again.
    </div>
  ) : null;

  if (compact) {
    if (status.kind === 'night') {
      return (
        <div className="text-xs text-ink-muted flex items-center gap-1.5">
          {status.allIn ? <CheckCircle2 className="w-3.5 h-3.5 text-success" /> : <Moon className="w-3.5 h-3.5" />}
          {status.allIn
            ? `Everyone has checked in.${early ? ' Morning will come a little early.' : ''}`
            : 'Waiting on night check-ins (names stay hidden at night).'}
          {extended && <span className="text-accent-2"> Deadline extended 30 min.</span>}
        </div>
      );
    }
    const { done, expected, waitingOn } = status;
    const allIn = waitingOn.length === 0;
    return (
      <div className="text-xs text-ink-muted space-y-1">
        <div className="flex items-center gap-2">
          {allIn ? <CheckCircle2 className="w-3.5 h-3.5 text-success" /> : <Users className="w-3.5 h-3.5" />}
          <span className="text-ink font-medium">
            {done} of {expected} in
          </span>
          <span className="h-1.5 flex-1 rounded-full bg-bg overflow-hidden">
            <span
              className={`block h-full ${allIn ? 'bg-success' : 'bg-accent-2'}`}
              style={{ width: `${expected > 0 ? Math.round((done / expected) * 100) : 0}%` }}
            />
          </span>
        </div>
        {waitingOn.length > 0 ? (
          <div className="line-clamp-2">Still to go: {waitingOn.join(', ')}</div>
        ) : (
          <div>{early ? 'Everyone’s in: the next phase starts shortly.' : 'Everyone’s in.'}</div>
        )}
        {extended && <div className="text-accent-2">Deadline extended by 30 minutes.</div>}
      </div>
    );
  }

  if (status.kind === 'night') {
    return (
      <div className="rounded-xl border border-border bg-surface p-3 text-xs flex items-start gap-2.5">
        {status.allIn ? (
          <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
        ) : (
          <Moon className="w-4 h-4 text-accent-2 shrink-0 mt-0.5" />
        )}
        <div>
          <div className="font-semibold">
            {status.allIn
              ? `Everyone has checked in for ${nightName}.`
              : `Waiting on ${nightName} check-ins.`}
          </div>
          <div className="text-ink-muted mt-0.5">
            {status.allIn
              ? early
                ? 'Morning will come a little early.'
                : 'Morning comes at its usual time.'
              : 'Names stay hidden at night, so nobody can read anything into who acts when.'}
          </div>
          {graceNote}
        </div>
      </div>
    );
  }

  const { done, expected, waitingOn, excused } = status;
  const pct = expected > 0 ? Math.round((done / expected) * 100) : 0;
  const allIn = waitingOn.length === 0;
  return (
    <div className="rounded-xl border border-border bg-surface p-3 text-xs space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold">
          {allIn ? (
            <CheckCircle2 className="w-4 h-4 text-success" />
          ) : (
            <Users className="w-4 h-4 text-accent-2" />
          )}
          {done} of {expected} locked in
        </div>
        <span className="font-mono text-ink-muted">{pct}%</span>
      </div>
      <div className="h-1.5 rounded-full bg-bg overflow-hidden">
        <div
          className={`h-full ${allIn ? 'bg-success' : 'bg-accent-2'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {waitingOn.length > 0 && (
        <div className="text-ink-muted">
          <span className="text-ink font-medium">Still to go:</span> {waitingOn.join(', ')}
        </div>
      )}
      {excused.length > 0 && (
        <div className="text-ink-muted">
          <span className="text-ink font-medium">Away today:</span> {excused.join(', ')}
        </div>
      )}
      {allIn && (
        <div className="text-ink-muted">
          {early
            ? "Everyone's in — the next phase will start shortly."
            : "Everyone's in. The next phase starts at its usual time."}
        </div>
      )}
      {graceNote}
    </div>
  );
};
