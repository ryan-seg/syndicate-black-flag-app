import React, { useState } from 'react';
import {
  ChevronDown,
  FastForward,
  Pause,
  Play,
  RefreshCw,
  Rewind,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { gameService } from '../services/gameService';
import {
  COMPROMISED_PENALTY_HELP,
  EARLY_FINISH_HELP,
  EXTRA_OPTIONS,
  HIGH_TIDE_HELP,
  NIGHT_KILLS_HELP,
  RESULTS_AT_DAWN_HELP,
  SLOW_DANGER_HELP,
  compromisedPenaltyOn,
  extraOptionOn,
  highTideOn,
  resultsAtDawnOn,
  discussionAidOn,
  SUSPICION_BOARD_HELP,
  MISSION_CHOICES_HELP,
  THREE_PHASE_DAY_HELP,
  MISSION_SQUAD_HELP,
  MISSION_STAKES_HELP,
} from '../services/options';
import { GameBundle } from '../types/game';
import { InfoTip } from './InfoTip';
import { SMALL_DANGER } from '../../server/src/scaling.ts';

interface OrganiserPanelProps {
  bundle: GameBundle;
  defaultOpen?: boolean;
  bare?: boolean;
}

type Bucket = 'SOCIAL' | 'PUZZLE' | 'STRATEGY';

const SIMPLE_MODE_HELP =
  'Switches off the extras (secret tasks and call-outs, prize pot, special powers, the silent bid, wildcards, whispers, the Tide, results at dawn, ghost hauntings, kill-or-recruit and secret sides on removal) and switches on the clue helpers. The core game stays the same: missions, the vote and the night. Switching it off puts every extra back exactly as it was.';

const SMALL_TEAMS_HELP =
  'With 4–5 players, split everyone into two teams of 2–3 each day instead of one team of everyone. A sabotaged team then narrows the suspects to 2 or 3 people, which gives the group real clues. Starts with the next day\'s teams.';

export const OrganiserPanel: React.FC<OrganiserPanelProps> = ({
  bundle,
  defaultOpen = false,
  bare = false,
}) => {
  const [swapping, setSwapping] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState(defaultOpen || bare);

  if (!bundle.isOrganiser) return null;
  const { public: pub, config } = bundle;
  const smallDangerRow = SMALL_DANGER[Object.keys(pub.players).length];
  // 4–5 players still in the game: offer two small teams instead of one team of everyone
  const smallTable = (() => {
    const n = Object.values(pub.players || {}).filter(
      (p) => p.status === 'ACTIVE' || p.status === 'COMPROMISED'
    ).length;
    return n >= 4 && n <= 5;
  })();
  // Teams whose Two Truths are one of their own members' (older clues have no subjectUid)
  const ownTwoTruthsTeams = (pub.currentSquads || [])
    .filter((sq) => {
      const clue = sq.twoTruthsClue;
      if (!clue) return false;
      return clue.subjectUid
        ? sq.memberUids.includes(clue.subjectUid)
        : sq.memberUids.some((u) => pub.players[u]?.displayName === clue.playerName);
    })
    .map((sq) => sq.name);
  const allowed: Bucket[] =
    config.allowedMissionBuckets && config.allowedMissionBuckets.length > 0
      ? config.allowedMissionBuckets
      : ['SOCIAL', 'PUZZLE', 'STRATEGY'];

  const handleToggleBucket = async (b: Bucket) => {
    const next = allowed.includes(b) ? allowed.filter((x) => x !== b) : [...allowed, b];
    if (next.length === 0) return;
    setSwapping(true);
    setNotice(null);
    try {
      const targetBucket = next.includes('SOCIAL') ? 'SOCIAL' : next[0];
      await gameService.swapTodaysMission(pub.gameId, targetBucket, next);
      setNotice('Updated mission categories & refreshed today’s mission!');
    } catch {
      // ignore if outside Morning/Midday
    } finally {
      setSwapping(false);
    }
  };

  return (
    <div className={bare ? 'space-y-3' : 'rounded-xl border border-accent-2/50 bg-surface p-4 space-y-3'}>
      {!bare && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="organiser-controls"
            className="flex-1 flex items-center gap-1.5 text-left text-xs font-mono uppercase text-accent-2 font-bold"
          >
            <ShieldAlert className="w-4 h-4" />
            <span>Organiser Controls</span>
            {pub.paused && (
              <span className="ml-1 rounded border border-danger/60 px-1.5 py-0.5 text-[10px] text-danger">
                Paused
              </span>
            )}
            <ChevronDown
              className={`ml-auto w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`}
            />
          </button>
          <InfoTip
            title="Blind Organiser Controls"
            text="Lets you run the game clock, move phases forward or back, or swap mission types without seeing anyone's secret role or vote—so you can play fairly too."
          />
        </div>
      )}

      {(open || bare) && (
        <div id="organiser-controls" className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={
                swapping ||
                pub.phase === 'LOBBY' ||
                pub.phase === 'DAY_0' ||
                pub.phase === 'DEBRIEF'
              }
              onClick={async () => {
                if (
                  !window.confirm(
                    'Go back one phase? Everything that happened in the last phase change is undone.',
                  )
                )
                  return;
                setSwapping(true);
                setNotice(null);
                try {
                  await gameService.rewindPhase(pub.gameId);
                  setNotice('Moved back one phase.');
                } catch (err) {
                  setNotice(err instanceof Error ? err.message : 'Cannot move back phase');
                } finally {
                  setSwapping(false);
                }
              }}
              className="flex items-center justify-center gap-1 rounded-lg border border-border bg-bg text-ink font-semibold py-2 px-2 text-xs disabled:opacity-40"
            >
              <Rewind className="w-3.5 h-3.5" />
              Back
            </button>
            <button
              type="button"
              disabled={swapping || pub.phase === 'DEBRIEF'}
              onClick={async () => {
                setSwapping(true);
                setNotice(null);
                try {
                  await gameService.advancePhase(pub.gameId, {
                    phase: pub.phase,
                    day: pub.day,
                  });
                } catch (err) {
                  setNotice(err instanceof Error ? err.message : 'Could not advance the phase');
                } finally {
                  setSwapping(false);
                }
              }}
              className="flex items-center justify-center gap-1 rounded-lg bg-accent-2 text-bg font-semibold py-2 px-2 text-xs disabled:opacity-40"
            >
              <FastForward className="w-3.5 h-3.5" />
              Advance
            </button>
            <button
              type="button"
              onClick={() =>
                gameService
                  .togglePause(pub.gameId)
                  .catch((err) => setNotice(err instanceof Error ? err.message : 'Could not pause'))
              }
              className="flex items-center justify-center gap-1 rounded-lg border border-border bg-bg text-ink font-semibold py-2 px-2 text-xs"
            >
              {pub.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              {pub.paused ? 'Resume' : 'Pause'}
            </button>
            {/* Reset only restarts the offline demo; a live game ends via the admin panel. */}
            {pub.gameId.startsWith('demo_') && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('Restart the demo from the lobby?')) gameService.resetToLobby();
                }}
                className="flex items-center justify-center gap-1 rounded-lg border border-danger/60 bg-bg text-danger font-semibold py-2 px-2 text-xs"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
          </div>
          {!pub.gameId.startsWith('demo_') && (
            <div className="rounded-lg border border-border bg-bg px-2.5 py-2 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0">
                  <span className="font-semibold text-ink">Ready Check timer</span>
                  <InfoTip
                    title="Timed Ready Check"
                    text="When paused (or all Finale votes are in), an eligible player can press Ready to alert the others with this countdown. Short off-schedule phases (<1h) also start paused until living players with actions press Ready."
                  />
                  <span className="block text-[11px] text-ink-muted">
                    Window for players to press Ready
                  </span>
                </span>
                <select
                  value={Number(config.readyCheckMinutes || 30)}
                  onChange={(e) => {
                    const mins = Number(e.target.value);
                    gameService
                      .setReadyCheckSettings(pub.gameId, { minutes: mins })
                      .then(() => setNotice(`Ready Check timer set to ${mins} minutes.`))
                      .catch((err) => setNotice(err instanceof Error ? err.message : 'Could not update timer'));
                  }}
                  className="shrink-0 rounded-lg border border-border bg-surface px-2 py-1 text-xs font-mono text-ink"
                >
                  {[5, 10, 15, 30, 60].map((m) => (
                    <option key={m} value={m}>
                      {m} min
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border/60">
                <span className="text-[11px] text-ink-muted">Who must be Ready</span>
                <select
                  value={config.readyCheckScope || 'living'}
                  onChange={(e) => {
                    const scope = e.target.value as 'actors' | 'living' | 'all';
                    gameService
                      .setReadyCheckSettings(pub.gameId, { scope })
                      .then(() => setNotice('Updated Ready Check audience.'))
                      .catch((err) => setNotice(err instanceof Error ? err.message : 'Could not update setting'));
                  }}
                  className="rounded-lg border border-border bg-surface px-2 py-1 text-[11px] text-ink"
                >
                  <option value="living">All remaining living players</option>
                  <option value="actors">Living players with actions left</option>
                  <option value="all">All players (incl. eliminated)</option>
                </select>
              </div>
            </div>
          )}
          <label className="flex items-start justify-between gap-3 text-xs cursor-pointer rounded-lg border border-accent bg-accent/10 p-2.5">
            <span>
              <span className="font-semibold text-ink">Simple mode</span>
              <InfoTip title="Simple mode" text={SIMPLE_MODE_HELP} />
              <span className="block text-ink-muted mt-0.5">
                {config.simpleMode
                  ? 'On: just the core game plus the clue helpers. Switch off to bring your extras back.'
                  : 'Too much going on? One tap turns the extras off. Nothing is lost.'}
              </span>
            </span>
            <input
              type="checkbox"
              checked={Boolean(config.simpleMode)}
              onChange={(e) =>
                gameService
                  .setGameOption(pub.gameId, 'simpleMode', e.target.checked)
                  .catch((err) => setNotice(err instanceof Error ? err.message : 'Could not change that'))
              }
              className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--color-accent)]"
            />
          </label>
          <label className="flex items-start justify-between gap-3 text-xs cursor-pointer">
            <span>
              <span className="font-semibold text-ink">3-Phase Fast Day (Mission → Vote → Night)</span>
              <InfoTip title="3-Phase Fast Day" text={THREE_PHASE_DAY_HELP} />
            </span>
            <input
              type="checkbox"
              checked={Boolean(config.threePhaseDay)}
              onChange={(e) =>
                gameService
                  .setGameOption(pub.gameId, 'threePhaseDay', e.target.checked)
                  .catch((err) => setNotice(err instanceof Error ? err.message : 'Could not change that'))
              }
              className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--color-accent)]"
            />
          </label>
          {pub.phase !== 'LOBBY' && (
            <label className="flex items-start justify-between gap-3 text-xs cursor-pointer">
              <span>
                <span className="font-semibold text-ink">Mission squad of 3 (4–7 players)</span>
                <InfoTip title="Mission squad of 3" text={MISSION_SQUAD_HELP} />
              </span>
              <input
                type="checkbox"
                checked={config.missionSquad === true}
                onChange={(e) =>
                  gameService
                    .setGameOption(pub.gameId, 'missionSquad', e.target.checked)
                    .catch((err) => setNotice(err instanceof Error ? err.message : 'Could not change that'))
                }
                className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--color-accent)]"
              />
            </label>
          )}
          <label className="flex items-start justify-between gap-3 text-xs cursor-pointer">
            <span>
              <span className="font-semibold text-ink">Real Mission Stakes &amp; Night Shield</span>
              <InfoTip title="Real Mission Stakes" text={MISSION_STAKES_HELP} />
            </span>
            <input
              type="checkbox"
              checked={Boolean(config.missionStakes)}
              onChange={(e) =>
                gameService
                  .setGameOption(pub.gameId, 'missionStakes', e.target.checked)
                  .catch((err) => setNotice(err instanceof Error ? err.message : 'Could not change that'))
              }
              className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--color-accent)]"
            />
          </label>
          <label className="flex items-start justify-between gap-3 text-xs cursor-pointer">
            <span>
              <span className="font-semibold text-ink">Move on early when everyone's in</span>
              <InfoTip title="Move on early when everyone's in" text={EARLY_FINISH_HELP} />
            </span>
            <input
              type="checkbox"
              checked={config.earlyAutoAdvance !== false}
              onChange={(e) =>
                gameService
                  .setGameOption(pub.gameId, 'earlyAutoAdvance', e.target.checked)
                  .catch((err) => setNotice(err instanceof Error ? err.message : 'Could not change that'))
              }
              className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--color-accent)]"
            />
          </label>
          <label className="flex items-start justify-between gap-3 text-xs cursor-pointer">
            <span>
              <span className="font-semibold text-ink">Evidence helpers</span>
              <InfoTip title="Evidence helpers" text="Written clues on the ballot and a day-by-day case file in Records. Off means players piece it together themselves." />
            </span>
            <input
              type="checkbox"
              checked={Boolean(config.evidenceAids)}
              onChange={(e) =>
                gameService
                  .setEvidenceAids(pub.gameId, e.target.checked)
                  .catch((err) => setNotice(err instanceof Error ? err.message : 'Could not change that'))
              }
              className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--color-accent)]"
            />
          </label>
          <label className="flex items-start justify-between gap-3 text-xs cursor-pointer">
            <span>
              <span className="font-semibold text-ink">Secret tasks & call-outs</span>
              <InfoTip title="Secret tasks & call-outs" text="A daily real-world task for each Hidden player, and two call-outs for everyone." />
            </span>
            <input
              type="checkbox"
              checked={config.moleTasks !== false}
              onChange={(e) =>
                gameService
                  .setGameOption(pub.gameId, 'moleTasks', e.target.checked)
                  .catch((err) => setNotice(err instanceof Error ? err.message : 'Could not change that'))
              }
              className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--color-accent)]"
            />
          </label>
          <label className="flex items-start justify-between gap-3 text-xs cursor-pointer">
            <span>
              <span className="font-semibold text-ink">Prize pot</span>
              <InfoTip title="Prize pot" text="Clean missions add to a shared pot; the winners share it." />
            </span>
            <input
              type="checkbox"
              checked={config.prizePot !== false}
              onChange={(e) =>
                gameService
                  .setGameOption(pub.gameId, 'prizePot', e.target.checked)
                  .catch((err) => setNotice(err instanceof Error ? err.message : 'Could not change that'))
              }
              className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--color-accent)]"
            />
          </label>
          {EXTRA_OPTIONS.map((opt) => (
            <label key={opt.key} className="flex items-start justify-between gap-3 text-xs cursor-pointer">
              <span>
                <span className="font-semibold text-ink">{opt.label}</span>
                <InfoTip title={opt.label} text={opt.help} />
              </span>
              <input
                type="checkbox"
                checked={extraOptionOn(config, pub.phase, opt.key)}
                onChange={(e) =>
                  gameService
                    .setGameOption(pub.gameId, opt.key, e.target.checked)
                    .catch((err) => setNotice(err instanceof Error ? err.message : 'Could not change that'))
                }
                className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--color-accent)]"
              />
            </label>
          ))}
          <label className="flex items-start justify-between gap-3 text-xs cursor-pointer">
            <span>
              <span className="font-semibold text-ink">High Tide on the last day</span>
              <InfoTip title="High Tide on the last day" text={HIGH_TIDE_HELP} />
            </span>
            <input
              type="checkbox"
              checked={highTideOn(config)}
              onChange={(e) =>
                gameService
                  .setGameOption(pub.gameId, 'highTide', e.target.checked)
                  .catch((err) => setNotice(err instanceof Error ? err.message : 'Could not change that'))
              }
              className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--color-accent)]"
            />
          </label>
          <label className="flex items-start justify-between gap-3 text-xs cursor-pointer">
            <span>
              <span className="font-semibold text-ink">Results at dawn</span>
              <InfoTip title="Results at dawn" text={RESULTS_AT_DAWN_HELP} />
            </span>
            <input
              type="checkbox"
              checked={resultsAtDawnOn(config, Object.keys(pub.players || {}).length)}
              onChange={(e) =>
                gameService
                  .setGameOption(pub.gameId, 'resultsAtDawn', e.target.checked)
                  .catch((err) => setNotice(err instanceof Error ? err.message : 'Could not change that'))
              }
              className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--color-accent)]"
            />
          </label>
          <label className="flex items-start justify-between gap-3 text-xs cursor-pointer">
            <span>
              <span className="font-semibold text-ink">Morning suspicion board</span>
              <InfoTip title="Morning suspicion board" text={SUSPICION_BOARD_HELP} />
            </span>
            <input
              type="checkbox"
              checked={discussionAidOn(config, 'suspicionBoard')}
              onChange={(e) =>
                gameService
                  .setGameOption(pub.gameId, 'suspicionBoard', e.target.checked)
                  .catch((err) => setNotice(err instanceof Error ? err.message : 'Could not change that'))
              }
              className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--color-accent)]"
            />
          </label>
          <label className="flex items-start justify-between gap-3 text-xs cursor-pointer">
            <span>
              <span className="font-semibold text-ink">Show who picked what in missions</span>
              <InfoTip title="Show who picked what in missions" text={MISSION_CHOICES_HELP} />
            </span>
            <input
              type="checkbox"
              checked={discussionAidOn(config, 'missionChoices')}
              onChange={(e) =>
                gameService
                  .setGameOption(pub.gameId, 'missionChoices', e.target.checked)
                  .catch((err) => setNotice(err instanceof Error ? err.message : 'Could not change that'))
              }
              className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--color-accent)]"
            />
          </label>
          <label className="flex items-start justify-between gap-3 text-xs cursor-pointer">
            <span>
              <span className="font-semibold text-ink">Injured players are held back</span>
              <InfoTip title="Injured players are held back" text={COMPROMISED_PENALTY_HELP} />
            </span>
            <input
              type="checkbox"
              checked={compromisedPenaltyOn(config)}
              onChange={(e) =>
                gameService
                  .setGameOption(pub.gameId, 'compromisedPenalty', e.target.checked)
                  .catch((err) => setNotice(err instanceof Error ? err.message : 'Could not change that'))
              }
              className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--color-accent)]"
            />
          </label>
          {smallDangerRow && pub.phase !== 'LOBBY' && (
            <label className="flex items-start justify-between gap-3 text-xs cursor-pointer">
              <span>
                <span className="font-semibold text-ink">Slower Danger Meter</span>
                <InfoTip title="Slower Danger Meter" text={SLOW_DANGER_HELP} />
              </span>
              <input
                type="checkbox"
                checked={config.slowDanger ?? config.scaling?.sabotageDelta === smallDangerRow.slow[0]}
                onChange={(e) =>
                  gameService
                    .setGameOption(pub.gameId, 'slowDanger', e.target.checked)
                    .catch((err) => setNotice(err instanceof Error ? err.message : 'Could not change that'))
                }
                className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--color-accent)]"
              />
            </label>
          )}
          {(config.scaling?.nightMode === 'STANDARD' || config.scaling?.nightMode === 'COMPROMISE') &&
            pub.phase !== 'LOBBY' && (
              <label className="flex items-start justify-between gap-3 text-xs cursor-pointer">
                <span>
                  <span className="font-semibold text-ink">Night hits take players out</span>
                  <InfoTip title="Night hits take players out" text={NIGHT_KILLS_HELP} />
                </span>
                <input
                  type="checkbox"
                  checked={config.scaling.nightMode === 'STANDARD'}
                  onChange={(e) =>
                    gameService
                      .setGameOption(pub.gameId, 'nightKills', e.target.checked)
                      .catch((err) => setNotice(err instanceof Error ? err.message : 'Could not change that'))
                  }
                  className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--color-accent)]"
                />
              </label>
            )}
          {smallTable && pub.phase !== 'LOBBY' && config.missionSquad !== true && (
            <label className="flex items-start justify-between gap-3 text-xs cursor-pointer">
              <span>
                <span className="font-semibold text-ink">Two small teams</span>
                <InfoTip title="Two small teams" text={SMALL_TEAMS_HELP} />
              </span>
              <input
                type="checkbox"
                checked={
                  config.smallTeams ??
                  (!config.missionStakes && Number(config.rulesVersion || 1) >= 2)
                }
                onChange={(e) =>
                  gameService
                    .setGameOption(pub.gameId, 'smallTeams', e.target.checked)
                    .catch((err) => setNotice(err instanceof Error ? err.message : 'Could not change that'))
                }
                className="mt-0.5 w-4 h-4 shrink-0 accent-[var(--color-accent)]"
              />
            </label>
          )}
          {pub.paused && pub.phase !== 'LOBBY' && pub.phase !== 'DAY_0' && (
            <p className="text-[11px] text-ink-muted">
              Resuming keeps the daily timetable. If the deadline is close or has passed, players
              get back the time they had left when you paused (up to a short catch-up window).
            </p>
          )}

          {(pub.phase === 'MORNING' || pub.phase === 'MIDDAY') && ownTwoTruthsTeams.length > 0 && (
            <div className="pt-2 border-t border-border space-y-1.5">
              <p className="text-[11px] text-ink-muted">
                {ownTwoTruthsTeams.join(' and ')} got one of their own members' Two Truths. Give them
                someone else's? Their answers so far are cleared so they can answer again.
              </p>
              <button
                type="button"
                disabled={swapping}
                onClick={async () => {
                  setSwapping(true);
                  try {
                    const teams = await gameService.repickTwoTruths(pub.gameId);
                    setNotice(
                      teams.length > 0
                        ? `Done: ${teams.join(' and ')} now have someone else's statements.`
                        : 'Nobody else has filled in their Day 0 facts, so nothing changed.'
                    );
                  } catch (err) {
                    setNotice(err instanceof Error ? err.message : 'Could not change the mission');
                  } finally {
                    setSwapping(false);
                  }
                }}
                className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-xs font-semibold"
              >
                Use someone else's Two Truths
              </button>
            </div>
          )}
          {(pub.phase === 'MORNING' || pub.phase === 'MIDDAY') && (
            <div className="pt-2 border-t border-border space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={swapping}
                  onClick={async () => {
                    setSwapping(true);
                    setNotice(null);
                    try {
                      await gameService.swapTodaysMission(pub.gameId, 'SOCIAL', allowed);
                      setNotice("Swapped today's mission & reset mission entries!");
                    } finally {
                      setSwapping(false);
                    }
                  }}
                  className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-accent-2/60 bg-bg py-2 px-3 text-xs font-semibold text-accent-2 hover:bg-surface-alt disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {swapping ? 'Swapping...' : 'Swap Mission (Social)'}
                </button>
                <button
                  type="button"
                  disabled={swapping}
                  onClick={async () => {
                    setSwapping(true);
                    setNotice(null);
                    try {
                      await gameService.resetMissionEntries(pub.gameId);
                      setNotice("Reset today's mission entries so players can re-submit!");
                    } finally {
                      setSwapping(false);
                    }
                  }}
                  className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-border bg-bg py-2 px-3 text-xs font-semibold text-ink hover:bg-surface-alt disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Mission Entries
                </button>
              </div>

              <div className="space-y-1">
                <div className="text-[10px] font-mono uppercase text-ink-muted">
                  Allowed Mission Categories
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                  {(
                    [
                      { id: 'SOCIAL', label: 'Social & Quiz' },
                      { id: 'PUZZLE', label: 'Word Puzzles' },
                      { id: 'STRATEGY', label: 'Maths & Strategy' },
                    ] as const
                  ).map((cat) => {
                    const active = allowed.includes(cat.id);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        disabled={swapping}
                        onClick={() => handleToggleBucket(cat.id)}
                        className={`rounded-lg border py-1.5 px-1.5 font-mono transition ${
                          active
                            ? 'border-accent-2 bg-surface-alt text-accent-2 font-bold'
                            : 'border-border bg-bg text-ink-muted opacity-65'
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {notice && <div className="text-[11px] text-success font-medium">{notice}</div>}

          {/* Co-Host Management */}
          {Object.values(pub.players ?? {}).length > 1 && (
            <div className="pt-2 border-t border-border space-y-1.5">
              <div className="text-[10px] font-mono uppercase text-ink-muted">
                Co-Hosts (Blind Organiser Support)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {Object.values(pub.players ?? {})
                  .filter((p) => p.uid !== pub.hostUid)
                  .map((p) => {
                    const isCo = Boolean(pub.coHostUids?.[p.uid]);
                    return (
                      <button
                        key={p.uid}
                        type="button"
                        disabled={swapping}
                        onClick={async () => {
                          setSwapping(true);
                          setNotice(null);
                          try {
                            await gameService.setCoHost(pub.gameId, p.uid, !isCo);
                            setNotice(
                              !isCo
                                ? `${p.displayName} added as Co-Host.`
                                : `${p.displayName} removed from Co-Hosts.`,
                            );
                          } finally {
                            setSwapping(false);
                          }
                        }}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-mono transition ${
                          isCo
                            ? 'border-accent-2 bg-surface-alt text-accent-2 font-bold'
                            : 'border-border bg-bg text-ink-muted hover:text-ink'
                        }`}
                      >
                        {isCo ? `★ ${p.displayName} (Co-Host)` : `+ ${p.displayName}`}
                      </button>
                    );
                  })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
