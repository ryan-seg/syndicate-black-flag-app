import React, { useState } from 'react';
import { Coins, Megaphone, Target } from 'lucide-react';
import { gameService } from '../services/gameService';
import type { ThemeCopy } from '../config/themes';
import type { GameBundle } from '../types/game';
import { PressHoldButton } from './PressHoldButton';

const TASK_PHASES = new Set(['MORNING', 'MIDDAY', 'EVENING']);
const CALLOUTS_PER_GAME = 2;
const TASK_REWARD_GOLD = 40;
/** The offline demo has no server, so tasks, call-outs and the pot only run in live games. */
const isDemo = (gameId: string) => gameId.startsWith('demo_');

/** Shared prize pot. Clean missions add to it; sabotage takes from it. */
export const PrizePotCard: React.FC<{ bundle: GameBundle; copy: ThemeCopy }> = ({ bundle, copy }) => {
  const { config, public: pub } = bundle;
  if (config.prizePot === false || isDemo(pub.gameId) || pub.phase === 'LOBBY' || pub.phase === 'DAY_0')
    return null;
  return (
    <div className="rounded-xl border border-accent-2/50 bg-surface px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
      <span className="flex items-center gap-2 text-ink">
        <Coins className="w-4 h-4 text-accent-2 shrink-0" />
        <span>
          <strong>Prize pot</strong>
          <span className="block text-[11px] text-ink-muted">
            Shared by the winners at the end. Can&apos;t be spent or bid. Clean missions add 100,
            sabotage takes 50.
          </span>
        </span>
      </span>
      <span className="font-mono text-lg font-bold text-accent-2 text-right leading-tight">
        {pub.prizePot ?? 0}
        <span className="block text-[10px] font-sans font-medium">{copy.currencyName}</span>
      </span>
    </div>
  );
};

/** The Hidden player's private task for today. Hidden while Cover ID is on. */
export const MoleTaskCard: React.FC<{ bundle: GameBundle; coverIdActive: boolean }> = ({
  bundle,
  coverIdActive,
}) => {
  const { config, public: pub, secret } = bundle;
  const [error, setError] = useState<string | null>(null);
  const task = secret?.moleTask;
  const me = pub.players[bundle.myUid];
  const alive = me?.status === 'ACTIVE' || me?.status === 'COMPROMISED';
  if (
    config.moleTasks === false ||
    coverIdActive ||
    secret?.faction !== 'HIDDEN' ||
    !alive ||
    !task ||
    task.day !== pub.day ||
    !TASK_PHASES.has(pub.phase)
  )
    return null;
  return (
    <div className="rounded-xl border border-danger/60 bg-surface p-3.5 space-y-2 text-xs">
      <div className="flex items-center gap-1.5 font-mono uppercase text-danger font-bold">
        <Target className="w-4 h-4" />
        Your secret task today
      </div>
      <p className="text-sm text-ink font-medium">{task.text}</p>
      <p className="text-[11px] text-ink-muted">
        Do it in real life or the group chat before voting closes. If nobody calls you out, you get
        {` ${TASK_REWARD_GOLD}`} private Gold for the silent bid (it never shows on your public
        balance). Only you can see this.
      </p>
      {task.status === 'OPEN' && (
        <PressHoldButton
          label="I did it"
          variant="accent"
          onConfirm={() =>
            gameService
              .markMoleTaskDone(pub.gameId)
              .catch((e) => setError(e instanceof Error ? e.message : 'Could not save that'))
          }
          className="w-full"
        />
      )}
      {task.status === 'DONE' && (
        <p className="text-success font-medium">
          Marked done. Your reward arrives tonight, unless someone calls you out first.
        </p>
      )}
      {task.status === 'FOILED' && (
        <p className="text-danger font-medium">Someone called you out. Today&apos;s task is foiled.</p>
      )}
      {error && <p className="text-danger">{error}</p>}
    </div>
  );
};

/** Everyone: call out a player you think is doing a secret task. Looks the same for both sides. */
export const CallOutCard: React.FC<{ bundle: GameBundle; copy: ThemeCopy }> = ({ bundle, copy }) => {
  const { config, public: pub, secret, myUid } = bundle;
  const [target, setTarget] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const me = pub.players[myUid];
  const alive = me?.status === 'ACTIVE' || me?.status === 'COMPROMISED';
  if (config.moleTasks === false || isDemo(pub.gameId) || !alive || !TASK_PHASES.has(pub.phase))
    return null;
  const used = Number(secret?.calloutsUsed || 0);
  const left = Math.max(0, CALLOUTS_PER_GAME - used);
  const calledToday = secret?.calloutDay === pub.day;
  const others = Object.values(pub.players).filter(
    (p) => p.uid !== myUid && (p.status === 'ACTIVE' || p.status === 'COMPROMISED')
  );
  return (
    <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2 text-xs">
      <div className="flex items-center gap-1.5 font-mono uppercase text-accent-2 font-bold">
        <Megaphone className="w-4 h-4" />
        Call it out ({left} of {CALLOUTS_PER_GAME} left)
      </div>
      <p className="text-[11px] text-ink-muted">
        Each day the {copy.hiddenFaction} get a secret task to sneak into real life or the group chat.
        Spot one? Call out who&apos;s doing it. If you&apos;re right, their task fails. Nobody is told who
        you called or whether you were right; the morning news only says whether any task was
        foiled.
      </p>
      {calledToday ? (
        <p className="text-success font-medium">Your call-out for today is in.</p>
      ) : left === 0 ? (
        <p className="text-ink-muted">You&apos;ve used your call-outs for this game.</p>
      ) : (
        <>
          <select
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            className="w-full rounded-lg border border-border bg-bg px-2.5 py-2 text-xs"
          >
            <option value="">Who are you calling out?</option>
            {others.map((p) => (
              <option key={p.uid} value={p.uid}>
                {p.displayName}
              </option>
            ))}
          </select>
          <PressHoldButton
            label={target ? `Call out ${pub.players[target]?.displayName}` : 'Pick someone first'}
            disabled={!target}
            variant="neutral"
            onConfirm={() =>
              target &&
              gameService
                .callOut(pub.gameId, target)
                .then(() => setNotice(null))
                .catch((e) => setNotice(e instanceof Error ? e.message : 'Could not call out'))
            }
            className="w-full"
          />
        </>
      )}
      {notice && <p className="text-danger">{notice}</p>}
    </div>
  );
};
