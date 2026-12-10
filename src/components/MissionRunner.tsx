import React, { useMemo, useState } from 'react';
import {
  Flame,
  Grid2x2,
  HelpCircle,
  KeyRound,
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
import { PressHoldButton } from './PressHoldButton';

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
};

export const MissionRunner: React.FC<MissionRunnerProps> = ({
  bundle,
  squad,
  coverIdActive,
}) => {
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

  const [choice, setChoice] = useState<string>(dynamicOptions[0] ?? 'Execute');
  const [sabotage, setSabotage] = useState(false);

  // Wordle state
  const [wordleGuesses, setWordleGuesses] = useState<string[]>([]);
  const [wordleInput, setWordleInput] = useState('');
  const [wordleError, setWordleError] = useState<string | null>(null);
  const wordleSolved = wordleGuesses.includes(wordleTarget);
  const wordleDone = wordleSolved || wordleGuesses.length >= 5;

  // Cipher state
  const [cipherInput, setCipherInput] = useState('');
  const [showCipherHint, setShowCipherHint] = useState(false);
  const cipherSolved =
    Boolean(mission.cipherPuzzle) &&
    cipherInput.trim().toUpperCase() === mission.cipherPuzzle!.answer.toUpperCase();

  // Connections state
  const shuffledWords = useMemo(() => {
    if (!mission.connectionsPuzzle) return [];
    const all = mission.connectionsPuzzle.categories.flatMap((c) => c.words);
    return [...all].sort((a, b) => a.localeCompare(b));
  }, [mission.connectionsPuzzle]);

  const [selectedWords, setSelectedWords] = useState<string[]>([]);
  const [solvedCategories, setSolvedCategories] = useState<string[]>([]);
  const [connMistakes, setConnMistakes] = useState(0);
  const [connMessage, setConnMessage] = useState<string | null>(null);

  // Hot Potato Threshold state
  const [thresholdPick, setThresholdPick] = useState<number>(5);

  // Estimation state
  const estMin = mission.estimationQuestion?.min ?? 0;
  const estMax = mission.estimationQuestion?.max ?? 100;
  const [estValue, setEstValue] = useState<number>(Math.round((estMin + estMax) / 2));
  const [showEstHint, setShowEstHint] = useState(false);

  if (mySubmissions.missionSubmitted) {
    return (
      <div className="rounded-xl border border-success/50 bg-surface p-4 text-sm text-success">
        Mission action locked for {squad.name}. Results batch-compute when {copy.middayPhase} closes.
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
        <span className="text-xs font-mono text-ink-muted">
          +{mission.cleanRewardCash} {currency}
        </span>
      </div>

      <h3 className="font-display text-lg font-bold">{mission.title}</h3>
      <p className="text-sm text-ink-muted">{mission.brief}</p>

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
            {wordleSolved && <span className="text-success font-bold">Unlocked!</span>}
          </div>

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
                    return (
                      <div
                        key={colIdx}
                        className={`h-10 rounded-md border flex items-center justify-center font-mono font-bold text-base ${tileClass}`}
                      >
                        {ch}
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

      {/* 3. Code-Crack / Logic Puzzle */}
      {mission.gameKind === 'cipher_puzzle' && mission.cipherPuzzle && (
        <div className="rounded-lg border border-border bg-bg p-3 space-y-2.5">
          <div className="text-xs text-ink leading-relaxed">{mission.cipherPuzzle.clue}</div>
          <div className="flex gap-2">
            <input
              type="text"
              value={cipherInput}
              onChange={(e) => setCipherInput(e.target.value)}
              placeholder="Enter code..."
              className="flex-1 rounded-lg border border-border bg-surface px-3 py-2 text-sm font-mono text-ink"
            />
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

      {/* 4. Connections / 4-Word Grouping */}
      {mission.gameKind === 'connections_puzzle' && mission.connectionsPuzzle && (
        <div className="rounded-lg border border-border bg-bg p-3 space-y-2.5">
          <div className="flex items-center justify-between text-[11px] font-mono text-ink-muted">
            <span>
              Solved: {solvedCategories.length}/{mission.connectionsPuzzle.categories.length}
            </span>
            <span>Mistakes: {connMistakes}</span>
          </div>

          {mission.connectionsPuzzle.categories
            .filter((c) => solvedCategories.includes(c.title))
            .map((cat) => (
              <div
                key={cat.title}
                className="rounded-lg border border-success/60 bg-success/15 p-2 text-center"
              >
                <div className="text-[11px] font-mono uppercase text-success font-bold">
                  {cat.title}
                </div>
                <div className="text-xs font-semibold text-ink">{cat.words.join(' • ')}</div>
              </div>
            ))}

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

      {/* 5. Hot-Potato Threshold (1–10 Blind Sum) */}
      {mission.gameKind === 'threshold_sum' && (
        <div className="rounded-lg border border-border bg-bg p-3 space-y-2.5">
          <div className="text-xs text-ink-muted">
            Squad target sum:{' '}
            <span className="font-mono font-bold text-accent-2">
              {targetLow}–{targetHigh}
            </span>{' '}
            across {squadSize} {squadSize === 1 ? 'player' : 'players'}.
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
        </div>
      )}

      {/* 7. Emoji Cryptogram */}
      {mission.gameKind === 'emoji_cryptogram' && mission.emojiClue && (
        <div className="rounded-lg border border-border bg-bg p-3 text-center space-y-1.5">
          <div className="text-[11px] font-mono uppercase text-accent-2">
            {mission.emojiClue.prompt}
          </div>
          <div className="text-3xl tracking-widest py-1">{mission.emojiClue.emojis}</div>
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
        <div className="rounded-lg border border-danger/60 bg-danger/10 p-3 space-y-2">
          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-xs font-mono uppercase text-danger font-bold">
              Covert Sabotage (+{config.scaling.sabotageDelta}% {copy.dangerMeterName})
            </span>
            <input
              type="checkbox"
              checked={sabotage}
              onChange={(e) => setSabotage(e.target.checked)}
              className="w-4 h-4 accent-[var(--color-danger)]"
            />
          </label>
          <p className="text-[11px] text-ink-muted">
            Batched at phase close — no timing tells.
          </p>
        </div>
      )}

      <PressHoldButton
        label={sabotage ? 'Lock Sabotage Action' : `Lock ${copy.middayPhase} Action`}
        variant={sabotage ? 'danger' : 'accent'}
        onConfirm={() =>
          gameService.submitMission(pub.gameId, pub.day, myUid, submissionChoice, sabotage)
        }
        className="w-full"
      />
    </div>
  );
};
