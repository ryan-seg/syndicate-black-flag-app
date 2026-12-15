import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Coins, Megaphone, Target } from 'lucide-react';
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

/** Whether the optional call-out is open to this player right now */
export function callOutsAvailable(bundle: GameBundle): boolean {
  const { config, public: pub, myUid } = bundle;
  const me = pub.players[myUid];
  const alive = me?.status === 'ACTIVE' || me?.status === 'COMPROMISED';
  return config.moleTasks !== false && !isDemo(pub.gameId) && alive && TASK_PHASES.has(pub.phase);
}

/** Call-outs left this game, for a one-line preview */
export function callOutsLeft(bundle: GameBundle): number {
  return Math.max(0, CALLOUTS_PER_GAME - Number(bundle.secret?.calloutsUsed || 0));
}

/**
 * Everyone: an optional call-out if you think someone is secretly doing a Traitor task. It is not
 * part of the mission, so it starts folded away with a plain explanation, and looks the same for
 * both sides.
 */
export const CallOutCard: React.FC<{ bundle: GameBundle; copy: ThemeCopy; bare?: boolean }> = ({
  bundle,
  copy,
  bare,
}) => {
  const { public: pub, secret, myUid } = bundle;
  const [target, setTarget] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [openState, setOpen] = useState(false);
  const open = bare || openState;
  if (!callOutsAvailable(bundle)) return null;
  const used = Number(secret?.calloutsUsed || 0);
  const left = Math.max(0, CALLOUTS_PER_GAME - used);
  const calledToday = secret?.calloutDay === pub.day;
  const others = Object.values(pub.players).filter(
    (p) => p.uid !== myUid && (p.status === 'ACTIVE' || p.status === 'COMPROMISED')
  );
  return (
    <div className={bare ? 'space-y-2 text-xs' : 'rounded-xl border border-dashed border-border bg-surface p-3.5 space-y-2 text-xs'}>
      {!bare && (
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 text-left"
      >
        <span className="flex items-center gap-1.5 text-ink">
          <Megaphone className="w-4 h-4 text-ink-muted shrink-0" />
          <span>
            <strong>Optional: noticed someone acting strangely?</strong>
            <span className="block text-[11px] text-ink-muted">
              Not part of the mission. {left} of {CALLOUTS_PER_GAME} call-outs left this game.
            </span>
          </span>
        </span>
        {open ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
      </button>
      )}
      {open && (
        <>
          <p className="text-[11px] text-ink-muted">
            Each day the {copy.hiddenFaction} are secretly given a small task, like a dare, to pull off in
            real life or the group chat, such as getting someone to say a certain word or steering the chat onto an odd
            topic. If you think you&apos;ve spotted someone doing one, call them out here. If you&apos;re
            right, their task fails. You don&apos;t have to use this, and nobody is told who you called
            or whether you were right.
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
                <option value="">Who seemed to be up to something?</option>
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
        </>
      )}
    </div>
  );
};
