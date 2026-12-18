import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Flame,
  Grid2x2,
  HelpCircle,
  KeyRound,
  Lightbulb,
  MessageSquareWarning,
  Puzzle,
  Scale,
  SlidersHorizontal,
  Smile,
  Users,
} from 'lucide-react';
import { MISSIONS, MissionGameKind } from '../config/missions';
import { THEMES } from '../config/themes';
import { gameService } from '../services/gameService';
import { GameBundle, SquadAssignment } from '../types/game';
import { DILEMMA_MISSIONS } from '../../server/src/dilemmaMissions.ts';
import { DilemmaMissionRunner } from './DilemmaMissionRunner';
import { PressHoldButton } from './PressHoldButton';
import { HandoffMission } from './HandoffMission';
import { InfoTip } from './InfoTip';

interface MissionRunnerProps {
  bundle: GameBundle;
  squad: SquadAssignment;
  coverIdActive: boolean;
}

type TileState = 'correct' | 'present' | 'absent';

function evaluateWordleGuess(guess: string, target: string): TileState[] {
  const result: TileState[] = Array(5).fill('absent');
  const remaining: Record<string, number> = {};
  for (let i = 0; i < 5; i++) {
    if (guess[i] === target[i]) {
      result[i] = 'correct';
    } else {
      remaining[target[i]] = (remaining[target[i]] || 0) + 1;
    }
  }
  for (let i = 0; i < 5; i++) {
    if (result[i] === 'correct') continue;
    const ch = guess[i];
    if (remaining[ch] && remaining[ch] > 0) {
      result[i] = 'present';
      remaining[ch] -= 1;
    }
  }
  return result;
}

const KIND_BADGE: Record<MissionGameKind, { label: string; icon: React.ReactNode }> = {
  player_quiz: { label: 'Player Quiz', icon: <HelpCircle className="w-3.5 h-3.5" /> },
  wordle_puzzle: { label: 'Wordle Puzzle', icon: <Puzzle className="w-3.5 h-3.5" /> },
  cipher_puzzle: { label: 'Code Crack', icon: <KeyRound className="w-3.5 h-3.5" /> },
  secret_dilemma: { label: 'Risk vs. Reward', icon: <Scale className="w-3.5 h-3.5" /> },
  consensus_vote: { label: 'Group Sync', icon: <Users className="w-3.5 h-3.5" /> },
  tactical_choice: { label: 'Squad Mission', icon: <Users className="w-3.5 h-3.5" /> },
  connections_puzzle: { label: 'Connections', icon: <Grid2x2 className="w-3.5 h-3.5" /> },
  threshold_sum: { label: 'Hot Potato', icon: <Flame className="w-3.5 h-3.5" /> },
  two_truths_lie: { label: '2 Truths 1 Lie', icon: <MessageSquareWarning className="w-3.5 h-3.5" /> },
  emoji_cryptogram: { label: 'Emoji Clue', icon: <Smile className="w-3.5 h-3.5" /> },
  estimation_blitz: { label: 'Estimation', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
  handoff: { label: 'Handoff', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
};

/** Gold for grabbing (matches GREED_GOLD in server/src/engine.ts) */
const GREED_GOLD_SHOWN = 150;

/** A stored mission answer in plain words (never mentions sabotage). */
function readableChoice(
  raw: string | null | undefined,
  mission: (typeof MISSIONS)[number],
  players: GameBundle['public']['players']
): string | null {
  const c = String(raw ?? '').trim();
  if (!c || c === 'NO_CODE' || c === 'UNSOLVED') return null;
  if (c.startsWith('SOLVED:')) return 'Solved it';
  if (c.startsWith('ATTEMPT:')) return `Last guess: ${c.slice(8)}`;
  const conn = c.match(/^SOLVED_(\d+)_OF_(\d+)$/);
  if (conn) return `${conn[1]} of ${conn[2]} groups found`;
  const num = c.match(/^(NUM|EST):(-?\d+(?:\.\d+)?)$/);
  if (num) return num[1] === 'EST' && mission.estimationQuestion?.unit ? `${num[2]} ${mission.estimationQuestion.unit}` : num[2];
  return players[c]?.displayName ?? c;
}

export const MissionRunner: React.FC<MissionRunnerProps> = ({
  bundle,
  squad,
  coverIdActive,
}) => {
  if (DILEMMA_MISSIONS.some((m) => m.id === squad.missionId)) {
    return (
      <DilemmaMissionRunner
        bundle={bundle}
        squad={squad}
        coverIdActive={coverIdActive}
      />
    );
  }
  const { config, public: pub, secret, myUid, mySubmissions } = bundle;
  const copy = THEMES[config.theme].copy[config.tone];
  const mission = MISSIONS.find((m) => m.id === squad.missionId) ?? MISSIONS[0];
  const canSabotage = secret?.faction === 'HIDDEN' && !coverIdActive;
  const currency = config.theme === 'traitors' ? 'Gold' : 'Cash';

  // Deterministic 5-letter target word per game/day/squad for Wordle missions
  const wordleTarget = useMemo(() => {
    const words = mission.wordleWords ?? ['ALIBI'];
    const seed = (pub.day * 31 + squad.squadId.length) % words.length;
    return words[seed].toUpperCase();
  }, [mission.wordleWords, pub.day, squad.squadId]);

  const squadMemberNames = useMemo(
    () =>
      squad.memberUids
        .map((u) => pub.players[u]?.displayName)
        .filter((n): n is string => Boolean(n)),
    [squad.memberUids, pub.players]
  );

  const twoTruthsDisplay = useMemo(() => {
    if (squad.twoTruthsClue && squad.twoTruthsClue.statements.length >= 3) {
      return squad.twoTruthsClue;
    }
    return mission.twoTruthsFallback ?? null;
  }, [squad.twoTruthsClue, mission.twoTruthsFallback]);

  const dynamicOptions =
    mission.gameKind === 'player_quiz' &&
    squad.triviaClue &&
    squad.triviaClue.candidateNames.length > 0
      ? squad.triviaClue.candidateNames
      : mission.gameKind === 'consensus_vote' && squadMemberNames.length > 0
      ? squadMemberNames
      : mission.gameKind === 'two_truths_lie' && twoTruthsDisplay
      ? twoTruthsDisplay.statements
      : mission.gameKind === 'emoji_cryptogram' && mission.emojiClue
      ? mission.emojiClue.options
      : mission.options ?? ['Complete Cleanly'];

  const draftKey = `alibi_mission_draft_${pub.gameId}_d${pub.day}_${squad.squadId}_${myUid}`;
  const initialDraft = useMemo(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      return raw ? (JSON.parse(raw) as Record<string, any>) : null;
    } catch {
      return null;
    }
  }, [draftKey]);

  const [choice, setChoice] = useState<string>(
    typeof initialDraft?.choice === 'string' ? initialDraft.choice : dynamicOptions[0] ?? 'Execute'
  );
  const [sabotage, setSabotage] = useState(false);
  const [grab, setGrab] = useState(false);
  // Answers can be changed until the phase ends
  const [editing, setEditing] = useState(false);
  const submitted = mySubmissions.missionSubmitted && !editing;

  // Wordle state (with 2 free hint reveals)
  const [wordleGuesses, setWordleGuesses] = useState<string[]>(
    Array.isArray(initialDraft?.wordleGuesses) ? initialDraft.wordleGuesses : []
  );
  const [wordleInput, setWordleInput] = useState(
    typeof initialDraft?.wordleInput === 'string' ? initialDraft.wordleInput : ''
  );
  const [wordleError, setWordleError] = useState<string | null>(null);
  const [wordleHintsUsed, setWordleHintsUsed] = useState<number>(
    typeof initialDraft?.wordleHintsUsed === 'number' ? initialDraft.wordleHintsUsed : 0
  );
  const wordleSolved = wordleGuesses.includes(wordleTarget);
  const wordleDone = wordleSolved || wordleGuesses.length >= 5;

  // Cipher state (with 2 free letter reveals)
  const [cipherInput, setCipherInput] = useState(
    typeof initialDraft?.cipherInput === 'string' ? initialDraft.cipherInput : ''
  );
  const [showCipherHint, setShowCipherHint] = useState(false);
  const [cipherReveals, setCipherReveals] = useState(0);
  const cipherSolved =
    Boolean(mission.cipherPuzzle) &&
    cipherInput.trim().toUpperCase() === mission.cipherPuzzle!.answer.toUpperCase();

  // Connections state (with 1 free group hint)
  const shuffledWords = useMemo(() => {
    if (!mission.connectionsPuzzle) return [];
    const all = mission.connectionsPuzzle.categories.flatMap((c) => c.words);
    return [...all].sort((a, b) => a.localeCompare(b));
  }, [mission.connectionsPuzzle]);

  const [selectedWords, setSelectedWords] = useState<string[]>([]);
  const [solvedCategories, setSolvedCategories] = useState<string[]>(
    Array.isArray(initialDraft?.solvedCategories) ? initialDraft.solvedCategories : []
  );
  const [connMistakes, setConnMistakes] = useState(0);
  const [connMessage, setConnMessage] = useState<string | null>(null);
  const [connHintUsed, setConnHintUsed] = useState(false);

  // Hot Potato Threshold state
  const [thresholdPick, setThresholdPick] = useState<number>(
    typeof initialDraft?.thresholdPick === 'number' ? initialDraft.thresholdPick : 5
  );

  // Emoji hint state
  const [showEmojiHint, setShowEmojiHint] = useState(false);

  // Estimation state
  const estMin = mission.estimationQuestion?.min ?? 0;
  const estMax = mission.estimationQuestion?.max ?? 100;
  const [estValue, setEstValue] = useState<number>(
    typeof initialDraft?.estValue === 'number'
      ? initialDraft.estValue
      : Math.round((estMin + estMax) / 2)
  );
  const [showEstHint, setShowEstHint] = useState(false);

  // Zero-Loss Auto-Save to localStorage
  useEffect(() => {
    if (submitted) return;
    try {
      localStorage.setItem(
        draftKey,
        JSON.stringify({
          choice,
          wordleGuesses,
          wordleInput,
          wordleHintsUsed,
          cipherInput,
          solvedCategories,
          thresholdPick,
          estValue,
        })
      );
    } catch {
      // ignore quota errors
    }
  }, [
    draftKey,
    submitted,
    choice,
    wordleGuesses,
    wordleInput,
    wordleHintsUsed,
    cipherInput,
    solvedCategories,
    thresholdPick,
    estValue,
  ]);

  const closesAt = new Date(pub.phaseEndsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  // The handoff has its own screen (cards to pass or play, or a lookout's pick)
  if (mission.gameKind === 'handoff') {
    return <HandoffMission bundle={bundle} squad={squad} mission={mission} closesAt={closesAt} coverIdActive={coverIdActive} />;
  }

  if (submitted) {
    const answer = readableChoice(mySubmissions.missionChoice, mission, pub.players);
    return (
      <div className="rounded-xl border border-success/50 bg-surface p-4 space-y-2">
        <div className="flex items-start gap-2 text-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-success" />
          <div>
            <div className="font-semibold text-ink">
              {mission.title}: your answer is in{answer ? ':' : '.'}
            </div>
            {answer && <div className="text-ink">{answer}</div>}
            <div className="text-xs text-ink-muted mt-0.5">
              You can change it until {closesAt}. Results come out when {copy.middayPhase} closes.
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            // Start from what was locked in
            const prev = mySubmissions.missionChoice ?? '';
            const num = prev.match(/^(NUM|EST):(-?\d+(?:\.\d+)?)$/);
            if (num?.[1] === 'NUM') setThresholdPick(Number(num[2]));
            else if (num?.[1] === 'EST') setEstValue(Number(num[2]));
            else if (prev && dynamicOptions.includes(prev)) setChoice(prev);
            setSabotage(Boolean(mySubmissions.missionSabotage));
            setGrab(Boolean(mySubmissions.missionGrab));
            setEditing(true);
          }}
          className="w-full rounded-lg border border-border bg-bg py-2 text-xs font-semibold text-ink"
        >
          Change my answer
        </button>
      </div>
    );
  }

  const handleWordleGuess = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = wordleInput.trim().toUpperCase().replace(/[^A-Z]/g, '');
    if (clean.length !== 5) {
      setWordleError('Enter a 5-letter word.');
      return;
    }
    setWordleError(null);
    const next = [...wordleGuesses, clean];
    setWordleGuesses(next);
    setWordleInput('');
    setChoice(clean === wordleTarget ? `SOLVED:${clean}` : `ATTEMPT:${clean}`);
  };

  const handleToggleWord = (word: string) => {
    setConnMessage(null);
    setSelectedWords((prev) => {
      if (prev.includes(word)) return prev.filter((w) => w !== word);
      if (prev.length >= 4) return prev;
      return [...prev, word];
    });
  };

  const handleSubmitConnectionsGroup = () => {
    if (!mission.connectionsPuzzle || selectedWords.length !== 4) return;
    const match = mission.connectionsPuzzle.categories.find(
      (cat) =>
        !solvedCategories.includes(cat.title) &&
        cat.words.every((w) => selectedWords.includes(w))
    );
    if (match) {
      setSolvedCategories((prev) => [...prev, match.title]);
      setSelectedWords([]);
      setConnMessage(`Matched "${match.title}"!`);
    } else {
      setConnMistakes((m) => m + 1);
      setSelectedWords([]);
      setConnMessage('Not a matching group — try again.');
    }
  };

  const badge = KIND_BADGE[mission.gameKind];
  const squadSize = Math.max(1, squad.memberUids.length);
  const targetLow = (mission.thresholdTarget?.minPerPlayer ?? 4) * squadSize;
  const targetHigh = (mission.thresholdTarget?.maxPerPlayer ?? 6) * squadSize;

  const submissionChoice =
    mission.gameKind === 'wordle_puzzle'
      ? wordleSolved
        ? `SOLVED:${wordleTarget}`
        : wordleGuesses[wordleGuesses.length - 1] ?? 'UNSOLVED'
      : mission.gameKind === 'cipher_puzzle'
      ? cipherInput.trim() || 'NO_CODE'
      : mission.gameKind === 'connections_puzzle'
      ? `SOLVED_${solvedCategories.length}_OF_${mission.connectionsPuzzle?.categories.length ?? 3}`
      : mission.gameKind === 'threshold_sum'
      ? `NUM:${thresholdPick}`
      : mission.gameKind === 'estimation_blitz'
      ? `EST:${estValue}`
      : choice;

  return (
    <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-mono uppercase text-accent-2">{squad.name}</span>
          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-bg px-2 py-0.5 text-[10px] font-mono uppercase text-ink-muted">
            {badge.icon}
            {badge.label}
          </span>
        </div>
        <span className="text-xs font-mono text-accent-2 font-semibold">
          {config.missionStakes && !config.signatureMechanicEnabled
            ? 'Win → Night Shield'
            : `+${mission.cleanRewardCash} ${currency}`}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-base font-bold leading-snug flex items-center">
          <span>{mission.title}</span>
          {config.missionStakes && (
            <InfoTip
              title="How to win this mission"
              text={`${
                mission.gameKind === 'player_quiz' || mission.gameKind === 'two_truths_lie'
                  ? 'At least half your team must pick the right answer.'
                  : mission.gameKind === 'consensus_vote' || mission.gameKind === 'tactical_choice'
                  ? 'Most of your team must agree on the same choice (discuss in WhatsApp!).'
                  : mission.gameKind === 'threshold_sum'
                  ? 'Your team’s combined numbers must land inside the target range.'
                  : mission.gameKind === 'estimation_blitz'
                  ? 'Your team’s average estimate must land close to the true value.'
                  : mission.gameKind === 'secret_dilemma'
                  ? 'Don’t get greedy — if too many players pick Bold, the haul collapses!'
                  : 'At least half your team must crack the puzzle.'
              }${
                !config.signatureMechanicEnabled
                  ? ' A clean win cools Danger (-10%) and secretly awards 1 teammate tonight’s Shield.'
                  : ''
              }`}
            />
          )}
        </h3>
      </div>
      <p className="text-xs text-ink-muted leading-snug">{mission.brief}</p>

      {/* 1. Quizzes About Fellow Players */}
      {mission.gameKind === 'player_quiz' && squad.triviaClue && (
        <div className="rounded-lg border border-accent-2/50 bg-bg p-3 space-y-1">
          <div className="text-[11px] font-mono uppercase text-accent-2">
            Pre-Game Interview: {squad.triviaClue.prompt}
          </div>
          <p className="text-sm italic text-ink">“{squad.triviaClue.answer}”</p>
        </div>
      )}

      {/* 2. Wordle-Style 5-Letter Word Puzzle */}
      {mission.gameKind === 'wordle_puzzle' && (
        <div className="rounded-lg border border-border bg-bg p-3 space-y-3">
          <div className="flex items-center justify-between text-[11px] font-mono text-ink-muted">
            <span>5-Letter Word Lock ({wordleGuesses.length}/5 tries)</span>
            <div className="flex items-center gap-2">
              {!wordleDone && wordleHintsUsed < 2 && (
                <button
                  type="button"
                  onClick={() => setWordleHintsUsed((h) => Math.min(2, h + 1))}
                  className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2 py-0.5 text-[10px] text-accent-2 hover:bg-surface-alt"
                >
                  <Lightbulb className="w-3 h-3" />
                  Hint ({2 - wordleHintsUsed} left)
                </button>
              )}
              {wordleSolved && <span className="text-success font-bold">Unlocked!</span>}
            </div>
          </div>

          {wordleHintsUsed > 0 && (
            <div className="rounded border border-accent-2/40 bg-surface px-2.5 py-1.5 text-[11px] font-mono text-accent-2 text-center">
              Free Hint: Starts with <strong>{wordleTarget[0]}</strong>
              {wordleHintsUsed >= 2 ? (
                <>
                  {' '}• 3rd letter is <strong>{wordleTarget[2]}</strong>
                </>
              ) : null}
            </div>
          )}

          <div className="space-y-1.5">
            {Array.from({ length: 5 }).map((_, rowIdx) => {
              const guess = wordleGuesses[rowIdx];
              const states = guess ? evaluateWordleGuess(guess, wordleTarget) : null;
              return (
                <div key={rowIdx} className="grid grid-cols-5 gap-1.5 max-w-[240px] mx-auto">
                  {Array.from({ length: 5 }).map((__, colIdx) => {
                    const ch = guess?.[colIdx] ?? '';
                    const st = states?.[colIdx];
                    const tileClass =
                      st === 'correct'
                        ? 'bg-success border-success text-white'
                        : st === 'present'
                        ? 'bg-accent-2 border-accent-2 text-bg'
                        : st === 'absent'
                        ? 'bg-surface-alt border-border text-ink-muted'
                        : 'bg-surface border-border text-ink';
                    const cbSymbol =
                      st === 'correct' ? '✓' : st === 'present' ? '~' : st === 'absent' ? '·' : '';
                    return (
                      <div
                        key={colIdx}
                        className={`relative h-10 rounded-md border flex items-center justify-center font-mono font-bold text-base ${tileClass}`}
                      >
                        {ch}
                        {cbSymbol && (
                          <span
                            aria-hidden="true"
                            className="absolute bottom-0.5 right-1 text-[9px] leading-none opacity-85"
                          >
                            {cbSymbol}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>

          {!wordleDone ? (
            <form onSubmit={handleWordleGuess} className="flex gap-2">
              <input
                type="text"
                maxLength={5}
                value={wordleInput}
                onChange={(e) => setWordleInput(e.target.value.toUpperCase())}
                placeholder="Type 5 letters..."
                className="flex-1 rounded-lg border border-border bg-surface px-3 py-2 text-sm font-mono uppercase tracking-widest text-ink"
              />
              <button
                type="submit"
                className="rounded-lg bg-accent-2 text-bg font-semibold px-3 py-2 text-xs"
              >
                Guess
              </button>
            </form>
          ) : (
            <div className="text-xs font-mono text-center text-ink-muted">
              {wordleSolved
                ? `Cracked "${wordleTarget}"! Lock your action below.`
                : `Out of tries — word was ${wordleTarget}. Lock your action below.`}
            </div>
          )}
          {wordleError && <div className="text-xs text-danger">{wordleError}</div>}
        </div>
      )}

      {/* 3. Code-Crack / Logic Puzzle (with visual decoder & free letter reveals) */}
      {mission.gameKind === 'cipher_puzzle' && mission.cipherPuzzle && (
        <div className="rounded-lg border border-border bg-bg p-3 space-y-2.5">
          <div className="text-xs text-ink leading-relaxed">{mission.cipherPuzzle.clue}</div>
          {cipherReveals > 0 && (
            <div className="rounded border border-accent-2/40 bg-surface px-2.5 py-1.5 text-[11px] font-mono text-accent-2">
              Decoder Reveal: {mission.cipherPuzzle.answer.slice(0, cipherReveals)}
              {'_'.repeat(Math.max(0, mission.cipherPuzzle.answer.length - cipherReveals))}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={cipherInput}
              onChange={(e) => setCipherInput(e.target.value)}
              placeholder="Enter code..."
              className="flex-1 min-w-[140px] rounded-lg border border-border bg-surface px-3 py-2 text-sm font-mono text-ink"
            />
            {cipherReveals < 2 && (
              <button
                type="button"
                onClick={() => setCipherReveals((r) => Math.min(2, r + 1))}
                className="rounded-lg border border-border bg-surface px-2.5 py-2 text-xs font-mono text-accent-2"
              >
                Reveal ({2 - cipherReveals})
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowCipherHint((h) => !h)}
              className="rounded-lg border border-border bg-surface px-3 py-2 text-xs font-mono text-ink-muted"
            >
              {showCipherHint ? 'Hide Hint' : 'Hint'}
            </button>
          </div>
          {showCipherHint && (
            <div className="text-[11px] text-accent-2 font-mono">{mission.cipherPuzzle.hint}</div>
          )}
          {cipherSolved && (
            <div className="text-xs text-success font-semibold">Code verified! Ready to lock.</div>
          )}
        </div>
      )}

      {/* 4. Connections / 4-Word Grouping (with geometric icons + 1 free group hint) */}
      {mission.gameKind === 'connections_puzzle' && mission.connectionsPuzzle && (
        <div className="rounded-lg border border-border bg-bg p-3 space-y-2.5">
          <div className="flex items-center justify-between text-[11px] font-mono text-ink-muted">
            <span>
              Solved: {solvedCategories.length}/{mission.connectionsPuzzle.categories.length}
            </span>
            <div className="flex items-center gap-2">
              {!connHintUsed &&
                solvedCategories.length < mission.connectionsPuzzle.categories.length && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextCat = mission.connectionsPuzzle!.categories.find(
                        (c) => !solvedCategories.includes(c.title)
                      );
                      if (nextCat) {
                        setConnHintUsed(true);
                        setConnMessage(
                          `Group Hint: Look for "${nextCat.title}" (includes ${nextCat.words[0]}).`
                        );
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2 py-0.5 text-[10px] text-accent-2"
                  >
                    <Lightbulb className="w-3 h-3" />
                    Group Hint
                  </button>
                )}
              <span>Mistakes: {connMistakes}</span>
            </div>
          </div>

          {mission.connectionsPuzzle.categories
            .filter((c) => solvedCategories.includes(c.title))
            .map((cat, idx) => {
              const shape = ['●', '▲', '■', '◆'][idx % 4];
              return (
                <div
                  key={cat.title}
                  className="rounded-lg border border-success/60 bg-success/15 p-2 text-center"
                >
                  <div className="text-[11px] font-mono uppercase text-success font-bold">
                    {shape} {cat.title}
                  </div>
                  <div className="text-xs font-semibold text-ink">{cat.words.join(' • ')}</div>
                </div>
              );
            })}

          {solvedCategories.length < mission.connectionsPuzzle.categories.length && (
            <>
              <div className="grid grid-cols-3 gap-1.5">
                {shuffledWords
                  .filter(
                    (w) =>
                      !mission.connectionsPuzzle!.categories
                        .filter((c) => solvedCategories.includes(c.title))
                        .some((c) => c.words.includes(w))
                  )
                  .map((word) => {
                    const active = selectedWords.includes(word);
                    return (
                      <button
                        key={word}
                        type="button"
                        onClick={() => handleToggleWord(word)}
                        className={`rounded-md border px-1.5 py-2 text-[11px] font-mono font-semibold text-center transition ${
                          active
                            ? 'border-accent-2 bg-accent-2 text-bg'
                            : 'border-border bg-surface text-ink'
                        }`}
                      >
                        {word}
                      </button>
                    );
                  })}
              </div>
              <button
                type="button"
                disabled={selectedWords.length !== 4}
                onClick={handleSubmitConnectionsGroup}
                className="w-full rounded-lg bg-surface-alt border border-border py-2 text-xs font-semibold disabled:opacity-40"
              >
                Submit 4 Words ({selectedWords.length}/4)
              </button>
            </>
          )}
          {connMessage && <div className="text-xs font-mono text-accent-2">{connMessage}</div>}
        </div>
      )}

      {/* 5. Hot-Potato Threshold (1–10 Blind Sum with plain-English per-person target helper) */}
      {mission.gameKind === 'threshold_sum' && (
        <div className="rounded-lg border border-border bg-bg p-3 space-y-2.5">
          <div className="text-xs text-ink-muted">
            Target:{' '}
            <span className="font-mono font-bold text-accent-2">
              {targetLow}–{targetHigh} total
            </span>{' '}
            · About{' '}
            <span className="font-mono font-bold text-ink">
              {Math.round((targetLow + targetHigh) / (2 * Math.max(1, squadSize)))} per person
            </span>{' '}
            ({squadSize} {squadSize === 1 ? 'player' : 'players'}).
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => setThresholdPick(num)}
                className={`rounded-lg border py-2 text-sm font-mono font-bold transition ${
                  thresholdPick === num
                    ? 'border-accent-2 bg-surface-alt text-accent-2'
                    : 'border-border bg-surface text-ink-muted'
                }`}
              >
                {num}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 6. Two Truths & a Lie */}
      {mission.gameKind === 'two_truths_lie' && twoTruthsDisplay && (
        <div className="rounded-lg border border-accent-2/40 bg-bg p-2.5 text-xs">
          <span className="font-mono uppercase text-accent-2">Subject: </span>
          <span className="font-semibold text-ink">{twoTruthsDisplay.playerName}</span>
          {'subjectUid' in twoTruthsDisplay && twoTruthsDisplay.subjectUid === myUid ? (
            <p className="mt-1 text-ink-muted">
              These are your own facts from Day 0. Pick the one you made up and lock it in, then
              keep a straight face while your team guesses.
            </p>
          ) : (
            <p className="mt-1 text-ink-muted">
              {squad.twoTruthsClue ? `${twoTruthsDisplay.playerName} wrote these on Day 0: two` : 'Two'} are true and one is made up.
              Talk it over with your team, then pick the one you think is the lie.
            </p>
          )}
        </div>
      )}

      {/* 7. Emoji Cryptogram (with 1 free clue reveal) */}
      {mission.gameKind === 'emoji_cryptogram' && mission.emojiClue && (
        <div className="rounded-lg border border-border bg-bg p-3 text-center space-y-2">
          <div className="text-[11px] font-mono uppercase text-accent-2">
            {mission.emojiClue.prompt}
          </div>
          <div className="text-3xl tracking-widest py-1">{mission.emojiClue.emojis}</div>
          {!showEmojiHint ? (
            <button
              type="button"
              onClick={() => setShowEmojiHint(true)}
              className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2.5 py-1 text-[11px] font-mono text-accent-2"
            >
              <Lightbulb className="w-3 h-3" />
              Free Clue Hint
            </button>
          ) : (
            <div className="text-[11px] font-mono text-accent-2">
              Hint: Starts with &ldquo;{mission.emojiClue.answer.slice(0, 1)}&rdquo; (
              {mission.emojiClue.answer.split(' ').length} words)
            </div>
          )}
        </div>
      )}

      {/* 8. Estimation Blitz */}
      {mission.gameKind === 'estimation_blitz' && mission.estimationQuestion && (
        <div className="rounded-lg border border-border bg-bg p-3 space-y-2.5">
          <div className="text-xs text-ink leading-relaxed">
            {mission.estimationQuestion.question}
          </div>
          <div className="flex items-center justify-between font-mono text-sm">
            <span className="text-ink-muted">Your Estimate:</span>
            <span className="font-bold text-accent-2">
              {estValue} {mission.estimationQuestion.unit}
            </span>
          </div>
          <input
            type="range"
            min={estMin}
            max={estMax}
            value={estValue}
            onChange={(e) => setEstValue(Number(e.target.value))}
            className="w-full accent-[var(--color-accent-2)]"
          />
          <div className="flex items-center justify-between text-[11px] font-mono text-ink-muted">
            <span>
              {estMin} {mission.estimationQuestion.unit}
            </span>
            <button
              type="button"
              onClick={() => setShowEstHint((h) => !h)}
              className="text-accent-2 underline"
            >
              {showEstHint ? 'Hide Hint' : 'Show Hint'}
            </button>
            <span>
              {estMax} {mission.estimationQuestion.unit}
            </span>
          </div>
          {showEstHint && (
            <div className="text-[11px] font-mono text-accent-2">
              {mission.estimationQuestion.hint}
            </div>
          )}
        </div>
      )}

      {/* 9. Group Sync Prompt */}
      {mission.gameKind === 'consensus_vote' && mission.consensusPrompt && (
        <div className="rounded-lg border border-accent-2/40 bg-bg p-3 text-xs text-ink">
          <span className="font-mono uppercase text-accent-2 block mb-0.5">Prompt:</span>
          <span className="font-semibold text-sm">{mission.consensusPrompt}</span>
        </div>
      )}

      {/* Multiple-Choice Options (Quizzes, Secret Dilemmas, Group Sync, Two Truths, Emoji, Tactical) */}
      {(mission.gameKind === 'player_quiz' ||
        mission.gameKind === 'secret_dilemma' ||
        mission.gameKind === 'consensus_vote' ||
        mission.gameKind === 'two_truths_lie' ||
        mission.gameKind === 'emoji_cryptogram' ||
        mission.gameKind === 'tactical_choice') && (
        <div className="space-y-2 pt-1">
          <div className="text-xs font-mono uppercase text-ink-muted">
            {mission.gameKind === 'player_quiz' && squad.triviaClue
              ? 'Who wrote this answer?'
              : mission.promptLabel}
          </div>
          {dynamicOptions.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setChoice(opt)}
              className={`w-full text-left rounded-lg border px-3 py-2.5 text-sm transition ${
                choice === opt
                  ? 'border-accent-2 bg-surface-alt font-semibold'
                  : 'border-border bg-bg text-ink-muted'
              }`}
            >
              {opt}
            </button>
          ))}
        </div>
      )}

      {canSabotage && (
        // Styled like any other mission option, so a glance at the screen gives nothing away
        <div className="rounded-lg border border-border bg-bg p-3 space-y-2">
          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-xs font-mono uppercase text-ink-muted font-semibold">
              Tamper (+{config.scaling.sabotageDelta}% {copy.dangerMeterName})
            </span>
            <input
              type="checkbox"
              checked={sabotage}
              onChange={(e) => setSabotage(e.target.checked)}
              className="w-4 h-4 accent-[var(--color-accent-2)]"
            />
          </label>
          <p className="text-[11px] text-ink-muted">
            Batched at phase close — no timing tells.
          </p>
        </div>
      )}

      {config.temptation === true && !coverIdActive && (
        // Shown to everyone, either side, so it gives nothing away
        <div className="rounded-lg border border-border bg-bg p-3 space-y-2">
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <span className="text-xs font-mono uppercase text-ink-muted font-semibold">
              Optional: grab extra {copy.currencyName} (+{GREED_GOLD_SHOWN} for you)
            </span>
            <input
              type="checkbox"
              checked={grab}
              onChange={(e) => setGrab(e.target.checked)}
              className="w-4 h-4 shrink-0 accent-[var(--color-accent-2)]"
            />
          </label>
          <p className="text-[11px] text-ink-muted">
            Your team comes back dirty, just like a sabotage: nobody on it gets paid today and the{' '}
            {copy.dangerMeterName} rises a little. Nobody is told who did it.
          </p>
        </div>
      )}

      <PressHoldButton
        label={editing ? 'Save my new answer' : `Lock ${copy.middayPhase} Action`}
        variant="accent"
        onConfirm={() =>
          gameService
            .submitMission(pub.gameId, pub.day, myUid, submissionChoice, sabotage, config.temptation === true && grab)
            .then(() => setEditing(false))
        }
        className="w-full"
      />
      {editing ? (
        <button
          type="button"
          onClick={() => setEditing(false)}
          className="w-full text-xs text-ink-muted underline"
        >
          Keep my earlier answer
        </button>
      ) : (
        <p className="text-[11px] text-ink-muted text-center">You can change your answer until {closesAt}.</p>
      )}
    </div>
  );
};
