import React, { useState } from 'react';
import { CheckCircle2, Hourglass, Shuffle } from 'lucide-react';
import type { MissionDefinition } from '../config/missions';
import { gameService } from '../services/gameService';
import { GameBundle, SquadAssignment, ThemeId } from '../types/game';
import { PressHoldButton } from './PressHoldButton';

const CARD_NAMES: Record<ThemeId, { clean: string; dirty: string; noun: string }> = {
  traitors: { clean: 'Honest letter', dirty: 'Forged letter', noun: 'letter' },
  mafia: { clean: 'Clean envelope', dirty: 'Marked envelope', noun: 'envelope' },
  pirates: { clean: 'Dry keg', dirty: 'Soaked keg', noun: 'keg' },
};

const CardButton: React.FC<{
  card: 'C' | 'D';
  names: { clean: string; dirty: string };
  selected: boolean;
  onClick: () => void;
  selectedLabel: string;
}> = ({ card, names, selected, onClick, selectedLabel }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={selected}
    className={`flex-1 rounded-lg border-2 px-2 py-4 text-center text-xs font-semibold transition ${
      selected ? 'border-accent bg-accent/10 text-ink' : 'border-border bg-bg text-ink'
    }`}
  >
    <span className={`block text-lg ${card === 'C' ? 'text-success' : 'text-danger'}`}>{card === 'C' ? '✓' : '✗'}</span>
    {card === 'C' ? names.clean : names.dirty}
    {selected && <span className="block mt-1 text-[10px] font-mono uppercase text-accent">{selectedLabel}</span>}
  </button>
);

/** The handoff: the courier throws one card away and passes two, the receiver plays one, lookouts pick who they trust. */
export const HandoffMission: React.FC<{
  bundle: GameBundle;
  squad: SquadAssignment;
  mission: MissionDefinition;
  closesAt: string;
  coverIdActive: boolean;
}> = ({ bundle, squad, mission, closesAt, coverIdActive }) => {
  const { public: pub, secret, myUid, mySubmissions, config } = bundle;
  const names = CARD_NAMES[config.theme] ?? CARD_NAMES.traitors;
  const [pick, setPick] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const pair = squad.handoff;
  const name = (uid?: string) => (uid ? pub.players[uid]?.displayName ?? 'Someone' : 'Someone');
  const mine = secret?.handoff && secret.handoff.day === pub.day && secret.handoff.squadId === squad.squadId ? secret.handoff : null;
  const role: 'courier' | 'receiver' | 'lookout' =
    pair?.courierUid === myUid ? 'courier' : pair?.receiverUid === myUid ? 'receiver' : 'lookout';
  const submitted = mySubmissions.missionSubmitted && !editing;

  const header = (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-base font-bold">{mission.title}</h3>
        <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase text-ink-muted">
          <Shuffle className="w-3.5 h-3.5" /> Handoff
        </span>
      </div>
      <p className="text-xs text-ink-muted">{mission.brief}</p>
      {pair && (
        <p className="text-xs text-ink">
          <strong>{name(pair.courierUid)}</strong> passes two {names.noun}s to <strong>{name(pair.receiverUid)}</strong>, who plays one.
          Every set of three has at least one good {names.noun}, so two honest players can always play it safe.
        </p>
      )}
    </div>
  );
  const wrap = (body: React.ReactNode) => (
    <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
      {header}
      {body}
    </div>
  );

  if (!pair) return wrap(<p className="text-sm text-ink-muted">This mission is still being set up. Check back in a moment.</p>);
  if (coverIdActive && role !== 'lookout') {
    return wrap(<p className="text-sm text-ink-muted">Turn Cover ID off to see your {names.noun}s.</p>);
  }

  const lock = (choice: string) =>
    gameService.submitMission(pub.gameId, pub.day, myUid, choice, false).then(() => {
      setEditing(false);
      setPick(null);
    });

  // ---- Courier: throw one away, pass two (final) ----
  if (role === 'courier') {
    if (mySubmissions.missionSubmitted) {
      return wrap(
        <p className="text-sm text-ink flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
          You passed two {names.noun}s to {name(pair.receiverUid)}. They choose which one to play. Your pass is final.
        </p>
      );
    }
    const hand = mine?.hand ?? [];
    return wrap(
      <>
        <p className="text-sm font-semibold text-ink">
          Your three {names.noun}s. Tap the one to throw away; the other two go to {name(pair.receiverUid)}.
        </p>
        <div className="flex gap-2">
          {hand.map((c, i) => (
            <CardButton key={i} card={c} names={names} selected={pick === i} onClick={() => setPick(i)} selectedLabel="Throw away" />
          ))}
        </div>
        <p className="text-[11px] text-ink-muted">
          Nobody else ever sees what you were dealt. Once you pass, {name(pair.receiverUid)} gets an alert.
        </p>
        <PressHoldButton
          label={pick === null ? `Pick a ${names.noun} to throw away first` : `Pass two to ${name(pair.receiverUid)}`}
          variant="accent"
          disabled={pick === null}
          onConfirm={() => (pick === null ? Promise.resolve() : lock(`DISCARD:${pick}`))}
          className="w-full"
        />
      </>
    );
  }

  // ---- Receiver: wait, then play one (can change until the close) ----
  if (role === 'receiver') {
    const hand = mine?.hand ?? null;
    if (!hand) {
      return wrap(
        <p className="text-sm text-ink flex items-start gap-2">
          <Hourglass className="w-4 h-4 text-ink-muted shrink-0 mt-0.5" />
          Waiting for {name(pair.courierUid)} to pass you two {names.noun}s. You&apos;ll get an alert when they arrive. If they
          don&apos;t pass by {closesAt}, one is thrown away at random.
        </p>
      );
    }
    if (submitted) {
      return wrap(
        <>
          <p className="text-sm text-ink flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
            Your {names.noun} is played. You can change it until {closesAt}.
          </p>
          <button type="button" onClick={() => setEditing(true)} className="w-full rounded-lg border border-border bg-bg py-2 text-xs font-semibold text-ink">
            Change my {names.noun}
          </button>
        </>
      );
    }
    return wrap(
      <>
        <p className="text-sm font-semibold text-ink">{name(pair.courierUid)} passed you these two. Tap the one to play.</p>
        <div className="flex gap-2">
          {hand.map((c, i) => (
            <CardButton key={i} card={c} names={names} selected={pick === i} onClick={() => setPick(i)} selectedLabel="Play this" />
          ))}
        </div>
        <PressHoldButton
          label={pick === null ? `Pick a ${names.noun} first` : `Play this ${names.noun}`}
          variant="accent"
          disabled={pick === null}
          onConfirm={() => (pick === null ? Promise.resolve() : lock(`PLAY:${pick}`))}
          className="w-full"
        />
        {editing && (
          <button type="button" onClick={() => setEditing(false)} className="w-full text-xs text-ink-muted underline">
            Keep my earlier choice
          </button>
        )}
      </>
    );
  }

  // ---- Lookout: who do you trust more? ----
  const trusted = String(mySubmissions.missionChoice ?? '').replace(/^TRUST:/, '');
  if (submitted) {
    return wrap(
      <>
        <p className="text-sm text-ink flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
          You&apos;re keeping watch. You trust {name(trusted)} more. You can change it until {closesAt}.
        </p>
        <button type="button" onClick={() => setEditing(true)} className="w-full rounded-lg border border-border bg-bg py-2 text-xs font-semibold text-ink">
          Change my answer
        </button>
      </>
    );
  }
  const options = [pair.courierUid, pair.receiverUid];
  return wrap(
    <>
      <p className="text-sm font-semibold text-ink">You&apos;re a lookout today. Who do you trust more with the {names.noun}s?</p>
      <div className="flex gap-2">
        {options.map((uid, i) => (
          <button
            key={uid}
            type="button"
            onClick={() => setPick(i)}
            aria-pressed={pick === i}
            className={`flex-1 rounded-lg border-2 px-2 py-3 text-sm font-semibold ${pick === i ? 'border-accent bg-accent/10' : 'border-border bg-bg'}`}
          >
            {name(uid)}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-ink-muted">Shown to everyone once missions close. You still get paid if the mission comes back clean.</p>
      <PressHoldButton
        label={pick === null ? 'Pick a name first' : `Lock in: I trust ${name(options[pick])}`}
        variant="accent"
        disabled={pick === null}
        onConfirm={() => (pick === null ? Promise.resolve() : lock(`TRUST:${options[pick]}`))}
        className="w-full"
      />
    </>
  );
};
