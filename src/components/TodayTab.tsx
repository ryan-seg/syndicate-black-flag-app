import React, { useEffect, useMemo, useState } from 'react';
import { Eye, MessageSquareQuote, Share2, Sparkles } from 'lucide-react';
import { WILDCARD_EVENTS } from '../config/events';
import { ROLES } from '../config/roles';
import { THEMES } from '../config/themes';
import { getActiveFeatures } from '../config/unlocks';
import { buildDispatchPayload } from '../services/dispatchPayload';
import { gameService } from '../services/gameService';
import { GameBundle } from '../types/game';
import { DangerMeter } from './DangerMeter';
import { DispatchModal } from './DispatchModal';
import { CheckInProgress } from './CheckInProgress';
import { CollapsibleCard } from './CollapsibleCard';
import { CallOutCard, PrizePotCard } from './SecretTasks';
import { AnswerReveals, ComebackBanner, SuspicionBoard } from './Extras';
import { GamePlanCard } from './GamePlanCard';
import { playerEvidence } from '../services/evidence';
import { InfoTip } from './InfoTip';
import { MissionRunner } from './MissionRunner';
import { OrganiserPanel } from './OrganiserPanel';
import { PressHoldButton } from './PressHoldButton';
import { TopActionBanner } from './TopActionBanner';
import { VoteRevealModal } from './VoteRevealModal';
import { compromisedPenaltyOn } from '../services/options';

interface TodayTabProps {
  bundle: GameBundle;
  coverIdActive: boolean;
}

export const TodayTab: React.FC<TodayTabProps> = ({ bundle, coverIdActive }) => {
  const { config, public: pub, secret, myUid, mySubmissions } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const features = getActiveFeatures(config, pub.day);
  const me = pub.players[myUid];
  // Rules version 4+: Compromised players earn no mission Gold, can't bid and can't use powers
  const heldBack = me?.status === 'COMPROMISED' && compromisedPenaltyOn(config);
  const dayHist = pub.history.days[String(pub.day)];
  const activeEvent = features.wildcards
    ? WILDCARD_EVENTS.find((e) => e.id === pub.activeEventId)
    : undefined;

  // undefined = nothing chosen yet (so nobody locks in a skip by accident); null = skipped (no vote)
  const [selectedVoteUid, setSelectedVoteUid] = useState<string | null | undefined>(
    pub.players[myUid]?.hasSubmittedPhase ? mySubmissions.voteTargetUid : undefined
  );
  // A new ballot each day: don't carry yesterday's pick over
  useEffect(() => {
    setSelectedVoteUid(pub.players[myUid]?.hasSubmittedPhase ? mySubmissions.voteTargetUid : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pub.day, pub.phase]);
  const [nightTargetUid, setNightTargetUid] = useState<string | null>(null);
  const [nightSecondUid, setNightSecondUid] = useState<string | null>(null);
  const [inspectorMode, setInspectorMode] = useState<'squad' | 'ballot'>('squad');
  const [useFlip, setUseFlip] = useState(false);
  const [lieLow, setLieLow] = useState(false);
  const [suspectPick, setSuspectPick] = useState<string | null>(null);
  const [auctionPerk, setAuctionPerk] = useState<'alibi' | 'extra_ballot' | 'leaked_tally' | null>(null);
  const [auctionBid, setAuctionBid] = useState<number>(50);
  const [gossipText, setGossipText] = useState('');
  const [showReveal, setShowReveal] = useState(false);
  const [showDispatch, setShowDispatch] = useState(false);

  const mySquad = pub.currentSquads.find((sq) => sq.memberUids.includes(myUid));
  const activeTargets = Object.values(pub.players).filter(
    (p) => (p.status === 'ACTIVE' || p.status === 'COMPROMISED') && p.uid !== myUid
  );

  const isHiddenView = secret?.faction === 'HIDDEN' && !coverIdActive;
  // Your own Gold: public mission pay plus any private secret-task Gold
  const myGold = (pub.players[myUid]?.dirtyCash ?? 0) + Number(secret?.bonusGold || 0);
  const myRole = secret ? ROLES[secret.roleId] : null;
  const isAlive = me?.status === 'ACTIVE' || me?.status === 'COMPROMISED';

  const dispatchPayload = useMemo(
    () => buildDispatchPayload(pub, copy, activeEvent?.title ?? null),
    [pub, copy, activeEvent]
  );

  // The private suspect pick: the same on every screen, so it gives nothing away. Tomorrow
  // morning an anonymous count of everyone's picks goes on the suspicion board.
  const suspectSelect = (
    <div>
      <label className="text-xs font-mono uppercase text-ink block mb-1 font-semibold">
        Who seems most suspicious right now?
        <InfoTip
          title="Private Suspect Pick"
          text="Everyone makes this pick at night. Nobody sees yours. Tomorrow morning the suspicion board shows how many picks each name got, never who picked whom. Accurate picks also count toward end-game awards."
        />
      </label>
      <p className="text-[11px] text-ink-muted mb-1.5">
        Private. It goes into tomorrow&apos;s anonymous suspicion board.
      </p>
      <select
        value={suspectPick ?? ''}
        onChange={(e) => setSuspectPick(e.target.value || null)}
        className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"
      >
        <option value="">Choose who you suspect most...</option>
        {activeTargets.map((p) => (
          <option key={p.uid} value={p.uid}>
            {p.displayName}
          </option>
        ))}
      </select>
    </div>
  );

  const scrollToAction = () => {
    const el = document.getElementById('phase-action-card');
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div className="space-y-4 pb-24">
      <DangerMeter value={pub.dangerMeter} theme={config.theme} tone={config.tone} />
      <PrizePotCard bundle={bundle} copy={copy} />
      <ComebackBanner bundle={bundle} copy={copy} />
      {(pub.phase === 'MIDDAY' || pub.phase === 'EVENING') && (
        <SuspicionBoard board={pub.history.days[String(pub.day - 1)]?.suspicionBoard} />
      )}
      {(pub.phase === 'EVENING' || pub.phase === 'NIGHT') && (
        <AnswerReveals results={Object.values(pub.history.days[String(pub.day)]?.squadResults || {})} />
      )}
      {(pub.phase === 'EVENING' || pub.phase === 'REVEAL' || pub.phase === 'NIGHT') &&
        (() => {
          const pending = pub.history.days[String(pub.day)]?.resultsPending;
          if (!pending) return null;
          const change = Number(pending.dangerChange || 0);
          return (
            <div className="rounded-xl border border-accent-2/60 bg-surface p-3.5 text-xs text-ink-muted">
              <p className="font-mono text-[11px] uppercase tracking-wider text-accent-2 font-bold mb-1">
                Mission results at dawn
              </p>
              <p>
                {change > 0
                  ? `Someone sabotaged a mission today: ${copy.dangerMeterName} rose ${change}%.`
                  : change < 0
                    ? `${copy.dangerMeterName} fell ${Math.abs(change)}% after today's missions.`
                    : `${copy.dangerMeterName} didn't move after today's missions.`}{' '}
                Which team was sabotaged, today&apos;s pay and any healing are revealed in the morning briefing.
              </p>
            </div>
          );
        })()}

      <TopActionBanner bundle={bundle} onPrimaryAction={scrollToAction} />

      <CheckInProgress pub={pub} nightName={copy.nightPhase} early={config.earlyAutoAdvance !== false} />

      <GamePlanCard bundle={bundle} copy={copy} />


      {(pub.phase === 'MORNING' || pub.phase === 'REVEAL') && (
        <button
          type="button"
          onClick={() => setShowDispatch(true)}
          className="w-full rounded-xl border border-accent-2/60 bg-surface-alt py-2.5 px-4 text-xs font-mono uppercase tracking-wider flex items-center justify-center gap-2 text-accent-2 hover:opacity-90"
        >
          <Share2 className="w-4 h-4" />
          Share {pub.phase === 'MORNING' ? copy.morningPhase : 'Reveal'} Dispatch to WhatsApp
        </button>
      )}

      {pub.phase === 'MORNING' && (() => {
        const prevHist = pub.day > 1 ? pub.history.days[String(pub.day - 1)] : undefined;
        const todayHist = pub.history.days[String(pub.day)];
        const failedSquads = prevHist
          ? Object.values(prevHist.squadResults || {})
              .filter((r) => r.outcome === 'SABOTAGED')
              .map((r) => r.name)
          : [];
        return (
          <CollapsibleCard
            storageKey={`${pub.gameId}_${pub.day}_catchup`}
            className="rounded-xl border border-accent-2/60 bg-surface p-3.5 text-xs"
            title={
              <span className="font-mono text-[11px] uppercase tracking-wider text-accent-2 font-bold">
                20-Second Morning Catch-Up (Day {pub.day})
              </span>
            }
          >
            <ul className="space-y-1 text-ink-muted">
              <li>
                <strong className="text-ink">Overnight:</strong>{' '}
                {prevHist?.nightSummary || 'First dawn — everyone survived the night.'}
              </li>
              {(prevHist?.suspicionBoard?.length ?? 0) > 0 && (
                <li>
                  <strong className="text-ink">Most suspected overnight:</strong>{' '}
                  <SuspicionBoard board={prevHist?.suspicionBoard} compact />
                </li>
              )}
              {prevHist?.eliminatedReason && (
                <li>
                  <strong className="text-ink">Yesterday&apos;s Vote:</strong>{' '}
                  {prevHist.eliminatedReason}
                </li>
              )}
              {prevHist && (
                <li>
                  <strong className="text-ink">Squad Outcomes:</strong>{' '}
                  {failedSquads.length > 0
                    ? `Sabotaged: ${failedSquads.join(', ')}`
                    : 'All squads passed clean'}
                  <AnswerReveals results={Object.values(prevHist.squadResults || {})} compact />
                </li>
              )}
              {(todayHist?.haunts?.length ?? 0) > 0 && (
                <li>
                  <strong className="text-ink">From beyond:</strong>{' '}
                  {(todayHist?.haunts ?? []).map((h, i) => (
                    <span key={i} className="block italic">
                      &ldquo;{h}&rdquo;
                    </span>
                  ))}
                </li>
              )}
              {prevHist?.moleTaskReport && (
                <li>
                  <strong className="text-ink">Secret tasks:</strong>{' '}
                  {/* Yes/no only: counts would hint how many Hidden are left */}
                  {[
                    prevHist.moleTaskReport.done > 0 ? 'at least one was pulled off' : null,
                    prevHist.moleTaskReport.foiled > 0 ? 'at least one was foiled by a call-out' : null,
                  ]
                    .filter(Boolean)
                    .join('; ')}
                </li>
              )}
              {config.prizePot !== false && prevHist && (
                <li>
                  <strong className="text-ink">Prize pot:</strong> {pub.prizePot ?? 0} {copy.currencyName}
                </li>
              )}
              <li>
                <strong className="text-ink">{copy.dangerMeterName}:</strong> {pub.dangerMeter}%
                {activeEvent ? ` • Wildcard: ${activeEvent.title}` : ''}
              </li>
            </ul>
          </CollapsibleCard>
        );
      })()}

      {features.newlyUnlockedToday.length > 0 && pub.phase === 'MORNING' && (
        <div className="rounded-xl border border-accent-2 bg-surface-alt p-3 text-xs">
          <span className="font-mono uppercase text-accent-2 font-bold">
            Unlocked Day {pub.day}:{' '}
          </span>
          <span className="text-ink">{features.newlyUnlockedToday.join(' • ')}</span>
        </div>
      )}

      {activeEvent && (
        <CollapsibleCard
          storageKey={`${pub.gameId}_${pub.day}_wildcard`}
          className="rounded-xl border border-accent-2/50 bg-surface p-3.5"
          title={
            <span className="flex items-center gap-1.5 text-xs font-mono uppercase text-accent-2 font-bold">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Daily Wildcard: {activeEvent.title}</span>
            </span>
          }
        >
          <p className="text-xs text-ink-muted">{activeEvent.description}</p>
          <p className="text-[11px] text-ink-muted mt-1">A one-day rule twist that affects everyone.</p>
        </CollapsibleCard>
      )}

      {config.theme === 'pirates' && features.signatureMechanic && pub.captainUid && (
        <div className="rounded-xl border border-border bg-surface p-3 flex items-center justify-between text-xs">
          <span className="font-mono uppercase text-ink-muted">
            At The Helm Today
            <InfoTip
              title="The Helm (Rotating Captain)"
              text="The Captain can swap crew between squads in the morning and breaks ties at the evening vote. Cannot serve two days in a row."
            />
          </span>
          <span className="font-bold text-accent-2">
            Capt. {pub.players[pub.captainUid]?.displayName}
          </span>
        </div>
      )}

      {me?.status === 'COMPROMISED' && (
        <div className="rounded-xl border border-danger bg-danger/10 p-3 text-xs text-danger font-medium">
          Status: {copy.compromisedStamp} —{' '}
          {Object.keys(pub.players).length <= 7
            ? 'You were attacked overnight and survived. One more attack and you are out. A clean mission on your team today heals you.'
            : 'You were attacked overnight and survived. One more attack and you are out. You can’t vote this evening unless a clean mission on your team heals you first.'}
          {heldBack && ' Until then you earn no mission Gold, your bids don’t count and your special power won’t work.'}
        </div>
      )}

      {features.gossip && dayHist && dayHist.gossipPrinted.length > 0 && (
        <CollapsibleCard
          storageKey={`${pub.gameId}_${pub.day}_gossip`}
          className="rounded-xl border border-border bg-surface p-3.5"
          title={
            <span className="flex items-center gap-1.5 text-xs font-mono uppercase text-accent-2">
              <MessageSquareQuote className="w-3.5 h-3.5" />
              {copy.gossipName} ({dayHist.gossipPrinted.length})
            </span>
          }
        >
          <div className="space-y-2">
            {dayHist.gossipPrinted.map((g, idx) => (
              <p key={idx} className="text-xs italic text-ink-muted border-l-2 border-accent-2 pl-2.5">
                “{g}”
              </p>
            ))}
          </div>
        </CollapsibleCard>
      )}

      {/* Phase Action Card */}
      <div id="phase-action-card" className="space-y-4">
        {pub.phase === 'MORNING' && (
          <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
            <h2 className="font-display text-lg font-bold">{copy.morningPhase}</h2>
            {dayHist?.nightSummary && (
              <p className="text-sm text-ink">{dayHist.nightSummary}</p>
            )}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="text-xs font-mono uppercase text-ink-muted">Today’s Squads</div>
                {config.theme === 'pirates' &&
                  pub.captainUid === myUid &&
                  pub.activeEventId !== 'storm_surge' &&
                  pub.currentSquads.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        // Rotate first member between squads so Captain can rebalance Voyage crews
                        const next = pub.currentSquads.map((sq) => ({
                          ...sq,
                          memberUids: [...sq.memberUids],
                        }));
                        const moved = next[0].memberUids.pop();
                        const moved2 = next[1].memberUids.pop();
                        if (moved) next[1].memberUids.push(moved);
                        if (moved2) next[0].memberUids.push(moved2);
                        gameService.assignSquads(pub.gameId, next);
                      }}
                      className="text-[11px] font-mono px-2 py-1 rounded border border-accent-2 text-accent-2"
                    >
                      Captain: Swap Crew
                    </button>
                  )}
              </div>
              {pub.currentSquads.map((sq) => (
                <div
                  key={sq.squadId}
                  className={`rounded-lg border p-2.5 text-xs ${
                    sq.memberUids.includes(myUid) ? 'border-accent-2 bg-surface-alt' : 'border-border bg-bg'
                  }`}
                >
                  <div className="font-semibold text-accent-2">
                    {sq.name}
                    {sq.memberUids.includes(myUid) && (
                      <span className="ml-1.5 text-[10px] font-mono uppercase text-ink">Your squad</span>
                    )}
                  </div>
                  <div className="text-ink-muted mt-0.5">
                    {sq.memberUids.map((u) => pub.players[u]?.displayName).join(', ')}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {pub.phase === 'MIDDAY' && isAlive && mySquad && (
          <MissionRunner bundle={bundle} squad={mySquad} coverIdActive={coverIdActive} />
        )}

        {(pub.phase === 'EVENING' || pub.phase === 'FINALE') &&
          (me?.status === 'ACTIVE' ||
            (me?.status === 'COMPROMISED' &&
              (pub.phase === 'FINALE' ||
                // Small tables (7 or fewer): Compromised players keep their vote
                Object.keys(pub.players).length <= 7 ||
                Object.values(pub.players).filter(
                  (p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED'
                ).length <= 3))) && (
          <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold">
                {pub.phase === 'FINALE' && config.firePitFinale
                  ? 'Fire-Pit Finale'
                  : `${copy.eveningPhase} Ballot`}
                <InfoTip
                  title={
                    pub.phase === 'FINALE' && config.firePitFinale
                      ? 'Fire-Pit Finale'
                      : copy.eveningPhase
                  }
                  text={
                    pub.phase === 'FINALE' && config.firePitFinale
                      ? 'Vote to End Game if you believe all Hidden players are gone, or pick a player to Banish Again. Ending unanimously reveals the winners; if any Hidden player remains, they win.'
                      : 'Vote secretly for the player you suspect is on the Hidden team. The player with the most votes is eliminated.'
                  }
                />
              </h2>
              {pub.phase === 'EVENING' && (() => {
                const maxBusy = config.maxBusyUses ?? 2;
                const usedBusy = me.busyUsesCount ?? 0;
                const capReached = !me.busyToday && usedBusy >= maxBusy;
                return (
                  <div className="flex items-center">
                    <button
                      type="button"
                      disabled={capReached}
                      onClick={() => gameService.toggleBusyToday(pub.gameId, myUid, me.busyToday)}
                      className={`text-[11px] font-mono px-2.5 py-1 rounded border disabled:opacity-45 ${
                        me.busyToday
                          ? 'border-accent-2 text-accent-2 bg-surface-alt'
                          : 'border-border text-ink-muted'
                      }`}
                    >
                      {me.busyToday
                        ? 'Away today (not voting)'
                        : capReached
                        ? `Away Cap (${usedBusy}/${maxBusy})`
                        : `Mark Away Today (${maxBusy - usedBusy} left)`}
                    </button>
                    <InfoTip
                      title="Busy Today (Away Today)"
                      text={`Tap this if you can't vote today (up to ${maxBusy} uses per game). Your vote is skipped without penalty and shows a neutral "Away Today" badge on the Roster.`}
                    />
                  </div>
                );
              })()}
            </div>

            {(pub.dangerMeter || 0) >= 100 && (
              <p className="rounded-lg border border-danger bg-danger/10 px-2.5 py-2 text-[11px] text-danger font-medium">
                <strong>Last chance:</strong> the {copy.dangerMeterName} is full. If this vote removes the
                last of {copy.hiddenFaction}, the {copy.loyalFaction} win. Otherwise {copy.hiddenFaction} win.
              </p>
            )}

            {pub.phase === 'EVENING' &&
              pub.day === 1 &&
              (config.rulesVersion ?? 1) >= 2 &&
              Object.keys(pub.players).length <= 6 && (
                <p className="rounded-lg border border-accent-2/50 bg-surface-alt px-2.5 py-2 text-[11px] text-ink">
                  <strong>Warning vote:</strong> in small games nobody leaves on Day 1. The player
                  with the most votes stays in but is put on notice as the table&apos;s top suspect.
                </p>
              )}

            {(!me.busyToday || pub.phase === 'FINALE') && (
              <>
                {me.hasSubmittedPhase && (
                  <p className="rounded-lg border border-success/50 bg-bg px-2.5 py-2 text-xs text-ink">
                    <strong className="text-success">Your vote is in:</strong>{' '}
                    {mySubmissions.voteTargetUid
                      ? pub.players[mySubmissions.voteTargetUid]?.displayName
                      : pub.phase === 'FINALE' && config.firePitFinale
                      ? 'End Game'
                      : 'no one (skipped)'}
                    . You can change it until the deadline.
                  </p>
                )}
                {config.evidenceAids && (
                  <p className="text-[11px] text-ink-muted">
                    Under each name: their recent squad results and past votes, from the public record.
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2">
                  {activeTargets.map((p) => {
                    const evidence = config.evidenceAids ? playerEvidence(pub, p.uid) : [];
                    return (
                      <button
                        key={p.uid}
                        type="button"
                        onClick={() => setSelectedVoteUid(p.uid)}
                        aria-pressed={selectedVoteUid === p.uid}
                        className={`rounded-lg border p-2.5 text-left text-xs transition ${
                          selectedVoteUid === p.uid
                            ? 'border-accent bg-surface-alt'
                            : 'border-border bg-bg'
                        }`}
                      >
                        <div
                          className={`text-sm ${
                            selectedVoteUid === p.uid ? 'font-bold text-ink' : 'font-semibold text-ink'
                          }`}
                        >
                          {pub.phase === 'FINALE' && config.firePitFinale
                            ? `Banish: ${p.displayName}`
                            : p.displayName}
                        </div>
                        {evidence.length > 0 ? (
                          <ul className="mt-1 space-y-0.5 text-[10.5px] leading-snug">
                            {evidence.map((e, i) => (
                              <li
                                key={i}
                                className={
                                  e.tone === 'bad'
                                    ? 'text-danger'
                                    : e.tone === 'good'
                                    ? 'text-success'
                                    : 'text-ink-muted'
                                }
                              >
                                {e.text}
                              </li>
                            ))}
                          </ul>
                        ) : config.evidenceAids ? (
                          <div className="mt-1 text-[10.5px] text-ink-muted">No record yet</div>
                        ) : null}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setSelectedVoteUid(null)}
                    className={`rounded-lg border p-2.5 text-left text-xs transition ${
                      selectedVoteUid === null
                        ? 'border-accent-2 bg-surface-alt font-bold'
                        : 'border-border bg-bg text-ink-muted'
                    }`}
                  >
                    {pub.phase === 'FINALE' && config.firePitFinale
                      ? 'End Game (No Banish)'
                      : 'Skip: vote for no one'}
                  </button>
                </div>

                <PressHoldButton
                  disabled={selectedVoteUid === undefined}
                  label={
                    selectedVoteUid === undefined
                      ? 'Pick a name (or skip) first'
                      : selectedVoteUid
                      ? `${me.hasSubmittedPhase ? 'Change vote to' : 'Lock vote:'} ${pub.players[selectedVoteUid]?.displayName}`
                      : pub.phase === 'FINALE' && config.firePitFinale
                      ? 'Lock Vote: End Game'
                      : 'Lock in: no vote'
                  }
                  onConfirm={() =>
                    selectedVoteUid !== undefined &&
                    gameService.submitVote(
                      pub.gameId,
                      pub.day,
                      myUid,
                      selectedVoteUid,
                      mySubmissions.voteChangesCount
                    )
                  }
                  className="w-full"
                />
              </>
            )}
          </div>
        )}

        {pub.phase === 'REVEAL' && (
          <div className="rounded-xl border border-accent bg-surface p-4 space-y-3 text-center">
            <h2 className="font-display text-lg font-bold">{copy.eveningPhase} Results Ready</h2>
            <p className="text-xs text-ink-muted">
              Watch ballots flip one-by-one before the final tally is revealed.
            </p>
            <button
              type="button"
              onClick={() => setShowReveal(true)}
              className="w-full rounded-lg bg-accent text-white font-semibold py-2.5 text-sm flex items-center justify-center gap-2"
            >
              <Eye className="w-4 h-4" />
              Open Staggered Vote Reveal
            </button>
          </div>
        )}

        {pub.phase === 'NIGHT' && isAlive && (
          <div className="rounded-xl border border-border bg-surface p-4 space-y-4">
            <div>
              <div className="text-xs font-mono uppercase text-accent-2">{copy.nightPhase} Check-In</div>
              <h2 className="font-display text-lg font-bold">
                Night choices
              </h2>
              <p className="text-xs text-ink-muted mt-1">
                Every surviving player completes this screen to preserve stealth parity.
              </p>
              {/* Shown to everyone, so it gives nothing away */}
              <p className="text-[11px] text-ink-muted mt-1">
                Using Cover ID? Turn it off (tap the logo) before you lock in tonight.
              </p>
            </div>

            {mySubmissions.nightSubmitted ? (
              <div className="text-sm text-success font-medium">
                Night check-in recorded.
              </div>
            ) : (
              <>
                {isHiddenView ? (
                  <div className="space-y-2.5">
                    <label className="text-xs font-mono uppercase text-ink block font-semibold">
                      {useFlip ? 'Who do you recruit tonight?' : 'Who is your target tonight?'}
                    </label>
                    {(pub.flipUnlocked || pub.recruitOpen) && (
                      <div className="space-y-1.5">
                        <div className="grid grid-cols-2 gap-2">
                          {([false, true] as const).map((recruit) => (
                            <button
                              key={String(recruit)}
                              type="button"
                              onClick={() => setUseFlip(recruit)}
                              className={`rounded-lg border px-2 py-2 text-xs font-semibold ${
                                useFlip === recruit
                                  ? 'border-accent-2 bg-surface-alt text-ink'
                                  : 'border-border bg-bg text-ink-muted'
                              }`}
                            >
                              {recruit ? 'Recruit them' : 'Take them out'}
                            </button>
                          ))}
                        </div>
                        <p className="text-[11px] text-ink-muted">
                          {useFlip
                            ? `Recruiting turns your target to your side instead of a hit tonight. It needs most of your team to agree.${
                                pub.recruitsLeft ? ` Recruits left this game: ${pub.recruitsLeft}.` : ''
                              }${
                                pub.recruitSpotlightUid
                                  ? ` ${pub.players[pub.recruitSpotlightUid]?.displayName ?? 'Today\'s most-voted player'} is under the spotlight after today's vote and can't be recruited.`
                                  : ''
                              }`
                            : 'A normal night hit on your target.'}
                        </p>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      {activeTargets.map((p) => (
                        <button
                          key={p.uid}
                          type="button"
                          onClick={() => {
                            setNightTargetUid(p.uid);
                            setLieLow(false);
                          }}
                          className={`rounded-lg border p-2 text-xs text-left ${
                            nightTargetUid === p.uid && !lieLow
                              ? 'border-accent-2 bg-surface-alt font-bold'
                              : 'border-border bg-bg text-ink-muted'
                          }`}
                        >
                          {p.displayName}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setLieLow(true);
                        setNightTargetUid(null);
                        setUseFlip(false);
                      }}
                      className={`w-full rounded-lg border border-dashed p-2 text-xs text-left ${
                        lieLow ? 'border-accent-2 bg-surface-alt font-bold' : 'border-border bg-bg text-ink-muted'
                      }`}
                    >
                      Lie low tonight (no hit)
                      <span className="block font-normal text-[11px] text-ink-muted">
                        Everyone just sees a quiet night. Useful in small games, where every hit narrows down who
                        you are.
                      </span>
                    </button>
                    {suspectSelect}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {suspectSelect}

                    {features.specialists && myRole && myRole.singleUse && !secret?.powerUsed && !coverIdActive && (
                      <div className="rounded-lg border border-accent-2/50 bg-bg p-3 space-y-2">
                        <div className="text-xs font-mono uppercase text-accent-2 font-bold">
                          1x Power: {myRole.name}
                        </div>
                        <p className="text-xs text-ink-muted">{myRole.abilityText}</p>
                        {heldBack && (
                          <p className="text-xs text-danger">
                            You're injured, so your power won't work tonight. You keep it for later.
                          </p>
                        )}
                        {myRole.archetype === 'inspector' && (
                          <select
                            value={inspectorMode}
                            onChange={(e) =>
                              setInspectorMode(e.target.value as 'squad' | 'ballot')
                            }
                            className="w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs"
                          >
                            <option value="squad">Count Hidden in Target’s Squad</option>
                            <option value="ballot">Inspect 1 Player’s Private Ballot</option>
                          </select>
                        )}
                        <select
                          value={nightTargetUid ?? ''}
                          onChange={(e) => setNightTargetUid(e.target.value || null)}
                          className="w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs"
                        >
                          <option value="">Skip power tonight</option>
                          {activeTargets.map((p) => (
                            <option key={p.uid} value={p.uid}>
                              Target: {p.displayName}
                            </option>
                          ))}
                        </select>
                        {myRole.archetype === 'comparator' && nightTargetUid && (
                          <select
                            value={nightSecondUid ?? ''}
                            onChange={(e) => setNightSecondUid(e.target.value || null)}
                            className="w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs"
                          >
                            <option value="">Select 2nd player to compare...</option>
                            {activeTargets
                              .filter((p) => p.uid !== nightTargetUid)
                              .map((p) => (
                                <option key={p.uid} value={p.uid}>
                                  Compare with: {p.displayName}
                                </option>
                              ))}
                          </select>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Signature Currency Spend: The Armoury (Gold) / The Envelope (Dirty Cash) / Smuggler's Cove (Doubloons) */}
                {features.signatureMechanic && (
                    <div className="rounded-lg border border-border bg-bg p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs font-mono">
                        <span className="text-accent-2 uppercase font-bold">
                          {config.theme === 'traitors'
                            ? 'The Armoury (Blind Bid)'
                            : config.theme === 'pirates'
                            ? "Smuggler's Cove (Spend)"
                            : 'The Envelope (Blind Bid)'}
                          <InfoTip
                            title={
                              config.theme === 'traitors'
                                ? 'The Armoury'
                                : config.theme === 'pirates'
                                ? "Smuggler's Cove"
                                : 'The Envelope'
                            }
                            text={
                              config.theme === 'traitors'
                                ? 'Spend Gold earned from clean missions to bid blindly for a Shield, Dagger, or Whisper. Highest bidder per relic wins.'
                                : config.theme === 'pirates'
                                ? "Spend Doubloons at Smuggler's Cove on Extra Helm Votes, a Spyglass, or Safe Harbour. Highest bidder per item wins."
                                : 'Spend Dirty Cash earned from unsabotaged (clean) missions to bid blindly on a one-use perk. Highest bidder per perk wins; losing bids are refunded.'
                            }
                          />
                        </span>
                        <span className="text-ink-muted">
                          {copy.currencyName}: {myGold}
                        </span>
                      </div>
                      {heldBack && (
                        <p className="text-xs text-danger">
                          You're injured, so a bid tonight won't count. No Gold is spent.
                        </p>
                      )}
                      <select
                        value={auctionPerk ?? ''}
                        onChange={(e) =>
                          setAuctionPerk((e.target.value as typeof auctionPerk) || null)
                        }
                        className="w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs"
                      >
                        <option value="">No bid tonight</option>
                        <option value="alibi">
                          {config.theme === 'traitors'
                            ? 'Shield (Blocks 1 Night Hit)'
                            : config.theme === 'pirates'
                            ? 'Safe Harbour (Personal Night Protection)'
                            : 'Alibi (Night Protection)'}
                        </option>
                        <option value="extra_ballot">
                          {config.theme === 'traitors'
                            ? 'Dagger (+1 Round Table Vote)'
                            : config.theme === 'pirates'
                            ? 'Extra Helm Votes (+1 Vote Weight)'
                            : 'Extra Ballot (+1 Vote Weight)'}
                        </option>
                        <option value="leaked_tally">
                          {config.theme === 'traitors'
                            ? 'Whisper (Count Traitors in a Random Squad)'
                            : config.theme === 'pirates'
                            ? 'Spyglass (Count Spies in a Random Squad)'
                            : 'Leaked Squad Tally'}
                        </option>
                      </select>
                      {auctionPerk && (
                        <input
                          type="number"
                          min={10}
                          max={myGold}
                          step={10}
                          value={auctionBid}
                          onChange={(e) => setAuctionBid(Number(e.target.value))}
                          className="w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-mono"
                        />
                      )}
                    </div>
                  )}

                <PressHoldButton
                  label="Lock Night Check-In"
                  variant="accent"
                  onConfirm={() =>
                    gameService.submitNight(pub.gameId, pub.day, myUid, {
                      targetUid: nightTargetUid,
                      secondTargetUid: nightSecondUid,
                      inspectorMode,
                      useFlip,
                      suspectPick,
                      // The number box doesn't stop typing more than you have; the rules would reject it
                      auctionAmount: auctionPerk
                        ? Math.max(0, Math.min(auctionBid, myGold))
                        : 0,
                      auctionPerk,
                    })
                  }
                  className="w-full"
                />
              </>
            )}
          </div>
        )}
      </div>

      {/* Anonymous Gossip Submission */}
      {features.gossip && isAlive && !mySubmissions.gossipSubmitted && pub.day >= 1 && (
        <CollapsibleCard
          storageKey={`${pub.gameId}_${pub.day}_whisper`}
          className="rounded-xl border border-border bg-surface p-3.5"
          title={
            <span className="text-xs font-mono uppercase text-ink-muted">
              Optional: send anonymous {copy.gossipName}
            </span>
          }
        >
          <div className="space-y-2.5">
          <p className="text-[11px] text-ink-muted">
            Plant a genuine suspicion, a tip from today’s mission, or a bluff—2 to 3 random notes appear anonymously tomorrow morning.
          </p>
          <div className="space-y-1">
            <div className="text-[10px] font-mono uppercase text-accent-2">
              Example ideas (tap to fill & edit):
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(config.theme === 'traitors'
                ? [
                    'Squad 1 went very quiet right before the mission was sabotaged.',
                    'Watch who switched their Round Table vote at the last minute.',
                    'Two people defended each other way too fast in WhatsApp today.',
                  ]
                : config.theme === 'pirates'
                ? [
                    'Someone steered our Voyage straight into sabotage today.',
                    'Keep an eye on who pushed hardest to take The Helm.',
                    'Two crewmates have been covering for each other at Parley.',
                  ]
                : [
                    'Someone on today’s Job stalled right before the numbers went bad.',
                    'Notice who stayed silent at the Sit-Down until votes locked?',
                    'Two people have been voting together since Day 1.',
                  ]
              ).map((example, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setGossipText(example)}
                  className="text-left text-[11px] rounded-lg border border-border bg-bg hover:bg-surface-alt px-2.5 py-1 text-ink-muted transition"
                >
                  “{example}”
                </button>
              ))}
            </div>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              maxLength={100}
              value={gossipText}
              onChange={(e) => setGossipText(e.target.value)}
              placeholder={`Write your anonymous ${copy.gossipName.toLowerCase()}...`}
              className="flex-1 rounded-lg border border-border bg-bg px-3 py-2 text-xs text-ink"
            />
            <button
              type="button"
              onClick={() => {
                if (gossipText.trim()) {
                  gameService.submitGossip(pub.gameId, pub.day, myUid, gossipText);
                  setGossipText('');
                }
              }}
              className="rounded-lg bg-surface-alt border border-border px-3 py-2 text-xs font-semibold"
            >
              Send
            </button>
          </div>
          </div>
        </CollapsibleCard>
      )}

      <CallOutCard bundle={bundle} copy={copy} />

      <OrganiserPanel bundle={bundle} />

      <VoteRevealModal
        open={showReveal}
        onClose={() => setShowReveal(false)}
        bundle={bundle}
        dayHistory={dayHist}
      />

      <DispatchModal
        open={showDispatch}
        onClose={() => setShowDispatch(false)}
        bundle={bundle}
        payload={dispatchPayload}
      />
    </div>
  );
};
