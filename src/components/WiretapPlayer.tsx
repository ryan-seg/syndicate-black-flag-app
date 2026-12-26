import React, { useEffect, useRef, useState } from 'react';
import { Play, Square, Volume2 } from 'lucide-react';

interface WiretapPlayerProps {
  audioDataUrl: string;
  mimeType?: string;
  pitchRate: number;
  reverse?: boolean;
  preProcessed?: boolean;
  label?: string;
  compact?: boolean;
}

function dataUrlToArrayBuffer(dataUrl: string): ArrayBuffer {
  const comma = dataUrl.indexOf(',');
  const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export const WiretapPlayer: React.FC<WiretapPlayerProps> = ({
  audioDataUrl,
  pitchRate,
  reverse = false,
  preProcessed = false,
  label,
  compact = false,
}) => {
  const effectivePitch = preProcessed ? 1 : pitchRate;
  const applyReverse = reverse && !preProcessed;
  const effectiveLabel = label ?? (reverse ? 'Play Reversed Clip' : 'Play Mystery Clip');
  const subtitle = reverse
    ? 'Played backwards · listen for cadence & rhythm'
    : preProcessed
      ? 'Disguised clip · listen for cadence'
      : effectivePitch === 1
        ? 'Original playback'
        : `Pitch-shifted (${effectivePitch < 1 ? 'deeper' : 'higher'}) · listen for cadence`;
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stop = () => {
    try {
      sourceRef.current?.stop();
    } catch {
      // ignore already-stopped nodes
    }
    sourceRef.current = null;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setPlaying(false);
  };

  useEffect(() => {
    return () => {
      stop();
      if (ctxRef.current) {
        ctxRef.current.close().catch(() => undefined);
        ctxRef.current = null;
      }
    };
  }, []);

  const playFallbackAudio = async () => {
    const el = new Audio(audioDataUrl);
    const anyEl = el as HTMLAudioElement & {
      preservesPitch?: boolean;
      mozPreservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
    };
    anyEl.preservesPitch = false;
    anyEl.mozPreservesPitch = false;
    anyEl.webkitPreservesPitch = false;
    el.playbackRate = effectivePitch;
    audioRef.current = el;
    el.onended = () => {
      audioRef.current = null;
      setPlaying(false);
    };
    el.onerror = () => {
      audioRef.current = null;
      setPlaying(false);
      setError('Could not play this clip on this device.');
    };
    setPlaying(true);
    await el.play();
  };

  const handleToggle = async () => {
    if (playing) {
      stop();
      return;
    }
    setError(null);
    const AudioCtx =
      typeof window !== 'undefined'
        ? window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    if (AudioCtx) {
      try {
        const ctx = ctxRef.current ?? new AudioCtx();
        ctxRef.current = ctx;
        if (ctx.state === 'suspended') await ctx.resume();
        const buf = dataUrlToArrayBuffer(audioDataUrl);
        const decoded = await ctx.decodeAudioData(buf);
        if (applyReverse) {
          for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
            decoded.getChannelData(ch).reverse();
          }
        }
        const src = ctx.createBufferSource();
        src.buffer = decoded;
        src.playbackRate.value = effectivePitch;
        src.connect(ctx.destination);
        sourceRef.current = src;
        src.onended = () => {
          if (sourceRef.current === src) {
            sourceRef.current = null;
            setPlaying(false);
          }
        };
        setPlaying(true);
        src.start(0);
        return;
      } catch {
        // Fall through to HTMLAudioElement playback only when safe
      }
    }
    if (applyReverse) {
      setPlaying(false);
      setError("Reversed playback isn't supported on this browser.");
      return;
    }
    try {
      await playFallbackAudio();
    } catch {
      setPlaying(false);
      setError('Tap again to play audio.');
    }
  };

  return (
    <div className="space-y-1">
      <div
        className={`flex items-center justify-between gap-2.5 rounded-xl border border-border bg-surface-alt ${
          compact ? 'px-2.5 py-1.5' : 'p-3'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Volume2 className={`${compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} text-accent-2 shrink-0`} />
          <div className="min-w-0">
            <div className={`${compact ? 'text-[11px]' : 'text-xs'} font-semibold text-ink truncate`}>
              {playing ? (reverse ? 'Playing reversed clip…' : 'Playing clip…') : effectiveLabel}
            </div>
            {!compact && (
              <div className="text-[10px] font-mono text-ink-muted">{subtitle}</div>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleToggle()}
          className={`inline-flex items-center gap-1.5 shrink-0 rounded-lg bg-accent text-white font-semibold transition hover:opacity-95 ${
            compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
          }`}
        >
          {playing ? (
            <>
              <Square className="w-3 h-3 fill-current" />
              Stop
            </>
          ) : (
            <>
              <Play className="w-3 h-3 fill-current" />
              Play
            </>
          )}
        </button>
      </div>
      {error && <p className="text-[11px] text-danger">{error}</p>}
    </div>
  );
};
