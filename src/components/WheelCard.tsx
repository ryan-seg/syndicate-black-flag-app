import React, { useState } from 'react';
import { LoaderPinwheel } from 'lucide-react';
import type { SpinKind, WheelSpin } from '../../server/src/game/wheel.ts';
import type { GameBundle } from '../types/game';
import { ModalSheet } from './ModalSheet';
import { NameWheel } from './NameWheel';
import { markSpinSeen, spinSeen, todaysSpins } from '../services/wheel';

const TITLES: Record<SpinKind, string> = {
  leader: 'Tomorrow’s leader',
  team: 'Today’s team',
  prize: 'Mystery Prize',
  finale: 'Final tie-break',
  hotspot: 'Hot Spot',
  mission: 'Today’s mission',
};

/**
 * Today's public draws. `show="new"` lists the ones this phone hasn't watched, for the top of the
 * screen; `show="seen"` lists the rest with their results.
 */
export const WheelCard: React.FC<{
  bundle: GameBundle;
  show: 'new' | 'seen';
  onSeen: () => void;
  onPickTeam: () => void;
}> = ({
  bundle,
  show,
  onSeen,
  onPickTeam,
}) => {
  const { public: pub, myUid } = bundle;
  const [open, setOpen] = useState<WheelSpin | null>(null);
  const [landed, setLanded] = useState(false);
  const spins = todaysSpins(pub);
  if (spins.length === 0) return null;
  const nameOf = (u: string) => (u === myUid ? 'You' : pub.players[u]?.displayName ?? 'Someone');
  const mine = Boolean(open?.winners.includes(myUid));
  const close = () => {
    // Closing early still counts: the result is on the card
    if (open) markSpinSeen(pub.gameId, open);
    setOpen(null);
    onSeen();
  };
  const note = (s: WheelSpin): string => {
    if (s.kind === 'leader') {
      return mine
        ? 'You pick tomorrow’s team, and everyone sees who you choose.'
        : 'They pick tomorrow’s team, and everyone sees who they choose.';
    }
    if (s.kind === 'hotspot') {
      return mine
        ? 'You’re on the spot. Your question and secret card are in today’s mission.'
        : 'They’re on the spot. Their question is in today’s mission.';
    }
    if (s.kind === 'team') return 'The leader’s team had places to fill, so the wheel chose.';
    return mine
      ? 'You won! Find out what it is under My Secret Rewards in your private tab. Tell the group the truth, lie, or say nothing.'
      : 'Only they know what they won. Ask them, but they don’t have to tell the truth.';
  };

  return (
    <>
      {spins.map((s) => {
        const seen = spinSeen(pub.gameId, s);
        if (seen !== (show === 'seen')) return null;
        return (
          <button
            key={`${s.kind}_${s.at}`}
            type="button"
            onClick={() => {
              setLanded(false);
              setOpen(s);
            }}
            className={`w-full flex items-center gap-2 rounded-xl border px-3 text-left text-xs transition ${
              seen ? 'border-border bg-surface py-2' : 'border-accent-2 bg-surface-alt py-3'
            }`}
          >
            <LoaderPinwheel className="w-4 h-4 shrink-0 text-accent-2" />
            <span className="min-w-0 flex-1 truncate text-ink">
              <strong>{TITLES[s.kind]}:</strong> {seen ? s.winners.map(nameOf).join(', ') : 'the wheel has spun'}
            </span>
            <span className={seen ? 'text-[11px] text-ink-muted' : 'font-semibold text-accent-2'}>
              {seen ? 'Replay' : 'Watch'}
            </span>
          </button>
        );
      })}
      <ModalSheet
        open={open !== null}
        onClose={close}
        title={open ? TITLES[open.kind] : ''}
        subtitle="Everyone sees the same spin"
      >
        {open && (
          <>
            <NameWheel
              key={open.at}
              spin={open}
              nameOf={nameOf}
              onDone={() => {
                markSpinSeen(pub.gameId, open);
                setLanded(true);
              }}
            />
            {landed && <p className="text-xs text-center text-ink-muted">{note(open)}</p>}
            {landed && (
              <button
                type="button"
                onClick={() => {
                  close();
                  if (open.kind === 'leader' && mine) onPickTeam();
                }}
                className="w-full rounded-lg bg-accent text-white font-semibold py-2 text-xs"
              >
                {open.kind === 'leader' && mine ? 'Pick the team' : 'Done'}
              </button>
            )}
          </>
        )}
      </ModalSheet>
    </>
  );
};
