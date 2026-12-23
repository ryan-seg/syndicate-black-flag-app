import React, { useEffect, useState } from 'react';
import { History, Trophy } from 'lucide-react';
import { THEMES } from '../config/themes';
import { gameService } from '../services/gameService';
import { getCompletedGames, getPlayerWinStats, PlayerWinStats } from '../services/statsStore';
import { GameBundle } from '../types/game';
import { InfoTip } from './InfoTip';
import { AnswerReveals, SuspicionBoard } from './Extras';
import { CaseFile } from './CaseFile';
import { modernNightText } from '../services/wording';
import { ledgerEmptyHint } from '../services/activeSettingsSummary';

interface RecordsTabProps {
  bundle: GameBundle;
  /** Cover ID hides private intel from anyone looking over the player's shoulder. */
  coverIdActive?: boolean;
}

export const RecordsTab: React.FC<RecordsTabProps> = ({ bundle, coverIdActive = false }) => {
  const { config, public: pub, secret } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const days = Object.values(pub.history?.days ?? {}).sort((a, b) => b.day - a.day);
  const players = Object.values(pub.players ?? {});
  const usesGold = Boolean(config.signatureMechanicEnabled) && config.theme !== 'pirates';
  const showHandicaps = usesGold || Boolean(config.winRateHandicapsEnabled);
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
  const powerResults = Array.isArray(secret?.powerResults) ? secret.powerResults : [];
  const nightSubmitted = Boolean(bundle.mySubmissions?.nightSubmitted);

  return (
    <div className="space-y-4 pb-24">
      <h2 className="font-display text-lg font-bold">Records, Ledger &amp; Vote-Audit</h2>

      {/* Private Suspect Ledger & Intel */}
      <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-mono uppercase text-accent-2 font-bold">
            Your Private Ledger
          </div>
          {nightSubmitted && (
            <span className="text-[11px] font-mono text-success">
              Tonight&apos;s check-in locked
            </span>
          )}
        </div>
        {coverIdActive ? (
          <p className="text-xs text-ink-muted">{ledgerEmptyHint(config, copy)}</p>
        ) : powerResults.length === 0 ? (
          <p className="text-xs text-ink-muted">
            {nightSubmitted
              ? 'Your private suspect pick is locked in for tonight.'
              : ledgerEmptyHint(config, copy)}
          </p>
        ) : (
          <div className="space-y-1.5">
            {powerResults
              .slice()
              .reverse()
              .slice(0, 30)
              .map((item, idx) => (
                <div
                  key={`${item.day}-${idx}`}
                  className="rounded-lg border border-border bg-bg px-2.5 py-2 text-xs text-ink-muted"
                >
                  <span className="font-mono text-[10px] uppercase text-accent-2 mr-1.5">
                    Day {item.day}
                  </span>
                  <span className="text-ink">{item.summary}</span>
                </div>
              ))}
          </div>
        )}
      </div>

      <CaseFile pub={pub} nightName={copy.nightPhase} />

      {days.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface p-4 text-sm text-ink-muted">
          No current-game logs recorded yet. Check back after Day 1 completes.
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
                        const votes = Array.isArray(d.voteRevealOrder) ? d.voteRevealOrder : [];
                        const entry = votes.find((v) => v.voterUid === p.uid);
                        return (
                          <td key={d.day} className="py-1.5 px-2 text-ink-muted">
                            {anonymous ? 'ANON' : entry ? (entry.targetName === 'Abstain' ? 'No vote' : entry.targetName) : '—'}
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
            {days.map((d) => {
              const squadResults = Object.values(d.squadResults ?? {});
              const observerNames = Array.isArray(d.observers)
                ? d.observers.map((u) => pub.players?.[u]?.displayName).filter(Boolean)
                : [];
              return (
                <div key={d.day} className="rounded-xl border border-border bg-surface p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-display font-bold text-sm">Day {d.day}</span>
                    {d.eliminatedUid && (
                      <span className="ink-stamp text-danger">
                        {pub.players[d.eliminatedUid]?.displayName} {copy.eliminatedStamp}
                      </span>
                    )}
                  </div>

                  {squadResults.length === 0 && !d.nightSummary && !d.eliminatedUid && (
                    <p className="text-xs text-ink-muted">Day {d.day} in progress…</p>
                  )}

                  {squadResults.map((res) => (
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
                  {observerNames.length > 0 && (
                    <p className="text-xs text-ink-muted">
                      <strong className="text-ink">Observers:</strong> {observerNames.join(', ')}
                    </p>
                  )}
                  <AnswerReveals results={squadResults} squads={d.squads} compact />

                  {d.reads && (
                    <p className="text-xs text-ink-muted">
                      <strong className="text-ink">Suspected:</strong>{' '}
                      {Object.entries(d.reads)
                        .map(([u, r]) => `${pub.players[u]?.displayName ?? '?'} → ${pub.players[r.suspect]?.displayName ?? '?'}`)
                        .join(', ')}
                    </p>
                  )}
                  {(d.voteRevealOrder ?? []).some((v) => v.reason) && (
                    <div className="text-xs text-ink-muted space-y-0.5">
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
                  {d.nightSummary && (
                    <p className="text-xs text-ink-muted">{modernNightText(d.nightSummary)}</p>
                  )}
                  {(d.suspicionBoard?.length ?? 0) > 0 && (
                    <p className="text-xs text-ink-muted">
                      Most suspected that night: <SuspicionBoard board={d.suspicionBoard} compact />
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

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
            {showHandicaps
              ? 'No completed games logged yet. Win rates and balance handicaps populate automatically as games finish.'
              : 'No completed games logged yet. Win rates populate automatically as games finish.'}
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
          <span>Completed Games Log ({pastGames.length})</span>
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
                  Winner: {g.winner ?? 'DRAW'}
                  {g.winReason ? ` — ${g.winReason}` : ''}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
