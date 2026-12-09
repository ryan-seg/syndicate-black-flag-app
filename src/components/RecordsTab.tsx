import React from 'react';
import { THEMES } from '../config/themes';
import { GameBundle } from '../types/game';

interface RecordsTabProps {
  bundle: GameBundle;
}

export const RecordsTab: React.FC<RecordsTabProps> = ({ bundle }) => {
  const { config, public: pub } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const days = Object.values(pub.history.days).sort((a, b) => b.day - a.day);
  const players = Object.values(pub.players);

  return (
    <div className="space-y-4 pb-24">
      <h2 className="font-display text-lg font-bold">Records & Vote-Audit Grid</h2>

      {days.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface p-4 text-sm text-ink-muted">
          No historical logs recorded yet. Check back after Day 1 completes.
        </div>
      ) : (
        <>
          {/* Visual Vote-Audit Grid */}
          <div className="rounded-xl border border-border bg-surface p-3 overflow-x-auto">
            <div className="text-xs font-mono uppercase text-accent-2 mb-2">
              Vote-Audit Grid
            </div>
            <table className="w-full text-xs font-mono border-collapse">
              <thead>
                <tr className="border-b border-border text-ink-muted">
                  <th className="text-left py-1.5 pr-2">Player</th>
                  {days
                    .slice()
                    .reverse()
                    .map((d) => (
                      <th key={d.day} className="text-left py-1.5 px-2">
                        D{d.day}
                      </th>
                    ))}
                </tr>
              </thead>
              <tbody>
                {players.map((p) => (
                  <tr key={p.uid} className="border-b border-border/50">
                    <td className="py-1.5 pr-2 font-semibold">{p.displayName}</td>
                    {days
                      .slice()
                      .reverse()
                      .map((d) => {
                        const anonymous =
                          d.eventId === 'citywide_blackout' ||
                          d.eventId === 'thick_fog' ||
                          d.eventId === 'candlelit_table';
                        const entry = d.voteRevealOrder.find((v) => v.voterUid === p.uid);
                        return (
                          <td key={d.day} className="py-1.5 px-2 text-ink-muted">
                            {anonymous ? 'ANON' : entry ? entry.targetName : '—'}
                          </td>
                        );
                      })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Squad Mission History */}
          <div className="space-y-3">
            {days.map((d) => (
              <div key={d.day} className="rounded-xl border border-border bg-surface p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-display font-bold text-sm">Day {d.day}</span>
                  {d.eliminatedUid && (
                    <span className="ink-stamp text-danger">
                      {pub.players[d.eliminatedUid]?.displayName} {copy.eliminatedStamp}
                    </span>
                  )}
                </div>

                {Object.values(d.squadResults).map((res) => (
                  <div
                    key={res.squadId}
                    className={`rounded-lg border px-2.5 py-2 text-xs ${
                      res.outcome === 'SABOTAGED'
                        ? 'border-danger/60 bg-danger/10 text-danger'
                        : 'border-success/50 bg-success/10 text-success'
                    }`}
                  >
                    {res.summary}
                  </div>
                ))}

                {d.nightSummary && (
                  <p className="text-xs text-ink-muted">{d.nightSummary}</p>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};
