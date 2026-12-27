import React, { useEffect, useState } from 'react';
import { BookOpen, CalendarDays, Camera, CheckCircle2, Clock, Mic, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { pickFreshDay0Prompts, THEMES } from '../config/themes';
import { pickDay0PromptPair, PROMPT_BY_ID, swapDay0Prompt, type ZeroRecallPrompt } from '../config/day0Prompts';
import { pickEvidencePhotoPrompt, pickWiretapPrompt } from '../../server/src/game/mediaMissions.ts';
import { useCountdown } from '../hooks/useCountdown';
import { stylizeEvidencePhotoWithCrop } from '../services/avatarFilter';
import { gameService } from '../services/gameService';
import { GameBundle, RolePreference } from '../types/game';
import { HowToPlayCard } from './Extras';
import { GamePlanCard } from './GamePlanCard';
import { InfoTip } from './InfoTip';
import { ModalSheet } from './ModalSheet';
import { SelfieCropModal } from './SelfieCropModal';
import { VoiceClipRecorder, type RecordedVoiceClip } from './VoiceClipRecorder';

interface Day0IntakeViewProps {
  bundle: GameBundle;
}

export const Day0IntakeView: React.FC<Day0IntakeViewProps> = ({ bundle }) => {
  const { config, public: pub, myUid, isOrganiser } = bundle;
  const themeDef = THEMES[config.theme];
  const copy = themeDef.copy[config.tone];
  const me = pub.players[myUid];

  const [activeGuide, setActiveGuide] = useState<'how' | 'plan' | null>(null);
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
  const [photoPrompt, setPhotoPrompt] = useState(() => pickEvidencePhotoPrompt());
  const [evidencePhotoUrl, setEvidencePhotoUrl] = useState<string | null>(null);
  const [evidenceCropUrl, setEvidenceCropUrl] = useState<string | null>(null);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [voicePrompt, setVoicePrompt] = useState(() => pickWiretapPrompt());
  const [voiceClip, setVoiceClip] = useState<RecordedVoiceClip | null>(null);
  const [skipPhoto, setSkipPhoto] = useState(false);
  const [skipVoice, setSkipVoice] = useState(false);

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

  // Rules v8 uses 2 zero-recall prompts with stable promptIds and 1-tap "Swap question";
  // pre-v8 games retain legacy 2–3 prompts + mandatory Two Truths & a Lie.
  const isV8 = (config.rulesVersion ?? 0) >= 8;
  const twoTruthsRequired = isV8 ? config.twoTruthsEnabled === true : true;
  const [v8Prompts, setV8Prompts] = useState<ZeroRecallPrompt[]>(() => pickDay0PromptPair());

  // Keep Day 0 quick and light: 2 prompts for Simple Mode / short 3-day games, 3 for longer games
  const isLightDay0 = (config.scaling?.targetDays ?? 4) <= 3;
  const targetPromptCount = isLightDay0 ? 2 : 3;
  const customList = (config.customPrompts ?? []).map((s) => s.trim()).filter(Boolean).slice(0, targetPromptCount);
  const basePrompts =
    config.day0Prompts && config.day0Prompts.length > 0
      ? config.day0Prompts
      : themeDef.day0Prompts.slice(0, targetPromptCount);
  const rotatingCount = Math.max(0, targetPromptCount - customList.length);
  const legacyPrompts = [...basePrompts.slice(0, rotatingCount), ...customList].slice(0, targetPromptCount);
  const promptItems = isV8
    ? v8Prompts.map((p) => ({ key: p.id, question: p.question }))
    : legacyPrompts.map((q, idx) => ({ key: String(idx), question: q }));

  // Pre-load previously submitted Day 0 answers so players can edit them until Day 0 closes
  useEffect(() => {
    let cancelled = false;
    gameService
      .getMyDay0Submission(pub.gameId, myUid)
      .then((existing) => {
        if (cancelled || !existing) return;
        if (existing.answers) {
          setAnswers(existing.answers);
          if (isV8) {
            const matched = Object.keys(existing.answers)
              .map((k) => PROMPT_BY_ID[k])
              .filter(Boolean)
              .slice(0, 2);
            if (matched.length === 2) setV8Prompts(matched);
          }
        }
        if (existing.rolePreference) setRolePreference(existing.rolePreference);
        if (existing.avatarUrl) setAvatarPreview(existing.avatarUrl);
        if (existing.twoTruths) {
          const t1 = existing.twoTruths.truths?.[0] ?? '';
          const t2 = existing.twoTruths.truths?.[1] ?? '';
          const l1 = existing.twoTruths.lie ?? '';
          setTruth1(t1);
          setTruth2(t2);
          setLie1(l1);
        }
        if (existing.evidencePhoto?.imageDataUrl) {
          setPhotoPrompt({
            id: existing.evidencePhoto.promptId,
            prompt: existing.evidencePhoto.prompt,
          });
          setEvidencePhotoUrl(existing.evidencePhoto.imageDataUrl);
          setEvidenceCropUrl(existing.evidencePhoto.macroCropDataUrl ?? null);
          setSkipPhoto(false);
        } else {
          setSkipPhoto(true);
        }
        if (existing.voiceClip?.audioDataUrl) {
          setVoicePrompt({
            id: existing.voiceClip.promptId,
            prompt: existing.voiceClip.prompt,
            kind: existing.voiceClip.promptId.startsWith('sfx_') ? 'sfx' : 'line',
          });
          setVoiceClip({
            audioDataUrl: existing.voiceClip.audioDataUrl,
            mimeType: existing.voiceClip.mimeType,
            ...(existing.voiceClip.reversedAudioDataUrl
              ? { reversedAudioDataUrl: existing.voiceClip.reversedAudioDataUrl }
              : {}),
            ...(existing.voiceClip.pitchedAudioDataUrl
              ? { pitchedAudioDataUrl: existing.voiceClip.pitchedAudioDataUrl }
              : {}),
          });
          setSkipVoice(false);
        } else {
          setSkipVoice(true);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [pub.gameId, myUid, isV8]);

  const handleSwapPrompt = (slotIdx: number) => {
    const current = v8Prompts[slotIdx];
    if (!current) return;
    const otherIds = v8Prompts.filter((_, i) => i !== slotIdx).map((p) => p.id);
    const next = swapDay0Prompt(current.id, otherIds);
    setV8Prompts((prev) => prev.map((p, i) => (i === slotIdx ? next : p)));
    setAnswers((prev) => {
      const copy = { ...prev };
      delete copy[current.id];
      return copy;
    });
    setValidationError(null);
    setSavedNotice(null);
  };

  const answeredCount = promptItems.filter((item) => Boolean((answers[item.key] || '').trim())).length;
  const allPromptsAnswered = answeredCount === promptItems.length;
  const fastDay = config.threePhaseDay === true;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCropFile(file);
    e.target.value = '';
  };

  const handleEvidenceFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProcessingPhoto(true);
    setValidationError(null);
    try {
      const { imageDataUrl, macroCropDataUrl } = await stylizeEvidencePhotoWithCrop(file, config.theme);
      if (!imageDataUrl) throw new Error('Could not read that photo.');
      setEvidencePhotoUrl(imageDataUrl);
      setEvidenceCropUrl(macroCropDataUrl || null);
      setSkipPhoto(false);
      setSavedNotice(null);
    } catch {
      setValidationError('Could not read that mystery photo. Try another JPEG or PNG image.');
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleSubmit = async () => {
    setValidationError(null);
    setSavedNotice(null);
    if (!allPromptsAnswered) {
      setValidationError(
        `Please answer all ${promptItems.length} questions (${answeredCount}/${promptItems.length} completed).`
      );
      return;
    }
    if (twoTruthsRequired && (!truth1.trim() || !truth2.trim() || !lie1.trim())) {
      setValidationError('Please fill in Two Truths & a Lie: two true facts about you and one believable lie.');
      return;
    }
    if (!evidencePhotoUrl && !skipPhoto) {
      setValidationError(
        'Add a Mystery Object Photo to unlock photo missions — or tap "Skip photo" if you really prefer not to.'
      );
      return;
    }
    if (!voiceClip && !skipVoice) {
      setValidationError(
        'Record a 2-Second Voice Clue to unlock voice missions — or tap "Skip (quiet place)" if you really prefer not to.'
      );
      return;
    }
    setSaving(true);
    try {
      const twoTruths =
        twoTruthsRequired || (truth1.trim() && truth2.trim() && lie1.trim())
          ? { truths: [truth1.trim(), truth2.trim()] as [string, string], lie: lie1.trim() }
          : undefined;
      const media = {
        evidencePhoto:
          evidencePhotoUrl && !skipPhoto
            ? {
                promptId: photoPrompt.id,
                prompt: photoPrompt.prompt,
                imageDataUrl: evidencePhotoUrl,
                ...(evidenceCropUrl ? { macroCropDataUrl: evidenceCropUrl } : {}),
              }
            : null,
        voiceClip:
          voiceClip && !skipVoice
            ? {
                promptId: voicePrompt.id,
                prompt: voicePrompt.prompt,
                audioDataUrl: voiceClip.audioDataUrl,
                mimeType: voiceClip.mimeType,
                ...(voiceClip.reversedAudioDataUrl
                  ? { reversedAudioDataUrl: voiceClip.reversedAudioDataUrl }
                  : {}),
                ...(voiceClip.pitchedAudioDataUrl
                  ? { pitchedAudioDataUrl: voiceClip.pitchedAudioDataUrl }
                  : {}),
              }
            : null,
      };
      await gameService.submitDay0(
        pub.gameId,
        myUid,
        avatarPreview,
        answers,
        rolePreference,
        twoTruths,
        media
      );
      setSavedNotice(
        me?.day0Completed
          ? 'Answers updated! You can keep editing until Day 0 closes.'
          : 'You’re all set! You can still edit your answers anytime before Day 0 closes. In the group, one-liners beat essays: @mention someone when you want an answer, and mute the chat whenever you’re busy.'
      );
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Could not save dossier.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3 pb-8">
      {/* Compact Day 0 Header + On-Demand Guide Buttons */}
      <div className="rounded-xl border-2 border-accent bg-surface p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-mono uppercase tracking-wider text-accent-2 font-bold">
            Day 0 • Quick Setup
          </span>
          <span className="inline-flex items-center gap-1 text-xs font-mono font-bold text-ink">
            <Clock className="w-3.5 h-3.5 text-accent-2" />
            {pub.paused ? 'PAUSED' : countdown}
          </span>
        </div>
        <div className="flex items-center justify-between text-[11px] text-ink-muted">
          <span>
            {fastDay ? copy.middayPhase : copy.morningPhase} starts{' '}
            <strong className="text-ink">{closesAtLabel}</strong>
          </span>
          <span className="font-mono">
            {submittedCount}/{playersList.length} ready
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={() => setActiveGuide('how')}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs font-semibold text-ink hover:bg-surface-alt"
          >
            <BookOpen className="w-3.5 h-3.5 text-accent-2" />
            How it works
          </button>
          <button
            type="button"
            onClick={() => setActiveGuide('plan')}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs font-semibold text-ink hover:bg-surface-alt"
          >
            <CalendarDays className="w-3.5 h-3.5 text-accent-2" />
            Game plan
          </button>
        </div>
        <p className="text-[11px] text-ink-muted">
          <strong className="text-ink">Cover ID:</strong> Tap the top-left logo anytime — it&apos;s a universal privacy mask for all players (including {copy.hiddenFaction}).
        </p>

        {pub.roomCode && (
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-border text-[11px] font-mono">
            <span className="text-ink-muted">
              Game Code: <strong className="text-accent-2">{pub.roomCode}</strong>
            </span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(pub.roomCode!).catch(() => undefined);
                setSavedNotice(`Copied game code: ${pub.roomCode}`);
              }}
              className="rounded border border-border bg-bg px-2 py-0.5 text-[10px] text-ink hover:bg-surface-alt"
            >
              Copy Code
            </button>
          </div>
        )}
      </div>

      {/* Main Action Card — immediately visible without scrolling */}
      <div className="rounded-xl border border-border bg-surface p-4 space-y-4">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold">Get Ready for Day 1</h3>
            <span
              className={`text-[11px] font-mono ${
                allPromptsAnswered ? 'text-success font-bold' : 'text-accent-2'
              }`}
            >
              {answeredCount}/{promptItems.length} answered
            </span>
          </div>
          <p className="text-xs text-ink-muted">
            Add a photo, pick your preference, and answer {promptItems.length} quick prompts (~1–2 mins). Daily check-ins after this take under a minute.
          </p>
        </div>

        {me?.day0Completed && (
          <div className="rounded-lg border border-success/50 bg-bg p-2.5 flex items-center gap-2 text-xs text-success">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              Submitted! You can still edit your answers below until <strong>{closesAtLabel}</strong>.
            </span>
          </div>
        )}

        <div className="flex items-center gap-3.5">
          {avatarPreview && (
            <img
              src={avatarPreview}
              alt="Stylised avatar"
              className="w-14 h-14 rounded-lg object-cover border border-border shrink-0"
            />
          )}
          <label className="cursor-pointer inline-flex items-center gap-2 rounded-lg border border-border bg-bg px-3 py-2 text-xs font-mono hover:bg-surface-alt">
            <Camera className="w-4 h-4 text-accent-2" />
            <span>
              Upload Selfie (
              {config.theme === 'mafia'
                ? 'Mugshot'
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
          {promptItems.map((item, idx) => {
            const val = answers[item.key] ?? '';
            const missing = Boolean(validationError && !val.trim());
            return (
              <div key={item.key} className="space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <label className="text-xs text-ink block">
                    {idx + 1}. {item.question} <span className="text-danger">*</span>
                  </label>
                  {isV8 && !isClosed && (
                    <button
                      type="button"
                      onClick={() => handleSwapPrompt(idx)}
                      className="inline-flex items-center gap-1 shrink-0 rounded border border-border bg-bg px-2 py-0.5 text-[10px] font-mono text-ink-muted hover:text-ink hover:bg-surface-alt"
                    >
                      <RefreshCw className="w-2.5 h-2.5" />
                      Swap question
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  required
                  maxLength={120}
                  disabled={isClosed}
                  value={val}
                  onChange={(e) => {
                    setAnswers({ ...answers, [item.key]: e.target.value.slice(0, 120) });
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
          <p className="text-[11px] text-ink-muted">
            Your answers may appear anonymously in midday quiz missions — keep them punchy!
          </p>
        </div>

        {/* Two Truths & a Lie: mandatory in pre-v8; rotates in ~1 in 4 games in v8 */}
        {twoTruthsRequired && (
          <div className="rounded-lg border border-border bg-bg p-2.5 space-y-2">
            <div className="text-xs font-mono text-ink">Two Truths &amp; a Lie</div>
            <div className="space-y-2 pt-1">
              <p className="text-[11px] text-ink-muted">
                Two true facts about you and one believable lie. Your team-mates may have to spot the lie in a mission.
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
          </div>
        )}

        {/* Bonus Clues (required with explicit skip): unlocks photo & voice missions */}
        {(() => {
          const photoReady = Boolean(evidencePhotoUrl) || skipPhoto;
          const voiceReady = Boolean(voiceClip) || skipVoice;
          const bonusReady = photoReady && voiceReady;
          return (
            <div className="rounded-lg border border-border bg-bg p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono uppercase text-accent-2 font-bold">
                  Bonus Clues
                </span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                    bonusReady
                      ? 'text-success border-success/50 bg-success/10'
                      : 'border-accent-2/60 text-accent-2 bg-surface-alt'
                  }`}
                >
                  {bonusReady ? 'Ready' : 'Required · unlocks extra missions'}
                </span>
              </div>

              {/* Mystery Object Photo */}
              <div className="space-y-1.5 border-t border-border/60 pt-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-ink flex-wrap">
                      <Camera className="w-3.5 h-3.5 text-accent-2 shrink-0" />
                      <span>Mystery Object Photo</span>
                      <span
                        className={`text-[10px] font-mono px-1.5 py-px rounded border ${
                          evidencePhotoUrl
                            ? 'text-success border-success/50 bg-success/10'
                            : skipPhoto
                              ? 'text-ink-muted border-border bg-surface-alt'
                              : 'text-accent-2 border-accent-2/60 bg-surface-alt'
                        }`}
                      >
                        {evidencePhotoUrl ? 'Added' : skipPhoto ? 'Skipped' : 'Required'}
                      </span>
                    </div>
                    <p className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                      {photoPrompt.prompt} <span className="opacity-80">(no faces or pets)</span>
                    </p>
                  </div>
                  {!isClosed && !skipPhoto && (
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoPrompt(pickEvidencePhotoPrompt(photoPrompt.id));
                        setEvidencePhotoUrl(null);
                        setEvidenceCropUrl(null);
                      }}
                      className="inline-flex items-center gap-1 shrink-0 rounded border border-border bg-surface px-2 py-0.5 text-[10px] font-mono text-ink-muted hover:text-ink hover:bg-surface-alt"
                    >
                      <RefreshCw className="w-2.5 h-2.5" />
                      Swap
                    </button>
                  )}
                </div>

                {skipPhoto ? (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                    <span>Skipped — photo missions work best when everyone adds one.</span>
                    {!isClosed && (
                      <button
                        type="button"
                        onClick={() => {
                          setSkipPhoto(false);
                          setValidationError(null);
                        }}
                        className="shrink-0 font-mono text-accent-2 hover:underline underline-offset-2"
                      >
                        Add instead
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center flex-wrap gap-2.5">
                    {evidencePhotoUrl && (
                      <img
                        src={evidencePhotoUrl}
                        alt="Mystery object preview"
                        className="w-14 h-14 rounded-lg object-cover border border-border shrink-0"
                      />
                    )}
                    <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-mono text-ink hover:bg-surface-alt">
                      <Camera className="w-3.5 h-3.5 text-accent-2" />
                      <span>
                        {processingPhoto
                          ? 'Processing…'
                          : evidencePhotoUrl
                            ? 'Replace Photo'
                            : 'Add Photo'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={isClosed || processingPhoto}
                        className="hidden"
                        onChange={(e) => void handleEvidenceFileChange(e)}
                      />
                    </label>
                    {evidencePhotoUrl && !isClosed && (
                      <button
                        type="button"
                        onClick={() => {
                          setEvidencePhotoUrl(null);
                          setEvidenceCropUrl(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-[11px] font-mono text-ink-muted hover:text-danger"
                      >
                        <Trash2 className="w-3 h-3" />
                        Clear
                      </button>
                    )}
                    {!evidencePhotoUrl && !isClosed && (
                      <button
                        type="button"
                        onClick={() => {
                          setSkipPhoto(true);
                          setValidationError(null);
                        }}
                        className="text-[11px] font-mono text-ink-muted hover:text-ink underline underline-offset-2"
                      >
                        Skip photo
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* 2-Second Voice Clue */}
              <div className="space-y-1.5 border-t border-border/60 pt-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-ink flex-wrap">
                      <Mic className="w-3.5 h-3.5 text-accent-2 shrink-0" />
                      <span>2-Second Voice Clue</span>
                      <span
                        className={`text-[10px] font-mono px-1.5 py-px rounded border ${
                          voiceClip
                            ? 'text-success border-success/50 bg-success/10'
                            : skipVoice
                              ? 'text-ink-muted border-border bg-surface-alt'
                              : 'text-accent-2 border-accent-2/60 bg-surface-alt'
                        }`}
                      >
                        {voiceClip ? 'Recorded' : skipVoice ? 'Skipped' : 'Required'}
                      </span>
                    </div>
                    <p className="text-[11px] text-ink-muted mt-0.5 leading-snug">
                      {voicePrompt.prompt} <span className="opacity-80">(pitch-shifted)</span>
                    </p>
                  </div>
                  {!isClosed && !skipVoice && (
                    <button
                      type="button"
                      onClick={() => {
                        setVoicePrompt(pickWiretapPrompt(voicePrompt.id));
                        setVoiceClip(null);
                      }}
                      className="inline-flex items-center gap-1 shrink-0 rounded border border-border bg-surface px-2 py-0.5 text-[10px] font-mono text-ink-muted hover:text-ink hover:bg-surface-alt"
                    >
                      <RefreshCw className="w-2.5 h-2.5" />
                      Swap
                    </button>
                  )}
                </div>

                {skipVoice ? (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                    <span>Skipped — voice missions work best when everyone records one.</span>
                    {!isClosed && (
                      <button
                        type="button"
                        onClick={() => {
                          setSkipVoice(false);
                          setValidationError(null);
                        }}
                        className="shrink-0 font-mono text-accent-2 hover:underline underline-offset-2"
                      >
                        Record instead
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <VoiceClipRecorder
                      value={voiceClip}
                      onChange={(clip) => {
                        setVoiceClip(clip);
                        if (clip) {
                          setSkipVoice(false);
                          setValidationError(null);
                        }
                        setSavedNotice(null);
                      }}
                      disabled={isClosed}
                    />
                    {!voiceClip && !isClosed && (
                      <button
                        type="button"
                        onClick={() => {
                          setSkipVoice(true);
                          setValidationError(null);
                        }}
                        className="text-[11px] font-mono text-ink-muted hover:text-ink underline underline-offset-2"
                      >
                        Skip (quiet place)
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })()}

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
            <>{saving ? 'Submitting...' : 'Submit & Ready Up'}</>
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

      {/* On-demand guide modals */}
      <ModalSheet
        open={activeGuide === 'how'}
        onClose={() => setActiveGuide(null)}
        title="How This Game Works"
        subtitle="Tailored to the exact rules switched on for this game"
      >
        <HowToPlayCard bundle={bundle} copy={copy} />
      </ModalSheet>

      <ModalSheet
        open={activeGuide === 'plan'}
        onClose={() => setActiveGuide(null)}
        title="Game Plan"
        subtitle="Day-by-day overview and what each side can do"
      >
        <GamePlanCard bundle={bundle} copy={copy} />
      </ModalSheet>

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
