import React, { useState } from 'react';
import {
  ChevronDown,
  FastForward,
  KeyRound,
  Lock,
  Pause,
  Play,
  RefreshCw,
  Rewind,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { gameService } from '../services/gameService';
import { GameBundle } from '../types/game';
import { InfoTip } from './InfoTip';

interface OrganiserPanelProps {
  bundle: GameBundle;
  defaultOpen?: boolean;
  bare?: boolean;
}

export const OrganiserPanel: React.FC<OrganiserPanelProps> = ({
  bundle,
  defaultOpen = false,
  bare = false,
}) => {
  const [swapping, setSwapping] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState(defaultOpen || bare);

  if (!bundle.isOrganiser) return null;
  const { public: pub, config } = bundle;
  const players = Object.values(pub.players ?? {});

  return (
    <div className={bare ? 'space-y-3' : 'rounded-xl border border-accent-2/50 bg-surface p-4 space-y-3'}>
      {!bare && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="organiser-controls"
            className="flex-1 flex items-center gap-1.5 text-left text-xs font-mono uppercase text-accent-2 font-bold"
          >
            <ShieldAlert className="w-4 h-4" />
            <span>Organiser Controls</span>
            {pub.paused && (
              <span className="ml-1 rounded border border-danger/60 px-1.5 py-0.5 text-[10px] text-danger">
                Paused
              </span>
            )}
            <ChevronDown
              className={`ml-auto w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`}
            />
          </button>
          <InfoTip
            title="Blind Operational Controls"
            text="Run the clock, undo an accidental advance within 5 minutes, swap today's mission before lock, manage co-hosts, or reset a forgotten PIN — without ever seeing secret roles or votes."
          />
        </div>
      )}

      {(open || bare) && (
        <div id="organiser-controls" className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={
                swapping ||
                pub.phase === 'LOBBY' ||
                pub.phase === 'DAY_0' ||
                pub.phase === 'DEBRIEF'
              }
              onClick={async () => {
                if (
                  !window.confirm(
                    'Undo the last manual advance? Only works within 5 minutes and before private Night/Reveal results are viewed. A public notice will be logged.'
                  )
                ) {
                  return;
                }
                setSwapping(true);
                setNotice(null);
                try {
                  await gameService.rewindPhase(pub.gameId);
                  setNotice('Undid last phase advance.');
                } catch (err) {
                  setNotice(err instanceof Error ? err.message : 'Cannot undo phase advance');
                } finally {
                  setSwapping(false);
                }
              }}
              className="flex items-center justify-center gap-1 rounded-lg border border-border bg-bg text-ink font-semibold py-2 px-2 text-xs disabled:opacity-40"
            >
              <Rewind className="w-3.5 h-3.5" />
              Undo (5m)
            </button>

            <button
              type="button"
              disabled={swapping || pub.phase === 'DEBRIEF'}
              onClick={async () => {
                setSwapping(true);
                setNotice(null);
                try {
                  await gameService.togglePause(pub.gameId, !pub.paused);
                  setNotice(pub.paused ? 'Clock resumed.' : 'Clock paused.');
                } finally {
                  setSwapping(false);
                }
              }}
              className="flex items-center justify-center gap-1 rounded-lg border border-border bg-bg text-ink font-semibold py-2 px-2 text-xs disabled:opacity-40"
            >
              {pub.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              {pub.paused ? 'Resume' : 'Pause'}
            </button>

            <button
              type="button"
              disabled={swapping || pub.phase === 'DEBRIEF'}
              onClick={async () => {
                setSwapping(true);
                setNotice(null);
                try {
                  await gameService.advancePhase(pub.gameId, {
                    phase: pub.phase,
                    day: pub.day,
                  });
                  setNotice('Advanced to the next phase.');
                } finally {
                  setSwapping(false);
                }
              }}
              className="flex items-center justify-center gap-1 rounded-lg bg-accent text-white font-semibold py-2 px-2 text-xs disabled:opacity-40"
            >
              <FastForward className="w-3.5 h-3.5" />
              Advance
            </button>
          </div>

          <div className="rounded-lg border border-border bg-bg px-3 py-2 flex items-center gap-2 text-[11px] text-ink-muted">
            <Lock className="w-3.5 h-3.5 text-accent-2 shrink-0" />
            <span>Gameplay rules are locked once Day 1 starts so every player plays by the same rules.</span>
          </div>

          {/* Ready Check Settings */}
          <div className="pt-2 border-t border-border space-y-2">
            <div className="text-[10px] font-mono uppercase text-ink-muted">
              Ready Check Timer &amp; Audience
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={config.readyCheckMinutes ?? 30}
                onChange={async (e) => {
                  const mins = Number(e.target.value);
                  setSwapping(true);
                  try {
                    await gameService.setReadyCheckMinutes(
                      pub.gameId,
                      mins,
                      config.readyCheckScope ?? 'living'
                    );
                    setNotice(`Ready check timer set to ${mins} mins.`);
                  } finally {
                    setSwapping(false);
                  }
                }}
                className="rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs text-ink"
              >
                {[10, 15, 20, 30, 45, 60].map((m) => (
                  <option key={m} value={m}>
                    {m} min window
                  </option>
                ))}
              </select>
              <select
                value={config.readyCheckScope ?? 'living'}
                onChange={async (e) => {
                  const scope = e.target.value as 'living' | 'actors' | 'all';
                  setSwapping(true);
                  try {
                    await gameService.setReadyCheckMinutes(
                      pub.gameId,
                      config.readyCheckMinutes ?? 30,
                      scope
                    );
                    setNotice('Updated Ready Check audience.');
                  } finally {
                    setSwapping(false);
                  }
                }}
                className="rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs text-ink"
              >
                <option value="living">All living players</option>
                <option value="actors">Living with open actions</option>
                <option value="all">All players</option>
              </select>
            </div>
          </div>

          {(pub.phase === 'MORNING' || pub.phase === 'MIDDAY') && (
            <div className="pt-2 border-t border-border space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={swapping}
                  onClick={async () => {
                    setSwapping(true);
                    setNotice(null);
                    try {
                      await gameService.swapTodaysMission(pub.gameId, 'SOCIAL', ['SOCIAL']);
                      setNotice("Swapped today's mission & reset mission entries.");
                    } finally {
                      setSwapping(false);
                    }
                  }}
                  className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-accent-2/60 bg-bg py-2 px-3 text-xs font-semibold text-accent-2 hover:bg-surface-alt disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {swapping ? 'Swapping...' : "Swap Today's Mission"}
                </button>
                <button
                  type="button"
                  disabled={swapping}
                  onClick={async () => {
                    setSwapping(true);
                    setNotice(null);
                    try {
                      await gameService.resetMissionEntries(pub.gameId);
                      setNotice("Reset today's mission entries so players can re-submit.");
                    } finally {
                      setSwapping(false);
                    }
                  }}
                  className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-border bg-bg py-2 px-3 text-xs font-semibold text-ink hover:bg-surface-alt disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Mission Entries
                </button>
              </div>
            </div>
          )}

          {notice && <div className="text-[11px] text-success font-medium">{notice}</div>}

          {/* Co-Host Management */}
          {players.length > 1 && (
            <div className="pt-2 border-t border-border space-y-1.5">
              <div className="text-[10px] font-mono uppercase text-ink-muted">
                Co-Hosts (Blind Organiser Support)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {players
                  .filter((p) => p.uid !== pub.hostUid)
                  .map((p) => {
                    const isCo = Boolean(pub.coHostUids?.[p.uid]);
                    return (
                      <button
                        key={p.uid}
                        type="button"
                        disabled={swapping}
                        onClick={async () => {
                          setSwapping(true);
                          setNotice(null);
                          try {
                            await gameService.setCoHost(pub.gameId, p.uid, !isCo);
                            setNotice(
                              !isCo
                                ? `${p.displayName} added as Co-Host.`
                                : `${p.displayName} removed from Co-Hosts.`
                            );
                          } finally {
                            setSwapping(false);
                          }
                        }}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-mono transition ${
                          isCo
                            ? 'border-accent-2 bg-surface-alt text-accent-2 font-bold'
                            : 'border-border bg-bg text-ink-muted hover:text-ink'
                        }`}
                      >
                        {isCo ? `★ ${p.displayName} (Co-Host)` : `+ ${p.displayName}`}
                      </button>
                    );
                  })}
              </div>
            </div>
          )}

          {/* Reset Forgotten PINs */}
          {players.length > 0 && (
            <div className="pt-2 border-t border-border space-y-1.5">
              <div className="text-[10px] font-mono uppercase text-ink-muted flex items-center gap-1">
                <KeyRound className="w-3 h-3" />
                Reset Forgotten PIN
              </div>
              <div className="flex flex-wrap gap-1.5">
                {players.map((p) => (
                  <button
                    key={p.uid}
                    type="button"
                    disabled={swapping}
                    onClick={async () => {
                      if (!window.confirm(`Reset ${p.displayName}'s PIN so they can set a new one?`)) {
                        return;
                      }
                      setSwapping(true);
                      setNotice(null);
                      try {
                        await gameService.resetPlayerPin(pub.gameId, p.uid);
                        setNotice(`Reset PIN for ${p.displayName}.`);
                      } catch (err) {
                        setNotice(err instanceof Error ? err.message : 'Could not reset PIN.');
                      } finally {
                        setSwapping(false);
                      }
                    }}
                    className="rounded-full border border-border bg-bg px-2.5 py-1 text-[11px] font-mono text-ink-muted hover:text-ink"
                  >
                    Reset {p.displayName}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
