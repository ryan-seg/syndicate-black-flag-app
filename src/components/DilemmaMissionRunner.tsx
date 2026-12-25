import React, { useMemo, useState } from 'react';
import { CheckCircle2, ShieldAlert, Sparkles } from 'lucide-react';
import {
  DILEMMA_MISSIONS,
  type DilemmaMissionId,
} from '../../server/src/dilemmaMissions.ts';
import {
  V8_MISSION_META,
  dragnetNetSize,
  peckingOrderPrompt,
  safeHarbourConfig,
  stashConfig,
  type V8MissionId,
} from '../../server/src/game/socialMissions.ts';
import { SplitCluePiece, SplitCluesPicker } from './SplitClues';
import { shortStrawQuota } from '../../server/src/dilemmaMissions.ts';
import { chestTarget, readChestChoice } from '../../server/src/game/chest.ts';
import { ChestClaim, ChestPicker } from './ChestCards';
import { hotSpotNeeded } from '../../server/src/game/hotSpot.ts';
import { HotSpotPanel, HotSpotPicker } from './HotSpotCards';
import { spinOf, spinSeen } from '../services/wheel';
import { splitCluesNeeded } from '../../server/src/game/splitClues.ts';
import { missionGold, normalizePreset, resolveGameRules } from '../../server/src/setupRules.ts';
import { THEMES } from '../config/themes';
import { hasDangerMeter } from '../config/unlocks';
import { gameService } from '../services/gameService';
import type { GameBundle, SquadAssignment } from '../types/game';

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

  const playerName = (uid: string) => pub.players[uid]?.displayName || 'Player';

  const canSubmit = useMemo(() => {
    if (!choice) return false;
    if (missionId === 'alibi_lineup' && !targetUid) return false;
    if (missionId === 'pecking_order' && !targetUid) return false;
    if (missionId === 'the_hand_off' && choice !== 'skim_crate' && squadMates.length > 0 && !targetUid)
      return false;
    if (missionId === 'the_hot_seat' && !targetUid) return false;
    if (missionId === 'the_dragnet' && !targetUid) return false;
    if (missionId === 'the_safe_harbour' && showHiddenOptions && !targetUid) return false;
    if (missionId === 'the_courier' && squadMates.length > 0 && !targetUid) return false;
    if (missionId === 'scapegoat_pact' && squadMates.length > 0 && !targetUid) return false;
    return true;
  }, [choice, targetUid, missionId, squadMates.length, showHiddenOptions]);

  const handleSubmit = async () => {
    if (!canSubmit || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const isDecoyChoice =
        choice === 'split_ballot' ||
        choice === 'skim' ||
        choice === 'ghost_shift' ||
        choice === 'phantom_martyr' ||
        choice === 'spoil_ballot' ||
        choice === 'rig_crate' ||
        choice === 'double_dip' ||
        choice === 'muddy' ||
        choice === 'sink_delivery' ||
        spoilIfElected;
      await gameService.submitMission(
        pub.gameId,
        pub.day,
        myUid,
        choice,
        (showHiddenOptions && isDecoyChoice) ||
          (missionId === 'the_chest' && isHidden && readChestChoice(choice)?.card === 'curse'),
        false,
        {
          targetUid: targetUid || null,
          ...(missionId === 'the_courier' && showHiddenOptions && spoilIfElected
            ? { spoilIfElected: true }
            : {}),
          ...(missionId === 'watch_duty' && showHiddenOptions && choice === 'ghost_shift'
            ? { spoofDisplay }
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

  const getPassRequirement = (id: DilemmaMissionId | V8MissionId, size: number): string => {
    switch (id) {
      case 'alibi_lineup':
        return `At least ${Math.ceil(size / 2)} matching Team Votes on one player`;
      case 'short_straw': {
        const q = shortStrawQuota(size, retuned);
        return retuned
          ? `At least ${q} points: everyone Steady is just enough, and each Carry covers one slip`
          : `Need ${q}+ total to pass`;
      }
      case 'watch_duty':
        return 'At least one Keep Watch, at least one Run Supplies, and no more than one Barricade';
      case 'safehouse_drop':
        return 'Nobody in the Trap, and no more than one player in the Secret Stash';
      case 'the_courier':
        return `At least ${Math.max(1, size - 2)} of the others must Back the Squad`;
      case 'silent_veto':
        return `At least ${size <= 3 ? 'one player' : '2 players'} must really surrender tonight’s vote`;
      case 'blackmail_file':
        return `At least ${Math.max(1, size - 1)} Expose Both picks`;
      case 'scapegoat_pact':
        return 'No more than one player may Skim Protection';
      case 'pecking_order':
        return `At least ${Math.ceil(size / 2)} matching Group Picks`;
      case 'the_hand_off':
        return `At least ${Math.ceil(size / 2)} votes for one teammate, who wins the Crate Tool`;
      case 'the_stash': {
        const cfg = stashConfig(livingUids.length);
        return `No more than ${cfg.baseLimit} Greed in total, plus 1 for each Guard. Then ${cfg.toolCount === 1 ? 'one player who Reached wins' : `${cfg.toolCount} players who Reached win`}`;
      }
      case 'the_hot_seat':
        return `At least ${Math.max(2, Math.ceil(0.4 * livingUids.length))} Crowd votes for the same player`;
      case 'the_dragnet':
        return `At least one ${copy.hiddenRank} must be ${netSize === 1 ? 'the most-tagged player' : `among the ${netSize} most-tagged players`}`;
      case 'the_safe_harbour': {
        const cfg = safeHarbourConfig(livingUids.length);
        return `At least ${Math.round(cfg.threshold * 100)}% of ${copy.loyalFaction} must avoid the ${cfg.raids === 1 ? 'raided house' : `${cfg.raids} raided houses`}`;
      }
      case 'split_clues':
        return `At least ${splitCluesNeeded(size)} right answers if all ${size} of you answer`;
      case 'hot_spot':
        return `At least ${hotSpotNeeded(size - 1)} right calls if all ${size - 1} of the others make one`;
      case 'the_chest':
        return `The cards must add up to at least ${chestTarget(size)} if all ${size} of you add one`;
    }
  };

  const splitPiece =
    missionId === 'split_clues' && mySecret?.splitClue?.day === pub.day ? (
      <SplitCluePiece clue={mySecret.splitClue} players={squad.memberUids.length} showTruth={showHiddenOptions} />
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

  if (alreadySubmitted && !editing) {
    const showSurrenderedCover =
      missionId === 'silent_veto' &&
      (choice === 'surrender_vote' ||
        choice === 'surrender' ||
        (choice === 'phantom_martyr' && coverIdActive));
    return (
      <div className="p-4 rounded-xl bg-emerald-950/25 border border-emerald-700/40 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-emerald-300 font-semibold text-sm">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{meta?.title ?? 'Mission'} — Locked In</span>
          </div>
          <button
            type="button"
            onClick={() => {
              // The chest cards are picked afresh, so an old pick can't be sent by mistake
              if (missionId === 'the_chest') setChoice('');
              setEditing(true);
            }}
            className="text-xs px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
          >
            Change
          </button>
        </div>
        {showSurrenderedCover ? (
          <p className="text-xs text-amber-200 font-medium">
            Vote surrendered for tonight. Your choice is sealed.
          </p>
        ) : (
          <p className="text-xs text-slate-400">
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

  const passRequirement = getPassRequirement(missionId, squad.memberUids.length);

  return (
    <div className="space-y-4">
      <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-700/70 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-slate-100">{meta?.title ?? 'Daily Mission'}</h4>
          <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-950/60 text-amber-300 border border-amber-700/40">
            Answer any time today
          </span>
        </div>
        <div className="text-xs font-semibold text-amber-300 bg-amber-950/40 border border-amber-700/40 rounded-lg px-2.5 py-1.5">
          Pass goal: {passRequirement}
        </div>
        {pub.day === 1 && Object.keys(pub.players).length === 6 && Number(config.rulesVersion || 1) >= 9 && (
          <p className="text-[11px] text-slate-400">
            With 6 players, squads start earning Blurry Intel on Day 2. Tools and danger work as normal today.
          </p>
        )}
        <p className="text-xs text-slate-300">{meta?.summary}</p>
        <p className="text-[11px] text-slate-400">
          Squad ({squad.memberUids.length}): {squad.memberUids.map(playerName).join(', ')}
        </p>
      </div>

      {/* Asymmetric Private Safehouse Hint — shows 1 plausible single hint under Cover ID for Hidden */}
      {missionId === 'safehouse_drop' && mySecret?.safehouseHint && mySecret.safehouseHint.day === pub.day && (
        <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-600/40 text-xs text-amber-200 flex items-start gap-2">
          <Sparkles className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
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
            <div className="text-xs font-semibold text-slate-300 mb-1.5">
              1. Pick a nominee (majority Team Votes on the same nominee passes):
            </div>
            <div className="grid grid-cols-2 gap-2">
              {nominees.map((uid) => (
                <button
                  key={uid}
                  type="button"
                  onClick={() => setTargetUid(uid)}
                  className={`px-3 py-2.5 rounded-xl text-xs font-semibold border text-left transition ${
                    targetUid === uid
                      ? 'bg-amber-600/25 border-amber-500 text-amber-100'
                      : 'bg-slate-900/60 border-slate-700 text-slate-200 hover:border-slate-500'
                  }`}
                >
                  {playerName(uid)}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-300">2. Choose your stance:</div>
            <button
              type="button"
              onClick={() => setChoice('team_vote')}
              className={`w-full p-3 rounded-xl border text-left transition ${
                choice === 'team_vote'
                  ? 'bg-emerald-950/40 border-emerald-500 text-emerald-100'
                  : 'bg-slate-900/60 border-slate-700 text-slate-200'
              }`}
            >
              <div className="text-xs font-bold">Team Vote</div>
              <div className="text-[11px] text-slate-400">Counts toward squad consensus to pass.</div>
            </button>
            <button
              type="button"
              onClick={() => setChoice('dark_horse')}
              className={`w-full p-3 rounded-xl border text-left transition ${
                choice === 'dark_horse'
                  ? 'bg-amber-950/40 border-amber-500 text-amber-100'
                  : 'bg-slate-900/60 border-slate-700 text-slate-200'
              }`}
            >
              <div className="text-xs font-bold">Dark Horse Bet</div>
              <div className="text-[11px] text-slate-400">
                Doesn&apos;t count toward consensus, but if squad passes you earn {rewardHint('an Extra Ballot tomorrow', 1)}.
              </div>
            </button>
            {showHiddenOptions && (
              <button
                type="button"
                onClick={() => setChoice('split_ballot')}
                className={`w-full p-3 rounded-xl border text-left transition ${
                  choice === 'split_ballot'
                    ? 'bg-rose-950/50 border-rose-500 text-rose-100'
                    : 'bg-rose-950/20 border-rose-800/60 text-rose-200'
                }`}
              >
                <div className="text-xs font-bold flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
                  Split Ballot (decoy)
                </div>
                <div className="text-[11px] text-rose-300/80">
                  Cancels out one matching Team Vote. You are shown picking a name like everyone else, and if the team fails nobody sees who bet.
                </div>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 2. The Short Straw */}
      {missionId === 'short_straw' && (
        <div className="space-y-2">
          <div className="text-xs text-slate-400">
            Target total: {shortStrawQuota(squad.memberUids.length, retuned)}.
          </div>
          {[
            {
              id: 'carry',
              label: 'Carry (+2)',
              tag: 'No Night Shield tonight',
              desc: 'Heavy lift for the squad, but you cannot be protected by a Night Shield tonight.',
            },
            {
              id: 'steady',
              label: 'Steady (+1)',
              tag: 'Safe +1, no downside',
              desc: 'Reliable contribution with no downside.',
            },
            {
              id: 'pocket_ticket',
              label: 'Pocket a Ticket (0)',
              tag: `0 pts · ${rewardHint('Night Shield draw', 2)}`,
              desc: `Contributes 0, but enters the ${rewardHint('Night Shield draw', 2)} if the squad passes.`,
            },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setChoice(opt.id)}
              className={`w-full p-3 rounded-xl border text-left transition ${
                choice === opt.id
                  ? 'bg-amber-950/40 border-amber-500 text-amber-100'
                  : 'bg-slate-900/60 border-slate-700 text-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">{opt.label}</span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 border border-slate-700">
                  {opt.tag}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">{opt.desc}</div>
            </button>
          ))}
          {showHiddenOptions && (
            <button
              type="button"
              onClick={() => setChoice('skim')}
              className={`w-full p-3 rounded-xl border text-left transition ${
                choice === 'skim'
                  ? 'bg-rose-950/50 border-rose-500 text-rose-100'
                  : 'bg-rose-950/20 border-rose-800/60 text-rose-200'
              }`}
            >
              <div className="text-xs font-bold flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
                Skim (decoy · {retuned ? '0' : '-1'})
              </div>
              <div className="text-[11px] text-rose-300/80">
                {retuned
                  ? 'Secretly adds nothing. Shows as Steady (+1), or as Pocket a Ticket if the team fails and Steady would give you away.'
                  : 'Displays as Steady (+1) in Evening reveal, but secretly contributes -1 to the total.'}
              </div>
            </button>
          )}
        </div>
      )}

      {/* 3. Watch Duty */}
      {missionId === 'watch_duty' && (
        <div className="space-y-2">
          {[
            { id: 'keep_watch', label: 'Keep Watch', desc: 'At least 1 Keep Watch is required to pass.' },
            { id: 'run_supplies', label: 'Run Supplies', desc: 'At least 1 Run Supplies is required to pass.' },
            {
              id: 'barricade',
              label: 'Barricade Self',
              desc: `Guaranteed ${rewardHint('Night Shield', 2)} if squad passes, but 2+ Barricades fail the mission.`,
            },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setChoice(opt.id)}
              className={`w-full p-3 rounded-xl border text-left transition ${
                choice === opt.id
                  ? 'bg-amber-950/40 border-amber-500 text-amber-100'
                  : 'bg-slate-900/60 border-slate-700 text-slate-200'
              }`}
            >
              <div className="text-xs font-bold">{opt.label}</div>
              <div className="text-[11px] text-slate-400">{opt.desc}</div>
            </button>
          ))}
          {showHiddenOptions && (
            <div className="p-3 rounded-xl bg-rose-950/20 border border-rose-800/60 space-y-2">
              <button
                type="button"
                onClick={() => setChoice('ghost_shift')}
                className={`w-full text-left ${choice === 'ghost_shift' ? 'text-rose-100' : 'text-rose-200'}`}
              >
                <div className="text-xs font-bold flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
                  Ghost Shift (decoy)
                </div>
                <div className="text-[11px] text-rose-300/80">
                  Counts secretly as Barricade Self while displaying as Keep Watch or Run Supplies. If that would give you away, you are shown as Barricade Self.
                </div>
              </button>
              {choice === 'ghost_shift' && (
                <div className="flex items-center gap-2 pt-1">
                  <span className="text-[11px] text-rose-300">Display publicly as:</span>
                  {(['keep_watch', 'run_supplies'] as const).map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setSpoofDisplay(sp)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] border ${
                        spoofDisplay === sp
                          ? 'bg-rose-600/40 border-rose-400 text-white'
                          : 'bg-slate-900 border-slate-700 text-slate-300'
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
          <div className="text-xs text-slate-400">
            Avoid the Trap (instant fail). Sole player in the Secret Stash on a passing squad earns{' '}
            {rewardHint('Extra Ballot tomorrow', 2)}.
          </div>
          <div className="grid grid-cols-2 gap-2">
            {SAFEHOUSE_LOCATIONS.map((loc) => (
              <button
                key={loc.id}
                type="button"
                onClick={() => setChoice(loc.id)}
                className={`p-3 rounded-xl border text-left transition ${
                  choice === loc.id
                    ? 'bg-amber-950/40 border-amber-500 text-amber-100'
                    : 'bg-slate-900/60 border-slate-700 text-slate-200'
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
            <div className="text-xs font-semibold text-slate-300 mb-1.5">1. Elect a Courier (not yourself):</div>
            <div className="grid grid-cols-2 gap-2">
              {squadMates.map((uid) => (
                <button
                  key={uid}
                  type="button"
                  onClick={() => setTargetUid(uid)}
                  className={`px-3 py-2.5 rounded-xl text-xs font-semibold border text-left ${
                    targetUid === uid
                      ? 'bg-amber-600/25 border-amber-500 text-amber-100'
                      : 'bg-slate-900/60 border-slate-700 text-slate-200'
                  }`}
                >
                  {playerName(uid)}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-300">2. Choose your stance:</div>
            <button
              type="button"
              onClick={() => setChoice('back_squad')}
              className={`w-full p-3 rounded-xl border text-left ${
                choice === 'back_squad'
                  ? 'bg-emerald-950/40 border-emerald-500 text-emerald-100'
                  : 'bg-slate-900/60 border-slate-700 text-slate-200'
              }`}
            >
              <div className="text-xs font-bold">Back the Squad</div>
              <div className="text-[11px] text-slate-400">Helps the squad pass (and delivers cleanly if elected).</div>
            </button>
            <button
              type="button"
              onClick={() => setChoice('take_cut')}
              className={`w-full p-3 rounded-xl border text-left ${
                choice === 'take_cut'
                  ? 'bg-amber-950/40 border-amber-500 text-amber-100'
                  : 'bg-slate-900/60 border-slate-700 text-slate-200'
              }`}
            >
              <div className="text-xs font-bold">Take a Cut</div>
              <div className="text-[11px] text-slate-400">
                If non-Courier &amp; pass: private clue. If elected Courier: steals {rewardHint('Night Shield', 2)}.
              </div>
            </button>
            {showHiddenOptions && retuned && (
              <button
                type="button"
                onClick={() => setChoice('sink_delivery')}
                className={`w-full p-3 rounded-xl border text-left ${
                  choice === 'sink_delivery'
                    ? 'bg-rose-950/50 border-rose-500 text-rose-100'
                    : 'bg-rose-950/20 border-rose-800/60 text-rose-200'
                }`}
              >
                <div className="text-xs font-bold flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
                  Sink the Delivery (decoy)
                </div>
                <div className="text-[11px] text-rose-300/80">
                  Shows as Back the Squad, but cancels out one backer. If you are elected Courier, the delivery
                  fails. Nobody is told which it was.
                </div>
              </button>
            )}
            {showHiddenOptions && !retuned && (
              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-rose-950/25 border border-rose-800/60 cursor-pointer">
                <input
                  type="checkbox"
                  checked={spoilIfElected}
                  onChange={(e) => setSpoilIfElected(e.target.checked)}
                  className="accent-rose-500"
                />
                <span className="text-xs text-rose-200">
                  <strong>Spoil if Elected</strong> (Hidden): quietly fail the delivery if you are chosen as Courier.
                </span>
              </label>
            )}
          </div>
        </div>
      )}

      {/* 6. The Silent Veto */}
      {missionId === 'silent_veto' && (
        <div className="space-y-2">
          <div className="text-xs text-slate-400">
            Quota: {squad.memberUids.length <= 3 ? 1 : 2} genuine vote surrender(s) required to pass.
          </div>
          <button
            type="button"
            onClick={() => setChoice('surrender_vote')}
            className={`w-full p-3 rounded-xl border text-left ${
              choice === 'surrender_vote'
                ? 'bg-emerald-950/40 border-emerald-500 text-emerald-100'
                : 'bg-slate-900/60 border-slate-700 text-slate-200'
            }`}
          >
            <div className="text-xs font-bold">Surrender Tonight&apos;s Vote</div>
            <div className="text-[11px] text-slate-400">
              Counts toward pass quota and earns {rewardHint('Night Shield', 2)} if the squad passes.
            </div>
          </button>
          <button
            type="button"
            onClick={() => setChoice('keep_vote')}
            className={`w-full p-3 rounded-xl border text-left ${
              choice === 'keep_vote'
                ? 'bg-amber-950/40 border-amber-500 text-amber-100'
                : 'bg-slate-900/60 border-slate-700 text-slate-200'
            }`}
          >
            <div className="text-xs font-bold">Keep My Vote</div>
            <div className="text-[11px] text-slate-400">Keep your Evening ballot intact.</div>
          </button>
          {showHiddenOptions && (
            <button
              type="button"
              onClick={() => setChoice('phantom_martyr')}
              className={`w-full p-3 rounded-xl border text-left ${
                choice === 'phantom_martyr'
                  ? 'bg-rose-950/50 border-rose-500 text-rose-100'
                  : 'bg-rose-950/20 border-rose-800/60 text-rose-200'
              }`}
            >
              <div className="text-xs font-bold flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
                Phantom Martyr (decoy)
              </div>
              <div className="text-[11px] text-rose-300/80">
                Shows as Surrendered Vote and adds 0 to quota. If the mission fails, it shows as Kept Vote and you can still vote. If it passes anyway, you lose tonight’s vote too, so nobody can tell.
              </div>
            </button>
          )}
        </div>
      )}

      {/* 7. The Blackmail File */}
      {missionId === 'blackmail_file' && (
        <div className="space-y-2">
          {spotlightPair && (
            <div className="text-xs text-slate-300">
              Spotlighted outsiders: <strong>{playerName(spotlightPair[0])}</strong> &amp;{' '}
              <strong>{playerName(spotlightPair[1])}</strong>.
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              setChoice('expose_both');
              setTargetUid('');
            }}
            className={`w-full p-3 rounded-xl border text-left ${
              choice === 'expose_both'
                ? 'bg-emerald-950/40 border-emerald-500 text-emerald-100'
                : 'bg-slate-900/60 border-slate-700 text-slate-200'
            }`}
          >
            <div className="text-xs font-bold">Expose Both</div>
            <div className="text-[11px] text-slate-400">
              At least {Math.max(1, squad.memberUids.length - 1)} Expose Both picks needed to pass.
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
                className={`w-full p-3 rounded-xl border text-left ${
                  choice === 'shield_a'
                    ? 'bg-amber-950/40 border-amber-500 text-amber-100'
                    : 'bg-slate-900/60 border-slate-700 text-slate-200'
                }`}
              >
                <div className="text-xs font-bold">Shield {playerName(spotlightPair[0])}</div>
                <div className="text-[11px] text-slate-400">
                  Earns {rewardHint('Extra Ballot tomorrow', 2)} if they survive tonight.
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setChoice('shield_b');
                  setTargetUid(spotlightPair[1]);
                }}
                className={`w-full p-3 rounded-xl border text-left ${
                  choice === 'shield_b'
                    ? 'bg-amber-950/40 border-amber-500 text-amber-100'
                    : 'bg-slate-900/60 border-slate-700 text-slate-200'
                }`}
              >
                <div className="text-xs font-bold">Shield {playerName(spotlightPair[1])}</div>
                <div className="text-[11px] text-slate-400">
                  Earns {rewardHint('Extra Ballot tomorrow', 2)} if they survive tonight.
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
            <div className="text-xs font-semibold text-slate-300">1. Choose your play:</div>
            <button
              type="button"
              onClick={() => setChoice('play_clean')}
              className={`w-full p-3 rounded-xl border text-left ${
                choice === 'play_clean'
                  ? 'bg-emerald-950/40 border-emerald-500 text-emerald-100'
                  : 'bg-slate-900/60 border-slate-700 text-slate-200'
              }`}
            >
              <div className="text-xs font-bold">Play Clean</div>
              <div className="text-[11px] text-slate-400">
                0 skimmers passes with squad Blurry Intel; calling out a sole skimmer cancels their Shield.
              </div>
            </button>
            <button
              type="button"
              onClick={() => setChoice('skim_protection')}
              className={`w-full p-3 rounded-xl border text-left ${
                choice === 'skim_protection'
                  ? 'bg-amber-950/40 border-amber-500 text-amber-100'
                  : 'bg-slate-900/60 border-slate-700 text-slate-200'
              }`}
            >
              <div className="text-xs font-bold">Skim Protection</div>
              <div className="text-[11px] text-slate-400">
                Sole uncalled skimmer steals {rewardHint('Night Shield', 2)}. 2+ skimmers fail the mission!
              </div>
            </button>
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-300 mb-1.5">
              2. Call out 1 squadmate you suspect might skim:
            </div>
            <div className="grid grid-cols-2 gap-2">
              {squadMates.map((uid) => (
                <button
                  key={uid}
                  type="button"
                  onClick={() => setTargetUid(uid)}
                  className={`px-3 py-2.5 rounded-xl text-xs font-semibold border text-left ${
                    targetUid === uid
                      ? 'bg-amber-600/25 border-amber-500 text-amber-100'
                      : 'bg-slate-900/60 border-slate-700 text-slate-200'
                  }`}
                >
                  {playerName(uid)}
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
            <div className="text-xs font-semibold text-slate-300 mb-1.5">
              {peckingOrderPrompt(pub.gameId, pub.day)}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {nominees.slice(0, 3).map((uid) => (
                <button
                  key={uid}
                  type="button"
                  onClick={() => setTargetUid(uid)}
                  className={`px-3 py-2.5 rounded-xl text-xs font-semibold border text-left ${
                    targetUid === uid
                      ? 'bg-amber-600/25 border-amber-500 text-amber-100'
                      : 'bg-slate-900/60 border-slate-700 text-slate-200'
                  }`}
                >
                  {playerName(uid)}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => setChoice('lock_group')}
              className={`w-full p-3 rounded-xl border text-left ${
                choice === 'lock_group'
                  ? 'bg-emerald-950/40 border-emerald-500 text-emerald-100'
                  : 'bg-slate-900/60 border-slate-700 text-slate-200'
              }`}
            >
              <div className="text-xs font-bold">Lock Group Pick</div>
              <div className="text-[11px] text-slate-400">
                Counts toward squad pass · Earns private Blurry Intel.
              </div>
            </button>
            <button
              type="button"
              onClick={() => setChoice('side_bet')}
              className={`w-full p-3 rounded-xl border text-left ${
                choice === 'side_bet'
                  ? 'bg-amber-950/40 border-amber-500 text-amber-100'
                  : 'bg-slate-900/60 border-slate-700 text-slate-200'
              }`}
            >
              <div className="text-xs font-bold">Take a Side Bet</div>
              <div className="text-[11px] text-slate-400">
                Doesn’t count toward pass · If squad passes, you may win {rewardHint(classic ? 'an Extra Ballot' : 'The Audit', 1)} if your pick was different.
              </div>
            </button>
            {showHiddenOptions && (
              <button
                type="button"
                onClick={() => setChoice('spoil_ballot')}
                className={`w-full p-3 rounded-xl border text-left ${
                  choice === 'spoil_ballot'
                    ? 'bg-rose-950/50 border-rose-500 text-rose-100'
                    : 'bg-slate-900/60 border-rose-900/60 text-rose-200'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Spoil Ballot (decoy)</span>
                </div>
                <div className="text-[11px] text-rose-300/80">
                  Cancels out one matching Group Pick. You are shown picking a name like everyone else.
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
            <button
              type="button"
              onClick={() => setChoice('back_teammate')}
              className={`w-full p-3 rounded-xl border text-left ${
                choice === 'back_teammate'
                  ? 'bg-emerald-950/40 border-emerald-500 text-emerald-100'
                  : 'bg-slate-900/60 border-slate-700 text-slate-200'
              }`}
            >
              <div className="text-xs font-bold">Back a Teammate</div>
              <div className="text-[11px] text-slate-400">
                Majority pick wins the Crate Tool ({rewardHint('Shield or Ledger', 2)}).
              </div>
            </button>
            <button
              type="button"
              onClick={() => setChoice('skim_crate')}
              className={`w-full p-3 rounded-xl border text-left ${
                choice === 'skim_crate'
                  ? 'bg-amber-950/40 border-amber-500 text-amber-100'
                  : 'bg-slate-900/60 border-slate-700 text-slate-200'
              }`}
            >
              <div className="text-xs font-bold">Skim the Crate</div>
              <div className="text-[11px] text-slate-400">
                Withholds your vote · If squad still passes, pocket {rewardHint('Extra Ballot', 2)}.
              </div>
            </button>
            {showHiddenOptions && (
              <button
                type="button"
                onClick={() => setChoice('rig_crate')}
                className={`w-full p-3 rounded-xl border text-left ${
                  choice === 'rig_crate'
                    ? 'bg-rose-950/50 border-rose-500 text-rose-100'
                    : 'bg-slate-900/60 border-rose-900/60 text-rose-200'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Rig the Crate (decoy)</span>
                </div>
                <div className="text-[11px] text-rose-300/80">
                  Applies −1 to the leading recipient while displaying as a normal Back vote.
                </div>
              </button>
            )}
          </div>
          {choice !== 'skim_crate' && (
            <div>
              <div className="text-xs font-semibold text-slate-300 mb-1.5">
                Pick a teammate (cannot pick yourself):
              </div>
              <div className="grid grid-cols-2 gap-2">
                {squadMates.map((uid) => (
                  <button
                    key={uid}
                    type="button"
                    onClick={() => setTargetUid(uid)}
                    className={`px-3 py-2.5 rounded-xl text-xs font-semibold border text-left ${
                      targetUid === uid
                        ? 'bg-amber-600/25 border-amber-500 text-amber-100'
                        : 'bg-slate-900/60 border-slate-700 text-slate-200'
                    }`}
                  >
                    {playerName(uid)}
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
          <button
            type="button"
            onClick={() => setChoice('hold_back')}
            className={`w-full p-3 rounded-xl border text-left ${
              choice === 'hold_back'
                ? 'bg-emerald-950/40 border-emerald-500 text-emerald-100'
                : 'bg-slate-900/60 border-slate-700 text-slate-200'
            }`}
          >
            <div className="text-xs font-bold">Hold Back</div>
            <div className="text-[11px] text-slate-400">
              Safe play · Adds 0 to the room Greed Count.
            </div>
          </button>
          <button
            type="button"
            onClick={() => setChoice('reach')}
            className={`w-full p-3 rounded-xl border text-left ${
              choice === 'reach'
                ? 'bg-amber-950/40 border-amber-500 text-amber-100'
                : 'bg-slate-900/60 border-slate-700 text-slate-200'
            }`}
          >
            <div className="text-xs font-bold">Reach for the Stash</div>
            <div className="text-[11px] text-slate-400">
              Adds +1 Greed · If room holds, winners draw {rewardHint('Stash Tools', 2)}.
            </div>
          </button>
          <button
            type="button"
            onClick={() => setChoice('guard')}
            className={`w-full p-3 rounded-xl border text-left ${
              choice === 'guard'
                ? 'bg-sky-950/40 border-sky-500 text-sky-100'
                : 'bg-slate-900/60 border-slate-700 text-slate-200'
            }`}
          >
            <div className="text-xs font-bold">Guard the Door</div>
            <div className="text-[11px] text-slate-400">
              Raises Greed Limit by +1 · 1 random Guard gets private Blurry Intel if room holds.
            </div>
          </button>
          {showHiddenOptions && (
            <button
              type="button"
              onClick={() => setChoice('double_dip')}
              className={`w-full p-3 rounded-xl border text-left ${
                choice === 'double_dip'
                  ? 'bg-rose-950/50 border-rose-500 text-rose-100'
                  : 'bg-slate-900/60 border-rose-900/60 text-rose-200'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>Double-Dip (decoy)</span>
              </div>
              <div className="text-[11px] text-rose-300/80">
                Secretly adds +1 to the Greed Count. Shows as Hold Back, or as Reach if the room busts and Hold Back would give you away.
              </div>
            </button>
          )}
        </div>
      )}

      {/* 12. The Hot Seat */}
      {missionId === 'the_hot_seat' && (
        <div className="space-y-3">
          {squad.hotSeatCard && (
            <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-600/40 space-y-1">
              <div className="text-[11px] uppercase tracking-wider text-amber-300 font-semibold">
                Anonymous Day 0 Answer
              </div>
              <div className="text-xs text-slate-300">{squad.hotSeatCard.question}</div>
              <div className="text-sm font-bold text-amber-100">“{squad.hotSeatCard.answer}”</div>
            </div>
          )}
          <div>
            <div className="text-xs font-semibold text-slate-300 mb-1.5">1. Pick a nominee:</div>
            <div className="grid grid-cols-2 gap-2">
              {(squad.hotSeatCard?.nominees ?? nominees).map((uid) => (
                <button
                  key={uid}
                  type="button"
                  onClick={() => setTargetUid(uid)}
                  className={`px-3 py-2.5 rounded-xl text-xs font-semibold border text-left ${
                    targetUid === uid
                      ? 'bg-amber-600/25 border-amber-500 text-amber-100'
                      : 'bg-slate-900/60 border-slate-700 text-slate-200'
                  }`}
                >
                  {playerName(uid)}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => setChoice('crowd')}
              className={`w-full p-3 rounded-xl border text-left ${
                choice === 'crowd'
                  ? 'bg-emerald-950/40 border-emerald-500 text-emerald-100'
                  : 'bg-slate-900/60 border-slate-700 text-slate-200'
              }`}
            >
              <div className="text-xs font-bold">Vote With the Crowd</div>
              <div className="text-[11px] text-slate-400">
                Counts toward the pass goal · If nobody snipes it right, 1 random Crowd voter wins {rewardHint('Extra Ballot', 2)}.
              </div>
            </button>
            <button
              type="button"
              onClick={() => setChoice('snipe')}
              className={`w-full p-3 rounded-xl border text-left ${
                choice === 'snipe'
                  ? 'bg-amber-950/40 border-amber-500 text-amber-100'
                  : 'bg-slate-900/60 border-slate-700 text-slate-200'
              }`}
            >
              <div className="text-xs font-bold">Snipe the Truth</div>
              <div className="text-[11px] text-slate-400">
                Bet on the true author for {rewardHint(classic ? 'an Extra Ballot' : 'an Extra Ballot or The Ledger', 2)} (1 correct Sniper wins even if the room fails). If you wrote the answer, betting on yourself wins nothing.
              </div>
            </button>
            {showHiddenOptions && (
              <button
                type="button"
                onClick={() => setChoice('muddy')}
                className={`w-full p-3 rounded-xl border text-left ${
                  choice === 'muddy'
                    ? 'bg-rose-950/50 border-rose-500 text-rose-100'
                    : 'bg-slate-900/60 border-rose-900/60 text-rose-200'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Muddy the Waters (decoy)</span>
                </div>
                <div className="text-[11px] text-rose-300/80">
                  Cancels out {livingUids.length >= 14 ? '2 Crowd votes' : '1 Crowd vote'} while you look like a Crowd voter.
                </div>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 13. The Dragnet */}
      {missionId === 'the_dragnet' && (
        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-300">
            Tag one suspect:
          </div>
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
                  className={`px-3 py-2.5 rounded-xl text-xs font-semibold border text-left ${
                    targetUid === uid
                      ? 'bg-amber-600/25 border-amber-500 text-amber-100'
                      : 'bg-slate-900/60 border-slate-700 text-slate-200'
                  }`}
                >
                  {playerName(uid)}
                </button>
              ))}
          </div>
          <p className="text-[11px] text-slate-400">
            A hit shows everyone the {netSize === 1 ? 'most-tagged name' : `${netSize} most-tagged names`}
            {hasDangerMeter(config) ? `, stops tonight’s ${copy.dangerMeterName} rise,` : ','} and one player who tagged
            them secretly wins {classic ? 'an Extra Ballot' : 'a Tool'}. A miss keeps every tag sealed.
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
            <div>
              <div className="text-xs font-semibold text-slate-300 mb-1.5">
                {showHiddenOptions
                  ? '1. Pick your public dummy shelter:'
                  : `1. Pick a Safe House to shelter in (${cfg.raids} will be raided):`}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {houses.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => setChoice(h.id)}
                    className={`px-3 py-2.5 rounded-xl text-xs font-semibold border text-left ${
                      choice === h.id
                        ? 'bg-emerald-950/40 border-emerald-500 text-emerald-100'
                        : 'bg-slate-900/60 border-slate-700 text-slate-200'
                    }`}
                  >
                    {h.label}
                  </button>
                ))}
              </div>
            </div>
            {showHiddenOptions && (
              <div>
                <div className="text-xs font-semibold text-rose-300 mb-1.5">
                  2. Vote which Safe House to RAID (secret):
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {houses.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => setTargetUid(h.id)}
                      className={`px-3 py-2.5 rounded-xl text-xs font-semibold border text-left ${
                        targetUid === h.id
                          ? 'bg-rose-950/50 border-rose-500 text-rose-100'
                          : 'bg-slate-900/60 border-rose-900/60 text-rose-200'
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
        <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-600/40 text-xs text-amber-100 space-y-2">
          <p>The wheel has picked who’s on the spot. Tap Watch at the top of this screen to see it spin.</p>
          <button type="button" onClick={() => setSpoilSpin(true)} className="underline text-slate-300">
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

      {/* 16. The Chest */}
      {missionId === 'the_chest' && mySecret?.chestHand?.day === pub.day && (
        <ChestPicker hand={mySecret.chestHand} onChange={setChoice} />
      )}

      {error && <p className="text-xs text-rose-400">{error}</p>}

      <button
        type="button"
        disabled={!canSubmit || submitting}
        onClick={handleSubmit}
        className="w-full py-3 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-slate-950 font-bold text-sm transition"
      >
        {submitting ? 'Sealing Choice...' : 'Lock In Mission Choice'}
      </button>
    </div>
  );
};
