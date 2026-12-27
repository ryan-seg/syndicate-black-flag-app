import { causeUnknown } from '../services/missionResult';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  CalendarDays,
  CheckCircle2,
  Copy,
  Eye,
  Megaphone,
  MessageCircleQuestion,
  Newspaper,
  Search,
  Send,
  Share2,
  ShieldAlert,
  Sparkles,
  Target,
  Unlock,
  Users,
} from 'lucide-react';
import { WILDCARD_EVENTS } from '../config/events';
import { ROLES } from '../config/roles';
import { THEMES } from '../config/themes';
import { isOneVoteFinale, namesPerBallot } from '../../server/src/game/finalVote.ts';
import { VOTE_REASON_MAX, cleanVoteReason, voteReasonsOpen } from '../../server/src/game/voteReasons.ts';
import { blindEliminationsOn } from '../../server/src/setupRules.ts';
import { dayOneLean } from '../../server/src/game/rulesV11.ts';
import { eveningSummary } from '../services/talkStarters';
import { ReadsCard } from './ReadsCard';
import { getActiveFeatures, hasDangerMeter, isV10, isV11 } from '../config/unlocks';
import { buildClues } from '../services/clues';
import { buildDispatchPayload } from '../services/dispatchPayload';
import { gameService } from '../services/gameService';
import type { AuctionPerk, GameBundle, ToolAction } from '../types/game';
import { DangerMeter } from './DangerMeter';
import { DispatchModal } from './DispatchModal';
import { CheckInProgress } from './CheckInProgress';
import { AnswerReveals, SuspicionBoard } from './Extras';
import { GamePlanCard, gamePlanHeadline } from './GamePlanCard';
import { InfoList, type InfoItem } from './InfoList';
import { checkInStatus } from '../services/checkIns';
import { playerEvidence } from '../services/evidence';
import { InfoTip } from './InfoTip';
import { FinaleCard } from './FinaleCards';
import { DraftCard, draftMatters, ObserverCard } from './MissionSquad';
import { FakeArtistGallery } from './FakeArtistPad';
import { WiretapPlayer } from './WiretapPlayer';
import { MeetingCard } from './MeetingCard';
import { MissionLeadCard } from './MissionLeadCard';
import { TeamLeaderCard } from './TeamLeaderCard';
import { WheelCard } from './WheelCard';
import { plainReceipt } from '../services/plainWords';
import { MissionIntro, introWaiting } from './MissionIntro';
import { spinOf, spinSeen } from '../services/wheel';
import { MissionRunner } from './MissionRunner';
import { ModalSheet } from './ModalSheet';
import { HiddenNightPlan, type HiddenPlan, livingShortlist, readyToolAction, ShortlistCard, ToolPicker } from './NightActions';
import { NotableEventModal } from './NotableEventModal';
import { OrganiserPanel } from './OrganiserPanel';
import { PressHoldButton } from './PressHoldButton';
import { ReadyCheckStartCard } from './ReadyCheckModal';
import { TopActionBanner } from './TopActionBanner';
import { VoteRevealModal } from './VoteRevealModal';
import { themeizeText } from '../services/wording';
import { PlayerAvatar } from './PlayerAvatar';

interface TodayTabProps {
  bundle: GameBundle;
  coverIdActive: boolean;
  onOpenGuide?: () => void;
  onOpenRole?: () => void;
}

export const TodayTab: React.FC<TodayTabProps> = ({
  bundle,
  coverIdActive,
  onOpenGuide,
}) => {
  const { config, public: pub, secret, myUid, mySubmissions } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const features = getActiveFeatures(config, pub.day);
  const me = pub.players[myUid];
  const dayHist = pub.history.days[String(pub.day)];
  const activeEvent = features.wildcards
    ? WILDCARD_EVENTS.find((e) => e.id === pub.activeEventId)
    : undefined;

  const firePitRunoffUids =
    pub.phase === 'FINALE' &&
    (config.firePitFinale || pub.endgameMode === 'fire_pit') &&
    Array.isArray(pub.firePitRunoffUids) &&
    pub.firePitRunoffUids.length > 1
      ? pub.firePitRunoffUids
      : null;
  const eveningRunoffUids =
    pub.phase === 'EVENING' && Array.isArray(pub.eveningRunoffUids) && pub.eveningRunoffUids.length > 1
      ? pub.eveningRunoffUids
      : null;
  /** Whichever second ballot is open: only these players can be picked */
  const finalRunoffUids = pub.phase === 'FINALE' && pub.finaleRunoff ? pub.finaleRunoff.tiedUids : null;
  const runoffUids = firePitRunoffUids ?? eveningRunoffUids ?? finalRunoffUids;
  const runoffKey = runoffUids ? runoffUids.join(',') : '';

  const isFinalDossier = pub.phase === 'FINALE' && pub.endgameMode === 'final_dossier';
  const oneVoteFinale = isFinalDossier && isOneVoteFinale(config);
  const dossierN = oneVoteFinale ? namesPerBallot(pub) : Math.max(1, Number(pub.dossierTargetCount || 2));
  const dossierArrests = Number(pub.dossierArrestCount || (dossierN >= 3 ? dossierN + 1 : dossierN));
  const isFirePitStep2 =
    pub.phase === 'FINALE' && pub.endgameMode === 'fire_pit' && Number(pub.firePitStep || 1) >= 2;
  const votelessToday = pub.phase === 'EVENING' && Boolean(me?.silenced) && me?.status === 'ACTIVE';
  const secretFinale = pub.phase === 'FINALE' && isV10(config);
  const [selectedDossierUids, setSelectedDossierUids] = useState<string[]>([]);

  // undefined = nothing chosen yet (so nobody locks in a skip by accident); null = skipped (no vote)
  const [selectedVoteUid, setSelectedVoteUid] = useState<string | null | undefined>(
    pub.players[myUid]?.hasSubmittedPhase ? (mySubmissions.voteTargetUid ?? null) : undefined
  );
  // One line on why, kept with the vote it was written for
  const canGiveReason = voteReasonsOpen(config, pub);
  const savedReason = secret?.voteReasons?.[`day_${pub.day}`];
  const [reasonDraft, setReasonDraft] = useState<{ target: string; text: string } | null>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);
  const reasonTextFor = (target: string | null) =>
    [reasonDraft, savedReason].find((r) => r?.target === (target ?? ''))?.text ?? '';
  useEffect(() => {
    setReasonDraft(null);
    setReasonError(null);
  }, [pub.day, pub.phase]);
  // A new ballot each day (or when a Fire-Pit runoff opens): don't carry earlier picks over
  useEffect(() => {
    setSelectedVoteUid(pub.players[myUid]?.hasSubmittedPhase ? (mySubmissions.voteTargetUid ?? null) : undefined);
    setSelectedDossierUids([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pub.day, pub.phase, runoffKey]);
  // If mySubmissions arrives asynchronously after mount, highlight the player's locked vote
  useEffect(() => {
    if (selectedVoteUid === undefined && me?.hasSubmittedPhase) {
      setSelectedVoteUid(mySubmissions.voteTargetUid ?? null);
    }
  }, [selectedVoteUid, me?.hasSubmittedPhase, mySubmissions.voteTargetUid]);
  const [nightTargetUid, setNightTargetUid] = useState<string | null>(null);
  const [nightSecondUid, setNightSecondUid] = useState<string | null>(null);
  const [inspectorMode, setInspectorMode] = useState<'squad' | 'ballot'>('squad');
  const [useFlip, setUseFlip] = useState(false);
  const [lieLow, setLieLow] = useState(false);
  const [suspectPick, setSuspectPick] = useState<string | null>(null);
  const [auctionPerk, setAuctionPerk] = useState<AuctionPerk | null>(null);
  const [hiddenPlan, setHiddenPlan] = useState<HiddenPlan>({ shots: [], shortlist: [] });
  const [toolAction, setToolAction] = useState<ToolAction | null>(null);
  const rulesV = Number(config.rulesVersion || 1);
  const [auctionBid, setAuctionBid] = useState<number>(50);
  const [showReveal, setShowReveal] = useState(false);
  const [showDispatch, setShowDispatch] = useState(false);
  const [questionCopied, setQuestionCopied] = useState(false);
  const [summaryCopied, setSummaryCopied] = useState(false);
  const [activeSheet, setActiveSheet] = useState<
    'news_plan' | 'extras' | 'host' | 'leader' | 'intel' | 'shortlist' | 'lead' | null
  >(null);
  const [newsTab, setNewsTab] = useState<'news' | 'plan'>('news');
  // Until this phone has watched the leader's spin, nothing else here gives the name away
  const [, setWheelsWatched] = useState(0);
  const leaderSpin = spinOf(pub, pub.day, 'leader');
  const leaderHidden = Boolean(leaderSpin && !spinSeen(pub.gameId, leaderSpin));
  const [phaseBriefModal, setPhaseBriefModal] = useState<'day' | 'evening' | null>(null);
  // Night check-ins can be changed until the phase ends
  const [editingNight, setEditingNight] = useState(false);
  useEffect(() => {
    setEditingNight(false);
    // Last night's choices don't carry over: those players or Tools may be gone
    setHiddenPlan({ shots: [], shortlist: [] });
    setToolAction(null);
    setAuctionPerk(null);
  }, [pub.day, pub.phase]);

  // Universal 3-phase transition modals (once per gameId + day + phase)
  useEffect(() => {
    if (pub.day < 1) return;
    const key = `alibi_phase_brief_${pub.gameId}_d${pub.day}_${pub.phase}`;
    try {
      if (localStorage.getItem(key)) return;
      if (pub.phase === 'MIDDAY' && pub.day >= 2) {
        localStorage.setItem(key, '1');
        setPhaseBriefModal('day');
      } else if (pub.phase === 'EVENING' && Object.keys(dayHist?.squadResults || {}).length > 0) {
        localStorage.setItem(key, '1');
        setPhaseBriefModal('evening');
      } else if (pub.phase === 'NIGHT' && (dayHist?.voteRevealOrder?.length ?? 0) > 0) {
        localStorage.setItem(key, '1');
        setShowReveal(true);
      }
    } catch {
      // ignore storage errors
    }
  }, [pub.gameId, pub.day, pub.phase, dayHist]);
  // Rules v11: yesterday's banished player's side comes out this morning
  const banished = pub.players[pub.history.days[String(pub.day - 1)]?.eliminatedUid ?? ''];
  const dawnReveal =
    isV11(config) && banished?.revealedFaction && ['MORNING', 'MIDDAY'].includes(pub.phase)
      ? `${banished.displayName}, voted out yesterday, was ${
          banished.revealedFaction === 'HIDDEN' ? `one of ${copy.hiddenFaction}` : `one of ${copy.loyalFaction}`
        }.`
      : null;
  const closesAt = new Date(pub.phaseEndsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const mySquad = pub.currentSquads.find((sq) => sq.memberUids.includes(myUid));
  const activeTargets = Object.values(pub.players).filter(
    (p) => (p.status === 'ACTIVE' || p.status === 'COMPROMISED') && p.uid !== myUid
  );

  const isHiddenView = secret?.faction === 'HIDDEN' && !coverIdActive;
  // Your own Gold: public mission pay plus any private secret-task Gold
  const holdsInvestigative =
    !coverIdActive && Boolean(secret?.activePerks?.audit || secret?.activePerks?.ledger);
  const myGold = (pub.players[myUid]?.dirtyCash ?? 0) + Number(secret?.bonusGold || 0);
  const myRole = secret ? ROLES[secret.roleId] : null;
  const isAlive = me?.status === 'ACTIVE' || me?.status === 'COMPROMISED';

  const dispatchPayload = useMemo(
    () => ({ ...buildDispatchPayload(pub, copy, activeEvent?.title ?? null), hideMeter: !hasDangerMeter(config) }),
    [pub, copy, activeEvent, config]
  );

  // The private suspect pick: the same on every screen, so it gives nothing away. Tomorrow
  // morning an anonymous count of everyone's picks goes on the suspicion board.
  const v11 = isV11(config);
  // Rules v11: guess the night instead. Night 1 has no shots, so guess who gets named
  const firstNight = pub.day <= 1;
  const guessTargets = firstNight
    ? Object.values(pub.players).filter((p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED')
    : livingShortlist(bundle).map((u) => pub.players[u]);
  const suspectSelect = v11 ? (
    <div className="space-y-1">
      <label htmlFor="night-guess" className="text-xs font-mono uppercase text-ink block font-semibold">
        {firstNight ? 'Guess: who makes the first Shortlist?' : 'Guess: who gets hit tonight?'}
        <InfoTip
          title="Night guess (not a vote)"
          text="Purely a prediction for end-of-game award points. Your guess stays private, and your result appears in your Ledger in the morning."
        />
      </label>
      <p className="text-[11px] text-ink-muted leading-snug">
        <strong className="text-ink">Just a guess (not a vote).</strong>{' '}
        {firstNight
          ? 'Predict who lands on the first Shortlist — right guesses earn award points.'
          : 'Predict tonight’s target from the Shortlist — right guesses earn award points.'}
      </p>
      <select
        id="night-guess"
        value={suspectPick ?? ''}
        onChange={(e) => setSuspectPick(e.target.value || null)}
        className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"
      >
        <option value="">{firstNight ? 'Pick a name (or leave blank)...' : 'Nobody'}</option>
        {guessTargets.map((p) => (
          <option key={p.uid} value={p.uid}>
            {p.uid === myUid ? 'You' : p.displayName}
          </option>
        ))}
      </select>
    </div>
  ) : (
    <div className="space-y-1">
      <label className="text-xs font-mono uppercase text-ink block font-semibold">
        Who seems most suspicious?
        <InfoTip
          title="Private Suspect Note (not a vote)"
          text="Everyone makes this pick at night. Nobody sees yours. Tomorrow morning the suspicion board shows anonymous counts only — never who picked whom."
        />
      </label>
      <p className="text-[11px] text-ink-muted leading-snug">
        <strong className="text-ink">Private note (not a vote).</strong> Tomorrow shows anonymous totals only — never who picked whom.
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

  // ---- News & clues: one tidy list of rows, each with the key fact on show ----
  const icon = (I: React.ElementType) => <I className="w-4 h-4" />;
  const name = (uid?: string | null) => (uid ? pub.players[uid]?.displayName ?? 'Someone' : '');
  const prevHist = pub.day > 1 ? pub.history.days[String(pub.day - 1)] : undefined;
  const dayTime = ['MORNING', 'MIDDAY', 'EVENING', 'REVEAL', 'NIGHT', 'FINALE'].includes(pub.phase);
  const afterMissions = ['EVENING', 'REVEAL', 'NIGHT', 'FINALE'].includes(pub.phase);
  const news: InfoItem[] = [];

  if (me?.status === 'COMPROMISED') {
    news.push({
      id: 'injured',
      icon: icon(AlertTriangle),
      tone: 'alert',
      title: `You're ${copy.compromisedStamp.toLowerCase()}`,
      preview: 'One more attack and you’re out. A clean mission on your team heals you.',
      children: (
        <>
          <p>You were attacked overnight and survived. One more attack and you are out.</p>
          <p>
            {Object.keys(pub.players).length <= 7
              ? 'A clean mission on your team today heals you.'
              : 'You can’t vote this evening unless a clean mission on your team heals you first.'}
          </p>
        </>
      ),
    });
  }

  if (afterMissions && dayTime) {
    const pending = dayHist?.resultsPending;
    const results = Object.values(dayHist?.squadResults || {});
    // While results are held until dawn, "What we know" says whether anyone sabotaged.
    if (!pending && results.length > 0) {
      const badResults = results.filter((r) => r.outcome === 'SABOTAGED');
      const bad = badResults.map((r) => r.name);
      const badLabel = badResults.some(causeUnknown)
        ? 'Failed'
        : badResults.every((r) => r.missedGoal)
        ? 'Missed goal'
        : badResults.some((r) => r.tempted)
          ? 'Dirty'
          : 'Sabotaged';
      news.push({
        id: 'today-missions',
        icon: icon(Target),
        tone: bad.length ? 'alert' : 'good',
        title: "Today's missions: the details",
        preview: bad.length ? `${badLabel}: ${bad.join(', ')}. Tap for who answered what.` : 'All clean. Tap for who answered what.',
        children: (
          <>
            {results.map((r) => (
              <p key={r.squadId}>{r.summary}</p>
            ))}
            <AnswerReveals results={results} squads={dayHist?.squads ?? pub.currentSquads} compact />
          </>
        ),
      });
    }
  }

  if (['MIDDAY', 'EVENING', 'REVEAL', 'NIGHT', 'FINALE'].includes(pub.phase) && pub.currentSquads.length > 0) {
    news.push({
      id: 'teams',
      icon: icon(Users),
      title: "Today's teams",
      preview: mySquad
        ? `You: ${mySquad.name} (${mySquad.memberUids.filter((u) => u !== myUid).map(name).join(', ') || 'just you'})`
        : pub.currentSquads.map((sq) => sq.name).join(', '),
      children: pub.currentSquads.map((sq) => (
        <p key={sq.squadId}>
          <strong className="text-ink">{sq.name}:</strong> {sq.memberUids.map(name).join(', ')}
        </p>
      )),
    });
  }

  if ((prevHist?.suspicionBoard?.length ?? 0) > 0 && ['MORNING', 'MIDDAY', 'EVENING'].includes(pub.phase)) {
    news.push({
      id: 'suspicion',
      icon: icon(Search),
      title: 'Most suspected overnight',
      preview: <SuspicionBoard board={prevHist?.suspicionBoard} compact />,
      children: (
        <>
          <p className="text-ink">
            <SuspicionBoard board={prevHist?.suspicionBoard} compact />
          </p>
          <p>An anonymous count of everyone’s private night picks, {copy.hiddenFaction} included. Nobody can see who picked whom. Worth asking: why them?</p>
        </>
      ),
    });
  }

  if (prevHist && ['MORNING', 'MIDDAY'].includes(pub.phase)) {
    const results = Object.values(prevHist.squadResults || {});
    if (results.length > 0) {
      const badResults = results.filter((r) => r.outcome === 'SABOTAGED');
      const bad = badResults.map((r) => r.name);
      const badLabel = badResults.some(causeUnknown)
        ? 'Failed'
        : badResults.every((r) => r.missedGoal)
        ? 'Missed goal'
        : badResults.some((r) => r.tempted)
          ? 'Dirty'
          : 'Sabotaged';
      news.push({
        id: 'yesterday-missions',
        icon: icon(Target),
        tone: bad.length ? 'alert' : 'good',
        title: "Yesterday's missions: the details",
        preview: bad.length ? `${badLabel}: ${bad.join(', ')}. Tap for who answered what.` : 'All clean. Tap for who answered what.',
        children: (
          <>
            {results.map((r) => (
              <p key={r.squadId}>{themeizeText(r.summary, copy)}</p>
            ))}
            <AnswerReveals results={results} squads={prevHist.squads} compact />
          </>
        ),
      });
    }
  }

  if (prevHist?.nightSummary && ['MORNING', 'MIDDAY'].includes(pub.phase)) {
    news.unshift({
      id: 'overnight-report',
      icon: icon(AlertTriangle),
      title: 'Overnight report',
      preview: themeizeText(prevHist.nightSummary, copy),
      children: <p>{themeizeText(prevHist.nightSummary, copy)}</p>,
    });
  }

  if (dawnReveal) {
    news.unshift({ id: 'dawn-reveal', icon: icon(Eye), title: 'Side revealed', preview: dawnReveal });
  }

  if (activeEvent) {
    news.push({
      id: 'wildcard',
      icon: icon(Sparkles),
      title: `Wildcard: ${activeEvent.title}`,
      preview: activeEvent.description,
      children: (
        <>
          <p>{activeEvent.description}</p>
          <p>A one-day rule twist that affects everyone.</p>
        </>
      ),
    });
  }

  if (prevHist?.moleTaskReport && ['MORNING', 'MIDDAY'].includes(pub.phase)) {
    // Yes/no only: counts would hint how many Hidden are left
    const text = [
      prevHist.moleTaskReport.done > 0 ? 'at least one was pulled off' : null,
      prevHist.moleTaskReport.foiled > 0 ? 'at least one was foiled by a call-out' : null,
    ]
      .filter(Boolean)
      .join('; ');
    if (text) news.push({ id: 'tasks', icon: icon(Megaphone), title: 'Secret tasks yesterday', preview: text });
  }

  if (features.newlyUnlockedToday.length > 0 && ['MORNING', 'MIDDAY'].includes(pub.phase)) {
    news.push({
      id: 'unlocked',
      icon: icon(Unlock),
      title: `New today`,
      preview: features.newlyUnlockedToday.join(' • '),
    });
  }

  if (config.theme === 'pirates' && features.signatureMechanic && pub.captainUid) {
    news.push({
      id: 'helm',
      icon: icon(Anchor),
      title: `At the helm: Capt. ${name(pub.captainUid)}`,
      preview: 'Can swap crew between squads in the morning and breaks ties at the vote.',
    });
  }

  // ---- More: optional extras, out of the way until wanted ----
  const more: InfoItem[] = [
    {
      id: 'plan',
      icon: icon(CalendarDays),
      title: 'Game plan',
      preview: gamePlanHeadline(bundle, copy),
      children: <GamePlanCard bundle={bundle} copy={copy} bare />,
    },
  ];
  const canShareDispatch = ['MORNING', 'MIDDAY', 'EVENING', 'REVEAL', 'NIGHT', 'FINALE'].includes(
    pub.phase
  );
  const shareLabel =
    pub.phase === 'REVEAL' || (pub.phase === 'NIGHT' && (dayHist?.voteRevealOrder?.length ?? 0) > 0)
      ? 'Reveal'
      : pub.phase === 'FINALE'
        ? 'Finale'
        : pub.phase === 'EVENING'
          ? copy.eveningPhase
          : copy.morningPhase;
  if (canShareDispatch) {
    more.push({
      id: 'share',
      icon: icon(Share2),
      title: `Share ${shareLabel} image to WhatsApp`,
      onClick: () => setShowDispatch(true),
    });
  }

  const showProgress = pub.phase !== 'DAY_0' && checkInStatus(pub).kind !== 'none';

  // What this player locked in at night, in plain words. Hidden under Cover ID so a screen
  // glanced at on the table always shows the same neutral confirmation whichever side you're on.
  const night = mySubmissions.night;
  const nightLines: string[] = [];
  if (!coverIdActive) {
    if (v11 && !isHiddenView && night && (night.suspectPick || !firstNight)) {
      nightLines.push(`Your guess: ${night.suspectPick ? name(night.suspectPick) : 'nobody gets hit'}`);
    } else if (!v11 && night?.suspectPick) nightLines.push(`Most suspicious: ${name(night.suspectPick)}`);
    if (night?.auctionPerk && night.auctionAmount) nightLines.push(`Bid: ${night.auctionAmount} ${copy.currencyName}`);
  }

  const cluePack = useMemo(() => buildClues(pub, config, copy), [pub, config, copy]);
  const showQuestionOfDay = pub.phase !== 'REVEAL' && canShareDispatch && Boolean(cluePack.question);
  const hasNewsAlert = news.some((item) => item.tone === 'alert');

  const onMissionToday =
    pub.phase === 'MIDDAY' &&
    isAlive &&
    pub.currentSquads.length > 0 &&
    (Boolean(mySquad) || (pub.currentObservers || []).includes(myUid));
  // Day 1 of newer games is just the mission, the vote and the night
  const lean = dayOneLean(config, pub.day);
  // When the vote opens, a short results message to paste into the group
  const summary = eveningSummary(pub);

  const shareToGroup = async (text: string, done: (copied: boolean) => void) => {
    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      done(true);
      setTimeout(() => done(false), 2000);
    } catch {
      /* share sheet closed */
    }
  };

  return (
    <div className="space-y-2 pb-16">
      <NotableEventModal
        bundle={bundle}
        onWatchReveal={() => setShowReveal(true)}
        onShareDispatch={() => setShowDispatch(true)}
      />

      {hasDangerMeter(config) && <DangerMeter
        compact
        value={pub.dangerMeter}
        theme={config.theme}
        tone={config.tone}
        pot={
          config.prizePot !== false && !pub.gameId.startsWith('demo_')
            ? { amount: pub.prizePot ?? 0, currency: copy.currencyName }
            : null
        }
        reloads={isV10(config)}
      />}

      <TopActionBanner bundle={bundle} onOpenGuide={onOpenGuide}>
        {showProgress ? (
          <CheckInProgress pub={pub} nightName={copy.nightPhase} early={config.earlyAutoAdvance !== false} compact />
        ) : undefined}
      </TopActionBanner>

      <ReadyCheckStartCard bundle={bundle} />

      {/* The mission's own introduction plays these draws in order */}
      {!(onMissionToday && introWaiting(bundle)) && (
        <WheelCard
          bundle={bundle}
          show="new"
          onSeen={() => setWheelsWatched((n) => n + 1)}
          onPickTeam={() => setActiveSheet('leader')}
        />
      )}

      {/* Private Mark Alert (hidden under Cover ID) */}
      {secret?.marked && !coverIdActive && (
        <div className="rounded-xl border border-danger/60 bg-danger/10 p-3 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="text-xs font-bold text-danger">You were Marked in the night</div>
            <p className="text-[11px] text-ink-muted">
              Only you can see this. One more night strike will eliminate you unless you hold a shield that blocks one attack (Night Shield).
            </p>
          </div>
        </div>
      )}

      {/* Primary Phase Action Card — always immediately visible without scrolling */}
      <div id="phase-action-card" className="space-y-3">
        {pub.phase === 'MORNING' && (
          <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold">Today&apos;s teams</h2>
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

        {onMissionToday && (
          <MissionIntro key={`intro_${pub.day}_${myUid}`} bundle={bundle} onSeen={() => setWheelsWatched((n) => n + 1)}>
            {mySquad ? (
              <MissionRunner bundle={bundle} squad={mySquad} coverIdActive={coverIdActive} />
            ) : (
              <ObserverCard bundle={bundle} coverIdActive={coverIdActive} />
            )}
          </MissionIntro>
        )}

        {dawnReveal && (
          <div className="rounded-xl border border-accent-2 bg-surface-alt p-4 text-sm font-semibold text-ink">{dawnReveal}</div>
        )}
        <FinaleCard key={`finale_${myUid}`} bundle={bundle} />

        {votelessToday && (
          <div className="rounded-xl border border-danger bg-danger/10 p-4 space-y-1 text-sm">
            <strong className="text-danger">You&apos;ve been silenced: no vote this evening.</strong>
            <p className="text-xs text-ink">
              You were hit last night. You can still argue your case in WhatsApp, and you can vote next time.
            </p>
          </div>
        )}

        {(pub.phase === 'EVENING' || pub.phase === 'FINALE') &&
          !votelessToday &&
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
                {eveningRunoffUids
                  ? `${copy.eveningPhase} Runoff`
                  : firePitRunoffUids
                  ? 'Fire-Pit Revote Runoff'
                  : oneVoteFinale
                    ? finalRunoffUids
                      ? 'Final Revote'
                      : 'The Final Vote'
                    : isFinalDossier
                    ? 'The Final Dossier'
                    : isFirePitStep2
                      ? 'Fire Pit — Final Choice'
                      : pub.phase === 'FINALE' && config.firePitFinale
                        ? 'Fire-Pit Finale'
                        : `${copy.eveningPhase} Ballot`}
                <InfoTip
                  title={
                    firePitRunoffUids
                      ? 'Fire-Pit Revote Runoff'
                      : oneVoteFinale
                        ? 'The Final Vote'
                        : isFinalDossier
                        ? 'The Final Dossier'
                        : isFirePitStep2
                          ? 'Fire Pit — Step 2'
                          : pub.phase === 'FINALE' && config.firePitFinale
                            ? 'Fire-Pit Finale'
                            : copy.eveningPhase
                  }
                  text={
                    firePitRunoffUids
                      ? 'The Fire-Pit banishment vote tied! Revote between the tied players only. If the revote ties again, a random draw breaks it.'
                      : oneVoteFinale
                        ? `One vote decides the game. The ${dossierArrests === 1 ? 'most-named player goes' : `${dossierArrests} most-named players go together`}. ${copy.loyalFaction} win only if every ${copy.hiddenRank} is caught. A tie for the last place goes to a one-hour revote, then a random draw. Extra Ballots don’t count here.`
                        : isFinalDossier
                        ? `Every survivor secretly names ${dossierN} suspects. The Top ${dossierArrests} are arrested simultaneously — catch every ${copy.hiddenRank} to win!`
                        : isFirePitStep2
                          ? secretFinale
                            ? `You don’t know which side the first player banished was on. Trust the Room if you think every ${copy.hiddenRank} is gone. Banish if you think one is left. Banishing an innocent player when they are all gone loses the game.`
                            : 'Vote to Trust the Room (>50% reveals roles immediately) or name 1 Final Suspect to banish before roles reveal.'
                          : pub.phase === 'FINALE' && config.firePitFinale
                            ? `Vote to End Game if you believe all ${copy.hiddenFaction} are gone, or pick a player to Banish Again. Ending unanimously reveals the winners; if any ${copy.hiddenRank} remains, they win. Tied Banish votes trigger a revote runoff.`
                            : `Vote secretly for the player you suspect is with ${copy.hiddenFaction}. The player with the most votes is eliminated.` + (v11 ? ' A tie goes to a one-hour revote. Their side is revealed in the morning.' : '')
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

            {oneVoteFinale && (
              <p className="rounded-lg border border-accent-2/50 bg-surface-alt px-2.5 py-2 text-[11px] text-ink">
                {finalRunoffUids ? (
                  <>
                    <strong>Tied. Vote again (one hour)</strong> between{' '}
                    {finalRunoffUids.map((u) => pub.players[u]?.displayName || 'Player').join(', ')}.{' '}
                    {pub.finaleRunoff?.certainUids?.length
                      ? `${pub.finaleRunoff.certainUids.map((u) => pub.players[u]?.displayName || 'Player').join(', ')} had enough votes to go already. `
                      : ''}
                    If it ties again, it’s decided at random.
                  </>
                ) : (
                  <>
                    <strong>
                      Name {dossierN} suspect{dossierN === 1 ? '' : 's'} ({selectedDossierUids.length}/{dossierN}).
                    </strong>{' '}
                    The {dossierArrests === 1 ? 'most-named player goes' : `${dossierArrests} most-named go together`}.
                    Miss even one {copy.hiddenRank} and they win.
                  </>
                )}
              </p>
            )}

            {isFinalDossier && !oneVoteFinale && (
              <p className="rounded-lg border border-accent-2/50 bg-surface-alt px-2.5 py-2 text-[11px] text-ink">
                <strong>Pick {dossierN} suspects ({selectedDossierUids.length}/{dossierN}):</strong>{' '}
                Top {dossierArrests} named players are arrested simultaneously. Catch every{' '}
                {copy.hiddenRank} to win!
              </p>
            )}

            {firePitRunoffUids && (
              <p className="rounded-lg border border-danger bg-danger/10 px-2.5 py-2 text-[11px] text-danger font-medium">
                <strong>Tied vote — Revote Runoff:</strong> pick between{' '}
                {firePitRunoffUids.map((u) => pub.players[u]?.displayName || 'Player').join(' and ')} only.
                Make your final plea in WhatsApp — if the revote ties again, a random draw decides.
              </p>
            )}

            {eveningRunoffUids && (
              <p className="rounded-lg border border-danger bg-danger/10 px-2.5 py-2 text-[11px] text-danger font-medium">
                <strong>Revote (one hour):</strong> the first vote didn&apos;t settle it. Vote again between{' '}
                {eveningRunoffUids.map((u) => pub.players[u]?.displayName || 'Player').join(', ')}. If it ties,
                nobody goes.
              </p>
            )}

            {isFirePitStep2 && secretFinale && (
              <p className="rounded-lg border border-accent-2/50 bg-surface-alt px-2.5 py-2 text-[11px] text-ink">
                {pub.firePitSecretUid ? (
                  <>
                    <strong>{pub.players[pub.firePitSecretUid]?.displayName || 'A player'} is out, side unknown.</strong>{' '}
                  </>
                ) : (
                  <strong>Nobody was banished. </strong>
                )}
                If every {copy.hiddenRank} is gone, trusting wins and banishing anyone loses. If one is left,
                trusting loses: you must catch them now. {pub.firePitSecretUid ? 'Whoever is out must not say which side they were on.' : ''}
              </p>
            )}

            {(pub.dangerMeter || 0) >= 100 && (
              <p className="rounded-lg border border-danger bg-danger/10 px-2.5 py-2 text-[11px] text-danger font-medium">
                <strong>Last chance:</strong> the {copy.dangerMeterName} is full. If this vote removes the
                last of {copy.hiddenFaction}, {copy.loyalFaction} win. Otherwise {copy.hiddenFaction} win.
              </p>
            )}

            {pub.phase === 'EVENING' &&
              pub.day === 1 &&
              (config.rulesVersion ?? 1) >= 2 &&
              (config.rulesVersion ?? 1) < 8 &&
              Object.keys(pub.players).length <= 6 && (
                <p className="rounded-lg border border-accent-2/50 bg-surface-alt px-2.5 py-2 text-[11px] text-ink">
                  <strong>Warning vote:</strong> in small games nobody leaves on Day 1. The player
                  with the most votes stays in but is put on notice as the table&apos;s top suspect.
                </p>
              )}

            {pub.phase === 'EVENING' &&
              !eveningRunoffUids &&
              (pub.dangerMeter || 0) < 100 &&
              !(
                pub.day === 1 &&
                (config.rulesVersion ?? 1) >= 2 &&
                (config.rulesVersion ?? 1) < 8 &&
                Object.keys(pub.players).length <= 6
              ) && (
                <p className="rounded-lg border border-border bg-bg px-2.5 py-2 text-[11px] text-ink-muted leading-snug">
                  <strong className="text-ink">Tap who you think is one of {copy.hiddenFaction.replace(/^The /, 'the ')}</strong> — then
                  lock in below.{' '}
                  {(config.rulesVersion ?? 1) >= 8 && pub.day === 1
                    ? 'Day 1 needs over half (>50%) of living votes to send someone out.'
                    : `Most votes leaves${v11 ? ' (ties get a 1h revote)' : ' (ties = nobody leaves)'}.`}{' '}
                  Votes stay secret until closing{v11 ? '; their side is revealed in the morning.' : '.'}
                </p>
              )}

            {(!me.busyToday || pub.phase === 'FINALE') && (
              <>
                {me.hasSubmittedPhase && (
                  <p className="alibi-sealed-pop rounded-lg border border-success/50 bg-bg px-2.5 py-2 text-xs text-ink">
                    <strong className="text-success">Your vote is in:</strong>{' '}
                    {isFinalDossier
                      ? dossierN === 1 && mySubmissions.voteTargetUid
                        ? pub.players[mySubmissions.voteTargetUid]?.displayName
                        : `${selectedDossierUids.length || dossierN} suspect(s) sealed`
                      : mySubmissions.voteTargetUid
                        ? pub.players[mySubmissions.voteTargetUid]?.displayName
                        : isFirePitStep2
                          ? 'Trust the Room'
                          : pub.phase === 'FINALE' && config.firePitFinale
                            ? 'End Game'
                            : 'no one (skipped)'}
                    . You can change it until the deadline.
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2">
                  {(runoffUids
                    ? activeTargets.filter((p) => runoffUids.includes(p.uid))
                    : activeTargets
                  ).map((p) => {
                    const evidence = playerEvidence(pub, p.uid);
                    const picked = isFinalDossier
                      ? selectedDossierUids.includes(p.uid)
                      : selectedVoteUid === p.uid;
                    return (
                      <button
                        key={p.uid}
                        type="button"
                        onClick={() => {
                          if (isFinalDossier) {
                            setSelectedDossierUids((prev) =>
                              prev.includes(p.uid)
                                ? prev.filter((u) => u !== p.uid)
                                : dossierN === 1
                                ? [p.uid]
                                : prev.length < dossierN
                                  ? [...prev, p.uid]
                                  : prev
                            );
                          } else {
                            setSelectedVoteUid(p.uid);
                          }
                        }}
                        aria-pressed={picked}
                        className={`rounded-lg border p-2.5 text-left text-xs active:scale-[0.98] transition ${
                          picked
                            ? 'border-accent bg-surface-alt ring-1 ring-accent/40'
                            : 'border-border bg-bg hover:bg-surface-alt/40'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <PlayerAvatar player={p} theme={config.theme} size="sm" />
                          <div
                            className={`text-sm truncate ${
                              picked ? 'font-bold text-ink' : 'font-semibold text-ink'
                            }`}
                          >
                            {isFinalDossier
                              ? `${picked ? '✓ ' : ''}${p.displayName}`
                              : pub.phase === 'FINALE' && config.firePitFinale
                                ? `Banish: ${p.displayName}`
                                : p.displayName}
                          </div>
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
                        ) : (
                          <div className="mt-1 text-[10.5px] text-ink-muted">No record yet</div>
                        )}
                      </button>
                    );
                  })}
                  {!isFinalDossier &&
                    !(firePitRunoffUids || (pub.phase === 'EVENING' && (pub.redAlert || pub.dangerMeter >= 100))) && (
                    <button
                      type="button"
                      onClick={() => setSelectedVoteUid(null)}
                      className={`rounded-lg border p-2.5 text-left text-xs active:scale-[0.98] transition ${
                        selectedVoteUid === null
                          ? 'border-accent-2 bg-surface-alt font-bold'
                          : 'border-border bg-bg text-ink-muted hover:bg-surface-alt/40'
                      }`}
                    >
                      {isFirePitStep2 ? (
                        'Trust the Room (Reveal Now)'
                      ) : pub.phase === 'FINALE' && config.firePitFinale ? (
                        'End Game (No Banish)'
                      ) : (
                        <>
                          <div>No vote (skip)</div>
                          <div className="mt-0.5 text-[10px] font-normal text-ink-muted">
                            Stay out of tonight’s vote
                          </div>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {(() => {
                  if (isFinalDossier) {
                    const ready = selectedDossierUids.length === dossierN;
                    return (
                      <PressHoldButton
                        disabled={!ready}
                        label={
                          ready
                            ? oneVoteFinale
                              ? 'Lock in my final vote'
                              : `Seal Final Dossier (${selectedDossierUids.length}/${dossierN})`
                            : `Select ${dossierN - selectedDossierUids.length} more suspect${
                                dossierN - selectedDossierUids.length === 1 ? '' : 's'
                              }`
                        }
                        onConfirm={() => {
                          if (!ready) return;
                          return gameService.submitVote(
                            pub.gameId,
                            pub.day,
                            myUid,
                            selectedDossierUids[0] ?? null,
                            mySubmissions.voteChangesCount,
                            { targetUids: selectedDossierUids }
                          );
                        }}
                        className="w-full"
                      />
                    );
                  }
                  const lockedTarget = mySubmissions.voteTargetUid ?? null;
                  const isSameAsLocked = me.hasSubmittedPhase && selectedVoteUid === lockedTarget;
                  const isFirePit = pub.phase === 'FINALE' && config.firePitFinale;
                  const buttonLabel =
                    selectedVoteUid === undefined
                      ? 'Pick a name (or skip) first'
                      : isSameAsLocked
                        ? selectedVoteUid
                          ? `Vote locked: ${pub.players[selectedVoteUid]?.displayName} (tap another to change)`
                          : isFirePitStep2
                            ? 'Vote locked: Trust the Room (tap a name to change)'
                            : isFirePit
                              ? 'Vote locked: End Game (tap a name to change)'
                              : 'Vote locked: No vote (tap a name to change)'
                        : selectedVoteUid
                          ? `${me.hasSubmittedPhase ? 'Change vote to' : 'Lock vote:'} ${pub.players[selectedVoteUid]?.displayName}`
                          : isFirePitStep2
                            ? me.hasSubmittedPhase
                              ? 'Change vote to: Trust the Room'
                              : 'Lock Vote: Trust the Room'
                            : isFirePit
                              ? me.hasSubmittedPhase
                                ? 'Change vote to: End Game'
                                : 'Lock Vote: End Game'
                              : me.hasSubmittedPhase
                                ? 'Change vote to: No vote'
                                : 'Lock in: no vote';
                  const reason = selectedVoteUid === undefined ? '' : reasonTextFor(selectedVoteUid);
                  const savedForPick =
                    selectedVoteUid !== undefined && savedReason?.target === (selectedVoteUid ?? '') ? savedReason.text : '';
                  const reasonChanged = canGiveReason && cleanVoteReason(reason) !== savedForPick;
                  const lockIn = async () => {
                    if (selectedVoteUid === undefined) return;
                    setReasonError(null);
                    if (!isSameAsLocked) {
                      await gameService.submitVote(
                        pub.gameId,
                        pub.day,
                        myUid,
                        selectedVoteUid,
                        mySubmissions.voteChangesCount,
                        isFirePitStep2 ? { trustTheRoom: selectedVoteUid === null } : undefined
                      );
                    }
                    if (reasonChanged) {
                      try {
                        await gameService.submitVoteReason(pub.gameId, selectedVoteUid, reason);
                      } catch {
                        setReasonError('Your vote is in, but your reason wasn’t saved. Try again.');
                      }
                    }
                  };
                  return (
                    <div className="space-y-2">
                      {canGiveReason && selectedVoteUid !== undefined && (
                        <label className="block space-y-1">
                          <span className="flex items-center justify-between text-[11px] text-ink-muted">
                            <span>Why? (optional, everyone sees it with your vote)</span>
                            <span className="font-mono">
                              {[...reason].length}/{VOTE_REASON_MAX}
                            </span>
                          </span>
                          <input
                            type="text"
                            value={reason}
                            maxLength={VOTE_REASON_MAX}
                            placeholder={selectedVoteUid ? 'What gave them away?' : 'Why no vote?'}
                            onChange={(e) => setReasonDraft({ target: selectedVoteUid ?? '', text: e.target.value })}
                            className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-base sm:text-sm text-ink"
                          />
                        </label>
                      )}
                      <PressHoldButton
                        disabled={selectedVoteUid === undefined || (isSameAsLocked && !reasonChanged)}
                        label={isSameAsLocked && reasonChanged ? 'Save my reason' : buttonLabel}
                        onConfirm={lockIn}
                        className="w-full"
                      />
                      {reasonError && <p className="text-[11px] text-danger">{reasonError}</p>}
                    </div>
                  );
                })()}
              </>
            )}
          </div>
        )}

        {pub.phase === 'REVEAL' && (
          <div className="rounded-xl border border-accent bg-surface p-4 space-y-3 text-center">
            <h2 className="font-display text-lg font-bold">The votes are in</h2>
            <button
              type="button"
              onClick={() => setShowReveal(true)}
              className="w-full rounded-lg bg-accent text-white font-semibold py-2.5 text-sm flex items-center justify-center gap-2"
            >
              <Eye className="w-4 h-4" />
              Watch the reveal
            </button>
          </div>
        )}

        {v11 && pub.phase === 'NIGHT' && dayHist?.eliminatedUid === myUid && (
          <div className="rounded-xl border border-danger bg-danger/10 p-4 space-y-1 text-sm">
            <strong className="text-danger">You&apos;ve been voted out. Keep your side secret.</strong>
            <p className="text-xs text-ink">
              {blindEliminationsOn(config, pub.day)
                ? 'Nobody learns which side you were on until the game ends, so don’t say in WhatsApp.'
                : 'The group finds out in the morning, so say nothing about it in WhatsApp tonight.'}
            </p>
          </div>
        )}

        {pub.phase === 'NIGHT' && (dayHist?.voteRevealOrder?.length ?? 0) > 0 && (
          <div className="rounded-xl border border-accent bg-surface p-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase text-accent-2 font-bold">
                {copy.eveningPhase} Result
              </div>
              <p className="text-xs text-ink truncate mt-0.5">
                {dayHist?.eliminatedReason || 'The ballots are in.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowReveal(true)}
              className="shrink-0 rounded-lg bg-accent text-white font-semibold px-3 py-1.5 text-xs flex items-center gap-1.5"
            >
              <Eye className="w-3.5 h-3.5" />
              Reveal
            </button>
          </div>
        )}

        {pub.phase === 'NIGHT' && isAlive && (
          <div className="rounded-xl border border-border bg-surface p-3.5 space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold leading-tight">
                  {copy.nightPhase} check-in
                  <InfoTip
                    title="Night check-in"
                    text="Everyone checks in each night, whichever side they are on, so nobody can tell who is doing what. You can change your check-in until the night ends."
                  />
                </h2>
                <div className="flex items-center gap-1 text-[10px] font-mono">
                  {(() => {
                    const hasReveal = (dayHist?.voteRevealOrder?.length ?? 0) > 0;
                    const revealDone = !hasReveal || showReveal;
                    const checkInDone = Boolean(mySubmissions.nightSubmitted);
                    const isCutthroatAuction =
                      config.preset === 'hardcore' || Boolean(features.signatureMechanic);
                    const auctionDone =
                      checkInDone &&
                      Boolean(
                        mySubmissions.night?.auctionPerk ||
                          (mySubmissions.night?.auctionAmount ?? 0) > 0
                      );
                    const steps = [
                      { label: 'Reveal', done: revealDone },
                      { label: 'Check-In', done: checkInDone },
                      ...(isCutthroatAuction ? [{ label: 'Bid', done: auctionDone }] : []),
                    ];
                    return steps.map((step) => (
                      <span
                        key={step.label}
                        className={`rounded-full px-1.5 py-0.5 border ${
                          step.done
                            ? 'border-success/50 bg-success/10 text-success'
                            : 'border-border bg-bg text-ink-muted'
                        }`}
                      >
                        {step.done ? '✓ ' : ''}
                        {step.label}
                      </span>
                    ));
                  })()}
                </div>
              </div>
              {/* Shown to everyone, so it gives nothing away */}
              <p className="text-[11px] text-ink-muted leading-snug">
                Quick night check-in — doesn&apos;t vote anyone out.{' '}
                <span className="text-[10.5px]">(Turn off Cover ID via logo before locking in.)</span>
              </p>
            </div>

            {mySubmissions.nightSubmitted && !editingNight ? (
              <div className="space-y-2">
                <div className="flex items-start gap-2 text-sm">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-success" />
                  <div>
                    <div className="font-semibold text-ink">Your check-in is in.</div>
                    {nightLines.map((l) => (
                      <div key={l} className="text-xs text-ink">
                        {l}
                      </div>
                    ))}
                    <div className="text-xs text-ink-muted mt-0.5">You can change it until {closesAt}.</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    // Start from what was locked in
                    const n = mySubmissions.night;
                    setNightTargetUid(n?.targetUid ?? null);
                    setNightSecondUid(n?.secondTargetUid ?? null);
                    setInspectorMode(n?.inspectorMode ?? 'squad');
                    setUseFlip(Boolean(n?.useFlip));
                    setSuspectPick(n?.suspectPick ?? null);
                    setAuctionPerk(n?.auctionPerk ?? null);
                    setAuctionBid(n?.auctionAmount || 50);
                    setLieLow(isHiddenView && !n?.targetUid);
                    setHiddenPlan({
                      shots: [n?.targetUid, n?.secondTargetUid].filter((u): u is string => Boolean(u)),
                      shortlist: Array.isArray(n?.shortlistUids) ? n.shortlistUids : [],
                    });
                    setToolAction(n?.toolAction ?? null);
                    setEditingNight(true);
                  }}
                  className="w-full rounded-lg border border-border bg-bg py-2 text-xs font-semibold text-ink"
                >
                  Change my check-in
                </button>
              </div>
            ) : (
              <>
                {isHiddenView && rulesV >= 8 ? (
                  <div className="space-y-4">
                    <HiddenNightPlan bundle={bundle} value={hiddenPlan} onChange={setHiddenPlan} />
                    {!v11 && suspectSelect}
                  </div>
                ) : isHiddenView ? (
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
                      <span className="block font-normal text-[11px] text-ink-muted">Everyone just sees a quiet night.</span>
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
                        {myRole.archetype === 'inspector' && (
                          <select
                            value={inspectorMode}
                            onChange={(e) =>
                              setInspectorMode(e.target.value as 'squad' | 'ballot')
                            }
                            className="w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs"
                          >
                            <option value="squad">Count {copy.hiddenFaction} in Target’s Squad</option>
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

                {!coverIdActive && <ToolPicker bundle={bundle} value={toolAction} onChange={setToolAction} hiddenName={copy.hiddenFaction} />}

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
                              `Bid ${copy.currencyName} in secret for a one-use reward (Tool). The highest bid for each wins; losing bids are refunded. You can hold one investigating reward at a time.`
                            }
                          />
                        </span>
                        <span className="text-ink-muted">
                          {copy.currencyName}: {myGold}
                        </span>
                      </div>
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
                        {rulesV >= 9 ? (
                          <>
                            <option value="audit" disabled={holdsInvestigative}>
                              Are 2 players on the same side? (The Audit)
                            </option>
                            <option value="ledger" disabled={holdsInvestigative}>
                              See a vote or count a team (The Ledger)
                            </option>
                          </>
                        ) : (
                          <option value="leaked_tally">Count {copy.hiddenFaction} in a Random Squad</option>
                        )}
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
                  label={editingNight ? 'Save my new check-in' : 'Lock Night Check-In'}
                  variant="accent"
                  onConfirm={() =>
                    gameService
                      .submitNight(pub.gameId, pub.day, myUid, {
                        ...(isHiddenView && rulesV >= 8
                          ? {
                              targetUid: hiddenPlan.shots[0] ?? null,
                              secondTargetUid: hiddenPlan.shots[1] ?? null,
                              fireBullet: hiddenPlan.shots.length > 0,
                              shortlistUids: hiddenPlan.shortlist,
                            }
                          : { targetUid: nightTargetUid, secondTargetUid: nightSecondUid, inspectorMode, useFlip }),
                        ...(!coverIdActive && readyToolAction(toolAction)
                          ? { toolAction: readyToolAction(toolAction)! }
                          : {}),
                        suspectPick,
                        // The number box doesn't stop typing more than you have; the rules would reject it
                        auctionAmount: auctionPerk ? Math.max(0, Math.min(auctionBid, myGold)) : 0,
                        auctionPerk,
                      })
                      .then(() => setEditingNight(false))
                  }
                  className="w-full"
                />
                {editingNight ? (
                  <button
                    type="button"
                    onClick={() => setEditingNight(false)}
                    className="w-full text-xs text-ink-muted underline"
                  >
                    Keep my earlier check-in
                  </button>
                ) : (
                  <p className="text-[11px] text-ink-muted text-center">You can change it until {closesAt}.</p>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Compact Question of the Day (Days 1–2 only; WhatsApp share buttons live inside News & Plan) */}
      {canShareDispatch && showQuestionOfDay && (
        <div className="rounded-xl border border-accent-2/60 bg-surface p-3 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-[10.5px] font-mono uppercase tracking-wider text-accent-2 font-bold">
              <MessageCircleQuestion className="w-3.5 h-3.5 shrink-0" />
              Question of the Day
            </span>
            <button
              type="button"
              onClick={() => void shareToGroup(cluePack.question, setQuestionCopied)}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-bg px-2 py-0.5 text-[10.5px] font-semibold text-ink hover:bg-surface-alt"
            >
              {typeof navigator !== 'undefined' && 'share' in navigator ? (
                <>
                  <Share2 className="w-3 h-3 text-accent-2" /> Send
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3 text-accent-2" /> {questionCopied ? 'Copied!' : 'Copy'}
                </>
              )}
            </button>
          </div>
          <p className="text-xs text-ink leading-snug">{cluePack.question}</p>
        </div>
      )}

      <WheelCard
        bundle={bundle}
        show="seen"
        onSeen={() => setWheelsWatched((n) => n + 1)}
        onPickTeam={() => setActiveSheet('leader')}
      />

      {/* Calm Quick-Access Pill Bar (3–5 buttons for a typical player) */}
      {(() => {
        const meetingsOpenToday =
          v11 && !lean && ['MORNING', 'MIDDAY', 'EVENING', 'NIGHT'].includes(pub.phase);
        const readsOpenToday =
          isV10(config) && !lean && ['MORNING', 'MIDDAY', 'EVENING', 'REVEAL', 'NIGHT'].includes(pub.phase);
        const draftOpenToday =
          (pub.phase === 'MIDDAY' || pub.phase === 'EVENING') && isAlive && draftMatters(bundle);
        const hasExtras = meetingsOpenToday || readsOpenToday || draftOpenToday;
        const openReqs = meetingsOpenToday
          ? Object.entries(secret?.meetingRequests || {}).filter(
              ([, d]) => Number(d) === Number(pub.day)
            ).length
          : 0;
        const hasPass = meetingsOpenToday && Boolean(secret?.activePerks?.meetingPass);
        const slCount =
          pub.phase === 'MIDDAY' || pub.phase === 'EVENING' || pub.phase === 'NIGHT'
            ? livingShortlist(bundle).length
            : 0;
        const showLeadAction =
          pub.phase === 'MIDDAY' && pub.missionLead?.day === pub.day && pub.missionLead.uid === myUid;
        const showPickTeamAction =
          v11 && pub.teamLeader?.uid === myUid && !pub.teamLeader.pick && !leaderHidden;
        const intelCount = Array.isArray(secret?.blurryIntel) ? secret.blurryIntel.length : 0;

        return (
          <>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {showLeadAction && (
                <button
                  type="button"
                  onClick={() => setActiveSheet('lead')}
                  className="inline-flex items-center gap-1 rounded-full border border-accent-2 bg-surface-alt px-2.5 py-1.5 text-[11px] font-semibold text-ink hover:bg-surface transition"
                >
                  <Users className="w-3.5 h-3.5 text-accent-2 shrink-0" />
                  <span>Lead · Swap</span>
                </button>
              )}

              {showPickTeamAction && (
                <button
                  type="button"
                  onClick={() => setActiveSheet('leader')}
                  className="inline-flex items-center gap-1 rounded-full border border-accent-2 bg-surface-alt px-2.5 py-1.5 text-[11px] font-semibold text-ink hover:bg-surface transition"
                >
                  <Users className="w-3.5 h-3.5 text-accent-2 shrink-0" />
                  <span>Pick Team</span>
                </button>
              )}

              {slCount > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveSheet('shortlist')}
                  className="inline-flex items-center gap-1 rounded-full border border-danger/50 bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-ink hover:bg-surface-alt transition"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-danger shrink-0" />
                  <span>Shortlist</span>
                  <span className="rounded-full px-1 text-[10px] font-mono bg-danger/15 text-danger">
                    {slCount}
                  </span>
                </button>
              )}

              {intelCount > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveSheet('intel')}
                  className="inline-flex items-center gap-1 rounded-full border border-accent-2/60 bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-ink hover:bg-surface-alt transition"
                >
                  <Sparkles className="w-3.5 h-3.5 text-accent-2 shrink-0" />
                  <span>Clues</span>
                  <span className="rounded-full px-1 text-[10px] font-mono bg-accent-2/15 text-accent-2">
                    {intelCount}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setNewsTab('news');
                  setActiveSheet('news_plan');
                }}
                className={`inline-flex items-center gap-1 rounded-full border bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-ink hover:bg-surface-alt transition ${
                  hasNewsAlert ? 'border-danger/60' : 'border-border'
                }`}
              >
                <Newspaper
                  className={`w-3.5 h-3.5 shrink-0 ${hasNewsAlert ? 'text-danger' : 'text-accent-2'}`}
                />
                <span>News &amp; Plan</span>
                {news.length > 0 && (
                  <span
                    className={`rounded-full px-1 text-[10px] font-mono ${
                      hasNewsAlert ? 'bg-danger/20 text-danger' : 'bg-surface-alt text-ink-muted'
                    }`}
                  >
                    {news.length}
                  </span>
                )}
              </button>

              {hasExtras && (
                <button
                  type="button"
                  onClick={() => setActiveSheet('extras')}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-[11px] font-semibold text-ink hover:bg-surface-alt transition ${
                    openReqs > 0 || hasPass ? 'border-accent-2 bg-surface-alt' : 'border-border bg-surface'
                  }`}
                >
                  <Target className="w-3.5 h-3.5 text-accent-2 shrink-0" />
                  <span>Extras</span>
                  {openReqs > 0 ? (
                    <span className="rounded-full px-1 text-[10px] font-mono bg-accent-2 text-bg">
                      {openReqs}
                    </span>
                  ) : hasPass ? (
                    <span className="rounded-full px-1 text-[10px] font-mono bg-accent-2/15 text-accent-2">
                      Pass
                    </span>
                  ) : null}
                </button>
              )}

              {bundle.isOrganiser && (
                <button
                  type="button"
                  onClick={() => setActiveSheet('host')}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-[11px] font-semibold hover:bg-surface-alt transition ${
                    pub.paused
                      ? 'border-danger/70 bg-danger/10 text-danger'
                      : 'border-accent-2/50 bg-surface text-accent-2'
                  }`}
                >
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  <span>{pub.paused ? 'Host · Paused' : 'Host'}</span>
                </button>
              )}
            </div>

            {/* 3-Phase Transition Modals: Overnight Brief (Day open) & Mission Outcomes (Evening open) */}
            <ModalSheet
              open={phaseBriefModal === 'day'}
              onClose={() => setPhaseBriefModal(null)}
              title={`Day ${pub.day} — Overnight Brief`}
              subtitle="What happened in the night before today's mission opens"
            >
              <div className="space-y-3 text-xs text-ink">
                <p className="rounded-lg border border-border bg-bg p-3">
                  {prevHist?.nightSummary
                    ? themeizeText(prevHist.nightSummary, copy)
                    : 'The night passed quietly. Today’s squads are ready.'}
                </p>
                {dawnReveal && (
                  <div className="rounded-lg border border-accent-2/50 bg-surface-alt p-3 space-y-1.5">
                    <span className="alibi-stamp-slam ink-stamp text-[10px] text-accent-2">
                      Revealed
                    </span>
                    <p>{themeizeText(dawnReveal, copy)}</p>
                  </div>
                )}
                {secret?.marked && !coverIdActive && (
                  <div className="rounded-lg border border-danger/60 bg-danger/10 p-3 text-danger">
                    <strong>Private Notice:</strong> You were Marked in the night. One more strike will eliminate you unless shielded.
                  </div>
                )}
                {cluePack.question && (
                  <div className="rounded-lg border border-accent-2/40 bg-surface-alt/60 p-3 space-y-1">
                    <div className="text-[10px] font-mono uppercase text-accent-2 font-bold">
                      Question of the Day
                    </div>
                    <p>{cluePack.question}</p>
                  </div>
                )}
                {canShareDispatch && (
                  <button
                    type="button"
                    onClick={() => {
                      setPhaseBriefModal(null);
                      setShowDispatch(true);
                    }}
                    className="w-full py-2.5 rounded-lg bg-accent text-white font-semibold text-xs active:scale-[0.98] transition"
                  >
                    Share Morning Dispatch to WhatsApp
                  </button>
                )}
              </div>
            </ModalSheet>

            <ModalSheet
              open={phaseBriefModal === 'evening'}
              onClose={() => setPhaseBriefModal(null)}
              title={`Day ${pub.day} — Mission Outcomes`}
              subtitle="Who picked what before Evening banishment voting begins"
            >
              <div className="space-y-3 text-xs text-ink">
                {dayHist?.cleanDay && hasDangerMeter(config) && (
                  <p className="rounded-xl border border-success/50 bg-success/10 p-3">
                    <strong>Clean day:</strong> every mission passed, so the {copy.dangerMeterName} won&apos;t rise tonight.
                  </p>
                )}
                {Object.values(dayHist?.squadResults || {}).map((r) => (
                  <div
                    key={r.squadId}
                    className={`rounded-xl border p-3 space-y-2 ${
                      r.outcome === 'SABOTAGED'
                        ? 'border-danger/60 bg-danger/10'
                        : 'border-success/50 bg-success/10'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-semibold">{themeizeText(r.summary, copy)}</div>
                      <span
                        className={`alibi-stamp-slam ink-stamp text-[10px] shrink-0 ${
                          r.outcome === 'SABOTAGED' ? 'text-danger' : 'text-success'
                        }`}
                      >
                        {r.outcome === 'SABOTAGED' ? 'FAILED' : 'PASSED'}
                      </span>
                    </div>
                    {r.revealPhoto && (
                      <figure className="space-y-1 border-t border-border/60 pt-2">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-accent-2 font-semibold">
                          Full Photo Reveal
                        </div>
                        <img
                          src={r.revealPhoto.imageDataUrl}
                          alt={r.revealPhoto.caption}
                          className="w-52 h-52 mx-auto rounded-lg object-cover border border-border"
                        />
                        <figcaption className="text-[11px] text-ink-muted text-center">
                          {r.revealPhoto.caption}
                        </figcaption>
                      </figure>
                    )}
                    {r.revealAudio && (
                      <div className="space-y-1 border-t border-border/60 pt-2">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-accent-2 font-semibold">
                          Original Clip Reveal
                        </div>
                        <WiretapPlayer
                          audioDataUrl={r.revealAudio.audioDataUrl}
                          mimeType={r.revealAudio.mimeType}
                          pitchRate={1}
                          label="Play Forward (Original)"
                          compact
                        />
                        <p className="text-[11px] text-ink-muted">{r.revealAudio.caption}</p>
                      </div>
                    )}
                    {Array.isArray(r.sketches) && r.sketches.length > 0 && (
                      <FakeArtistGallery sketches={r.sketches} />
                    )}
                    {Array.isArray(r.dilemmaReveals) && r.dilemmaReveals.length > 0 && (
                      <ul className="space-y-1 border-t border-border/60 pt-2">
                        {r.dilemmaReveals.map((rev) => (
                          <li key={rev.uid} className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold">{rev.name}</span>
                            <span className="text-ink-muted">{rev.display}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
                {Array.isArray(secret?.blurryIntel) &&
                  secret.blurryIntel.filter((b) => b.day === pub.day).length > 0 && (
                    <div className="rounded-xl border border-accent-2/50 bg-surface-alt/70 p-3 space-y-1">
                      <div className="text-[10px] font-mono uppercase font-bold text-accent-2">
                        Private intel
                      </div>
                      {secret.blurryIntel
                        .filter((b) => b.day === pub.day)
                        .map((b, i) => (
                          <p key={i} className="text-xs">
                            {themeizeText(b.text, copy)}
                          </p>
                        ))}
                    </div>
                  )}
              </div>
            </ModalSheet>

            <ModalSheet
              open={activeSheet === 'shortlist'}
              onClose={() => setActiveSheet(null)}
              title="Who can be attacked tonight (Shortlist)"
              subtitle="Players currently on the shortlist"
            >
              <ShortlistCard bundle={bundle} hiddenName={copy.hiddenFaction} />
            </ModalSheet>

            <ModalSheet
              open={activeSheet === 'lead'}
              onClose={() => setActiveSheet(null)}
              title="Mission Lead"
              subtitle="Swap two players across today’s squads"
            >
              <MissionLeadCard bundle={bundle} />
            </ModalSheet>

            <ModalSheet
              open={activeSheet === 'intel'}
              onClose={() => setActiveSheet(null)}
              title="Private clues (Blurry Intel)"
              subtitle="Clues for your team, and anything only you have seen (stays visible under Cover ID)"
            >
              <div className="space-y-2">
                {(secret?.blurryIntel || []).slice(-5).map((item, idx) => (
                  <p key={idx} className="text-xs text-ink rounded-lg border border-accent-2/40 bg-surface-alt/50 p-2.5">
                    <span className="font-mono text-[10px] text-accent-2 font-bold mr-1.5">D{item.day}</span>
                    {plainReceipt(item.text, copy)}
                  </p>
                ))}
              </div>
            </ModalSheet>

            <ModalSheet
              open={activeSheet === 'leader'}
              onClose={() => setActiveSheet(null)}
              title="Team Leader"
              subtitle="Publicly pick tomorrow’s first team"
            >
              <TeamLeaderCard key={`leader_${pub.day}_${myUid}`} bundle={bundle} />
            </ModalSheet>

            <ModalSheet
              open={activeSheet === 'news_plan'}
              onClose={() => setActiveSheet(null)}
              title="News & Plan"
              subtitle="Overnight report, mission details, timetable & WhatsApp share"
            >
              <div className="space-y-3">
                <div className="inline-flex rounded-lg border border-border bg-bg p-0.5 text-[11px] font-semibold">
                  {(
                    [
                      ['news', `News (${news.length})`],
                      ['plan', 'Plan & Share'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setNewsTab(id)}
                      className={`px-3 py-1 rounded-md transition ${
                        newsTab === id ? 'bg-accent-2 text-bg' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {newsTab === 'news' ? (
                  news.length === 0 ? (
                    <p className="text-xs text-ink-muted">
                      No news yet today. Check back after the next phase closes.
                    </p>
                  ) : (
                    <InfoList items={news} />
                  )
                ) : (
                  <div className="space-y-3">
                    {canShareDispatch && (
                      <div className="space-y-2">
                        {summary && (
                          <button
                            type="button"
                            onClick={() => void shareToGroup(summary, setSummaryCopied)}
                            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-accent-2 text-bg font-semibold py-2 px-3 text-xs shadow-sm hover:opacity-95 transition"
                          >
                            <Send className="w-4 h-4 shrink-0" />
                            <span>
                              {summaryCopied
                                ? 'Copied. Paste it in your group'
                                : 'Send today’s results to WhatsApp'}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSheet(null);
                            setShowDispatch(true);
                          }}
                          className={`w-full inline-flex items-center justify-center gap-2 rounded-lg font-semibold py-2 px-3 text-xs transition ${
                            summary
                              ? 'border border-border text-ink hover:bg-surface-alt'
                              : 'bg-accent-2 text-bg shadow-sm hover:opacity-95'
                          }`}
                        >
                          <Share2 className="w-4 h-4 shrink-0" />
                          <span>Share {shareLabel} Image to WhatsApp</span>
                        </button>
                      </div>
                    )}
                    <InfoList items={more} />
                  </div>
                )}
              </div>
            </ModalSheet>

            <ModalSheet
              open={activeSheet === 'extras'}
              onClose={() => setActiveSheet(null)}
              title="Optional Extras"
              subtitle="Private meetings, daily reads & squad draft"
            >
              <div className="space-y-4">
                {meetingsOpenToday && (
                  <section className="space-y-1.5">
                    <h4 className="text-[11px] font-mono uppercase tracking-wider text-accent-2 font-bold">
                      Private Meetings
                    </h4>
                    <MeetingCard key={`meet_${pub.day}_${myUid}`} bundle={bundle} />
                  </section>
                )}
                {readsOpenToday && (
                  <section className="space-y-1.5">
                    <h4 className="text-[11px] font-mono uppercase tracking-wider text-accent-2 font-bold">
                      Daily Reads
                    </h4>
                    <ReadsCard key={`reads_${pub.day}_${myUid}`} bundle={bundle} />
                  </section>
                )}
                {draftOpenToday && (
                  <section className="space-y-1.5">
                    <h4 className="text-[11px] font-mono uppercase tracking-wider text-accent-2 font-bold">
                      Squad Draft
                    </h4>
                    <DraftCard bundle={bundle} />
                  </section>
                )}
              </div>
            </ModalSheet>

            <ModalSheet
              open={activeSheet === 'host'}
              onClose={() => setActiveSheet(null)}
              title="Blind Host Controls"
              subtitle="Manage clock, phases & rules without seeing secret roles or votes"
            >
              <OrganiserPanel bundle={bundle} defaultOpen bare />
            </ModalSheet>
          </>
        );
      })()}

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
