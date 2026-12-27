import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, HelpCircle, ShieldAlert, Sparkles } from 'lucide-react';
import {
  DILEMMA_MISSIONS,
  type DilemmaMissionId,
} from '../../server/src/dilemmaMissions.ts';
import {
  V8_MISSION_META,
  dragnetNetSize,
  peckingOrderPrompt,
  safeHarbourConfig,
  type V8MissionId,
} from '../../server/src/game/socialMissions.ts';
import { SplitCluePiece, SplitCluesPicker } from './SplitClues';
import { shortStrawQuota } from '../../server/src/dilemmaMissions.ts';
import { readChestChoice } from '../../server/src/game/chest.ts';
import { ChestClaim, ChestPicker } from './ChestCards';
import { HotSpotPanel, HotSpotPicker } from './HotSpotCards';
import type { SketchEntry } from '../../server/src/game/mediaMissions.ts';
import { FakeArtistGallery, FakeArtistPad } from './FakeArtistPad';
import { BlindStopPad, DeadMansSwitchPad } from './TactileMissionPads';
import { WiretapPlayer } from './WiretapPlayer';
import { PlayerAvatar } from './PlayerAvatar';
import {
  ONE_SHOT_MISSIONS,
  blindSketchLimit,
  deadMansTarget,
  normalizeWavelengthWord,
  parseBlindStopChoice,
  parseDeadMansChoice,
} from '../../server/src/game/varietyMissions.ts';
import { ModalSheet } from './ModalSheet';
import { spinOf, spinSeen } from '../services/wheel';
import { missionGold, normalizePreset, resolveGameRules } from '../../server/src/setupRules.ts';
import { THEMES } from '../config/themes';
import { hasDangerMeter } from '../config/unlocks';
import { missionGuide, passGoal } from '../services/missionGuide';
import { WORDS } from '../services/plainWords';
import { gameService } from '../services/gameService';
import type { GameBundle, SquadAssignment } from '../types/game';

/** Legacy fallback: draws only the zoomed crop region onto a canvas so no uncropped <img> sits in the DOM. */
const MacroCropCanvas: React.FC<{ imageDataUrl: string; cropX: number; cropY: number }> = ({
  imageDataUrl,
  cropX,
  cropY,
}) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.width, img.height);
      const cropSide = side / 2.4;
      const sx = Math.max(0, Math.min(img.width - cropSide, (img.width - cropSide) * (cropX / 100)));
      const sy = Math.max(0, Math.min(img.height - cropSide, (img.height - cropSide) * (cropY / 100)));
      ctx.drawImage(img, sx, sy, cropSide, cropSide, 0, 0, canvas.width, canvas.height);
    };
    img.src = imageDataUrl;
  }, [imageDataUrl, cropX, cropY]);
  return (
    <canvas
      ref={ref}
      width={224}
      height={224}
      className="w-56 h-56 mx-auto rounded-lg border border-border bg-bg select-none pointer-events-none"
    />
  );
};

interface DilemmaMissionRunnerProps {
  bundle: GameBundle;
  squad: SquadAssignment;
  coverIdActive: boolean;
}

const SAFEHOUSE_LOCATIONS = [
  { id: 'docks', label: 'Docks' },
  { id: 'clocktower', label: 'Clocktower' },
  { id: 'cellar', label: 'Cellar' },
  { id: 'greenhouse', label: 'Greenhouse' },
] as const;

export const DilemmaMissionRunner: React.FC<DilemmaMissionRunnerProps> = ({
  bundle,
  squad,
  coverIdActive,
}) => {
  const { public: pub, secret: mySecret, myUid, mySubmissions, config } = bundle;
  const missionId = squad.missionId as DilemmaMissionId | V8MissionId;
  const meta =
    DILEMMA_MISSIONS.find((m) => m.id === missionId) ??
    V8_MISSION_META.find((m) => m.id === missionId);
  const isHidden = mySecret?.faction === 'HIDDEN';
  const showHiddenOptions = isHidden && !coverIdActive;
  const alreadySubmitted = mySubmissions.missionSubmitted;

  const rules = useMemo(
    () =>
      resolveGameRules(normalizePreset(config.preset), Object.keys(pub.players).length, {
        singleSquadWatchtower: Boolean(config.singleSquadWatchtower),
        rulesVersion: config.rulesVersion,
      }),
    [config.preset, config.singleSquadWatchtower, config.rulesVersion, pub.players]
  );
  const classic = rules.preset === 'classic';
  const goldMode = rules.missionRewardMode === 'gold_for_auction';

  const livingUids = useMemo(
    () =>
      Object.values(pub.players)
        .filter((p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED')
        .map((p) => p.uid),
    [pub.players]
  );

  const squadMates = useMemo(
    () => squad.memberUids.filter((u) => u !== myUid),
    [squad.memberUids, myUid]
  );

  const nominees = useMemo(() => {
    if (Array.isArray(squad.dilemmaNominees) && squad.dilemmaNominees.length > 0) {
      return squad.dilemmaNominees;
    }
    return Object.values(pub.players)
      .filter((p) => (p.status === 'ACTIVE' || p.status === 'COMPROMISED') && !squad.memberUids.includes(p.uid))
      .slice(0, 4)
      .map((p) => p.uid);
  }, [squad.dilemmaNominees, squad.memberUids, pub.players]);

  const spotlightPair: [string, string] | null = useMemo(() => {
    if (squad.dilemmaSpotlight && squad.dilemmaSpotlight.length === 2) {
      return squad.dilemmaSpotlight;
    }
    if (nominees.length >= 2) return [nominees[0], nominees[1]];
    return null;
  }, [squad.dilemmaSpotlight, nominees]);

  const retuned = Boolean(config.scaling?.retunedMissions);
  const copy = THEMES[config.theme].copy[config.tone];
  const netSize = dragnetNetSize(livingUids.length);
  const [choice, setChoice] = useState<string>('');
  const [targetUid, setTargetUid] = useState<string>('');
  const [spoilIfElected, setSpoilIfElected] = useState(false);
  const [spoofDisplay, setSpoofDisplay] = useState<'keep_watch' | 'run_supplies'>('keep_watch');
  const [submitting, setSubmitting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [spoilSpin, setSpoilSpin] = useState(false);
  const [error, setError] = useState('');
  const [guideOpen, setGuideOpen] = useState(false);
  const [sketchDataUrl, setSketchDataUrl] = useState<string | null>(null);
  const [skipSketch, setSkipSketch] = useState(false);
  // The Fake Artist: everyone's drawings, once mine is locked in
  const [drawings, setDrawings] = useState<SketchEntry[] | null>(null);
  const [lockingDrawing, setLockingDrawing] = useState(false);
  const drawnCount = Object.keys(squad.fakeArtist?.drawn ?? {}).length;
  const iHaveDrawn = Boolean(squad.fakeArtist?.drawn?.[myUid]);
  useEffect(() => {
    if (missionId !== 'fake_artist' || !iHaveDrawn) return;
    let live = true;
    gameService
      .fakeArtistDrawing(pub.gameId, pub.day)
      .then((r) => live && r.locked && setDrawings(r.sketches))
      .catch(() => live && setError('Could not load the drawings. Check your connection and reopen the app.'));
    return () => {
      live = false;
    };
  }, [missionId, iHaveDrawn, drawnCount, pub.gameId, pub.day]);
  const lockDrawing = async () => {
    setLockingDrawing(true);
    setError('');
    try {
      const r = await gameService.fakeArtistDrawing(pub.gameId, pub.day, sketchDataUrl ?? '');
      setDrawings(r.sketches);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not lock in your drawing.');
    } finally {
      setLockingDrawing(false);
    }
  };
  const [wavelengthWord, setWavelengthWord] = useState('');
  const [wavelengthMode, setWavelengthMode] = useState<'sync' | 'wildcard' | 'ghost'>('sync');

  const playerName = (uid: string) => pub.players[uid]?.displayName || 'Player';
  const effectiveWavelengthWord = normalizeWavelengthWord(wavelengthWord);

  const canSubmit = useMemo(() => {
    if (missionId === 'wavelength') return effectiveWavelengthWord.length > 0;
    if (!choice) return false;
    if (missionId === 'alibi_lineup' && !targetUid) return false;
    if (missionId === 'pecking_order' && !targetUid) return false;
    if (missionId === 'the_hand_off' && choice !== 'skim_crate' && squadMates.length > 0 && !targetUid)
      return false;
    if (missionId === 'the_hot_seat' && !targetUid) return false;
    if (missionId === 'evidence_locker' && !targetUid) return false;
    if (missionId === 'the_wiretap' && !targetUid) return false;
    if (missionId === 'macro_crop' && !targetUid) return false;
    if (missionId === 'reversed_tape' && !targetUid) return false;
    if (missionId === 'fake_artist' && (!targetUid || !drawings)) return false;
    if (missionId === 'blind_sketch' && !sketchDataUrl && !skipSketch) return false;
    if (missionId === 'the_dragnet' && !targetUid) return false;
    if (missionId === 'the_safe_harbour' && showHiddenOptions && !targetUid) return false;
    if (missionId === 'the_courier' && squadMates.length > 0 && !targetUid) return false;
    if (missionId === 'scapegoat_pact' && squadMates.length > 0 && !targetUid) return false;
    return true;
  }, [
    choice,
    targetUid,
    missionId,
    squadMates.length,
    showHiddenOptions,
    sketchDataUrl,
    skipSketch,
    drawings,
    effectiveWavelengthWord,
  ]);

  const handleSubmit = async () => {
    if (!canSubmit || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const submittedChoice =
        missionId === 'wavelength'
          ? `${showHiddenOptions && wavelengthMode === 'ghost' ? 'ghost' : wavelengthMode === 'wildcard' ? 'wildcard' : 'sync'}:${effectiveWavelengthWord}`
          : choice;
      const isDecoyChoice =
        submittedChoice === 'split_ballot' ||
        submittedChoice === 'skim' ||
        submittedChoice === 'ghost_shift' ||
        submittedChoice === 'phantom_martyr' ||
        submittedChoice === 'spoil_ballot' ||
        submittedChoice === 'rig_crate' ||
        submittedChoice === 'double_dip' ||
        submittedChoice === 'muddy' ||
        submittedChoice === 'smudge' ||
        submittedChoice === 'short_circuit' ||
        submittedChoice.startsWith('ghost:') ||
        submittedChoice === 'sink_delivery' ||
        spoilIfElected;
      await gameService.submitMission(
        pub.gameId,
        pub.day,
        myUid,
        submittedChoice,
        (showHiddenOptions && isDecoyChoice) ||
          (missionId === 'the_chest' && isHidden && readChestChoice(submittedChoice)?.card === 'curse'),
        false,
        {
          targetUid: targetUid || null,
          ...(missionId === 'the_courier' && showHiddenOptions && spoilIfElected
            ? { spoilIfElected: true }
            : {}),
          ...(missionId === 'watch_duty' && showHiddenOptions && submittedChoice === 'ghost_shift'
            ? { spoofDisplay }
            : {}),
          ...(missionId === 'blind_sketch' && sketchDataUrl
            ? { sketchDataUrl }
            : {}),
        }
      );
      setEditing(false);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not lock in mission choice.');
    } finally {
      setSubmitting(false);
    }
  };

  const splitPiece =
    missionId === 'split_clues' && mySecret?.splitClue?.day === pub.day ? (
      <SplitCluePiece
        clue={mySecret.splitClue}
        players={squad.memberUids.length}
        showTruth={showHiddenOptions}
        hiddenLabel={copy.hiddenRank}
      />
    ) : null;

  const hotSpot = missionId === 'hot_spot' ? squad.hotSpot : null;
  const hotSpotSpin = hotSpot ? spinOf(pub, pub.day, 'hotspot') : null;
  const spinWaiting = Boolean(hotSpotSpin && !spoilSpin && !spinSeen(pub.gameId, hotSpotSpin));
  const hotSpotPanel = hotSpot ? (
    <HotSpotPanel
      seat={hotSpot}
      card={mySecret?.hotSpotCard?.day === pub.day ? mySecret.hotSpotCard : null}
      myUid={myUid}
      name={playerName(hotSpot.uid)}
      answered={Boolean(pub.players[hotSpot.uid]?.hasSubmittedPhase)}
      call={choice}
    />
  ) : null;

  const isOneShot = ONE_SHOT_MISSIONS.has(missionId);
  if (alreadySubmitted && !editing) {
    const showSurrenderedCover =
      missionId === 'silent_veto' &&
      (choice === 'surrender_vote' ||
        choice === 'surrender' ||
        (choice === 'phantom_martyr' && coverIdActive));
    const savedChoice = mySubmissions.missionChoice ?? choice;
    let oneShotSummary: string | null = null;
    if (missionId === 'dead_mans_switch') {
      const parsed = parseDeadMansChoice(savedChoice);
      if (parsed?.kind === 'bank') {
        oneShotSummary = `Banked ${parsed.pts} pts — locked in (one try only).`;
      } else if (parsed?.kind === 'bust' || parsed?.kind === 'short_circuit') {
        oneShotSummary =
          parsed.kind === 'short_circuit' && !coverIdActive
            ? 'Locked in as Overloaded (0) — sabotage sealed.'
            : 'Overloaded (0) — locked in (one try only).';
      }
    } else if (missionId === 'blind_stop') {
      const parsed = parseBlindStopChoice(savedChoice);
      if (parsed) {
        oneShotSummary = `Stopped at ${(parsed.ms / 1000).toFixed(2)}s — locked in (one try only).`;
      }
    }
    return (
      <div className="alibi-sealed-pop p-3.5 rounded-xl bg-success/10 border border-success/50 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-success font-semibold text-sm">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{meta?.title ?? 'Mission'} — Locked In</span>
          </div>
          {!isOneShot && (
            <button
              type="button"
              onClick={() => {
                // The chest cards are picked afresh, so an old pick can't be sent by mistake
                if (missionId === 'the_chest') setChoice('');
                setEditing(true);
              }}
              className="text-xs px-2.5 py-1 rounded-lg bg-surface hover:bg-surface-alt text-ink border border-border"
            >
              Change
            </button>
          )}
        </div>
        {oneShotSummary ? (
          <p className="text-xs text-ink font-medium">{oneShotSummary}</p>
        ) : showSurrenderedCover ? (
          <p className="text-xs text-accent-2 font-medium">
            Vote surrendered for tonight. Your choice is sealed.
          </p>
        ) : (
          <p className="text-xs text-ink-muted">
            Your choice is sealed. Submission order never affects the outcome.
          </p>
        )}
        {splitPiece}
        {missionId === 'the_chest' && <ChestClaim choice={choice} />}
        {hotSpotPanel}
      </div>
    );
  }

  const rewardHint = (directLabel: string, goldAmt: number) =>
    goldMode ? `+${missionGold(goldAmt, config)} Bonus Gold for Black Market` : directLabel;

  const passRequirement = passGoal(missionId, squad.memberUids.length, bundle);
  const guide = missionGuide(missionId, squad.memberUids.length, bundle);
  const failShort = hasDangerMeter(config)
    ? `${copy.dangerMeterName} ↑`
    : '+1 Shortlist name';
  const winShort =
    missionId === 'split_clues'
      ? 'Mystery Prize (secret)'
      : missionId === 'the_chest'
      ? 'Spyglass (secret)'
      : missionId === 'hot_spot'
      ? 'Shield or Extra Ballot'
      : missionId === 'the_safe_harbour'
      ? 'Shorter Shortlist'
      : missionId === 'the_dragnet'
      ? 'Top suspects revealed'
      : missionId === 'the_hand_off'
      ? 'Crate reward + clue'
      : missionId === 'the_stash'
      ? 'Reward for Reach'
      : 'Clue + reward chance';

  return (
    <div className="space-y-2.5">
      <div className="p-3 rounded-xl bg-surface border border-border space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <h4 className="text-sm font-bold text-ink truncate">{meta?.title ?? 'Daily Mission'}</h4>
            <span className="text-[10px] font-mono text-ink-muted shrink-0">({squad.memberUids.length}p)</span>
          </div>
          {guide && (
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              aria-label={`How ${guide.title} works`}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-bg px-2 py-0.5 text-[10px] font-mono text-accent-2 hover:bg-surface-alt shrink-0"
            >
              <HelpCircle className="w-3 h-3" />
              Details
            </button>
          )}
        </div>
        {guide?.play && (
          <p className="text-xs text-ink leading-snug">{guide.play}</p>
        )}
        <div className="pt-1.5 border-t border-border/60 space-y-0.5 text-[11px] leading-snug">
          <div className="text-accent-2 font-medium">
            Goal: <span className="text-ink font-normal">{passRequirement}</span>
          </div>
          <div className="text-[10.5px] text-ink-muted">
            <span className="text-success font-semibold">Win:</span> {winShort}
            <span className="mx-1.5 opacity-50">·</span>
            <span className="text-danger font-semibold">Fail:</span> {failShort}
          </div>
        </div>
        {pub.day === 1 && Object.keys(pub.players).length === 6 && Number(config.rulesVersion || 1) >= 9 && (
          <p className="text-[10px] text-ink-muted leading-tight">
            6p: team clues start Day 2; secret rewards work today.
          </p>
        )}
      </div>

      {/* Asymmetric Private Safehouse Hint — shows 1 plausible single hint under Cover ID for Hidden */}
      {missionId === 'safehouse_drop' && mySecret?.safehouseHint && mySecret.safehouseHint.day === pub.day && (
        <div className="p-2.5 rounded-xl bg-surface-alt border border-accent-2/50 text-xs text-ink flex items-start gap-2">
          <Sparkles className="w-4 h-4 shrink-0 text-accent-2 mt-0.5" />
          <span>
            {coverIdActive && isHidden
              ? mySecret.safehouseHint.coverText ||
                'Private Intel: Check the Trap room carefully and avoid it.'
              : mySecret.safehouseHint.text}
          </span>
        </div>
      )}

      {/* 1. The Alibi Lineup */}
      {missionId === 'alibi_lineup' && (
        <div className="space-y-3">
          <div>
            <div className="text-xs font-semibold text-ink mb-1.5">
              1. Pick a player to back:
            </div>
            <div className="grid grid-cols-2 gap-2">
              {nominees.map((uid) => (
                <button
                  key={uid}
                  type="button"
                  onClick={() => setTargetUid(uid)}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold border text-left active:scale-[0.98] transition ${
                    targetUid === uid
                      ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                      : 'bg-bg border-border text-ink hover:bg-surface-alt'
                  }`}
                >
                  <PlayerAvatar player={pub.players[uid]} theme={config.theme} size="xs" />
                  <span className="truncate">{playerName(uid)}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-ink">2. Pick your play:</div>
            <button
              type="button"
              onClick={() => setChoice('team_vote')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'team_vote'
                  ? 'bg-success/15 border-success text-ink ring-1 ring-success/40'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Team Vote</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  Helps pass
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                Counts toward majority agreement to pass the mission.
              </div>
            </button>
            <button
              type="button"
              onClick={() => setChoice('dark_horse')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'dark_horse'
                  ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Dark Horse Bet</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  {rewardHint('No vote · Extra Ballot', 1)}
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                Doesn&apos;t help pass — if the team still passes, you get {rewardHint('a double vote tomorrow (Extra Ballot)', 1)}.
              </div>
            </button>
            {showHiddenOptions && (
              <button
                type="button"
                onClick={() => setChoice('split_ballot')}
                className={`w-full p-2.5 rounded-xl border text-left transition ${
                  choice === 'split_ballot'
                    ? 'bg-danger/20 border-danger text-ink ring-1 ring-danger/50'
                    : 'bg-danger/10 border-danger/60 text-ink hover:bg-danger/15'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-danger" />
                    Split Ballot
                  </span>
                  <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-danger/15 text-danger border border-danger/50">
                    Cancels 1 vote
                  </span>
                </div>
                <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                  Cancels out one matching Team Vote. Shown picking a name like everyone else; on a fail nobody sees who bet.
                </div>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 2. The Short Straw */}
      {missionId === 'short_straw' && (
        <div className="space-y-2">
          <p className="text-xs text-ink-muted leading-snug">
            Everyone secretly adds <strong className="text-ink">2, 1, or 0 pts</strong>. Your
            team needs <strong className="text-accent-2">{shortStrawQuota(squad.memberUids.length, retuned)} pts total</strong> to pass:
          </p>
          {[
            {
              id: 'carry',
              label: 'Carry — Add 2 pts',
              tag: 'Risk: unprotected',
              desc: 'Covers for a teammate adding 0, but nothing can save you tonight (even a Shield).',
            },
            {
              id: 'steady',
              label: 'Steady — Add 1 pt',
              tag: 'Safe · fair share',
              desc: 'No risk, no reward — does your part for the team.',
            },
            {
              id: 'pocket_ticket',
              label: 'Pocket a Ticket — Add 0 pts',
              tag: rewardHint('Shield chance', 2),
              desc: `Risky for the team — if you still pass, one 0-pt picker wins ${rewardHint('a Night Shield', 2)}.`,
            },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setChoice(opt.id)}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === opt.id
                  ? opt.id === 'steady'
                    ? 'bg-success/15 border-success text-ink ring-1 ring-success/40'
                    : 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">{opt.label}</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  {opt.tag}
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">{opt.desc}</div>
            </button>
          ))}
          {showHiddenOptions && (
            <button
              type="button"
              onClick={() => setChoice('skim')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'skim'
                  ? 'bg-danger/20 border-danger text-ink ring-1 ring-danger/50'
                  : 'bg-danger/10 border-danger/60 text-ink hover:bg-danger/15'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-danger" />
                  Skim — Secretly add {retuned ? '0' : '-1'} pt{retuned ? 's' : ''}
                </span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-danger/15 text-danger border border-danger/50">
                  Looks like Steady
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                {retuned
                  ? 'Shows as Steady (+1) in the reveal — or switches to Ticket if failing would expose your math.'
                  : 'Shows as Steady (+1) in the reveal, but secretly subtracts 1 from the team total.'}
              </div>
            </button>
          )}
        </div>
      )}

      {/* 3. Watch Duty */}
      {missionId === 'watch_duty' && (
        <div className="space-y-2">
          <p className="text-xs text-ink-muted leading-snug">
            Team needs at least <strong className="text-ink">1 Keep Watch</strong>,{' '}
            <strong className="text-ink">1 Run Supplies</strong>, and at most{' '}
            <strong className="text-ink">1 Barricade</strong>:
          </p>
          {[
            { id: 'keep_watch', label: 'Keep Watch', tag: 'Required job', desc: 'At least 1 Keep Watch is needed to pass.' },
            { id: 'run_supplies', label: 'Run Supplies', tag: 'Required job', desc: 'At least 1 Run Supplies is needed to pass.' },
            {
              id: 'barricade',
              label: 'Barricade Self',
              tag: rewardHint('Shield · max 1', 2),
              desc: `If the team passes you get ${rewardHint(WORDS.shield, 2)}. Two or more Barricades fail the mission.`,
            },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setChoice(opt.id)}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === opt.id
                  ? opt.id === 'barricade'
                    ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                    : 'bg-success/15 border-success text-ink ring-1 ring-success/40'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">{opt.label}</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  {opt.tag}
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">{opt.desc}</div>
            </button>
          ))}
          {showHiddenOptions && (
            <div className={`p-2.5 rounded-xl border space-y-2 transition ${
              choice === 'ghost_shift'
                ? 'bg-danger/20 border-danger text-ink ring-1 ring-danger/50'
                : 'bg-danger/10 border-danger/60 text-ink'
            }`}>
              <button
                type="button"
                onClick={() => setChoice('ghost_shift')}
                className="w-full text-left"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-danger" />
                    Ghost Shift
                  </span>
                  <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-danger/15 text-danger border border-danger/50">
                    Counts as Barricade
                  </span>
                </div>
                <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                  Counts secretly as Barricade Self while displaying as Keep Watch or Run Supplies (falls back to Barricade Self if hiding would expose you).
                </div>
              </button>
              {choice === 'ghost_shift' && (
                <div className="flex items-center gap-2 pt-1">
                  <span className="text-[11px] text-ink-muted">Display publicly as:</span>
                  {(['keep_watch', 'run_supplies'] as const).map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setSpoofDisplay(sp)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] border font-semibold ${
                        spoofDisplay === sp
                          ? 'bg-danger text-white border-danger'
                          : 'bg-bg border-border text-ink hover:bg-surface-alt'
                      }`}
                    >
                      {sp === 'keep_watch' ? 'Keep Watch' : 'Run Supplies'}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 4. The Safehouse Drop */}
      {missionId === 'safehouse_drop' && (
        <div className="space-y-2">
          <p className="text-xs text-ink-muted leading-snug">
            Compare your private hints first — avoid the Trap (instant fail). Solo in the Secret Stash wins{' '}
            {rewardHint('a double vote tomorrow (Extra Ballot)', 2)}:
          </p>
          <div className="grid grid-cols-2 gap-2">
            {SAFEHOUSE_LOCATIONS.map((loc) => (
              <button
                key={loc.id}
                type="button"
                onClick={() => setChoice(loc.id)}
                className={`p-3 rounded-xl border text-left transition ${
                  choice === loc.id
                    ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                    : 'bg-bg border-border text-ink hover:bg-surface-alt'
                }`}
              >
                <div className="text-xs font-bold">{loc.label}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 5. The Courier */}
      {missionId === 'the_courier' && (
        <div className="space-y-3">
          <div>
            <div className="text-xs font-semibold text-ink mb-1.5">1. Elect a Courier (not yourself):</div>
            <div className="grid grid-cols-2 gap-2">
              {squadMates.map((uid) => (
                <button
                  key={uid}
                  type="button"
                  onClick={() => setTargetUid(uid)}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold border text-left active:scale-[0.98] transition ${
                    targetUid === uid
                      ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                      : 'bg-bg border-border text-ink hover:bg-surface-alt'
                  }`}
                >
                  <PlayerAvatar player={pub.players[uid]} theme={config.theme} size="xs" />
                  <span className="truncate">{playerName(uid)}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-ink">2. Back the delivery or take a cut:</div>
            <button
              type="button"
              onClick={() => setChoice('back_squad')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'back_squad'
                  ? 'bg-success/15 border-success text-ink ring-1 ring-success/40'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Back the Squad</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  Helps pass
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                Helps the team pass (and delivers cleanly if you are elected Courier).
              </div>
            </button>
            <button
              type="button"
              onClick={() => setChoice('take_cut')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'take_cut'
                  ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Take a Cut</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  {rewardHint('Clue or Shield', 2)}
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                If the team passes you get {WORDS.clue}, or {rewardHint(WORDS.shield, 2)} if chosen as Courier.
              </div>
            </button>
            {showHiddenOptions && retuned && (
              <button
                type="button"
                onClick={() => setChoice('sink_delivery')}
                className={`w-full p-2.5 rounded-xl border text-left transition ${
                  choice === 'sink_delivery'
                    ? 'bg-danger/20 border-danger text-ink ring-1 ring-danger/50'
                    : 'bg-danger/10 border-danger/60 text-ink hover:bg-danger/15'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-danger" />
                    Sink the Delivery
                  </span>
                  <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-danger/15 text-danger border border-danger/50">
                    Sabotage · decoy
                  </span>
                </div>
                <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                  Shows as Back the Squad, but cancels one backer. If you are elected Courier, the delivery fails.
                </div>
              </button>
            )}
            {showHiddenOptions && !retuned && (
              <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-danger/10 border border-danger/60 cursor-pointer">
                <input
                  type="checkbox"
                  checked={spoilIfElected}
                  onChange={(e) => setSpoilIfElected(e.target.checked)}
                  className="accent-danger"
                />
                <span className="text-xs text-ink">
                  <strong>Spoil if Elected</strong> ({copy.hiddenRank}): quietly fail the delivery if you are chosen as Courier.
                </span>
              </label>
            )}
          </div>
        </div>
      )}

      {/* 6. The Silent Veto */}
      {missionId === 'silent_veto' && (
        <div className="space-y-2">
          <p className="text-xs text-ink-muted leading-snug">
            At least <strong className="text-accent-2">{squad.memberUids.length <= 3 ? 1 : 2} player{squad.memberUids.length <= 3 ? '' : 's'}</strong> must give up tonight&apos;s Evening vote to pass:
          </p>
          <button
            type="button"
            onClick={() => setChoice('surrender_vote')}
            className={`w-full p-2.5 rounded-xl border text-left transition ${
              choice === 'surrender_vote'
                ? 'bg-success/15 border-success text-ink ring-1 ring-success/40'
                : 'bg-bg border-border text-ink hover:bg-surface-alt'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold">Surrender Tonight&apos;s Vote</span>
              <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                {rewardHint('Helps pass · Shield', 2)}
              </span>
            </div>
            <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
              Give up your ballot tonight. If the team passes, you get {rewardHint(WORDS.shield, 2)}.
            </div>
          </button>
          <button
            type="button"
            onClick={() => setChoice('keep_vote')}
            className={`w-full p-2.5 rounded-xl border text-left transition ${
              choice === 'keep_vote'
                ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                : 'bg-bg border-border text-ink hover:bg-surface-alt'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold">Keep My Vote</span>
              <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                Vote tonight
              </span>
            </div>
            <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
              Keep your Evening ballot intact (doesn&apos;t count toward the quota).
            </div>
          </button>
          {showHiddenOptions && (
            <button
              type="button"
              onClick={() => setChoice('phantom_martyr')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'phantom_martyr'
                  ? 'bg-danger/20 border-danger text-ink ring-1 ring-danger/50'
                  : 'bg-danger/10 border-danger/60 text-ink hover:bg-danger/15'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-danger" />
                  Phantom Martyr
                </span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-danger/15 text-danger border border-danger/50">
                  Fake surrender
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                Adds 0 to quota. On a fail it displays as Kept Vote (you keep voting). On a pass you lose tonight&apos;s vote too so nobody can tell.
              </div>
            </button>
          )}
        </div>
      )}

      {/* 7. The Blackmail File */}
      {missionId === 'blackmail_file' && (
        <div className="space-y-2">
          <p className="text-xs text-ink-muted leading-snug">
            At least <strong className="text-accent-2">{Math.max(1, squad.memberUids.length - 1)} Expose Both</strong> picks pass — or quietly shield one outsider
            {spotlightPair ? (
              <>
                : <strong className="text-ink">{playerName(spotlightPair[0])}</strong> &amp;{' '}
                <strong className="text-ink">{playerName(spotlightPair[1])}</strong>.
              </>
            ) : '.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setChoice('expose_both');
              setTargetUid('');
            }}
            className={`w-full p-2.5 rounded-xl border text-left transition ${
              choice === 'expose_both'
                ? 'bg-success/15 border-success text-ink ring-1 ring-success/40'
                : 'bg-bg border-border text-ink hover:bg-surface-alt'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold">Expose Both</span>
              <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                Helps pass
              </span>
            </div>
            <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
              Counts toward the {Math.max(1, squad.memberUids.length - 1)} picks needed to pass.
            </div>
          </button>
          {spotlightPair && (
            <>
              <button
                type="button"
                onClick={() => {
                  setChoice('shield_a');
                  setTargetUid(spotlightPair[0]);
                }}
                className={`w-full p-2.5 rounded-xl border text-left transition ${
                  choice === 'shield_a'
                    ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                    : 'bg-bg border-border text-ink hover:bg-surface-alt'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">Shield {playerName(spotlightPair[0])}</span>
                  <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                    {rewardHint('Extra Ballot if alive', 2)}
                  </span>
                </div>
                <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                  If they survive tonight you get {rewardHint('a double vote tomorrow (Extra Ballot)', 2)}.
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setChoice('shield_b');
                  setTargetUid(spotlightPair[1]);
                }}
                className={`w-full p-2.5 rounded-xl border text-left transition ${
                  choice === 'shield_b'
                    ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                    : 'bg-bg border-border text-ink hover:bg-surface-alt'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">Shield {playerName(spotlightPair[1])}</span>
                  <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                    {rewardHint('Extra Ballot if alive', 2)}
                  </span>
                </div>
                <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                  If they survive tonight you get {rewardHint('a double vote tomorrow (Extra Ballot)', 2)}.
                </div>
              </button>
            </>
          )}
        </div>
      )}

      {/* 8. The Scapegoat Pact */}
      {missionId === 'scapegoat_pact' && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-ink">
              1. Play clean or try to skim a Shield (2+ skimmers = fail):
            </div>
            <button
              type="button"
              onClick={() => setChoice('play_clean')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'play_clean'
                  ? 'bg-success/15 border-success text-ink ring-1 ring-success/40'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Play Clean</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  Safe · Clue
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                If nobody skims, the team gets {WORDS.clue}. Naming a solo skimmer cancels their shield.
              </div>
            </button>
            <button
              type="button"
              onClick={() => setChoice('skim_protection')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'skim_protection'
                  ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Skim Protection</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  {rewardHint('Shield if solo', 2)}
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                Be the only skimmer (and avoid being named) to win {rewardHint(WORDS.shield, 2)}.
              </div>
            </button>
          </div>
          <div>
            <div className="text-xs font-semibold text-ink mb-1.5">
              2. Call out 1 teammate you think might skim (blocks their Shield if right):
            </div>
            <div className="grid grid-cols-2 gap-2">
              {squadMates.map((uid) => (
                <button
                  key={uid}
                  type="button"
                  onClick={() => setTargetUid(uid)}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold border text-left active:scale-[0.98] transition ${
                    targetUid === uid
                      ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                      : 'bg-bg border-border text-ink hover:bg-surface-alt'
                  }`}
                >
                  <PlayerAvatar player={pub.players[uid]} theme={config.theme} size="xs" />
                  <span className="truncate">{playerName(uid)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 9. The Pecking Order */}
      {missionId === 'pecking_order' && (
        <div className="space-y-3">
          <div>
            <div className="text-xs font-semibold text-ink mb-1.5">
              1. {peckingOrderPrompt(pub.gameId, pub.day)}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {nominees.slice(0, 3).map((uid) => (
                <button
                  key={uid}
                  type="button"
                  onClick={() => setTargetUid(uid)}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold border text-left active:scale-[0.98] transition ${
                    targetUid === uid
                      ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                      : 'bg-bg border-border text-ink hover:bg-surface-alt'
                  }`}
                >
                  <PlayerAvatar player={pub.players[uid]} theme={config.theme} size="xs" />
                  <span className="truncate">{playerName(uid)}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-ink">2. Pick your play:</div>
            <button
              type="button"
              onClick={() => setChoice('lock_group')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'lock_group'
                  ? 'bg-success/15 border-success text-ink ring-1 ring-success/40'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Lock Group Pick</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  Helps pass · Clue
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                Counts toward majority agreement — if the team passes, you get {WORDS.clue}.
              </div>
            </button>
            <button
              type="button"
              onClick={() => setChoice('side_bet')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'side_bet'
                  ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Take a Side Bet</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  Different pick · Reward
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                Doesn&apos;t help pass — if it passes and your pick differed, you may win {rewardHint(classic ? WORDS.ballot : WORDS.audit, 1)}.
              </div>
            </button>
            {showHiddenOptions && (
              <button
                type="button"
                onClick={() => setChoice('spoil_ballot')}
                className={`w-full p-2.5 rounded-xl border text-left transition ${
                  choice === 'spoil_ballot'
                    ? 'bg-danger/20 border-danger text-ink ring-1 ring-danger/50'
                    : 'bg-danger/10 border-danger/60 text-ink hover:bg-danger/15'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold">
                    <ShieldAlert className="w-3.5 h-3.5 text-danger" />
                    Spoil Ballot
                  </span>
                  <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-danger/15 text-danger border border-danger/50">
                    Cancels 1 pick
                  </span>
                </div>
                <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                  Cancels out one matching Group Pick while showing you picking a name like everyone else.
                </div>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 10. The Hand-Off */}
      {missionId === 'the_hand_off' && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-ink">1. Back the crate vote or skim:</div>
            <button
              type="button"
              onClick={() => setChoice('back_teammate')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'back_teammate'
                  ? 'bg-success/15 border-success text-ink ring-1 ring-success/40'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Back a Teammate</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  Helps pass · Crate
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                The most-voted teammate wins the crate: {rewardHint(WORDS.tool, 2)}.
              </div>
            </button>
            <button
              type="button"
              onClick={() => setChoice('skim_crate')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'skim_crate'
                  ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Skim the Crate</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  {rewardHint('No vote · Extra Ballot', 2)}
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                You don&apos;t vote — if the team still passes, you get {rewardHint(WORDS.ballot, 2)}.
              </div>
            </button>
            {showHiddenOptions && (
              <button
                type="button"
                onClick={() => setChoice('rig_crate')}
                className={`w-full p-2.5 rounded-xl border text-left transition ${
                  choice === 'rig_crate'
                    ? 'bg-danger/20 border-danger text-ink ring-1 ring-danger/50'
                    : 'bg-danger/10 border-danger/60 text-ink hover:bg-danger/15'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold">
                    <ShieldAlert className="w-3.5 h-3.5 text-danger" />
                    Rig the Crate
                  </span>
                  <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-danger/15 text-danger border border-danger/50">
                    -1 vote · decoy
                  </span>
                </div>
                <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                  Applies −1 to the leading recipient while displaying as a normal Back vote.
                </div>
              </button>
            )}
          </div>
          {choice !== 'skim_crate' && (
            <div>
              <div className="text-xs font-semibold text-ink mb-1.5">
                2. Pick a teammate (not yourself):
              </div>
              <div className="grid grid-cols-2 gap-2">
                {squadMates.map((uid) => (
                  <button
                    key={uid}
                    type="button"
                    onClick={() => setTargetUid(uid)}
                    className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold border text-left transition active:scale-[0.98] ${
                      targetUid === uid
                        ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                        : 'bg-bg border-border text-ink hover:bg-surface-alt'
                    }`}
                  >
                    <PlayerAvatar player={pub.players[uid]} theme={config.theme} size="xs" />
                    <span className="truncate">{playerName(uid)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 11. The Stash */}
      {missionId === 'the_stash' && (
        <div className="space-y-1.5">
          <p className="text-xs text-ink-muted leading-snug pb-0.5">
            Keep total <strong className="text-ink">Greed</strong> within the room limit or the Stash burns:
          </p>
          <button
            type="button"
            onClick={() => setChoice('hold_back')}
            className={`w-full p-2.5 rounded-xl border text-left transition ${
              choice === 'hold_back'
                ? 'bg-success/15 border-success text-ink ring-1 ring-success/40'
                : 'bg-bg border-border text-ink hover:bg-surface-alt'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold">Hold Back</span>
              <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                Safe · 0 Greed
              </span>
            </div>
            <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
              Safe team play — adds 0 to the room Greed Count.
            </div>
          </button>
          <button
            type="button"
            onClick={() => setChoice('reach')}
            className={`w-full p-2.5 rounded-xl border text-left transition ${
              choice === 'reach'
                ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                : 'bg-bg border-border text-ink hover:bg-surface-alt'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold">Reach for the Stash</span>
              <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                +1 Greed · Tool
              </span>
            </div>
            <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
              Adds 1 Greed — if the room holds, you could win {rewardHint(WORDS.tool, 2)}.
            </div>
          </button>
          <button
            type="button"
            onClick={() => setChoice('guard')}
            className={`w-full p-2.5 rounded-xl border text-left transition ${
              choice === 'guard'
                ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                : 'bg-bg border-border text-ink hover:bg-surface-alt'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold">Guard the Door</span>
              <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                +1 Limit · Clue
              </span>
            </div>
            <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
              Raises the Greed limit by 1 — if the room holds, one Guard gets {WORDS.clue}.
            </div>
          </button>
          {showHiddenOptions && (
            <button
              type="button"
              onClick={() => setChoice('double_dip')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'double_dip'
                  ? 'bg-danger/20 border-danger text-ink ring-1 ring-danger/50'
                  : 'bg-danger/10 border-danger/60 text-ink hover:bg-danger/15'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold">
                  <ShieldAlert className="w-3.5 h-3.5 text-danger" />
                  Double-Dip
                </span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-danger/15 text-danger border border-danger/50">
                  Secret +1 Greed
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                Secretly adds +1 Greed. Shows as Hold Back (or Reach if the room busts and Hold Back would expose you).
              </div>
            </button>
          )}
        </div>
      )}

      {/* 12. Who Wrote It? (the_hot_seat) */}
      {missionId === 'the_hot_seat' && (
        <div className="space-y-3">
          {squad.hotSeatCard && (
            <div className="p-2.5 rounded-xl bg-surface-alt border border-accent-2/50 space-y-1">
              <div className="text-[10px] font-mono uppercase tracking-wider text-accent-2 font-semibold">
                Anonymous Day 0 Answer
              </div>
              <div className="text-xs text-ink-muted">{squad.hotSeatCard.question}</div>
              <div className="text-sm font-bold text-ink">“{squad.hotSeatCard.answer}”</div>
              <div className="text-[10.5px] text-ink-muted">Keep a poker face if it&apos;s yours!</div>
            </div>
          )}
          <div>
            <div className="text-xs font-semibold text-ink mb-1.5">1. Pick a nominee:</div>
            <div className="grid grid-cols-2 gap-2">
              {(squad.hotSeatCard?.nominees ?? nominees).map((uid) => (
                <button
                  key={uid}
                  type="button"
                  onClick={() => setTargetUid(uid)}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold border text-left active:scale-[0.98] transition ${
                    targetUid === uid
                      ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                      : 'bg-bg border-border text-ink hover:bg-surface-alt'
                  }`}
                >
                  <PlayerAvatar player={pub.players[uid]} theme={config.theme} size="xs" />
                  <span className="truncate">{playerName(uid)}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-ink">2. Match the crowd or bet on the real author:</div>
            <button
              type="button"
              onClick={() => setChoice('crowd')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'crowd'
                  ? 'bg-success/15 border-success text-ink ring-1 ring-success/40'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Vote With the Crowd</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  Helps pass
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                Counts toward passing — if nobody snipes right, one Crowd voter wins {rewardHint(WORDS.ballot, 2)}.
              </div>
            </button>
            <button
              type="button"
              onClick={() => setChoice('snipe')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'snipe'
                  ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Snipe the Truth</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  Reward if right
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                Bet on who really wrote it for {rewardHint(classic ? WORDS.ballot : `${WORDS.ballot} or ${WORDS.ledger}`, 2)} even if the room fails. (Authors can&apos;t win by picking themselves.)
              </div>
            </button>
            {showHiddenOptions && (
              <button
                type="button"
                onClick={() => setChoice('muddy')}
                className={`w-full p-2.5 rounded-xl border text-left transition ${
                  choice === 'muddy'
                    ? 'bg-danger/20 border-danger text-ink ring-1 ring-danger/50'
                    : 'bg-danger/10 border-danger/60 text-ink hover:bg-danger/15'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold">
                    <ShieldAlert className="w-3.5 h-3.5 text-danger" />
                    Muddy the Waters
                  </span>
                  <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-danger/15 text-danger border border-danger/50">
                    Cancels Crowd vote
                  </span>
                </div>
                <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                  Cancels out {livingUids.length >= 14 ? '2 Crowd votes' : '1 Crowd vote'} while showing as a Crowd voter.
                </div>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 13. The Dragnet */}
      {missionId === 'the_dragnet' && (
        <div className="space-y-2">
          <p className="text-xs text-ink-muted leading-snug">
            Tag <strong className="text-ink">1 player you think is {copy.hiddenRank}</strong> — catch at least one in the top{' '}
            <strong className="text-accent-2">{netSize}</strong> to pass:
          </p>
          <div className="grid grid-cols-2 gap-2">
            {livingUids
              .filter((u) => u !== myUid)
              .map((uid) => (
                <button
                  key={uid}
                  type="button"
                  onClick={() => {
                    setChoice('tag');
                    setTargetUid(uid);
                  }}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold border text-left active:scale-[0.98] transition ${
                    targetUid === uid
                      ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                      : 'bg-bg border-border text-ink hover:bg-surface-alt'
                  }`}
                >
                  <PlayerAvatar player={pub.players[uid]} theme={config.theme} size="xs" />
                  <span className="truncate">{playerName(uid)}</span>
                </button>
              ))}
          </div>
          <p className="text-[11px] text-ink-muted leading-snug">
            A hit reveals the {netSize === 1 ? 'most-tagged name' : `${netSize} most-tagged names`}
            {hasDangerMeter(config) ? `, stops tonight’s ${copy.dangerMeterName} rise,` : ','} and one tagger
            wins {classic ? WORDS.ballot : WORDS.tool}. A miss keeps every tag sealed.
          </p>
        </div>
      )}

      {/* 14. The Safe Harbour */}
      {missionId === 'the_safe_harbour' && (() => {
        const cfg = safeHarbourConfig(livingUids.length);
        const houses = Array.from({ length: cfg.houses }, (_, i) => ({
          id: `house_${i + 1}`,
          label: `House ${String.fromCharCode(65 + i)}`,
        }));
        return (
          <div className="space-y-3">
            <p className="text-xs text-ink-muted leading-snug">
              {showHiddenOptions
                ? `Pick a dummy shelter publicly, then secretly choose a house to raid (${cfg.raids} raided total).`
                : `Bluff in WhatsApp and spread out — ${cfg.raids} of the ${cfg.houses} houses will be raided.`}
            </p>
            <div>
              <div className="text-xs font-semibold text-ink mb-1.5">
                {showHiddenOptions
                  ? '1. Pick your public dummy shelter:'
                  : '1. Pick a Safe House to shelter in:'}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {houses.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => setChoice(h.id)}
                    className={`px-3 py-2.5 rounded-xl text-xs font-semibold border text-left transition ${
                      choice === h.id
                        ? 'bg-success/15 border-success text-ink ring-1 ring-success/40'
                        : 'bg-bg border-border text-ink hover:bg-surface-alt'
                    }`}
                  >
                    {h.label}
                  </button>
                ))}
              </div>
            </div>
            {showHiddenOptions && (
              <div>
                <div className="text-xs font-semibold text-danger mb-1.5">
                  2. Vote which Safe House to RAID (secret):
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {houses.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => setTargetUid(h.id)}
                      className={`px-3 py-2.5 rounded-xl text-xs font-semibold border text-left transition ${
                        targetUid === h.id
                          ? 'bg-danger/20 border-danger text-ink ring-1 ring-danger/50'
                          : 'bg-danger/10 border-danger/60 text-ink hover:bg-danger/15'
                      }`}
                    >
                      Raid {h.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* 15. Split Clues */}
      {missionId === 'split_clues' && (
        <>
          {splitPiece}
          <SplitCluesPicker
            players={squad.memberUids.length}
            packId={mySecret?.splitClue?.packId}
            onChange={setChoice}
          />
        </>
      )}

      {/* 17. Hot Spot: the name waits until this phone has watched the wheel */}
      {hotSpot && spinWaiting && (
        <div className="p-3 rounded-xl bg-surface-alt border border-accent-2/50 text-xs text-ink space-y-2">
          <p>The wheel has picked who’s on the spot. Tap Watch at the top of this screen to see it spin.</p>
          <button type="button" onClick={() => setSpoilSpin(true)} className="underline text-ink-muted hover:text-ink">
            Skip the spin and show me
          </button>
        </div>
      )}
      {hotSpot && !spinWaiting && (
        <>
          {hotSpotPanel}
          <HotSpotPicker mine={hotSpot.uid === myUid} choice={choice} onChange={setChoice} />
        </>
      )}

      {/* 18. The Evidence Locker (evidence_locker) */}
      {missionId === 'evidence_locker' && (
        <div className="space-y-3">
          {squad.evidenceLockerCard && (
            <div className="p-2.5 rounded-xl bg-surface-alt border border-accent-2/50 space-y-2">
              <div className="text-[10px] font-mono uppercase tracking-wider text-accent-2 font-semibold">
                Anonymous Day 0 Photo · {squad.evidenceLockerCard.prompt}
              </div>
              <img
                src={squad.evidenceLockerCard.imageDataUrl}
                alt="Mystery object evidence"
                className="w-56 h-56 mx-auto rounded-lg object-cover border border-border"
              />
              <p className="text-[10.5px] text-ink-muted text-center">
                Keep a poker face if it&apos;s yours!
              </p>
            </div>
          )}
          <div>
            <div className="text-xs font-semibold text-ink mb-1.5">1. Pick a suspect:</div>
            <div className="grid grid-cols-2 gap-2">
              {(squad.evidenceLockerCard?.nominees ?? nominees).map((uid) => (
                <button
                  key={uid}
                  type="button"
                  onClick={() => setTargetUid(uid)}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold border text-left active:scale-[0.98] transition ${
                    targetUid === uid
                      ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                      : 'bg-bg border-border text-ink hover:bg-surface-alt'
                  }`}
                >
                  <PlayerAvatar player={pub.players[uid]} theme={config.theme} size="xs" />
                  <span className="truncate">{playerName(uid)}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-ink">2. Match the crowd or bet on the real photographer:</div>
            <button
              type="button"
              onClick={() => setChoice('crowd')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'crowd'
                  ? 'bg-success/15 border-success text-ink ring-1 ring-success/40'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Vote With the Crowd</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  Helps pass
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                Counts toward passing — if nobody snipes right, one Crowd voter wins {rewardHint(WORDS.ballot, 2)}.
              </div>
            </button>
            <button
              type="button"
              onClick={() => setChoice('snipe')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'snipe'
                  ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Snipe the Photographer</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  Reward if right
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                Bet on who snapped it for {rewardHint(classic ? WORDS.ballot : `${WORDS.ballot} or ${WORDS.ledger}`, 2)} even if the room fails. (Photographers can&apos;t win by picking themselves.)
              </div>
            </button>
            {showHiddenOptions && (
              <button
                type="button"
                onClick={() => setChoice('muddy')}
                className={`w-full p-2.5 rounded-xl border text-left transition ${
                  choice === 'muddy'
                    ? 'bg-danger/20 border-danger text-ink ring-1 ring-danger/50'
                    : 'bg-danger/10 border-danger/60 text-ink hover:bg-danger/15'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold">
                    <ShieldAlert className="w-3.5 h-3.5 text-danger" />
                    Muddy the Waters
                  </span>
                  <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-danger/15 text-danger border border-danger/50">
                    Cancels Crowd vote
                  </span>
                </div>
                <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                  Cancels out {livingUids.length >= 14 ? '2 Crowd votes' : '1 Crowd vote'} while showing as a Crowd voter.
                </div>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 19. The Wiretap (the_wiretap) */}
      {missionId === 'the_wiretap' && (
        <div className="space-y-3">
          {squad.wiretapCard && (
            <div className="p-2.5 rounded-xl bg-surface-alt border border-accent-2/50 space-y-2">
              <div className="text-[10px] font-mono uppercase tracking-wider text-accent-2 font-semibold">
                Intercepted Clip · {squad.wiretapCard.prompt}
              </div>
              <WiretapPlayer
                audioDataUrl={squad.wiretapCard.audioDataUrl}
                mimeType={squad.wiretapCard.mimeType}
                pitchRate={squad.wiretapCard.pitchRate}
                preProcessed={Boolean(squad.wiretapCard.prePitched)}
              />
              <p className="text-[10.5px] text-ink-muted text-center">
                Keep a poker face if it&apos;s yours!
              </p>
            </div>
          )}
          <div>
            <div className="text-xs font-semibold text-ink mb-1.5">1. Pick a suspect:</div>
            <div className="grid grid-cols-2 gap-2">
              {(squad.wiretapCard?.nominees ?? nominees).map((uid) => (
                <button
                  key={uid}
                  type="button"
                  onClick={() => setTargetUid(uid)}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold border text-left active:scale-[0.98] transition ${
                    targetUid === uid
                      ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                      : 'bg-bg border-border text-ink hover:bg-surface-alt'
                  }`}
                >
                  <PlayerAvatar player={pub.players[uid]} theme={config.theme} size="xs" />
                  <span className="truncate">{playerName(uid)}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-ink">2. Match the crowd or bet on the real voice:</div>
            <button
              type="button"
              onClick={() => setChoice('crowd')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'crowd'
                  ? 'bg-success/15 border-success text-ink ring-1 ring-success/40'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Vote With the Crowd</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  Helps pass
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                Counts toward passing — if nobody snipes right, one Crowd voter wins {rewardHint(WORDS.ballot, 2)}.
              </div>
            </button>
            <button
              type="button"
              onClick={() => setChoice('snipe')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'snipe'
                  ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Snipe the Voice</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  Reward if right
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                Bet on who recorded it for {rewardHint(classic ? WORDS.ballot : `${WORDS.ballot} or ${WORDS.ledger}`, 2)} even if the room fails. (Speakers can&apos;t win by picking themselves.)
              </div>
            </button>
            {showHiddenOptions && (
              <button
                type="button"
                onClick={() => setChoice('muddy')}
                className={`w-full p-2.5 rounded-xl border text-left transition ${
                  choice === 'muddy'
                    ? 'bg-danger/20 border-danger text-ink ring-1 ring-danger/50'
                    : 'bg-danger/10 border-danger/60 text-ink hover:bg-danger/15'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold">
                    <ShieldAlert className="w-3.5 h-3.5 text-danger" />
                    Muddy the Waters
                  </span>
                  <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-danger/15 text-danger border border-danger/50">
                    Cancels Crowd vote
                  </span>
                </div>
                <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                  Cancels out {livingUids.length >= 14 ? '2 Crowd votes' : '1 Crowd vote'} while showing as a Crowd voter.
                </div>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 20. The Fake Artist (fake_artist) */}
      {missionId === 'fake_artist' && (
        <div className="space-y-3">
          <div className="p-2.5 rounded-xl bg-surface-alt border border-accent-2/50 space-y-1">
            <div className="text-[10px] font-mono uppercase tracking-wider text-accent-2 font-semibold">
              Category: {squad.fakeArtist?.category ?? mySecret?.fakeArtistCard?.category ?? 'Mystery'}
            </div>
            {coverIdActive ? (
              <p className="text-xs text-ink-muted">
                Secret card hidden while Cover ID is on — tap the top-left logo to peek at your word.
              </p>
            ) : mySecret?.fakeArtistCard?.word ? (
              <div className="text-sm font-bold text-ink">
                Secret word: <span className="text-accent-2">{mySecret.fakeArtistCard.word}</span>
              </div>
            ) : mySecret?.fakeArtistCard?.candidates ? (
              <div className="space-y-1">
                <div className="text-xs font-bold text-danger">
                  You don&apos;t know the exact word — blend in with one of these 4 guesses:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {mySecret.fakeArtistCard.candidates.map((w) => (
                    <span
                      key={w}
                      className="rounded-full border border-border bg-bg px-2 py-0.5 text-[11px] font-mono text-ink"
                    >
                      {w}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-xs text-ink-muted">Draw something that fits the category, then tag the faker.</p>
            )}
            <p className="text-[10.5px] text-ink-muted pt-0.5">
              Draw shapes only: no letters or numbers. Keep the word and the drawings out of WhatsApp until voting opens.
            </p>
          </div>

          {!drawings && !iHaveDrawn && (
            <>
              <FakeArtistPad
                onChange={setSketchDataUrl}
                skipped={skipSketch}
                onSkipChange={setSkipSketch}
              />
              <button
                type="button"
                disabled={(!sketchDataUrl && !skipSketch) || lockingDrawing}
                onClick={() => void lockDrawing()}
                className="w-full py-2 rounded-xl bg-accent hover:opacity-95 disabled:opacity-40 text-white font-bold text-sm transition"
              >
                {lockingDrawing ? 'Locking in…' : skipSketch ? 'Skip and see the drawings' : 'Lock in my drawing'}
              </button>
              <p className="text-[11px] text-ink-muted">
                You can&apos;t change it afterwards. Then you see everyone else&apos;s and tag the faker.
              </p>
            </>
          )}
          {drawings && (
            <>
              <p className="text-xs text-ink-muted">
                {drawnCount} of {squad.memberUids.length} are done drawing.
                {drawnCount < squad.memberUids.length &&
                  ' You can tag someone now, and change it as more come in, until the mission closes.'}
              </p>
              <FakeArtistGallery sketches={drawings} />
            </>
          )}

          {drawings && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-ink">2. Tag who you think is faking it:</span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                Top {netSize} caught
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {livingUids
                .filter((u) => u !== myUid)
                .map((uid) => (
                  <button
                    key={uid}
                    type="button"
                    onClick={() => {
                      setChoice('accuse');
                      setTargetUid(uid);
                    }}
                    className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold border text-left transition active:scale-[0.98] ${
                      targetUid === uid
                        ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                        : 'bg-bg border-border text-ink hover:bg-surface-alt'
                    }`}
                  >
                    <PlayerAvatar player={pub.players[uid]} theme={config.theme} size="xs" />
                    <span className="truncate">{playerName(uid)}</span>
                  </button>
                ))}
            </div>
          </div>
          )}
        </div>
      )}

      {/* 21. The Macro Crop (macro_crop) */}
      {missionId === 'macro_crop' && (
        <div className="space-y-3">
          {squad.macroCropCard && (
            <div className="p-2.5 rounded-xl bg-surface-alt border border-accent-2/50 space-y-2">
              <div className="text-[10px] font-mono uppercase tracking-wider text-accent-2 font-semibold">
                Zoomed-In Clue · {squad.macroCropCard.prompt}
              </div>
              <div className="w-56 h-56 mx-auto rounded-lg overflow-hidden border border-border bg-bg">
                {squad.macroCropCard.preCropped ? (
                  <img
                    src={squad.macroCropCard.imageDataUrl}
                    alt="Zoomed-in mystery object"
                    draggable={false}
                    className="w-full h-full object-cover select-none pointer-events-none"
                  />
                ) : (
                  <MacroCropCanvas
                    imageDataUrl={squad.macroCropCard.imageDataUrl}
                    cropX={squad.macroCropCard.cropX}
                    cropY={squad.macroCropCard.cropY}
                  />
                )}
              </div>
              <p className="text-[10.5px] text-ink-muted text-center">
                Keep a poker face if it&apos;s yours!
              </p>
            </div>
          )}
          <div>
            <div className="text-xs font-semibold text-ink mb-1.5">1. Pick a suspect:</div>
            <div className="grid grid-cols-2 gap-2">
              {(squad.macroCropCard?.nominees ?? nominees).map((uid) => (
                <button
                  key={uid}
                  type="button"
                  onClick={() => setTargetUid(uid)}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold border text-left active:scale-[0.98] transition ${
                    targetUid === uid
                      ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                      : 'bg-bg border-border text-ink hover:bg-surface-alt'
                  }`}
                >
                  <PlayerAvatar player={pub.players[uid]} theme={config.theme} size="xs" />
                  <span className="truncate">{playerName(uid)}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-ink">2. Match the crowd or bet on the real owner:</div>
            <button
              type="button"
              onClick={() => setChoice('crowd')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'crowd'
                  ? 'bg-success/15 border-success text-ink ring-1 ring-success/40'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Vote With the Crowd</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  Helps pass
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                Counts toward passing — if nobody snipes right, one Crowd voter wins {rewardHint(WORDS.ballot, 2)}.
              </div>
            </button>
            <button
              type="button"
              onClick={() => setChoice('snipe')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'snipe'
                  ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Snipe the Owner</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  Reward if right
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                Bet on whose photo this is for {rewardHint(classic ? WORDS.ballot : `${WORDS.ballot} or ${WORDS.ledger}`, 2)} even if the room fails.
              </div>
            </button>
            {showHiddenOptions && (
              <button
                type="button"
                onClick={() => setChoice('muddy')}
                className={`w-full p-2.5 rounded-xl border text-left transition ${
                  choice === 'muddy'
                    ? 'bg-danger/20 border-danger text-ink ring-1 ring-danger/50'
                    : 'bg-danger/10 border-danger/60 text-ink hover:bg-danger/15'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold">
                    <ShieldAlert className="w-3.5 h-3.5 text-danger" />
                    Muddy the Waters
                  </span>
                  <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-danger/15 text-danger border border-danger/50">
                    Cancels Crowd vote
                  </span>
                </div>
                <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                  Cancels out {livingUids.length >= 14 ? '2 Crowd votes' : '1 Crowd vote'} while showing as a Crowd voter.
                </div>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 22. The Reversed Tape (reversed_tape) */}
      {missionId === 'reversed_tape' && (
        <div className="space-y-3">
          {squad.reversedTapeCard && (
            <div className="p-2.5 rounded-xl bg-surface-alt border border-accent-2/50 space-y-2">
              <div className="text-[10px] font-mono uppercase tracking-wider text-accent-2 font-semibold">
                Backwards Tape · {squad.reversedTapeCard.prompt}
              </div>
              <WiretapPlayer
                audioDataUrl={squad.reversedTapeCard.audioDataUrl}
                mimeType={squad.reversedTapeCard.mimeType}
                pitchRate={1}
                reverse
                preProcessed={Boolean(squad.reversedTapeCard.preReversed)}
              />
              <p className="text-[10.5px] text-ink-muted text-center">
                Keep a poker face if it&apos;s yours!
              </p>
            </div>
          )}
          <div>
            <div className="text-xs font-semibold text-ink mb-1.5">1. Pick a suspect:</div>
            <div className="grid grid-cols-2 gap-2">
              {(squad.reversedTapeCard?.nominees ?? nominees).map((uid) => (
                <button
                  key={uid}
                  type="button"
                  onClick={() => setTargetUid(uid)}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold border text-left active:scale-[0.98] transition ${
                    targetUid === uid
                      ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                      : 'bg-bg border-border text-ink hover:bg-surface-alt'
                  }`}
                >
                  <PlayerAvatar player={pub.players[uid]} theme={config.theme} size="xs" />
                  <span className="truncate">{playerName(uid)}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-ink">2. Match the crowd or bet on the real voice:</div>
            <button
              type="button"
              onClick={() => setChoice('crowd')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'crowd'
                  ? 'bg-success/15 border-success text-ink ring-1 ring-success/40'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Vote With the Crowd</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  Helps pass
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                Counts toward passing — if nobody snipes right, one Crowd voter wins {rewardHint(WORDS.ballot, 2)}.
              </div>
            </button>
            <button
              type="button"
              onClick={() => setChoice('snipe')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'snipe'
                  ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Snipe the Voice</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  Reward if right
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                Bet on who recorded it for {rewardHint(classic ? WORDS.ballot : `${WORDS.ballot} or ${WORDS.audit}`, 2)} even if the room fails.
              </div>
            </button>
            {showHiddenOptions && (
              <button
                type="button"
                onClick={() => setChoice('muddy')}
                className={`w-full p-2.5 rounded-xl border text-left transition ${
                  choice === 'muddy'
                    ? 'bg-danger/20 border-danger text-ink ring-1 ring-danger/50'
                    : 'bg-danger/10 border-danger/60 text-ink hover:bg-danger/15'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold">
                    <ShieldAlert className="w-3.5 h-3.5 text-danger" />
                    Muddy the Waters
                  </span>
                  <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-danger/15 text-danger border border-danger/50">
                    Cancels Crowd vote
                  </span>
                </div>
                <div className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                  Cancels out {livingUids.length >= 14 ? '2 Crowd votes' : '1 Crowd vote'} while showing as a Crowd voter.
                </div>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 23. The Blind Sketch (blind_sketch) */}
      {missionId === 'blind_sketch' && (
        <div className="space-y-3">
          <div className="p-2.5 rounded-xl bg-surface-alt border border-accent-2/50 space-y-0.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-accent-2 font-semibold">
              Draw This Blind · Ego Limit: {blindSketchLimit(livingUids.length)}
            </div>
            <div className="text-sm font-bold text-ink">
              {squad.blindSketch?.prompt ?? 'A pirate cat wearing an eyepatch'}
            </div>
          </div>

          <FakeArtistPad
            onChange={setSketchDataUrl}
            skipped={skipSketch}
            onSkipChange={setSkipSketch}
            blindFade
            stepLabel="1. Sketch it (ink fades after each stroke!)"
          />

          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-ink">2. Enter the Evening Gallery:</div>
            <button
              type="button"
              onClick={() => setChoice('straight')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'straight'
                  ? 'bg-success/15 border-success text-ink ring-1 ring-success/40'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Submit Straight</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  Safe · keeps limit low
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5">
                If the gallery opens, one straight artist gets private {WORDS.clue}.
              </div>
            </button>
            <button
              type="button"
              onClick={() => setChoice('best_in_show')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                choice === 'best_in_show'
                  ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Enter Best-in-Show</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  +1 Ego · prize draw
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5">
                If total entries stay at or under {blindSketchLimit(livingUids.length)}, winners earn{' '}
                {rewardHint(classic ? WORDS.shield : `${WORDS.shield} or ${WORDS.audit}`, 2)}.
              </div>
            </button>
            {showHiddenOptions && (
              <button
                type="button"
                onClick={() => setChoice('smudge')}
                className={`w-full p-2.5 rounded-xl border text-left transition ${
                  choice === 'smudge'
                    ? 'bg-danger/20 border-danger text-ink ring-1 ring-danger/50'
                    : 'bg-danger/10 border-danger/60 text-ink hover:bg-danger/15'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold">
                    <ShieldAlert className="w-3.5 h-3.5 text-danger" />
                    Smudge the Ink
                  </span>
                  <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-danger/15 text-danger border border-danger/50">
                    +1 Secret Ego
                  </span>
                </div>
                <div className="text-[11px] text-ink-muted mt-0.5">
                  Displays as Submit Straight while secretly pushing the Ego Limit closer to busting.
                </div>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 24. Wavelength (wavelength) */}
      {missionId === 'wavelength' && (
        <div className="space-y-3">
          <div className="p-3 rounded-xl bg-surface-alt border border-accent-2/50 text-center space-y-0.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-accent-2 font-semibold">
              Trigger Word
            </div>
            <div className="font-display text-2xl font-bold text-ink">
              {squad.wavelength?.trigger ?? 'Midnight'}
            </div>
            <div className="text-[10.5px] text-ink-muted pt-0.5">
              Vibe hints only — no naming your exact word in WhatsApp!
            </div>
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-ink">
              1. Type one word you think others will say:
            </span>
            <input
              type="text"
              maxLength={24}
              value={wavelengthWord}
              onChange={(e) => setWavelengthWord(e.target.value)}
              placeholder="e.g. Coffee"
              className="w-full rounded-xl border border-border bg-bg px-3 py-2.5 text-sm text-ink"
            />
          </label>
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-ink">2. Play safe or chase a rare pair:</div>
            <button
              type="button"
              onClick={() => setWavelengthMode('sync')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                wavelengthMode === 'sync'
                  ? 'bg-success/15 border-success text-ink ring-1 ring-success/40'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Sync With the Room</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  Helps pass
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5">
                Counts toward matching pairs. Top cluster enters a draw for {rewardHint(`${WORDS.ballot} or ${WORDS.shield}`, 2)}.
              </div>
            </button>
            <button
              type="button"
              onClick={() => setWavelengthMode('wildcard')}
              className={`w-full p-2.5 rounded-xl border text-left transition ${
                wavelengthMode === 'wildcard'
                  ? 'bg-accent-2/15 border-accent-2 text-ink ring-1 ring-accent-2/50'
                  : 'bg-bg border-border text-ink hover:bg-surface-alt'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Wildcard Rare Pair</span>
                <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-alt text-accent-2 border border-border">
                  Exact pair of 2
                </span>
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5">
                Doesn&apos;t count toward passing — if exactly 2 people type your word, you enter a draw (1 winner) for{' '}
                {rewardHint(classic ? WORDS.ballot : WORDS.ledger, 2)}.
              </div>
            </button>
            {showHiddenOptions && (
              <button
                type="button"
                onClick={() => setWavelengthMode('ghost')}
                className={`w-full p-2.5 rounded-xl border text-left transition ${
                  wavelengthMode === 'ghost'
                    ? 'bg-danger/20 border-danger text-ink ring-1 ring-danger/50'
                    : 'bg-danger/10 border-danger/60 text-ink hover:bg-danger/15'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold">
                    <ShieldAlert className="w-3.5 h-3.5 text-danger" />
                    Ghost Word
                  </span>
                  <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded bg-danger/15 text-danger border border-danger/50">
                    Uncounted match
                  </span>
                </div>
                <div className="text-[11px] text-ink-muted mt-0.5">
                  Displays as Sync with your real word, but secretly doesn&apos;t count toward passing.
                </div>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 25. The Blind Stop (blind_stop) */}
      {missionId === 'blind_stop' && (
        <BlindStopPad
          classic={classic}
          onStart={() => gameService.startBlindStop(pub.gameId, pub.day)}
          onCommit={async (payload) => {
            const res = await gameService.commitTactileMission(pub.gameId, pub.day, {
              missionId: 'blind_stop',
              ...payload,
            });
            setChoice(res.choice);
            return {
              finalMs: res.finalMs ?? payload.clientMs,
              targetMs: res.targetMs ?? 5000,
              hit: Boolean(res.hit),
            };
          }}
        />
      )}

      {/* 26. The Dead Man's Switch (dead_mans_switch) */}
      {missionId === 'dead_mans_switch' && (
        <DeadMansSwitchPad
          showHiddenOptions={showHiddenOptions}
          target={deadMansTarget(squad.memberUids.length)}
          classic={classic}
          onCommit={async (payload) => {
            const res = await gameService.commitTactileMission(pub.gameId, pub.day, {
              missionId: 'dead_mans_switch',
              ...payload,
            });
            setChoice(res.choice);
            return {
              outcome: res.outcome ?? 'bust',
              pts: res.pts ?? 0,
            };
          }}
        />
      )}

      {/* 16. The Chest */}
      {missionId === 'the_chest' && mySecret?.chestHand?.day === pub.day && (
        <ChestPicker hand={mySecret.chestHand} onChange={setChoice} />
      )}

      {error && <p className="text-xs text-danger">{error}</p>}

      {!isOneShot && !(missionId === 'fake_artist' && !drawings) && (
        <button
          type="button"
          disabled={!canSubmit || submitting}
          onClick={handleSubmit}
          className="w-full py-2 rounded-xl bg-accent hover:opacity-95 disabled:opacity-40 text-white font-bold text-sm transition"
        >
          {submitting ? 'Sealing Choice...' : 'Lock In Mission Choice'}
        </button>
      )}

      {guide && (
        <ModalSheet
          open={guideOpen}
          onClose={() => setGuideOpen(false)}
          title={guide.title}
          subtitle={`Playing (${squad.memberUids.length}): ${squad.memberUids.map(playerName).join(', ')}`}
        >
          <dl className="space-y-2 text-xs text-ink">
            {(
              [
                ['Do', guide.play],
                ['Pass', guide.pass],
                ['Win', guide.win],
                ['Watch out', guide.watchOut],
                ['If it fails', guide.fail],
              ] as const
            ).map(([label, text]) => (
              <div key={label}>
                <dt className="inline font-bold text-accent-2">{label}: </dt>
                <dd className="inline">{text.charAt(0).toUpperCase() + text.slice(1)}</dd>
              </div>
            ))}
          </dl>
        </ModalSheet>
      )}
    </div>
  );
};
