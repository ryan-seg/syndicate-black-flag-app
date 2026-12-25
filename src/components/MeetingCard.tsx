import React, { useState } from 'react';
import { MessagesSquare } from 'lucide-react';
import { meetingCap, meetingsOpen, pairsToday } from '../../server/src/game/meetings.ts';
import { gameService } from '../services/gameService';
import type { GameBundle } from '../types/game';

const inPlay = (s?: string) => s === 'ACTIVE' || s === 'COMPROMISED';

/** Rules v11: a few pairs a day may talk privately in WhatsApp. Everyone sees who met. */
export const MeetingCard: React.FC<{ bundle: GameBundle }> = ({ bundle }) => {
  const { public: pub, config, secret, myUid } = bundle;
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = meetingsOpen(config, pub);
  const pairs = pairsToday(pub);
  if (!open && pairs.length === 0) return null;
  const name = (u: string) => (u === myUid ? 'You' : pub.players[u]?.displayName ?? 'Someone');
  const living = Object.values(pub.players).filter((p) => inPlay(p.status));
  const met = new Set(pairs.flat());
  const myPass = Boolean(secret?.activePerks?.meetingPass);
  const left = meetingCap(living.length, config) - pairs.length;
  const canMeet = open && inPlay(pub.players[myUid]?.status) && !met.has(myUid) && (left > 0 || myPass);
  const free = living.filter((p) => p.uid !== myUid && !met.has(p.uid));
  const asked = secret?.meetingAsked?.day === pub.day ? secret.meetingAsked.to : null;
  const requests = Object.entries(secret?.meetingRequests ?? {})
    .filter(([uid, day]) => day === pub.day && free.some((p) => p.uid === uid))
    .map(([uid]) => uid);
  const canAnswer = open && inPlay(pub.players[myUid]?.status) && !met.has(myUid) && requests.length > 0;
  const run = async (job: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await job();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that');
    } finally {
      setBusy(false);
    }
  };
  const mine = pairs.find((p) => p.includes(myUid));

  return (
    <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs font-mono uppercase font-bold text-accent-2">
        <span className="flex items-center gap-1.5">
          <MessagesSquare className="w-3.5 h-3.5" />
          Private meetings
        </span>
        {open && (
          <span className="text-ink-muted">
            {myPass && left <= 0
              ? 'Meeting Pass ready'
              : left > 0
              ? `${left} free today`
              : config?.scaling?.earnedMeetings
              ? 'Earned by missions'
              : 'All taken'}
          </span>
        )}
      </div>
      {pairs.length > 0 && (
        <ul className="space-y-1 text-xs text-ink">
          {pairs.map((p) => (
            <li key={p.join('_')}>
              <strong>{p.map(name).join(' and ')}</strong> {open ? 'are meeting today' : 'met today'}
            </li>
          ))}
        </ul>
      )}
      {mine && open ? (
        <p className="text-xs text-ink-muted">
          Message {name(mine.find((u) => u !== myUid)!)} privately on WhatsApp until the vote closes. Everyone knows you
          met, but not what was said.
        </p>
      ) : canMeet || canAnswer ? (
        <>
          {myPass && (
            <p className="rounded-lg border border-accent-2/50 bg-surface-alt px-2.5 py-1.5 text-[11px] text-ink">
              <strong className="text-accent-2">Meeting Pass:</strong> you earned a private 1-on-1 WhatsApp chat.
            </p>
          )}
          {requests.map((uid) => (
            <div key={uid} className="rounded-lg border border-accent-2/50 bg-bg p-2.5 space-y-2">
              <p className="text-xs text-ink">
                <strong>{name(uid)}</strong> wants to talk privately. Only you can see this until you say yes.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void run(() => gameService.answerMeeting(pub.gameId, uid, true))}
                  className="rounded-lg bg-accent text-white font-semibold py-2 text-xs disabled:opacity-50"
                >
                  Meet
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void run(() => gameService.answerMeeting(pub.gameId, uid, false))}
                  className="rounded-lg border border-border bg-surface font-semibold py-2 text-xs text-ink disabled:opacity-50"
                >
                  Not today
                </button>
              </div>
            </div>
          ))}
          {canMeet && (
            <>
              <p className="text-xs text-ink-muted">
                {asked
                  ? `Waiting for ${name(asked)} to say yes. You can ask someone else instead.`
                  : 'Ask one player to talk privately on WhatsApp. If they say yes, everyone sees that you met. All other game talk stays in the group.'}
              </p>
              <div className="flex gap-2">
            <select
              aria-label="Who to meet"
              value={other}
              onChange={(e) => setOther(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-border bg-bg px-2.5 py-2 text-xs"
            >
              <option value="">Pick a player...</option>
              {free
                .filter((p) => p.uid !== asked)
                .map((p) => (
                  <option key={p.uid} value={p.uid}>
                    {p.displayName}
                  </option>
                ))}
            </select>
            <button
              type="button"
              disabled={busy || !other}
              onClick={() =>
                void run(async () => {
                  await gameService.askToMeet(pub.gameId, other);
                  setOther('');
                })
              }
              className="shrink-0 rounded-lg bg-accent text-white font-semibold px-4 text-xs disabled:opacity-50"
            >
              Ask
            </button>
          </div>
            </>
          )}
        </>
      ) : null}
      {error && <p className="text-[11px] text-danger">{error}</p>}
    </div>
  );
};
