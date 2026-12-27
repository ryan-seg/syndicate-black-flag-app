import React from 'react';
import { resultsAtDawnOn } from '../services/options';
import type { GameBundle, SquadAssignment, SquadResult } from '../types/game';
import type { ThemeCopy } from '../config/themes';
import { describeActiveGameSettings } from '../services/activeSettingsSummary';
import { missionQuestionText } from '../services/missionQuestion';
import { CollapsibleCard } from './CollapsibleCard';
import { FakeArtistGallery } from './FakeArtistPad';
import { WiretapPlayer } from './WiretapPlayer';

/** Day 0: how the day runs plus a clear explanation of every active setting in this game. */
export const HowToPlayCard: React.FC<{ bundle: GameBundle; copy: ThemeCopy }> = ({ bundle, copy }) => {
  const { config, public: pub } = bundle;
  const sch = (config.schedule || {}) as unknown as Record<string, unknown>;
  const t = (k: string, fb: string) => (typeof sch[k] === 'string' && sch[k] ? String(sch[k]) : fb);
  const players = Object.keys(pub.players || {}).length;
  const fastDay = config.threePhaseDay === true;
  const dawn = resultsAtDawnOn(config, players);
  const summary = describeActiveGameSettings(config, pub, copy);
  const steps = fastDay
    ? [
        {
          name: `1. ${copy.middayPhase}`,
          when: `${t('morning', '07:30')}–${t('evening', '13:30')}`,
          what: config.missionSquad
            ? 'Read overnight news, then complete the mission (or, if you’re not on it, watch and predict how it goes).'
            : 'Read overnight news and complete your squad’s quick mission in the app.',
        },
        {
          name: `2. ${copy.eveningPhase}`,
          when: `${t('evening', '13:30')}–${t('night', '19:30')}`,
          what: dawn
            ? 'Argue it out in the group chat, then vote for who should go (team results reveal at dawn).'
            : 'See the mission results, argue it out in the group chat, then vote for who should go.',
        },
        {
          name: `3. ${copy.nightPhase}`,
          when: `${t('night', '19:30')}–${t('morning', '07:30')}`,
          what: 'Watch the instant vote reveal, then check in privately. Takes a few seconds.',
        },
      ]
    : [
        {
          name: `1. ${copy.morningPhase} & ${copy.middayPhase}`,
          when: `${t('morning', '07:30')}–${t('evening', '13:30')}`,
          what: config.missionSquad
            ? `Read overnight news (${t('morning', '07:30')}), then from ${t('midday', '08:00')} complete the mission, or watch and predict how it goes.`
            : `Read overnight news (${t('morning', '07:30')}), then from ${t('midday', '08:00')} do your squad’s quick mission.`,
        },
        {
          name: `2. ${copy.eveningPhase}`,
          when: `${t('evening', '13:30')}–${t('night', '19:30')}`,
          what: dawn
            ? 'Argue it out in the group chat, then vote for who should go (team results reveal at dawn).'
            : 'Argue it out in the group chat, then vote for who should go.',
        },
        {
          name: `3. ${copy.nightPhase}`,
          when: `${t('night', '19:30')}–${t('morning', '07:30')}`,
          what: 'Everyone checks in, whichever side they are on. Takes a few seconds.',
        },
      ];
  return (
    <CollapsibleCard
      storageKey={`${pub.gameId}_howto`}
      className="rounded-xl border border-accent-2/60 bg-surface p-3.5 space-y-2 text-xs"
      title={
        <span className="flex items-center justify-between gap-2">
          <span className="font-display text-sm font-bold">How this game works</span>
          <span className="rounded-full border border-accent-2/50 bg-bg px-2 py-0.5 text-[10px] font-mono text-accent-2">
            {summary.modeLabel}
          </span>
        </span>
      }
    >
      <p className="text-ink-muted mt-2">
        Every day you do three things here. Everything below is tailored to the exact settings chosen for this game.
      </p>
      <ul className="space-y-1.5">
        {steps.map((s) => (
          <li key={s.name} className="rounded-lg border border-border bg-bg px-2.5 py-1.5">
            <div className="flex justify-between gap-2">
              <strong>{s.name}</strong>
              <span className="font-mono text-ink-muted">{s.when}</span>
            </div>
            <div className="text-ink-muted">{s.what}</div>
          </li>
        ))}
      </ul>

      <div className="rounded-lg border border-border bg-bg px-2.5 py-2 space-y-1">
        <strong className="text-ink">Pacing &amp; Night Rules</strong>
        <ul className="text-ink-muted list-disc pl-4 space-y-0.5">
          {summary.rhythm.map((item) => (
            <li key={item.key}>
              <span className="text-ink font-medium">{item.label}:</span> {item.detail}
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-lg border border-border bg-bg px-2.5 py-2 space-y-1">
        <strong className="text-ink">Active Settings &amp; Rules</strong>
        {summary.activeRules.length === 0 ? (
          <div className="text-ink-muted">Core game only — no extra modules switched on.</div>
        ) : (
          <ul className="text-ink-muted list-disc pl-4 space-y-0.5">
            {summary.activeRules.map((rule) => (
              <li key={rule.key}>
                <span className="text-ink font-medium">{rule.label}:</span> {rule.detail}
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="text-ink-muted">
        The Today screen always tells you what to do next. Open the Field Manual (top-right book icon)
        anytime to re-read these rules.
      </p>
    </CollapsibleCard>
  );
};

/** The right answers to the day's missions (quizzes, codes, estimates, Group Sync), once missions close. */
export const AnswerReveals: React.FC<{
  results: SquadResult[];
  squads?: SquadAssignment[];
  compact?: boolean;
}> = ({ results, squads, compact }) => {
  const reveals = results.filter(
    (r) =>
      r.answerReveal ||
      (r.choices?.length ?? 0) > 0 ||
      (r.watch?.length ?? 0) > 0 ||
      (r.observerAnswers?.length ?? 0) > 0 ||
      Boolean(r.revealPhoto || r.revealAudio || (r.sketches?.length ?? 0) > 0)
  );
  if (reveals.length === 0) return null;
  const squadById = new Map((squads ?? []).map((s) => [s.squadId, s]));
  const line = (r: SquadResult) => {
    const question = missionQuestionText(r, squadById.get(r.squadId));
    return (
      <>
        {question && (
          <span className="block text-ink font-medium mb-0.5">
            Mission: {question}
          </span>
        )}
        {r.answerReveal && answerLine(r)}
        {(r.choices?.length ?? 0) > 0 && (
          <span className="block">
            {!r.answerReveal && <span className="text-ink">{r.name}: </span>}
            {r.choices!.map((c, i) => (
              <span key={i}>
                {i > 0 ? '; ' : ''}
                <strong className="text-ink">{c.name}</strong> {c.answer}
              </span>
            ))}
          </span>
        )}
        {(r.observerAnswers?.length ?? 0) > 0 && (
          <span className="block">
            <span className="text-ink">Watchers played along (Observers): </span>
            {r.observerAnswers!.map((c, i) => (
              <span key={i}>
                {i > 0 ? '; ' : ''}
                <strong className="text-ink">{c.name}</strong> {c.answer}
              </span>
            ))}
          </span>
        )}
        {(r.watch?.length ?? 0) > 0 && (
          <span className="block">
            <span className="text-ink">Predictions (Watchtower): </span>
            {r.watch!.map((w, i) => (
              <span key={i}>
                {i > 0 ? '; ' : ''}
                <strong className="text-ink">{w.name}</strong> said {w.call === 'CLEAN' ? 'clean' : 'sabotaged'}{' '}
                {w.right ? '✓' : '✗'}
              </span>
            ))}
          </span>
        )}
        {r.revealPhoto && (
          <figure className="mt-2 space-y-1 border-t border-border/60 pt-2">
            <div className="text-[10px] font-mono uppercase tracking-wider text-accent-2 font-semibold">
              Full Photo Reveal
            </div>
            <img
              src={r.revealPhoto.imageDataUrl}
              alt={r.revealPhoto.caption}
              className="w-40 h-40 rounded-lg object-cover border border-border"
            />
            <figcaption className="text-[11px] text-ink-muted">{r.revealPhoto.caption}</figcaption>
          </figure>
        )}
        {r.revealAudio && (
          <div className="mt-2 space-y-1 border-t border-border/60 pt-2">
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
          <div className="mt-2 border-t border-border/60 pt-2">
            <FakeArtistGallery sketches={r.sketches} />
          </div>
        )}
      </>
    );
  };
  const answerLine = (r: SquadResult) => {
    const a = r.answerReveal!;
    const score = 'correct' in a && a.total > 0 ? ` ${a.correct} of ${a.total} got it right.` : '';
    const name = <span className="text-ink">{r.name}:</span>;
    switch (a.kind) {
      case 'quiz':
        return (
          <>
            {name} &ldquo;{a.answer}&rdquo; was written by <strong className="text-ink">{a.writer}</strong>.{score}
          </>
        );
      case 'two_truths':
        return (
          <>
            {name} {a.playerName}&apos;s lie was &ldquo;{a.lie}&rdquo;.{score}
          </>
        );
      case 'estimate':
        return (
          <>
            {name} the answer was{' '}
            <strong className="text-ink">
              {a.answer} {a.unit}
            </strong>
            {a.closest !== null ? ` (closest guess: ${a.closest} ${a.unit})` : ''}.{score}
          </>
        );
      case 'code':
        return (
          <>
            {name} the answer was <strong className="text-ink">&ldquo;{a.answer}&rdquo;</strong>.{score}
          </>
        );
      case 'sync':
        return a.pick ? (
          <>
            {name} in sync on <strong className="text-ink">{a.pick}</strong> ({a.matched} of {a.total}).
          </>
        ) : (
          <>{name} no majority pick, so nobody was in sync.</>
        );
    }
  };
  if (compact) {
    return (
      <>
        {reveals.map((r) => (
          <div key={r.squadId} className="text-xs text-ink-muted">
            {line(r)}
          </div>
        ))}
      </>
    );
  }
  return (
    <div className="rounded-xl border border-accent-2/60 bg-surface p-3.5 space-y-1 text-xs">
      <div className="font-mono text-[11px] uppercase tracking-wider text-accent-2 font-bold">Mission answers</div>
      {results.some((r) => r.choices?.length) && (
        <p className="text-[11px] text-ink-muted">Who picked what. Sabotage is never shown here.</p>
      )}
      {reveals.map((r) => (
        <div key={r.squadId} className="text-ink-muted">
          {line(r)}
        </div>
      ))}
    </div>
  );
};

/** The morning suspicion board: an anonymous count of last night's private suspect picks. */
export const SuspicionBoard: React.FC<{
  board?: Array<{ uid: string; name: string; count: number }> | null;
  compact?: boolean;
  hiddenFaction?: string;
}> = ({ board, compact, hiddenFaction }) => {
  if (!board || board.length === 0) return null;
  const names = board.map((b) => `${b.name} (${b.count})`).join(', ');
  if (compact) return <span>{names}</span>;
  return (
    <div className="rounded-xl border border-border bg-surface p-3.5 space-y-1 text-xs">
      <div className="font-mono text-[11px] uppercase tracking-wider text-accent-2 font-bold">
        Most suspected overnight
      </div>
      <p className="text-ink">{names}</p>
      <p className="text-[11px] text-ink-muted">
        An anonymous count of everyone&apos;s private night picks{hiddenFaction ? `, ${hiddenFaction} included` : ''}. Nobody can see who picked whom.
        Worth asking: why them?
      </p>
    </div>
  );
};
