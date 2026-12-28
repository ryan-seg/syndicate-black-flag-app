import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Award, ChevronRight, Eye, FastForward, Flame, PartyPopper, RotateCcw, Shield, Sparkles, Star, Trophy, Users } from 'lucide-react';
import { ROLES } from '../config/roles';
import { THEMES } from '../config/themes';
import { useCountdown } from '../hooks/useCountdown';
import { NameWheel } from './NameWheel';
import { spinLength, spinOf } from '../services/wheel';
import { LIVE_INTRO_MS, buildFinaleRevealOrder, liveRevealStep } from '../services/finaleReveal';
import { gameService } from '../services/gameService';
import { soundFX } from '../services/soundEffects';
import { factionLabel as sideName, modernNightText } from '../services/wording';
import type { DebriefData, DebriefEvent, GameAward, GameBundle } from '../types/game';
import { PressHoldButton } from './PressHoldButton';
import { HallOfFameCard } from './HallOfFame';
import { PlayerAvatar } from './PlayerAvatar';
import { VictoryBurst } from './VictoryBurst';

interface DebriefViewProps {
  bundle: GameBundle;
  isDemoMode: boolean;
  /** Switch this phone to another game (the new lobby after "play again") */
  onOpenGame?: (gameId: string) => void;
}

const PHASE_LABEL: Record<string, string> = {
  DAY_0: 'Setup',
  LOBBY: 'Setup',
  FINALE: 'Finale',
  MORNING: 'Morning',
  MIDDAY: 'Missions',
  EVENING: 'Vote',
  REVEAL: 'Reveal',
  NIGHT: 'Night',
  DEBRIEF: 'The end',
};

/** Older games and the demo have no hiddenReveal: work it out from the true roles. */
function hiddenRevealFor(bundle: GameBundle, debrief: DebriefData) {
  if (debrief.hiddenReveal) {
    return {
      remaining: debrief.hiddenReveal.remaining ?? [],
      caught: debrief.hiddenReveal.caught ?? [],
    };
  }
  const pub = bundle.public;
  const hidden = Object.entries(debrief.trueRoles).filter(([, r]) => r.faction === 'HIDDEN');
  const inPlay = (uid: string) =>
    pub.players[uid]?.status === 'ACTIVE' || pub.players[uid]?.status === 'COMPROMISED';
  return {
    remaining: hidden
      .filter(([uid]) => inPlay(uid))
      .map(([uid, r]) => ({ uid, name: r.displayName, recruited: Boolean(r.recruited) })),
    caught: hidden
      .filter(([uid]) => !inPlay(uid))
      .map(([uid, r]) => ({
        uid,
        name: r.displayName,
        day: pub.players[uid]?.eliminatedDay ?? null,
        how: 'OTHER' as const,
      })),
  };
}

const AwardRow: React.FC<{ a: GameAward; mine: boolean; delayMs?: number }> = ({ a, mine, delayMs = 0 }) => (
  <div
    style={{ animationDelay: `${Math.min(550, delayMs)}ms` }}
    className={`alibi-stagger-in rounded-lg border p-3 flex items-center justify-between gap-3 ${
      mine ? 'border-accent-2 bg-surface-alt' : 'border-border bg-bg'
    }`}
  >
    <div className="min-w-0">
      <div className="font-semibold text-sm text-accent-2">{a.title}</div>
      <div className="text-[11px] text-ink-muted">{a.subtitle}</div>
    </div>
    <div className="text-right text-xs shrink-0 max-w-[45%]">
      <div className="font-bold">
        {a.winnerName}
        {mine ? ' (you!)' : ''}
      </div>
      <div className="text-ink-muted text-[11px]">{a.stat}</div>
    </div>
  </div>
);

const Highlights: React.FC<{ events: DebriefEvent[] }> = ({ events }) => {
  const [showAll, setShowAll] = useState(false);
  const byDay = new Map<number, DebriefEvent[]>();
  const seen = new Set<string>();
  for (const ev of events) {
    // Drop exact repeats (the same line logged twice)
    const key = `${ev.day}|${ev.phase}|${ev.text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!byDay.has(ev.day)) byDay.set(ev.day, []);
    byDay.get(ev.day)!.push(ev);
  }
  const days = [...byDay.keys()].sort((a, b) => a - b);
  const total = seen.size;
  const limit = showAll ? Infinity : 14;
  let shown = 0;
  return (
    <div className="space-y-3">
      {days.map((day) => {
        const list = byDay.get(day)!.filter(() => shown++ < limit);
        if (!list.length) return null;
        return (
          <div key={day} className="space-y-1.5">
            <div className="text-[11px] font-mono uppercase text-accent-2 font-bold">Day {day}</div>
            {list.map((ev, idx) => (
              <div
                key={idx}
                className={`rounded-lg px-2.5 py-1.5 text-xs border ${
                  ev.spotlight ? 'border-accent-2/60 bg-surface-alt' : 'border-border/50 bg-bg'
                }`}
              >
                <span className="font-mono text-[10px] uppercase text-ink-muted mr-1.5">
                  {PHASE_LABEL[ev.phase] ?? ev.phase}
                </span>
                {ev.spotlight && <Star className="inline w-3 h-3 text-accent-2 mr-1 -mt-0.5" />}
                <span className={ev.spotlight ? 'text-ink font-medium' : 'text-ink-muted'}>
                  {modernNightText(ev.text)}
                </span>
              </div>
            ))}
          </div>
        );
      })}
      {total > 14 && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="w-full rounded-lg border border-border py-2 text-xs font-semibold text-ink-muted"
        >
          {showAll ? 'Show fewer' : `Show all ${total} moments`}
        </button>
      )}
    </div>
  );
};

const WINDOWS: Array<[number, string]> = [
  [15, '15 minutes'],
  [30, '30 minutes'],
  [60, '1 hour'],
  [180, '3 hours'],
  [720, '12 hours'],
  [1440, '24 hours'],
];

const PlayAgain: React.FC<{ bundle: GameBundle; onOpenGame?: (gameId: string) => void }> = ({
  bundle,
  onOpenGame,
}) => {
  const { public: pub, myUid, isOrganiser } = bundle;
  const rematch = pub.rematch;
  const [error, setError] = useState<string | null>(null);
  const countdown = useCountdown(rematch?.closesAt ?? 0);
  if (!rematch) return null;
  const votes = rematch.votes || {};
  const players = Object.values(pub.players);
  const yesNames = players.filter((p) => votes[p.uid] === true).map((p) => p.displayName);
  const noCount = players.filter((p) => votes[p.uid] === false).length;
  const waiting = players.length - yesNames.length - noCount;
  const myVote = votes[myUid];
  const isHost = isOrganiser || pub.hostUid === myUid;
  const run = (p: Promise<unknown>) =>
    p.then(() => setError(null)).catch((e) => setError(e instanceof Error ? e.message : 'That did not work'));
  const nextHostName = pub.players[rematch.nextHostUid ?? '']?.displayName ?? 'the host';

  return (
    <div className="rounded-xl border border-accent bg-surface p-4 space-y-3">
      <h2 className="font-display text-base font-bold flex items-center gap-2">
        <RotateCcw className="w-4 h-4 text-accent-2" />
        Play again?
      </h2>

      {rematch.status === 'OPEN' && (
        <>
          <p className="text-xs text-ink-muted">
            Say yes and you&apos;ll be put straight into the next game&apos;s lobby when voting closes, in{' '}
            <span className="font-mono text-ink">{countdown}</span>. {nextHostName} will host.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => run(gameService.rematchVote(pub.gameId, true))}
              className={`rounded-lg py-2.5 text-sm font-semibold border ${
                myVote === true ? 'bg-accent text-white border-accent' : 'bg-bg border-border'
              }`}
            >
              I&apos;m in
            </button>
            <button
              type="button"
              onClick={() => run(gameService.rematchVote(pub.gameId, false))}
              className={`rounded-lg py-2.5 text-sm font-semibold border ${
                myVote === false ? 'bg-surface-alt border-accent-2' : 'bg-bg border-border'
              }`}
            >
              Not this time
            </button>
          </div>
          <div className="text-xs space-y-0.5">
            <div>
              <Users className="inline w-3.5 h-3.5 mr-1 text-accent-2" />
              <strong>In ({yesNames.length}):</strong> {yesNames.join(', ') || 'nobody yet'}
            </div>
            <div className="text-ink-muted">
              {noCount} sitting out · {waiting} still to answer
            </div>
          </div>

          {isHost && (
            <div className="rounded-lg border border-border bg-bg p-3 space-y-2.5">
              <div className="text-[11px] font-mono uppercase text-accent-2 font-bold">Host controls</div>
              <label className="block text-xs">
                <span className="text-ink-muted">Time to answer, from now</span>
                <select
                  defaultValue=""
                  onChange={(e) =>
                    e.target.value &&
                    run(gameService.rematchHost(pub.gameId, { closesInMinutes: Number(e.target.value) }))
                  }
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs"
                >
                  <option value="">Change the deadline…</option>
                  {WINDOWS.map(([m, label]) => (
                    <option key={m} value={m}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs">
                <span className="text-ink-muted">Who hosts the next game</span>
                <select
                  value={rematch.nextHostUid ?? ''}
                  onChange={(e) => run(gameService.rematchHost(pub.gameId, { nextHostUid: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs"
                >
                  {players.map((p) => (
                    <option key={p.uid} value={p.uid}>
                      {p.displayName}
                      {p.uid === pub.hostUid ? ' (current host)' : ''}
                    </option>
                  ))}
                </select>
                <span className="block text-[11px] text-ink-muted mt-1">
                  They need to say yes; if they don&apos;t, you stay host.
                </span>
              </label>
              <PressHoldButton
                label={`Start the new game now (${yesNames.length} in)`}
                disabled={yesNames.length === 0}
                onConfirm={() =>
                  run(
                    gameService.rematchHost(pub.gameId, { startNow: true }).then((r) => {
                      if (r?.newGameId && votes[myUid] && onOpenGame) onOpenGame(r.newGameId);
                    })
                  )
                }
                className="w-full"
              />
              <p className="text-[11px] text-ink-muted">
                The new game keeps this game&apos;s settings. You can change them, and anyone else can still
                join with the new link, in the lobby before it starts.
              </p>
            </div>
          )}
        </>
      )}

      {rematch.status === 'STARTING' && <p className="text-sm">Setting up the new game…</p>}

      {rematch.status === 'STARTED' && rematch.newGameId && (
        <>
          {votes[myUid] === true ? (
            <>
              <p className="text-sm">
                <PartyPopper className="inline w-4 h-4 text-accent-2 mr-1" />
                Your seat in the new game is saved. {yesNames.length} players are in.
              </p>
              <button
                type="button"
                onClick={() => onOpenGame?.(rematch.newGameId!)}
                className="w-full rounded-xl bg-accent text-white font-semibold py-3 text-sm"
              >
                Go to the new lobby
              </button>
            </>
          ) : (
            <p className="text-sm text-ink-muted">
              A new game has started without you. Changed your mind? Ask the host for the join link
              {rematch.newRoomCode ? ` or use the room code ${rematch.newRoomCode}` : ''}.
            </p>
          )}
        </>
      )}

      {rematch.status === 'CLOSED' && (
        <p className="text-sm text-ink-muted">Nobody signed up for another round this time.</p>
      )}
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
};

export const DebriefView: React.FC<DebriefViewProps> = ({ bundle, isDemoMode, onOpenGame }) => {
  const { config, public: pub, debrief, myUid } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const reveal = debrief ? hiddenRevealFor(bundle, debrief) : null;
  const awards = debrief?.awards ?? [];
  const group = (tone: 'glory' | 'close' | 'fun') => awards.filter((a) => (a.tone ?? 'glory') === tone);
  const myAwards = awards.filter((a) => a.winnerUid === myUid);

  const finalists = useMemo(
    () => (debrief ? buildFinaleRevealOrder(pub, debrief) : []),
    [debrief, pub]
  );

  const revealSeenKey = `alibi_finale_reveal_v2_seen_${pub.gameId}`;
  const [revealPhase, setRevealPhase] = useState<'intro' | 'wheel' | 'revealing' | 'suspense' | 'verdict' | 'done'>(() => {
    try {
      return localStorage.getItem(revealSeenKey) === '1' ? 'done' : 'intro';
    } catch {
      return 'intro';
    }
  });
  const [revealedCount, setRevealedCount] = useState<number>(0);
  const newestFinalistRef = useRef<HTMLDivElement | null>(null);
  const verdictRef = useRef<HTMLDivElement | null>(null);
  const oneVote = Boolean(pub.dossierResult?.oneVote);

  useEffect(() => {
    if (revealPhase === 'verdict') {
      verdictRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if ((revealPhase === 'revealing' || revealPhase === 'suspense') && revealedCount > 0) {
      newestFinalistRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [revealPhase, revealedCount]);
  // Live: this phone is open while the reveal runs, so it follows the shared clock. Anyone who
  // opens the app later, or replays it, gets the same reveal at their own pace.
  const [live, setLive] = useState(
    () => oneVote && revealPhase !== 'done' && Date.now() - Number(pub.endedAt || 0) < 10 * 60_000
  );
  const [startsIn, setStartsIn] = useState(0);
  const tieSpin = useMemo(() => (oneVote ? spinOf(pub, pub.day, 'finale') : null), [oneVote, pub]);

  const finishReveal = () => {
    setLive(false);
    setRevealPhase('done');
    try {
      localStorage.setItem(revealSeenKey, '1');
    } catch {
      // ignore
    }
  };

  const replayReveal = () => {
    setLive(false);
    setRevealedCount(0);
    setRevealPhase('intro');
  };

  const advanceRevealStep = () => {
    if (!debrief) return;
    if (revealPhase === 'intro' && tieSpin) {
      setRevealPhase('wheel');
      return;
    }
    if (revealPhase === 'intro' || revealPhase === 'wheel') {
      if (finalists.length === 0) {
        setRevealPhase('verdict');
        return;
      }
      if (finalists[0]?.dramaticPauseBefore) {
        setRevealPhase('suspense');
      } else {
        setRevealedCount(1);
        setRevealPhase('revealing');
      }
      return;
    }
    if (revealPhase === 'suspense') {
      setRevealedCount((c) => Math.min(finalists.length, c + 1));
      setRevealPhase('revealing');
      return;
    }
    if (revealPhase === 'revealing') {
      if (revealedCount >= finalists.length) {
        setRevealPhase('verdict');
        return;
      }
      if (finalists[revealedCount]?.dramaticPauseBefore) {
        setRevealPhase('suspense');
        return;
      }
      setRevealedCount((c) => Math.min(finalists.length, c + 1));
      return;
    }
    if (revealPhase === 'verdict') {
      finishReveal();
    }
  };

  useEffect(() => {
    if (!live || !debrief) return;
    let joined = false;
    const tick = () => {
      const elapsed = Date.now() - Number(pub.endedAt || 0);
      const step = liveRevealStep(finalists, elapsed, spinLength(tieSpin));
      if (step.phase === 'done') {
        setLive(false);
        if (joined) finishReveal();
        return;
      }
      joined = true;
      setStartsIn(Math.max(0, Math.ceil((LIVE_INTRO_MS - elapsed) / 1000)));
      setRevealedCount(step.count);
      setRevealPhase(step.phase);
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, debrief, finalists, pub.endedAt, tieSpin]);

  useEffect(() => {
    // Wait until debrief data has actually loaded before running or persisting the reveal
    if (!debrief || revealPhase === 'done') return;

    if (revealPhase === 'intro') {
      soundFX.playTypewriterClack();
      if (live) return;
      const t = window.setTimeout(() => {
        if (tieSpin) {
          setRevealPhase('wheel');
        } else if (finalists.length === 0) {
          setRevealPhase('verdict');
        } else if (finalists[0]?.dramaticPauseBefore) {
          setRevealPhase('suspense');
        } else {
          setRevealedCount(1);
          setRevealPhase('revealing');
        }
      }, 2200);
      return () => window.clearTimeout(t);
    }

    if (revealPhase === 'suspense') {
      if (live) return;
      const t = window.setTimeout(() => {
        setRevealedCount((c) => Math.min(finalists.length, c + 1));
        setRevealPhase('revealing');
      }, 3600);
      return () => window.clearTimeout(t);
    }

    if (revealPhase === 'revealing') {
      const lastRevealed = finalists[revealedCount - 1];
      if (lastRevealed?.faction === 'HIDDEN') {
        if (config.theme === 'mafia') soundFX.playGavel();
        else soundFX.playShipBell();
      } else {
        soundFX.playTypewriterClack();
      }
      if (live) return;
      const isLast = revealedCount >= finalists.length;
      const delay = isLast ? 2600 : 2100;
      const t = window.setTimeout(() => {
        if (isLast) {
          setRevealPhase('verdict');
        } else if (finalists[revealedCount]?.dramaticPauseBefore) {
          setRevealPhase('suspense');
        } else {
          setRevealedCount((c) => Math.min(finalists.length, c + 1));
        }
      }, delay);
      return () => window.clearTimeout(t);
    }

    if (revealPhase === 'verdict') {
      if (config.theme === 'mafia') soundFX.playGavel();
      else soundFX.playShipBell();
      if (live) return;
      const t = window.setTimeout(() => finishReveal(), 3800);
      return () => window.clearTimeout(t);
    }
  }, [debrief, revealPhase, revealedCount, finalists, config.theme, live, tieSpin]);

  const factionLabel = (faction: 'LOYAL' | 'HIDDEN' | 'NEUTRAL') =>
    faction === 'NEUTRAL' ? 'WILDCARD' : sideName(faction, copy).toUpperCase();

  if (revealPhase !== 'done') {
    if (!debrief) {
      return (
        <div className="min-h-[65vh] flex flex-col items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border-2 border-accent-2/60 bg-surface p-6 text-center space-y-4 shadow-2xl">
            <Flame className="w-10 h-10 text-accent-2 mx-auto animate-pulse" />
            <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-accent-2 font-bold">
              Final Reveal
            </div>
            <p className="text-sm text-ink-muted animate-pulse">
              Preparing the final identities…
            </p>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-2xl border-2 border-accent-2/70 bg-surface p-5 text-center space-y-4 shadow-2xl">
          {revealPhase === 'intro' && (
            <div className="py-4 space-y-4">
              <Flame className="w-12 h-12 text-danger mx-auto animate-pulse" />
              <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-accent-2 font-bold">
                Final Reveal
              </div>
              <h1 className="font-display text-2xl font-bold text-ink">
                {!oneVote && config.firePitFinale ? 'The Fire Pit is sealed…' : 'The final ballots are sealed…'}
              </h1>
              <p className="text-xs text-ink-muted animate-pulse">
                {live && startsIn > 0
                  ? `The reveal starts in ${startsIn}…`
                  : 'Revealing the finalists one by one…'}
              </p>
            </div>
          )}

          {revealPhase === 'wheel' && tieSpin && (
            <div className="space-y-3">
              <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-accent-2 font-bold">
                Still tied
              </div>
              <h2 className="font-display text-lg font-bold text-ink">The wheel decides who goes</h2>
              <NameWheel spin={tieSpin} nameOf={(u) => pub.players[u]?.displayName ?? 'Someone'} noSkip />
            </div>
          )}

          {(revealPhase === 'revealing' || revealPhase === 'suspense') && (
            <>
              <div className="space-y-1">
                <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-accent-2 font-bold">
                  {revealPhase === 'suspense' ? 'Hold Your Breath…' : 'Finalists Unmasked'}
                </div>
                <h2 className="font-display text-lg font-bold text-ink">
                  {revealPhase === 'suspense'
                    ? 'Two identities left to reveal…'
                    : `Identity ${revealedCount} of ${finalists.length}`}
                </h2>
              </div>

              {revealPhase === 'suspense' && (
                <div className="rounded-xl border border-accent-2/70 bg-surface-alt px-3 py-2.5 text-xs text-accent-2 font-semibold animate-pulse">
                  Silence around the table… who is telling the truth?
                </div>
              )}

              <div className="space-y-2 text-left">
                {finalists.map((f, idx) => {
                  const isShown = idx < revealedCount;
                  const isNewest = idx === revealedCount - 1 && revealPhase === 'revealing';
                  if (!isShown) {
                    return (
                      <div
                        key={f.uid}
                        className="rounded-xl border border-border/70 bg-bg px-3.5 py-2.5 flex items-center justify-between gap-2 opacity-75"
                      >
                        <span className="font-display font-semibold text-sm text-ink-muted">
                          {f.displayName}
                        </span>
                        <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-surface-alt text-ink-muted">
                          Sealed…
                        </span>
                      </div>
                    );
                  }
                  const isHidden = f.faction === 'HIDDEN';
                  const isNeutral = f.faction === 'NEUTRAL';
                  return (
                    <div
                      key={f.uid}
                      ref={idx === revealedCount - 1 ? newestFinalistRef : null}
                      className={`alibi-card-flip rounded-xl border-2 px-3.5 py-2.5 flex items-center justify-between gap-2 transition-all ${
                        isHidden
                          ? 'border-danger bg-danger/15'
                          : isNeutral
                            ? 'border-accent-2 bg-accent-2/15'
                            : 'border-success/70 bg-success/10'
                      } ${isNewest ? 'scale-[1.02] shadow-md' : ''}`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <PlayerAvatar player={pub.players[f.uid]} name={f.displayName} theme={config.theme} size="sm" />
                        <div className="min-w-0">
                          <div className="font-display font-bold text-base text-ink flex items-center gap-1.5 truncate">
                            {isHidden ? (
                              <Flame className="w-4 h-4 text-danger shrink-0" />
                            ) : isNeutral ? (
                              <Sparkles className="w-4 h-4 text-accent-2 shrink-0" />
                            ) : (
                              <Shield className="w-4 h-4 text-success shrink-0" />
                            )}
                            <span className="truncate">{f.displayName}</span>
                          </div>
                          {f.banishedAtFinale && (
                            <div className="text-[10px] font-mono text-ink-muted">
                              {oneVote ? 'Sent out by the final vote' : 'Banished at the Fire Pit'}
                            </div>
                          )}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider ${
                          isHidden
                            ? 'bg-danger text-white'
                            : isNeutral
                              ? 'bg-accent-2 text-bg'
                              : 'bg-success text-white'
                        }`}
                      >
                        {factionLabel(f.faction)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {revealPhase === 'verdict' && (
            <div ref={verdictRef} className="alibi-sealed-pop py-3 space-y-4">
              <VictoryBurst theme={config.theme} />
              <Trophy className="w-12 h-12 text-accent-2 mx-auto animate-bounce" />
              <div>
                <span className="alibi-stamp-slam ink-stamp text-[11px] text-accent-2">
                  Case Closed
                </span>
              </div>
              <h1 className="font-display text-3xl font-bold text-ink">
                {pub.winner === 'LOYAL'
                  ? `${copy.loyalFaction} Win!`
                  : `${copy.hiddenFaction} Win!`}
              </h1>
              <p className="text-sm text-ink-muted">{pub.winReason}</p>
            </div>
          )}

          <div className="flex items-center justify-center gap-2 pt-1">
            {!live && (
              <button
                type="button"
                onClick={advanceRevealStep}
                className="inline-flex items-center gap-1 rounded-lg bg-accent text-white px-3.5 py-1.5 text-xs font-semibold active:scale-[0.97] transition"
              >
                {revealPhase === 'verdict' ? 'See Full Debrief' : 'Next'}
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={finishReveal}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg px-3 py-1.5 text-xs font-mono text-ink-muted hover:text-ink active:scale-[0.97] transition"
            >
              <FastForward className="w-3.5 h-3.5" />
              Skip
            </button>
          </div>
        </div>
      </div>
    );
  }

  let awardIndex = 0;

  return (
    <div className="space-y-4 pb-12">
      <VictoryBurst theme={config.theme} />
      <div className="alibi-sealed-pop rounded-xl border border-accent bg-surface p-5 text-center space-y-2">
        <Trophy className="w-8 h-8 text-accent-2 mx-auto" />
        <div>
          <span className="alibi-stamp-slam ink-stamp text-[10px] text-accent-2">
            Case Closed
          </span>
        </div>
        <h1 className="font-display text-2xl font-bold">
          {pub.winner === 'LOYAL' ? `${copy.loyalFaction} Victory` : `${copy.hiddenFaction} Victory`}
        </h1>
        <p className="text-sm text-ink-muted">{pub.winReason}</p>
        <div className="pt-1">
          <button
            type="button"
            onClick={replayReveal}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg px-2.5 py-1 text-[11px] font-mono text-ink-muted hover:text-ink active:scale-[0.97] transition"
          >
            <Flame className="w-3 h-3 text-accent-2" />
            Replay Final Reveal
          </button>
        </div>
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
        {myAwards.length > 0 && (
          <p className="text-xs text-accent-2 font-semibold">
            <Award className="inline w-3.5 h-3.5 mr-1 -mt-0.5" />
            You won: {myAwards.map((a) => a.title).join(', ')}
          </p>
        )}
      </div>

      {debrief && reveal && (
        <div className="rounded-xl border border-danger/50 bg-surface p-4 space-y-3">
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <Eye className="w-4 h-4 text-danger" />
            Unmasked: {copy.hiddenFaction}
          </h2>
          <div>
            <div className="text-[11px] font-mono uppercase text-ink-muted mb-1">Still hiding at the end</div>
            {reveal.remaining.length ? (
              <div className="flex flex-wrap gap-1.5">
                {reveal.remaining.map((h) => (
                  <span key={h.uid} className="inline-flex items-center gap-1.5 rounded-full bg-danger/15 border border-danger/40 text-ink pl-1 pr-3 py-1 text-sm font-semibold">
                    <PlayerAvatar player={pub.players[h.uid]} name={h.name} theme={config.theme} size="xs" />
                    <Flame className="w-3.5 h-3.5 text-danger shrink-0" />
                    <span>{h.name}</span>
                    {h.recruited && <span className="text-[11px] font-normal text-ink-muted"> (recruited)</span>}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-sm">None. Every last one was caught.</p>
            )}
          </div>
          {reveal.caught.length > 0 && (
            <div>
              <div className="text-[11px] font-mono uppercase text-ink-muted mb-1">Caught along the way</div>
              <ul className="text-xs space-y-0.5">
                {reveal.caught.map((h) => (
                  <li key={h.uid}>
                    <strong>{h.name}</strong>
                    <span className="text-ink-muted">
                      {h.day ? ` · Day ${h.day}` : ''}
                      {h.how === 'VOTE' ? ', voted out' : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {debrief && debrief.timeline.length > 0 && (
        <div className="rounded-xl border border-border bg-surface p-4 space-y-2.5">
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-accent-2" />
            How it happened
          </h2>
          <p className="text-[11px] text-ink-muted">
            <Star className="inline w-3 h-3 text-accent-2 -mt-0.5" /> marks the close calls and turning points.
          </p>
          <Highlights events={debrief.timeline} />
        </div>
      )}

      {awards.length > 0 && (
        <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <Award className="w-4 h-4 text-accent-2" />
            Awards
          </h2>
          <p className="text-[11px] text-ink-muted">For choices players made again and again.</p>
          {(
            [
              ['glory', 'Top honours'],
              ['close', 'So close'],
              ['fun', 'Just for fun'],
            ] as const
          ).map(([tone, label]) =>
            group(tone).length ? (
              <div key={tone} className="space-y-1.5">
                <div className="text-[11px] font-mono uppercase text-ink-muted">{label}</div>
                {group(tone).map((a) => (
                  <AwardRow key={a.id} a={a} mine={a.winnerUid === myUid} delayMs={awardIndex++ * 55} />
                ))}
              </div>
            ) : null
          )}
        </div>
      )}

      {debrief && (
        <div className="rounded-xl border border-border bg-surface p-4 space-y-2.5">
          <h2 className="font-display text-base font-bold">True Identities</h2>
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(debrief.trueRoles).map(([uid, info]) => (
              <div key={uid} className="rounded-lg border border-border bg-bg p-2.5 text-xs flex items-center gap-2 min-w-0">
                <PlayerAvatar player={pub.players[uid]} name={info.displayName} theme={config.theme} size="sm" />
                <div className="min-w-0">
                  <div className="font-semibold truncate">{info.displayName}</div>
                  <div
                    className={`font-mono text-[11px] truncate ${info.faction === 'HIDDEN' ? 'text-danger' : 'text-accent-2'}`}
                  >
                    {/* One name per side; a special role (older games) is added after it */}
                    {sideName(info.faction, copy)}
                    {ROLES[info.roleId]?.singleUse ? `, ${ROLES[info.roleId].name}` : ''}
                    {info.recruited ? ', recruited' : ''}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!isDemoMode && <HallOfFameCard bundle={bundle} />}

      {!isDemoMode && <PlayAgain bundle={bundle} onOpenGame={onOpenGame} />}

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
