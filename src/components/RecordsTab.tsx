import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, History, Trophy } from 'lucide-react';
import { THEMES } from '../config/themes';
import { gameService } from '../services/gameService';
import { getCompletedGames, getPlayerWinStats, PlayerWinStats } from '../services/statsStore';
import { GameBundle } from '../types/game';
import { InfoTip } from './InfoTip';
import { AnswerReveals, SuspicionBoard } from './Extras';
import { factionLabel, themeizeText } from '../services/wording';

interface RecordsTabProps {
  bundle: GameBundle;
  /** Retained for caller compatibility; Records only displays public facts. */
  coverIdActive?: boolean;
}

type RecordsSection = 'timeline' | 'votes' | 'stats';

export const RecordsTab: React.FC<RecordsTabProps> = ({ bundle }) => {
  const { config, public: pub } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const days = Object.values(pub.history?.days ?? {}).sort((a, b) => b.day - a.day);
  const players = Object.values(pub.players ?? {});
  const usesGold = Boolean(config.signatureMechanicEnabled) && config.theme !== 'pirates';
  const showHandicaps = usesGold || Boolean(config.winRateHandicapsEnabled);

  const [section, setSection] = useState<RecordsSection>('timeline');
  const [selectedVoterUid, setSelectedVoterUid] = useState<string | null>(null);
  const [expandedDay, setExpandedDay] = useState<number | null>(days[0]?.day ?? null);
  const [detailsOpenDays, setDetailsOpenDays] = useState<Record<number, boolean>>({});

  // Default to the latest day when a new day appears
  useEffect(() => {
    if (expandedDay === null && days[0]?.day != null) {
      setExpandedDay(days[0].day);
    }
  }, [days, expandedDay]);

  // Live games use the server's numbers (the ones handicaps are based on); demo games and
  // offline fall back to what this phone has recorded.
  const [serverStats, setServerStats] = useState<PlayerWinStats[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    gameService
      .getPlayerStats(pub.gameId)
      .then((s) => {
        if (!cancelled) setServerStats(s);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [pub.gameId, pub.phase]);

  const winStats = serverStats ?? getPlayerWinStats();
  const pastGames = getCompletedGames();

  const toggleDayDetails = (dayNum: number) =>
    setDetailsOpenDays((prev) => ({ ...prev, [dayNum]: !prev[dayNum] }));

  return (
    <div className="space-y-3 pb-24">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-lg font-bold">Records</h2>
        <div className="inline-flex rounded-lg border border-border bg-surface p-0.5 text-[11px] font-semibold">
          {(
            [
              ['timeline', 'Timeline'],
              ['votes', 'Votes'],
              ['stats', 'Stats'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`px-2.5 py-1 rounded-md active:scale-[0.97] transition ${
                section === id ? 'bg-accent-2 text-bg' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {section === 'timeline' && (
        days.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface p-4 text-sm text-ink-muted">
            No completed days yet. Check back after Day 1 closes.
          </div>
        ) : (
          <div className="space-y-2">
            {days.map((d) => {
              const squadResults = Object.values(d.squadResults ?? {});
              const passCount = squadResults.filter((r) => r.outcome !== 'SABOTAGED').length;
              const isOpen = expandedDay === d.day;
              const detailsOpen = Boolean(detailsOpenDays[d.day]);
              const observerNames = Array.isArray(d.observers)
                ? d.observers.map((u) => pub.players?.[u]?.displayName).filter(Boolean)
                : [];
              const hasDetails =
                squadResults.length > 0 ||
                observerNames.length > 0 ||
                Boolean(d.reads) ||
                (d.voteRevealOrder ?? []).some((v) => v.reason) ||
                (d.suspicionBoard?.length ?? 0) > 0;
              const elimName = d.eliminatedUid ? pub.players[d.eliminatedUid]?.displayName : null;

              return (
                <div key={d.day} className="rounded-xl border border-border bg-surface overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setExpandedDay(isOpen ? null : d.day)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-surface-alt/50 active:scale-[0.99] transition"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-display font-bold text-sm shrink-0">Day {d.day}</span>
                      <span className="text-[11px] text-ink-muted truncate">
                        {elimName
                          ? `${elimName} out`
                          : d.eliminatedReason
                          ? 'No vote-out'
                          : 'In progress'}
                        {squadResults.length > 0 && ` · ${passCount}/${squadResults.length} passed`}
                      </span>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-ink-muted shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-ink-muted shrink-0" />
                    )}
                  </button>

                  {isOpen && (
                    <div className="alibi-accordion-body px-3.5 pb-3.5 pt-1 border-t border-border/60 space-y-2 text-xs">
                      {squadResults.length === 0 && !d.nightSummary && !d.eliminatedUid && !d.eliminatedReason && (
                        <p className="text-ink-muted">Day {d.day} in progress…</p>
                      )}

                      {squadResults.map((res) => (
                        <div
                          key={res.squadId}
                          className={`rounded-lg border px-2.5 py-1.5 ${
                            res.outcome === 'SABOTAGED'
                              ? 'border-danger/60 bg-danger/10 text-danger'
                              : 'border-success/50 bg-success/10 text-success'
                          }`}
                        >
                          {themeizeText(res.summary, copy)}
                        </div>
                      ))}

                      {(d.eliminatedReason || d.eliminatedUid) && (
                        <div className="flex items-start justify-between gap-2 text-ink">
                          <span>
                            <strong className="text-accent-2">Vote:</strong>{' '}
                            {d.eliminatedReason ? themeizeText(d.eliminatedReason, copy) : `${elimName} out.`}
                          </span>
                          {d.eliminatedUid && (
                            <span className="ink-stamp text-danger shrink-0 text-[10px]">
                              {copy.eliminatedStamp}
                            </span>
                          )}
                        </div>
                      )}

                      {d.nightSummary && (
                        <p className="text-ink-muted">
                          <strong className="text-ink">{copy.nightPhase}:</strong>{' '}
                          {themeizeText(d.nightSummary, copy)}
                        </p>
                      )}

                      {hasDetails && (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => toggleDayDetails(d.day)}
                            className="inline-flex items-center gap-1 rounded-full border border-border bg-bg px-2.5 py-1 text-[10.5px] font-semibold text-accent-2 hover:bg-surface-alt active:scale-[0.97] transition"
                          >
                            {detailsOpen ? 'Hide answers & votes' : 'Show answers & votes'}
                            {detailsOpen ? (
                              <ChevronUp className="w-3 h-3" />
                            ) : (
                              <ChevronDown className="w-3 h-3" />
                            )}
                          </button>

                          {detailsOpen && (
                            <div className="alibi-accordion-body mt-2 space-y-2 rounded-lg border border-border/60 bg-bg p-2.5">
                              {observerNames.length > 0 && (
                                <p className="text-ink-muted">
                                  <strong className="text-ink">Observers:</strong> {observerNames.join(', ')}
                                </p>
                              )}
                              <AnswerReveals results={squadResults} squads={d.squads} compact />
                              {d.reads && (
                                <p className="text-ink-muted">
                                  <strong className="text-ink">Suspected:</strong>{' '}
                                  {Object.entries(d.reads)
                                    .map(
                                      ([u, r]) =>
                                        `${pub.players[u]?.displayName ?? '?'} → ${pub.players[r.suspect]?.displayName ?? '?'}`
                                    )
                                    .join(', ')}
                                </p>
                              )}
                              {(d.voteRevealOrder ?? []).some((v) => v.reason) && (
                                <div className="text-ink-muted space-y-0.5">
                                  <strong className="text-ink">Vote reasons:</strong>
                                  {d.voteRevealOrder
                                    .filter((v) => v.reason)
                                    .map((v) => (
                                      <p key={v.voterUid} className="break-words">
                                        {v.voterName} → {v.targetName}: “{v.reason}”
                                      </p>
                                    ))}
                                </div>
                              )}
                              {(d.suspicionBoard?.length ?? 0) > 0 && (
                                <p className="text-ink-muted">
                                  Most suspected overnight:{' '}
                                  <SuspicionBoard
                                    board={d.suspicionBoard}
                                    compact
                                    hiddenFaction={copy.hiddenFaction}
                                  />
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      )}

      {section === 'votes' && (
        days.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface p-4 text-sm text-ink-muted">
            No votes recorded yet. Check back after Day 1 closes.
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-surface p-3 overflow-x-auto">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="text-xs font-mono uppercase text-accent-2 font-bold">
                Vote-Audit Grid
              </div>
              <span className="text-[10px] text-ink-muted">
                {selectedVoterUid ? 'Tap row again to clear' : 'Tap a name to highlight'}
              </span>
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
                {players.map((p) => {
                  const isSel = selectedVoterUid === p.uid;
                  return (
                    <tr
                      key={p.uid}
                      onClick={() => setSelectedVoterUid(isSel ? null : p.uid)}
                      className={`border-b border-border/50 cursor-pointer transition ${
                        isSel
                          ? 'bg-accent-2/15 text-ink'
                          : selectedVoterUid
                          ? 'opacity-55'
                          : 'hover:bg-surface-alt/50'
                      }`}
                    >
                      <td className="py-1.5 pr-2 font-semibold">{p.displayName}</td>
                      {days
                        .slice()
                        .reverse()
                        .map((d) => {
                          const anonymous =
                            d.eventId === 'citywide_blackout' ||
                            d.eventId === 'thick_fog' ||
                            d.eventId === 'candlelit_table';
                          const votes = Array.isArray(d.voteRevealOrder) ? d.voteRevealOrder : [];
                          const entry = votes.find((v) => v.voterUid === p.uid);
                          return (
                            <td key={d.day} className="py-1.5 px-2 text-ink-muted">
                              {anonymous
                                ? 'ANON'
                                : entry
                                ? entry.targetName === 'Abstain'
                                  ? 'No vote'
                                  : entry.targetName
                                : '—'}
                            </td>
                          );
                        })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}

      {section === 'stats' && (
        <div className="space-y-3">
          {/* Player Win Rates & Handicaps */}
          <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold flex items-center gap-1.5">
                <Trophy className="w-4 h-4 text-accent-2" />
                <span>Player Win Rates</span>
                <InfoTip
                  title={showHandicaps ? 'Win Rates & Handicaps' : 'Win Rates'}
                  text={
                    showHandicaps
                      ? `Tracks games played and wins across completed games. When Win-Rate Handicaps are enabled, players with a 60%+ win rate (2+ games) start with 50 ${copy.currencyName} and players at 35% or under start with 150 ${copy.currencyName}.`
                      : 'Tracks games played and wins across completed games.'
                  }
                />
              </h3>
              {showHandicaps && (
                <span
                  className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded border ${
                    config.winRateHandicapsEnabled
                      ? 'border-accent-2 text-accent-2 bg-surface-alt'
                      : 'border-border text-ink-muted bg-bg'
                  }`}
                >
                  Handicaps {config.winRateHandicapsEnabled ? 'ON' : 'OFF'}
                </span>
              )}
            </div>

            {winStats.length === 0 ? (
              <p className="text-xs text-ink-muted">
                No completed games logged yet. Win rates populate automatically as games finish.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono border-collapse">
                  <thead>
                    <tr className="border-b border-border text-ink-muted">
                      <th className="text-left py-1.5 pr-2">Player</th>
                      <th className="text-right py-1.5 px-1.5">Games</th>
                      <th className="text-right py-1.5 px-1.5">Wins</th>
                      <th className="text-right py-1.5 px-1.5">Win %</th>
                      {showHandicaps && <th className="text-right py-1.5 pl-1.5">Balance</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {winStats.map((s) => (
                      <tr key={s.displayName} className="border-b border-border/50">
                        <td className="py-1.5 pr-2 font-semibold">{s.displayName}</td>
                        <td className="py-1.5 px-1.5 text-right text-ink-muted">{s.gamesPlayed}</td>
                        <td className="py-1.5 px-1.5 text-right text-ink">{s.wins}</td>
                        <td className="py-1.5 px-1.5 text-right font-bold text-accent-2">
                          {s.winRate}%
                        </td>
                        {showHandicaps && (
                          <td className="py-1.5 pl-1.5 text-right">
                            {s.handicap === 'HIGH_WIN_HANDICAP' ? (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-danger/15 text-danger">
                                Handicap (50 {copy.currencyName})
                              </span>
                            ) : s.handicap === 'UNDERDOG_BOOST' ? (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-success/15 text-success">
                                Underdog (150 {copy.currencyName})
                              </span>
                            ) : (
                              <span className="text-[10px] text-ink-muted">Standard</span>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Completed Games Log */}
          <div className="rounded-xl border border-border bg-surface p-4 space-y-2.5">
            <h3 className="font-display text-base font-bold flex items-center gap-1.5">
              <History className="w-4 h-4 text-accent-2" />
              <span>Completed Games ({pastGames.length})</span>
            </h3>
            {pastGames.length === 0 ? (
              <p className="text-xs text-ink-muted">
                Finished games will appear here with winner, duration, and team breakdown.
              </p>
            ) : (
              <div className="space-y-2">
                {pastGames.slice(0, 10).map((g) => (
                  <div key={g.gameId} className="rounded-lg border border-border bg-bg p-2.5 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">{g.title}</span>
                      <span className="text-[10px] font-mono text-ink-muted">
                        {new Date(g.endedAt).toLocaleDateString()} • {g.days}d • {g.playerCount}p
                      </span>
                    </div>
                    <div className="text-accent-2 font-mono text-[11px]">
                      Winner: {g.winner ? factionLabel(g.winner, copy, true) : 'Draw'}
                      {g.winReason ? ` — ${themeizeText(g.winReason, copy)}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
