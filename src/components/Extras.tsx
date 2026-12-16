import React, { useState } from 'react';
import { Ghost, TrendingUp } from 'lucide-react';
import { gameService } from '../services/gameService';
import { extraOptionOn, resultsAtDawnOn } from '../services/options';
import type { GameBundle, SquadAssignment, SquadResult } from '../types/game';
import type { ThemeCopy } from '../config/themes';
import { PressHoldButton } from './PressHoldButton';
import { describeActiveGameSettings } from '../services/activeSettingsSummary';
import { missionQuestionText } from '../services/missionQuestion';
import { CollapsibleCard } from './CollapsibleCard';

const HAUNT_MAX = 60;

/** Players who are out: one anonymous message per game, printed in the next morning news. */
export const HauntCard: React.FC<{ bundle: GameBundle }> = ({ bundle }) => {
  const { config, public: pub, secret, myUid } = bundle;
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const me = pub.players[myUid];
  if (
    !extraOptionOn(config, pub.phase, 'ghostHaunting') ||
    me?.status !== 'ELIMINATED' ||
    pub.phase === 'DEBRIEF' ||
    pub.gameId.startsWith('demo_')
  )
    return null;
  const used = sent || Boolean(secret?.hauntUsed);
  return (
    <div className="rounded-xl border border-accent-2/50 bg-surface p-4 space-y-2 text-xs">
      <div className="flex items-center gap-1.5 font-mono uppercase text-accent-2 font-bold">
        <Ghost className="w-4 h-4" />
        Haunt the living
      </div>
      {used ? (
        <p className="text-ink-muted">
          Your haunting is used. It appears, unsigned, in the next morning news.
        </p>
      ) : (
        <>
          <p className="text-ink-muted">
            Once per game, send one anonymous message to everyone still playing. It shows up in the
            next morning news with no name on it. Tell the truth, or don&apos;t.
          </p>
          <textarea
            rows={2}
            maxLength={HAUNT_MAX}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Watch who goes quiet when missions come up..."
            className="w-full rounded-lg border border-border bg-bg p-2.5 text-xs text-ink"
          />
          <div className="text-right text-[11px] text-ink-muted">
            {text.length}/{HAUNT_MAX}
          </div>
          <PressHoldButton
            label="Send my haunting"
            disabled={!text.trim()}
            onConfirm={() =>
              gameService
                .ghostHaunt(pub.gameId, text)
                .then(() => {
                  setSent(true);
                  setError(null);
                })
                .catch((e) => setError(e instanceof Error ? e.message : 'Could not send that'))
            }
            className="w-full"
          />
        </>
      )}
      {error && <p className="text-danger">{error}</p>}
    </div>
  );
};

/** Today's catch-up help (the Tide) and High Tide, shown to everyone during the day they apply. */
export const ComebackBanner: React.FC<{ bundle: GameBundle; copy: ThemeCopy }> = ({ bundle, copy }) => {
  const pub = bundle.public;
  const rec = pub.history?.days?.[String(pub.day)];
  const cb = rec?.comeback;
  const highTide = Boolean(rec?.highTide);
  if ((!cb && !highTide) || !['MORNING', 'MIDDAY'].includes(pub.phase)) return null;
  const times = (f: number) => (f >= 3 ? 'three times' : 'twice');
  return (
    <div className="rounded-xl border border-accent-2/60 bg-surface-alt px-3.5 py-2.5 text-xs space-y-1">
      {highTide && (
        <p>
          <TrendingUp className="inline w-3.5 h-3.5 mr-1 text-accent-2 -mt-0.5" />
          <strong>High Tide:</strong> the last day before the final vote. Missions count double today:
          sabotage pushes {copy.dangerMeterName} twice as far, and clean missions cool it twice as much.
        </p>
      )}
      {cb?.tide && cb.secondWind && (
        <p>
          <TrendingUp className="inline w-3.5 h-3.5 mr-1 text-accent-2 -mt-0.5" />
          <strong>{cb.level === 2 ? 'A strong tide turns' : 'The tide turns'} for the {copy.loyalFaction}:</strong>{' '}
          {cb.calmNight
            ? `one more loss would leave them level with the ${copy.hiddenFaction}, so tonight is a calm night: nobody can be struck or recruited.`
            : ''}
          {cb.calmNight && cb.secondWindFactor ? ' Also, ' : ''}
          {cb.secondWindFactor
            ? `${cb.calmNight ? copy.dangerMeterName.toLowerCase() : copy.dangerMeterName} is high, so clean missions today cool it ${times(Number(cb.secondWindFactor))} as much.`
            : ''}
        </p>
      )}
      {cb?.tide && cb.lastStand && (
        <p>
          <TrendingUp className="inline w-3.5 h-3.5 mr-1 text-danger -mt-0.5" />
          <strong>{cb.level === 2 ? 'A strong tide turns' : 'The tide turns'} for the {copy.hiddenFaction}:</strong>{' '}
          {cb.reason === 'cold'
            ? `${copy.dangerMeterName} has gone cold`
            : `half the ${copy.hiddenFaction} have been caught`}
          , so fog rolls in: today&apos;s mission results stay hidden until dawn, and any sabotage counts{' '}
          {Number(cb.sabotageFactor || 1.25) >= 1.5 ? 'one and a half times' : 'a quarter more'}.
        </p>
      )}
      {cb && !cb.tide && cb.secondWind && (
        <p>
          <TrendingUp className="inline w-3.5 h-3.5 mr-1 text-accent-2 -mt-0.5" />
          <strong>Second Wind:</strong> {copy.dangerMeterName} is high, so clean missions today cool it
          {Number(cb.secondWindFactor || 2) >= 3 ? ' three times' : ' twice'} as much.
        </p>
      )}
      {cb && !cb.tide && cb.lastStand && (
        <p>
          <TrendingUp className="inline w-3.5 h-3.5 mr-1 text-danger -mt-0.5" />
          <strong>Last Stand:</strong>{' '}
          {cb.reason === 'cold'
            ? `${copy.dangerMeterName} has gone cold`
            : `half the ${copy.hiddenFaction} have been caught`}
          , so any sabotage today counts one and a half times.
        </p>
      )}
    </div>
  );
};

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
            ? 'Read overnight news, then complete the mission (or watch from the Watchtower if you’re an Observer).'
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
            ? `Read overnight news (${t('morning', '07:30')}), then from ${t('midday', '08:00')} complete the mission or watch from the Watchtower.`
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
    (r) => r.answerReveal || (r.choices?.length ?? 0) > 0 || (r.watch?.length ?? 0) > 0 || (r.observerAnswers?.length ?? 0) > 0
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
            <span className="text-ink">Observers played along: </span>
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
            <span className="text-ink">Watchtower calls: </span>
            {r.watch!.map((w, i) => (
              <span key={i}>
                {i > 0 ? '; ' : ''}
                <strong className="text-ink">{w.name}</strong> said {w.call === 'CLEAN' ? 'clean' : 'sabotaged'}{' '}
                {w.right ? '✓' : '✗'}
              </span>
            ))}
          </span>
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
}> = ({ board, compact }) => {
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
        An anonymous count of everyone&apos;s private night picks, Traitors included. Nobody can see who picked whom.
        Worth asking: why them?
      </p>
    </div>
  );
};
