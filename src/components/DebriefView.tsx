import React from 'react';
import { Award, RotateCcw, Trophy } from 'lucide-react';
import { ROLES } from '../config/roles';
import { THEMES } from '../config/themes';
import { gameService } from '../services/gameService';
import { GameBundle } from '../types/game';

interface DebriefViewProps {
  bundle: GameBundle;
  isDemoMode: boolean;
}

export const DebriefView: React.FC<DebriefViewProps> = ({ bundle, isDemoMode }) => {
  const { config, public: pub, debrief } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];

  return (
    <div className="space-y-4 pb-12">
      <div className="rounded-xl border border-accent bg-surface p-5 text-center space-y-2">
        <Trophy className="w-8 h-8 text-accent-2 mx-auto" />
        <div className="text-xs font-mono uppercase text-accent-2">Case Closed</div>
        <h1 className="font-display text-2xl font-bold">
          {pub.winner === 'LOYAL' ? `${copy.loyalFaction} Victory` : `${copy.hiddenFaction} Victory`}
        </h1>
        <p className="text-sm text-ink-muted">{pub.winReason}</p>
        {pub.prizePotResult && (
          <p className="text-sm text-ink pt-1">
            <strong className="text-accent-2">
              Prize pot: {pub.prizePotResult.total} {copy.currencyName}
            </strong>
            {pub.prizePotResult.winnerUids.length > 0
              ? ` goes to ${pub.prizePotResult.winnerUids
                  .map((u) => pub.players[u]?.displayName)
                  .filter(Boolean)
                  .join(', ')} (${pub.prizePotResult.share} each).`
              : '.'}
          </p>
        )}
      </div>

      {debrief && (
        <>
          <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <Award className="w-4 h-4 text-accent-2" />
              Post-Game Awards
            </h2>
            <div className="grid grid-cols-1 gap-2">
              {debrief.awards.map((a) => (
                <div key={a.id} className="rounded-lg border border-border bg-bg p-3 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-sm text-accent-2">{a.title}</div>
                    <div className="text-[11px] text-ink-muted">{a.subtitle}</div>
                  </div>
                  <div className="text-right font-mono text-xs">
                    <div className="font-bold">{a.winnerName}</div>
                    <div className="text-ink-muted">{a.stat}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-4 space-y-2.5">
            <h2 className="font-display text-base font-bold">True Identities</h2>
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(debrief.trueRoles).map(([uid, info]) => (
                <div key={uid} className="rounded-lg border border-border bg-bg p-2.5 text-xs">
                  <div className="font-semibold">{info.displayName}</div>
                  <div className="font-mono text-[11px] text-accent-2">
                    {ROLES[info.roleId]?.name ?? info.roleId} ({info.faction})
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-4 space-y-2.5">
            <h2 className="font-display text-base font-bold">Chronological Timeline</h2>
            <div className="space-y-1.5 max-h-60 overflow-y-auto text-xs">
              {debrief.timeline.map((ev, idx) => (
                <div key={idx} className="rounded bg-bg px-2.5 py-1.5 border border-border/50">
                  <span className="font-mono text-accent-2">D{ev.day} {ev.phase}: </span>
                  <span className="text-ink-muted">{ev.text}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {isDemoMode && (
        <button
          type="button"
          onClick={() =>
            gameService.createDemoGame({
              theme: config.theme,
              preset: config.preset,
              tone: config.tone,
              playerCount: Object.keys(pub.players).length,
              title: pub.title,
            })
          }
          className="w-full rounded-xl bg-accent text-white font-semibold py-3 text-sm flex items-center justify-center gap-2"
        >
          <RotateCcw className="w-4 h-4" />
          Start New Demo Game
        </button>
      )}
    </div>
  );
};
