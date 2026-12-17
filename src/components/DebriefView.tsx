import React, { useEffect, useState } from 'react';
import { Award, Eye, FastForward, Flame, PartyPopper, RotateCcw, Sparkles, Star, Trophy, Users } from 'lucide-react';
import { ROLES } from '../config/roles';
import { THEMES } from '../config/themes';
import { useCountdown } from '../hooks/useCountdown';
import { gameService } from '../services/gameService';
import { soundFX } from '../services/soundEffects';
import type { DebriefData, DebriefEvent, GameAward, GameBundle } from '../types/game';
import { PressHoldButton } from './PressHoldButton';
import { HallOfFameCard } from './HallOfFame';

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

const AwardRow: React.FC<{ a: GameAward; mine: boolean }> = ({ a, mine }) => (
  <div
    className={`rounded-lg border p-3 flex items-center justify-between gap-3 ${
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
                <span className={ev.spotlight ? 'text-ink font-medium' : 'text-ink-muted'}>{ev.text}</span>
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

  const revealSeenKey = `alibi_finale_reveal_seen_${pub.gameId}`;
  // Stage 0: suspense ("The Fire Pit is sealed..."), 1: Winner reveal, 2: Unmasking Hidden team, 3: Full Debrief
  const [revealStage, setRevealStage] = useState<number>(() => {
    try {
      return localStorage.getItem(revealSeenKey) === '1' ? 3 : 0;
    } catch {
      return 0;
    }
  });

  const finishReveal = () => {
    setRevealStage(3);
    try {
      localStorage.setItem(revealSeenKey, '1');
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (revealStage >= 3) return;
    if (revealStage === 0) {
      soundFX.playTypewriterClack();
      const t = window.setTimeout(() => setRevealStage(1), 2400);
      return () => window.clearTimeout(t);
    }
    if (revealStage === 1) {
      if (config.theme === 'mafia') soundFX.playGavel();
      else soundFX.playShipBell();
      const t = window.setTimeout(() => setRevealStage(reveal ? 2 : 3), 3000);
      return () => window.clearTimeout(t);
    }
    if (revealStage === 2) {
      soundFX.playTypewriterClack();
      const t = window.setTimeout(() => finishReveal(), 3600);
      return () => window.clearTimeout(t);
    }
  }, [revealStage, config.theme, reveal]);

  const allHiddenNames = reveal
    ? [
        ...reveal.remaining.map((h) => ({ uid: h.uid, name: h.name, tag: h.recruited ? 'Recruited · Survived' : 'Survived' })),
        ...reveal.caught.map((h) => ({ uid: h.uid, name: h.name, tag: h.day ? `Caught Day ${h.day}` : 'Caught' })),
      ]
    : [];

  if (revealStage < 3) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-2xl border-2 border-accent-2/70 bg-surface p-6 text-center space-y-5 shadow-2xl">
          {revealStage === 0 && (
            <>
              <Flame className="w-12 h-12 text-danger mx-auto animate-pulse" />
              <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-accent-2 font-bold">
                Final Verdict
              </div>
              <h1 className="font-display text-2xl font-bold text-ink">
                {config.firePitFinale ? 'The Fire Pit is sealed…' : 'The final ballots are sealed…'}
              </h1>
              <p className="text-xs text-ink-muted animate-pulse">
                Counting the final votes and unmasking the truth…
              </p>
            </>
          )}

          {revealStage === 1 && (
            <>
              <Trophy className="w-12 h-12 text-accent-2 mx-auto animate-bounce" />
              <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-accent-2 font-bold">
                Case Closed
              </div>
              <h1 className="font-display text-3xl font-bold text-ink">
                {pub.winner === 'LOYAL'
                  ? `${copy.loyalFaction} Win!`
                  : `${copy.hiddenFaction} Win!`}
              </h1>
              <p className="text-sm text-ink-muted">{pub.winReason}</p>
            </>
          )}

          {revealStage === 2 && (
            <>
              <Eye className="w-11 h-11 text-danger mx-auto" />
              <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-danger font-bold">
                Unmasked
              </div>
              <h2 className="font-display text-xl font-bold text-ink">
                The {copy.hiddenFaction} were…
              </h2>
              <div className="space-y-2">
                {allHiddenNames.map((h) => (
                  <div
                    key={h.uid}
                    className="rounded-xl border border-danger/60 bg-danger/10 px-3.5 py-2.5 flex items-center justify-between gap-2"
                  >
                    <span className="font-display font-bold text-base text-ink flex items-center gap-1.5">
                      <Flame className="w-4 h-4 text-danger shrink-0" />
                      {h.name}
                    </span>
                    <span className="text-[10px] font-mono uppercase text-danger">{h.tag}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="flex items-center justify-center gap-1.5 pt-1">
            {[0, 1, 2].map((dot) => (
              <span
                key={dot}
                className={`h-1.5 rounded-full transition-all ${
                  dot <= revealStage ? 'w-6 bg-accent-2' : 'w-2 bg-border'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={finishReveal}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-bg px-3.5 py-1.5 text-xs font-mono text-ink-muted hover:text-ink"
          >
            <FastForward className="w-3.5 h-3.5" />
            {revealStage === 2 ? 'Continue to Full Debrief' : 'Skip to Full Debrief'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-12">
      <div className="rounded-xl border border-accent bg-surface p-5 text-center space-y-2">
        <Trophy className="w-8 h-8 text-accent-2 mx-auto" />
        <div className="text-xs font-mono uppercase text-accent-2">Case Closed</div>
        <h1 className="font-display text-2xl font-bold">
          {pub.winner === 'LOYAL' ? `${copy.loyalFaction} Victory` : `${copy.hiddenFaction} Victory`}
        </h1>
        <p className="text-sm text-ink-muted">{pub.winReason}</p>
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setRevealStage(0)}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg px-2.5 py-1 text-[11px] font-mono text-ink-muted hover:text-ink"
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
                  <span key={h.uid} className="rounded-full bg-danger/15 text-ink px-3 py-1 text-sm font-semibold">
                    <Flame className="inline w-3.5 h-3.5 mr-1 text-danger -mt-0.5" />
                    {h.name}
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
                  <AwardRow key={a.id} a={a} mine={a.winnerUid === myUid} />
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
              <div key={uid} className="rounded-lg border border-border bg-bg p-2.5 text-xs">
                <div className="font-semibold">{info.displayName}</div>
                <div
                  className={`font-mono text-[11px] ${info.faction === 'HIDDEN' ? 'text-danger' : 'text-accent-2'}`}
                >
                  {ROLES[info.roleId]?.name ?? info.roleId} (
                  {info.faction === 'HIDDEN'
                    ? copy.hiddenFaction
                    : info.faction === 'LOYAL'
                    ? copy.loyalFaction
                    : copy.neutralFaction}
                  ){info.recruited ? ', recruited' : ''}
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
