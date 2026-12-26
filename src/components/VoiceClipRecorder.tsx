import React, { useEffect, useRef, useState } from 'react';
import { Mic, RotateCcw, Square, Trash2 } from 'lucide-react';
import { WiretapPlayer } from './WiretapPlayer';
import { preBakeDisguisedAudio } from '../services/audioDisguise';

export interface RecordedVoiceClip {
  audioDataUrl: string;
  mimeType: string;
  reversedAudioDataUrl?: string;
  pitchedAudioDataUrl?: string;
}

interface VoiceClipRecorderProps {
  value: RecordedVoiceClip | null;
  onChange: (clip: RecordedVoiceClip | null) => void;
  disabled?: boolean;
}

const MAX_RECORD_MS = 2500;
const MIME_CANDIDATES = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];

function pickMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const m of MIME_CANDIDATES) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(m)) {
      return m;
    }
  }
  return '';
}

export const VoiceClipRecorder: React.FC<VoiceClipRecorderProps> = ({
  value,
  onChange,
  disabled = false,
}) => {
  const [recording, setRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [supported] = useState<boolean>(
    () =>
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== 'undefined'
  );

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const stopTimeoutRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const cleanupStream = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (stopTimeoutRef.current) {
      window.clearTimeout(stopTimeoutRef.current);
      stopTimeoutRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  useEffect(() => () => cleanupStream(), []);

  const stopRecording = () => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        cleanupStream();
        setRecording(false);
      }
    }
  };

  const startRecording = async () => {
    if (disabled || recording) return;
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickMimeType();
      const options: MediaRecorderOptions = mimeType
        ? { mimeType, audioBitsPerSecond: 32000 }
        : { audioBitsPerSecond: 32000 };
      const recorder = new MediaRecorder(stream, options);
      chunksRef.current = [];
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const finalMime = (recorder.mimeType || mimeType || 'audio/webm').split(';')[0];
        const blob = new Blob(chunksRef.current, { type: finalMime });
        cleanupStream();
        setRecording(false);
        setElapsedMs(0);

        if (blob.size === 0) {
          setError('No audio captured — try speaking a little closer.');
          return;
        }
        const reader = new FileReader();
        reader.onloadend = () => {
          void (async () => {
            const dataUrl = typeof reader.result === 'string' ? reader.result : '';
            if (!dataUrl.startsWith('data:audio/')) {
              setError('Could not read audio clip on this device — you can skip it.');
              return;
            }
            if (dataUrl.length >= 220_000) {
              setError('Clip was too large — please try a shorter 2-second burst.');
              return;
            }
            const baked = await preBakeDisguisedAudio(blob);
            onChange({ audioDataUrl: dataUrl, mimeType: finalMime, ...baked });
          })();
        };
        reader.onerror = () => {
          setError('Could not save audio clip — you can skip it.');
        };
        reader.readAsDataURL(blob);
      };

      recorder.start();
      setRecording(true);
      const started = performance.now();
      setElapsedMs(0);
      timerRef.current = window.setInterval(() => {
        setElapsedMs(Math.min(MAX_RECORD_MS, performance.now() - started));
      }, 60);
      stopTimeoutRef.current = window.setTimeout(stopRecording, MAX_RECORD_MS);
    } catch {
      cleanupStream();
      setRecording(false);
      setError('Microphone unavailable or blocked — feel free to skip this clue.');
    }
  };

  if (!supported) {
    return (
      <p className="text-[11px] text-ink-muted">
        Voice recording isn&apos;t supported in this browser — totally fine to skip!
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {value && !recording ? (
        <div className="space-y-2">
          <WiretapPlayer
            audioDataUrl={value.audioDataUrl}
            mimeType={value.mimeType}
            pitchRate={1.18}
            compact
            label="Preview (disguised)"
          />
          {!disabled && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void startRecording()}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-mono text-ink hover:bg-surface-alt"
              >
                <RotateCcw className="w-3 h-3 text-accent-2" />
                Re-record
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  onChange(null);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-mono text-ink-muted hover:text-danger"
              >
                <Trash2 className="w-3 h-3" />
                Remove
              </button>
            </div>
          )}
        </div>
      ) : recording ? (
        <div className="rounded-lg border border-danger/60 bg-danger/10 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs font-mono text-ink">
            <span className="inline-flex items-center gap-1.5 font-semibold text-danger">
              <span className="w-2 h-2 rounded-full bg-danger animate-pulse" />
              Recording… {(elapsedMs / 1000).toFixed(1)}s / 2.5s
            </span>
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex items-center gap-1 rounded border border-danger/60 bg-surface px-2 py-0.5 text-[11px] font-semibold text-danger"
            >
              <Square className="w-2.5 h-2.5 fill-current" />
              Stop
            </button>
          </div>
          <div className="h-1.5 w-full rounded-full bg-surface-alt overflow-hidden">
            <div
              className="h-full bg-danger transition-none"
              style={{ width: `${Math.min(100, (elapsedMs / MAX_RECORD_MS) * 100)}%` }}
            />
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => void startRecording()}
          className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-mono text-ink hover:bg-surface-alt disabled:opacity-45"
        >
          <Mic className="w-4 h-4 text-accent-2" />
          Record 2.5s Clip
        </button>
      )}
      {error && <p className="text-[11px] text-danger leading-snug">{error}</p>}
    </div>
  );
};
