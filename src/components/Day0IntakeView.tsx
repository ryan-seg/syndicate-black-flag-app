import React, { useState } from 'react';
import { Camera, ChevronLeft, ChevronRight, CheckCircle2 } from 'lucide-react';
import { THEMES } from '../config/themes';
import { stylizeUploadedAvatar } from '../services/avatarFilter';
import { gameService } from '../services/gameService';
import { GameBundle } from '../types/game';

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
  const [avatarPreview, setAvatarPreview] = useState<string>(me?.avatarUrl ?? '');

  const prompts = [...themeDef.day0Prompts, ...config.customPrompts].slice(0, 6);

  const slides = [
    {
      title: `1. Welcome to ${copy.brandTitle}`,
      body: `Discussion and accusations happen in your WhatsApp group. This app handles your secret role, ${copy.middayPhase} sabotage, blind ${copy.eveningPhase} ballots, and ${copy.nightPhase} actions.`,
    },
    {
      title: `2. Watch ${copy.dangerMeterName}`,
      body: `Clean missions lower ${copy.dangerMeterName}. Sabotaged missions spike it. If it hits 100%, ${copy.dangerLossState} triggers an immediate ${copy.hiddenFaction} victory.`,
    },
    {
      title: `3. Cover ID & Omertà`,
      body: `${copy.hiddenFaction} can tap the ${copy.coverIdLabel} emblem at the top to switch into a realistic Loyal decoy screen. ${copy.omertaReminder}`,
    },
  ];

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const styled = await stylizeUploadedAvatar(file, config.theme);
    if (styled) setAvatarPreview(styled);
  };

  const handleSubmit = async () => {
    await gameService.submitDay0(pub.gameId, myUid, avatarPreview);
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
        <h3 className="font-display text-base font-bold">Dossier Photo & Prompts</h3>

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

        <div className="space-y-3">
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
