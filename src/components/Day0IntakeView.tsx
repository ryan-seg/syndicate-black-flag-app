import React, { useEffect, useState } from 'react';
import { HowToPlayCard } from './Extras';
import { GamePlanCard } from './GamePlanCard';
import { Camera, CheckCircle2, ChevronLeft, ChevronRight, Clock, Pencil, RefreshCw } from 'lucide-react';
import { pickFreshDay0Prompts, THEMES } from '../config/themes';
import { useCountdown } from '../hooks/useCountdown';
import { gameService } from '../services/gameService';
import { GameBundle, RolePreference } from '../types/game';
import { InfoTip } from './InfoTip';
import { SelfieCropModal } from './SelfieCropModal';

interface Day0IntakeViewProps {
  bundle: GameBundle;
}

export const Day0IntakeView: React.FC<Day0IntakeViewProps> = ({ bundle }) => {
  const { config, public: pub, myUid, isOrganiser } = bundle;
  const themeDef = THEMES[config.theme];
  const copy = themeDef.copy[config.tone];
  const me = pub.players[myUid];

  const [slide, setSlide] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [truth1, setTruth1] = useState('');
  const [truth2, setTruth2] = useState('');
  const [lie1, setLie1] = useState('');
  const [rolePreference, setRolePreference] = useState<RolePreference>('either');
  const [avatarPreview, setAvatarPreview] = useState<string>(me?.avatarUrl ?? '');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);

  const countdown = useCountdown(pub.phaseEndsAt, pub.paused);
  const closesAtLabel =
    pub.phaseEndsAt - Date.now() > 12 * 3600_000
      ? new Date(pub.phaseEndsAt).toLocaleString([], {
          weekday: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : new Date(pub.phaseEndsAt).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });
  const isClosed = Date.now() >= pub.phaseEndsAt;

  const playersList = Object.values(pub.players);
  const submittedCount = playersList.filter((p) => p.day0Completed).length;

  const customList = (config.customPrompts ?? []).map((s) => s.trim()).filter(Boolean).slice(0, 3);
  const basePrompts =
    config.day0Prompts && config.day0Prompts.length > 0
      ? config.day0Prompts
      : themeDef.day0Prompts.slice(0, 4);
  const rotatingCount = Math.max(1, 4 - customList.length);
  const prompts = [...basePrompts.slice(0, rotatingCount), ...customList].slice(0, 4);

  // Pre-load previously submitted Day 0 answers so players can edit them until Day 0 closes
  useEffect(() => {
    let cancelled = false;
    gameService
      .getMyDay0Submission(pub.gameId, myUid)
      .then((existing) => {
        if (cancelled || !existing) return;
        if (existing.answers) setAnswers(existing.answers);
        if (existing.rolePreference) setRolePreference(existing.rolePreference);
        if (existing.avatarUrl) setAvatarPreview(existing.avatarUrl);
        if (existing.twoTruths) {
          setTruth1(existing.twoTruths.truths?.[0] ?? '');
          setTruth2(existing.twoTruths.truths?.[1] ?? '');
          setLie1(existing.twoTruths.lie ?? '');
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [pub.gameId, myUid]);

  const answeredCount = prompts.filter((_, idx) => Boolean((answers[String(idx)] || '').trim())).length;
  const allPromptsAnswered = answeredCount === prompts.length;

  const fastDay = config.threePhaseDay === true;
  const usesGold = Boolean(config.signatureMechanicEnabled) && config.theme !== 'pirates';
  const hasMissionSquad = Boolean(config.missionSquad) && playersList.length >= 4 && playersList.length <= 7;

  const slides = [
    {
      title: `1. Welcome to ${copy.brandTitle}`,
      body: `Discussion and accusations happen in your WhatsApp group. This app handles your secret role, daily missions (${copy.middayPhase}), blind voting (${copy.eveningPhase}), and night check-ins (${copy.nightPhase}).${
        fastDay ? ' This game uses 3-Phase Fast Days (no passive Morning or Reveal waiting rooms).' : ''
      }`,
    },
    {
      title: `2. Missions & ${copy.dangerMeterName}`,
      body: `Clean missions lower ${copy.dangerMeterName}; sabotaged missions spike it. If it hits 100%, it stays full and that evening's vote is a last chance: catch the last of the ${copy.hiddenFaction}, or they win.${
        hasMissionSquad
          ? ' Each day a squad of 3 plays while any others watch as Observers (cleared if a mission is sabotaged).'
          : ''
      }${
        config.missionStakes && !usesGold
          ? ' Your answers decide pass or fail, and clean wins draw 1 secret Night Shield per night.'
          : usesGold
            ? ` Clean wins also earn ${copy.currencyName} to spend in ${copy.signatureMechanicName}.`
            : ''
      }`,
    },
    {
      title: `3. Cover ID & Omertà`,
      body: `${copy.hiddenFaction} can tap the ${copy.coverIdLabel} at the top-left of the header to silently switch their screen to a Loyal view. Turn it off again before locking your night choice, or your check-in counts as a Loyal one. ${copy.omertaReminder}`,
    },
  ];

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCropFile(file);
    e.target.value = '';
  };

  const handleSubmit = async () => {
    setValidationError(null);
    setSavedNotice(null);
    if (!allPromptsAnswered) {
      setValidationError(
        `Please answer all ${prompts.length} Day 0 questions (${answeredCount}/${prompts.length} completed).`
      );
      return;
    }
    setSaving(true);
    try {
      const twoTruths =
        truth1.trim() && truth2.trim() && lie1.trim()
          ? { truths: [truth1.trim(), truth2.trim()] as [string, string], lie: lie1.trim() }
          : undefined;
      await gameService.submitDay0(
        pub.gameId,
        myUid,
        avatarPreview,
        answers,
        rolePreference,
        twoTruths
      );
      setSavedNotice(
        me?.day0Completed
          ? 'Answers updated! You can keep editing until Day 0 closes.'
          : 'Dossier submitted! You can still edit your answers anytime before Day 0 closes.'
      );
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Could not save dossier.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 pb-8">
      <HowToPlayCard bundle={bundle} copy={copy} />
      <GamePlanCard bundle={bundle} copy={copy} />

      {/* Stage Countdown Banner */}
      <div className="rounded-xl border-2 border-accent bg-surface p-3.5 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-mono uppercase tracking-wider text-accent-2 font-bold">
            Day 0 • Pre-Game Dossier
          </span>
          <span className="inline-flex items-center gap-1 text-xs font-mono font-bold text-ink">
            <Clock className="w-3.5 h-3.5 text-accent-2" />
            {pub.paused ? 'PAUSED' : countdown}
          </span>
        </div>
        <div className="flex items-center justify-between text-[11px] text-ink-muted">
          <span>
            Next stage ({fastDay ? copy.middayPhase : copy.morningPhase}) starts at{' '}
            <strong className="text-ink">{closesAtLabel}</strong>
          </span>
          <span className="font-mono">
            {submittedCount}/{playersList.length} ready
          </span>
        </div>
        {pub.roomCode && (
          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border text-[11px] font-mono">
            <span className="text-ink-muted">
              3-Word Game Code: <strong className="text-accent-2">{pub.roomCode}</strong>
            </span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(pub.roomCode!).catch(() => undefined);
                setSavedNotice(`Copied 3-word code: ${pub.roomCode}`);
              }}
              className="rounded border border-border bg-bg px-2 py-0.5 text-[10px] text-ink hover:bg-surface-alt"
            >
              Copy Code
            </button>
          </div>
        )}
      </div>

      {/* Time Commitment Callout */}
      <div className="rounded-xl border border-accent-2/50 bg-surface-alt px-3.5 py-2.5 text-xs text-ink-muted leading-relaxed">
        <strong className="text-ink">Heads up — biggest step of the game (~3–5 mins):</strong>{' '}
        Answering these Day 0 questions is the longest part of Alibi. Once Day 1 begins, daily
        check-ins only take 1–2 minutes.
      </div>

      <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
        <div className="flex items-center justify-between text-xs font-mono text-accent-2 uppercase">
          <span>Onboarding Briefing</span>
          <span>
            Slide {slide + 1} / {slides.length}
          </span>
        </div>
        <h2 className="font-display text-lg font-bold">{slides[slide].title}</h2>
        <p className="text-sm text-ink-muted leading-relaxed">{slides[slide].body}</p>
        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            disabled={slide === 0}
            onClick={() => setSlide((s) => Math.max(0, s - 1))}
            className="flex items-center gap-1 text-xs font-mono px-3 py-1.5 rounded border border-border disabled:opacity-40"
          >
            <ChevronLeft className="w-3.5 h-3.5" /> Prev
          </button>
          <button
            type="button"
            disabled={slide === slides.length - 1}
            onClick={() => setSlide((s) => Math.min(slides.length - 1, s + 1))}
            className="flex items-center gap-1 text-xs font-mono px-3 py-1.5 rounded border border-border disabled:opacity-40"
          >
            Next <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-surface p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold">Dossier Photo, Role Preference & Clues</h3>
          <span
            className={`text-[11px] font-mono ${
              allPromptsAnswered ? 'text-success font-bold' : 'text-accent-2'
            }`}
          >
            {answeredCount}/{prompts.length} answered
          </span>
        </div>

        {me?.day0Completed && (
          <div className="rounded-lg border border-success/50 bg-bg p-2.5 flex items-center gap-2 text-xs text-success">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              Dossier submitted! You can still edit and re-save your answers below until{' '}
              <strong>{closesAtLabel}</strong>.
            </span>
          </div>
        )}

        <div className="flex items-center gap-4">
          {avatarPreview && (
            <img
              src={avatarPreview}
              alt="Stylised avatar"
              className="w-16 h-16 rounded-lg object-cover border border-border"
            />
          )}
          <label className="cursor-pointer inline-flex items-center gap-2 rounded-lg border border-border bg-bg px-3 py-2 text-xs font-mono hover:bg-surface-alt">
            <Camera className="w-4 h-4 text-accent-2" />
            <span>
              Upload Selfie (
              {config.theme === 'mafia'
                ? 'Halftone Mugshot'
                : config.theme === 'pirates'
                ? 'Wanted Poster'
                : 'Castle Portrait'}
              )
            </span>
            <input type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
          </label>
        </div>

        <div className="rounded-lg border border-border bg-bg p-3 space-y-2">
          <div className="text-xs font-mono uppercase text-accent-2 font-bold">
            Do you want to be a {copy.hiddenRank}?
            <InfoTip
              title="Role Preference"
              text={`Privately weights the random role draw when Day 1 begins—picking "Yes" makes you more likely to be chosen as a ${copy.hiddenRank}, while "Prefer ${copy.loyalRank}" lowers the chance. Never guaranteed, so nobody can deduce roles.`}
            />
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-xs">
            {(
              [
                { id: 'yes', label: 'Yes' },
                { id: 'either', label: 'Either' },
                { id: 'no', label: `Prefer ${copy.loyalRank}` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRolePreference(opt.id)}
                className={`rounded-lg border py-2 px-2 font-mono transition ${
                  rolePreference === opt.id
                    ? 'border-accent-2 bg-surface-alt text-accent-2 font-bold'
                    : 'border-border bg-surface text-ink-muted'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <div className="text-[11px] font-mono text-ink-muted">
            All {prompts.length} questions below are required (under 120 chars each) — your answers
            may appear anonymously in midday quiz missions.
          </div>
          {prompts.map((q, idx) => {
            const val = answers[String(idx)] ?? '';
            const missing = Boolean(validationError && !val.trim());
            return (
              <div key={idx} className="space-y-1">
                <label className="text-xs text-ink-muted block">
                  {idx + 1}. {q} <span className="text-danger">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  disabled={isClosed}
                  value={val}
                  onChange={(e) => {
                    setAnswers({ ...answers, [String(idx)]: e.target.value.slice(0, 120) });
                    setValidationError(null);
                    setSavedNotice(null);
                  }}
                  placeholder="Keep it short & punchy..."
                  className={`w-full rounded-lg border bg-bg px-3 py-2 text-sm text-ink disabled:opacity-60 ${
                    missing ? 'border-danger' : 'border-border'
                  }`}
                />
              </div>
            );
          })}
          <p className="text-[11px] text-accent-2/90 italic">
            Keep it punchy—avoid naming your job, pets, or partner so you&apos;re harder to spot in missions!
          </p>
        </div>

        <div className="rounded-lg border border-border bg-bg p-3 space-y-2">
          <div className="text-xs font-mono uppercase text-accent-2 font-bold">
            Universal Prompt: Two Truths &amp; a Lie
          </div>
          <p className="text-[11px] text-ink-muted">
            Included in every game—enter two true facts and one believable lie to power the Two Truths &amp; a Lie Midday mission.
          </p>
          <input
            type="text"
            maxLength={120}
            disabled={isClosed}
            value={truth1}
            onChange={(e) => setTruth1(e.target.value.slice(0, 120))}
            placeholder="Truth #1..."
            className="w-full rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-ink"
          />
          <input
            type="text"
            maxLength={120}
            disabled={isClosed}
            value={truth2}
            onChange={(e) => setTruth2(e.target.value.slice(0, 120))}
            placeholder="Truth #2..."
            className="w-full rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-ink"
          />
          <input
            type="text"
            maxLength={120}
            disabled={isClosed}
            value={lie1}
            onChange={(e) => setLie1(e.target.value.slice(0, 120))}
            placeholder="The Lie..."
            className="w-full rounded-lg border border-danger/50 bg-surface px-3 py-1.5 text-xs text-ink"
          />
        </div>

        {validationError && <div className="text-xs text-danger font-medium">{validationError}</div>}
        {savedNotice && <div className="text-xs text-success font-medium">{savedNotice}</div>}

        <button
          type="button"
          disabled={saving || isClosed}
          onClick={handleSubmit}
          className="w-full rounded-lg bg-accent text-white font-semibold py-2.5 text-sm flex items-center justify-center gap-1.5 disabled:opacity-45"
        >
          {me?.day0Completed ? (
            <>
              <Pencil className="w-4 h-4" />
              {saving ? 'Updating...' : 'Update My Answers'}
            </>
          ) : (
            <>{saving ? 'Submitting...' : 'Submit Dossier'}</>
          )}
        </button>

        {isOrganiser && (
          <div className="pt-2 border-t border-border space-y-2.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted">
              Organiser &amp; Co-Host Controls
            </div>
            {(() => {
              const missing = playersList.filter((p) => !p.day0Completed);
              return (
                <div className="rounded-lg border border-border bg-bg p-2.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-ink-muted">
                      Waiting on Day 0 answers ({missing.length}):
                    </span>
                    {missing.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const names = missing.map((m) => m.displayName).join(', ');
                          const msg = `Hey ${names} — quick reminder to finish your Day 0 questions in Alibi before ${copy.morningPhase} starts!`;
                          navigator.clipboard?.writeText(msg).catch(() => undefined);
                          setSavedNotice('Copied WhatsApp reminder for missing players!');
                        }}
                        className="rounded border border-accent-2/60 px-2 py-0.5 text-[10px] font-mono text-accent-2 hover:bg-surface-alt"
                      >
                        Copy Reminder
                      </button>
                    )}
                  </div>
                  {missing.length === 0 ? (
                    <div className="text-[11px] text-success font-medium">
                      Everyone has submitted their Day 0 dossier!
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {missing.map((m) => (
                        <span
                          key={m.uid}
                          className="rounded-full border border-border bg-surface px-2 py-0.5 text-[11px] text-ink"
                        >
                          {m.displayName}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setValidationError(null);
                  setSavedNotice(null);
                  setSaving(true);
                  try {
                    const fresh = pickFreshDay0Prompts(
                      config.theme,
                      config.day0Prompts ?? [],
                      4
                    );
                    await gameService.updateDay0Options(pub.gameId, { day0Prompts: fresh });
                    setAnswers({});
                    setSavedNotice('Day 0 questions refreshed for everyone!');
                  } catch (err) {
                    setValidationError(
                      err instanceof Error ? err.message : 'Could not refresh questions.'
                    );
                  } finally {
                    setSaving(false);
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-bg px-3 py-2 text-xs font-mono text-ink hover:bg-surface-alt disabled:opacity-45"
              >
                <RefreshCw className="w-3.5 h-3.5 text-accent-2" />
                Refresh Day 0 Questions
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setValidationError(null);
                  setSavedNotice(null);
                  setSaving(true);
                  try {
                    await gameService.updateDay0Options(pub.gameId, {
                      delayToTomorrowMorning: true,
                    });
                    setSavedNotice(
                      `Start delayed until tomorrow's ${copy.morningPhase} (${config.schedule?.morning || '07:30'} host time).`
                    );
                  } catch (err) {
                    setValidationError(
                      err instanceof Error ? err.message : 'Could not delay start.'
                    );
                  } finally {
                    setSaving(false);
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-bg px-3 py-2 text-xs font-mono text-ink hover:bg-surface-alt disabled:opacity-45"
              >
                <Clock className="w-3.5 h-3.5 text-accent-2" />
                Delay to Tomorrow&apos;s {copy.morningPhase}
              </button>
            </div>
            <button
              type="button"
              onClick={async () => {
                const url = `${window.location.origin}${window.location.pathname}?game=${encodeURIComponent(
                  pub.gameId
                )}&join=${encodeURIComponent(pub.joinCode || 'open')}&rejoin=1`;
                await navigator.clipboard?.writeText(url).catch(() => undefined);
                setSavedNotice('Copied Rejoin Link — send it to anyone moving into the installed app!');
              }}
              className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-xs font-mono text-ink hover:bg-surface-alt"
            >
              Copy Rejoin Link (for Installed App / New Browser)
            </button>
            <button
              type="button"
              onClick={() => gameService.advancePhase(pub.gameId, { phase: pub.phase, day: pub.day })}
              className="w-full rounded-lg border border-accent-2 text-accent-2 font-mono text-xs py-2 uppercase tracking-wider"
            >
              Organiser: Launch Day 1 ({copy.morningPhase}) Now
            </button>
          </div>
        )}
      </div>

      <SelfieCropModal
        file={cropFile}
        theme={config.theme}
        onCancel={() => setCropFile(null)}
        onConfirm={(dataUrl) => {
          setAvatarPreview(dataUrl);
          setCropFile(null);
        }}
      />
    </div>
  );
};
