import React, { useState } from 'react';
import { Camera, ChevronLeft, ChevronRight, CheckCircle2 } from 'lucide-react';
import { THEMES } from '../config/themes';
import { stylizeUploadedAvatar } from '../services/avatarFilter';
import { gameService } from '../services/gameService';
import { GameBundle, RolePreference } from '../types/game';
import { InfoTip } from './InfoTip';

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

  const basePrompts =
    config.day0Prompts && config.day0Prompts.length > 0
      ? config.day0Prompts
      : themeDef.day0Prompts.slice(0, 4);
  const prompts = [...basePrompts, ...config.customPrompts].slice(0, 6);

  const slides = [
    {
      title: `1. Welcome to ${copy.brandTitle}`,
      body: `Discussion and accusations happen in your WhatsApp group. This app handles your secret role, daily missions (${copy.middayPhase}), blind voting (${copy.eveningPhase}), and night actions (${copy.nightPhase}).`,
    },
    {
      title: `2. Watch ${copy.dangerMeterName}`,
      body: `Missions completed without sabotage (clean missions) lower ${copy.dangerMeterName}. Sabotaged missions spike it. If it hits 100%, ${copy.dangerLossState} triggers an immediate ${copy.hiddenFaction} victory.`,
    },
    {
      title: `3. Cover ID & Omertà`,
      body: `${copy.hiddenFaction} can tap the ${copy.coverIdLabel} at the top-left of the header to silently switch their screen to a Loyal view. ${copy.omertaReminder}`,
    },
  ];

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const styled = await stylizeUploadedAvatar(file, config.theme);
    if (styled) setAvatarPreview(styled);
  };

  const handleSubmit = async () => {
    const twoTruths =
      truth1.trim() && truth2.trim() && lie1.trim()
        ? { truths: [truth1.trim(), truth2.trim()] as [string, string], lie: lie1.trim() }
        : undefined;
    await gameService.submitDay0(pub.gameId, myUid, avatarPreview, answers, rolePreference, twoTruths);
  };

  return (
    <div className="space-y-4 pb-8">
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
        <h3 className="font-display text-base font-bold">Dossier Photo, Role Preference & Clues</h3>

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
            Your answers below may appear anonymously in midday missions.
          </div>
          {prompts.map((q, idx) => (
            <div key={idx} className="space-y-1">
              <label className="text-xs text-ink-muted block">{q}</label>
              <input
                type="text"
                value={answers[String(idx)] ?? ''}
                onChange={(e) => setAnswers({ ...answers, [String(idx)]: e.target.value })}
                placeholder="Your answer..."
                className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-ink"
              />
            </div>
          ))}
        </div>

        <div className="rounded-lg border border-border bg-bg p-3 space-y-2">
          <div className="text-xs font-mono uppercase text-accent-2 font-bold">
            Two Truths & a Lie (Optional)
          </div>
          <p className="text-[11px] text-ink-muted">
            Used in midday Two Truths & a Lie missions—your group will try to spot which one is false.
          </p>
          <input
            type="text"
            value={truth1}
            onChange={(e) => setTruth1(e.target.value)}
            placeholder="Truth #1..."
            className="w-full rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-ink"
          />
          <input
            type="text"
            value={truth2}
            onChange={(e) => setTruth2(e.target.value)}
            placeholder="Truth #2..."
            className="w-full rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-ink"
          />
          <input
            type="text"
            value={lie1}
            onChange={(e) => setLie1(e.target.value)}
            placeholder="The Lie..."
            className="w-full rounded-lg border border-danger/50 bg-surface px-3 py-1.5 text-xs text-ink"
          />
        </div>

        {me?.day0Completed ? (
          <div className="flex items-center gap-2 text-sm text-success font-medium">
            <CheckCircle2 className="w-4 h-4" />
            <span>Dossier locked. Waiting for Day 1 Dawn.</span>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleSubmit}
            className="w-full rounded-lg bg-accent text-white font-semibold py-2.5 text-sm"
          >
            Submit Dossier
          </button>
        )}

        {isOrganiser && (
          <button
            type="button"
            onClick={() => gameService.advancePhase(pub.gameId)}
            className="w-full rounded-lg border border-accent-2 text-accent-2 font-mono text-xs py-2 uppercase tracking-wider"
          >
            Organiser: Launch Day 1 ({copy.morningPhase})
          </button>
        )}
      </div>
    </div>
  );
};
