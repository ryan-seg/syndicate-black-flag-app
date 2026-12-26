import React, { useEffect, useRef, useState } from 'react';
import { Share2, Trash2, Undo2 } from 'lucide-react';
import type { SketchEntry } from '../../server/src/game/mediaMissions.ts';

interface FakeArtistPadProps {
  value: string | null;
  onChange: (dataUrl: string | null) => void;
  skipped: boolean;
  onSkipChange: (skipped: boolean) => void;
  blindFade?: boolean;
  stepLabel?: string;
}

const PAD_SIZE = 240;
const SOFT_LIMIT_SECONDS = 15;
const PAD_BG = '#faf7f0';
const PAD_INK = '#1e1b18';

function initCanvas(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = PAD_BG;
  ctx.fillRect(0, 0, PAD_SIZE, PAD_SIZE);
  ctx.strokeStyle = PAD_INK;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

export const FakeArtistPad: React.FC<FakeArtistPadProps> = ({
  value,
  onChange,
  skipped,
  onSkipChange,
  blindFade = false,
  stepLabel = '1. Draw your 15-second clue',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const backupCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fadeTimerRef = useRef<number | null>(null);
  const activeFadeRef = useRef<number | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const historyRef = useRef<string[]>([]);
  const [strokeCount, setStrokeCount] = useState(0);
  const [started, setStarted] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(SOFT_LIMIT_SECONDS);
  const [shareNote, setShareNote] = useState<string | null>(null);

  const exportTarget = () => (blindFade ? backupCanvasRef.current : canvasRef.current);

  const stopActiveFade = () => {
    if (activeFadeRef.current) {
      window.clearInterval(activeFadeRef.current);
      activeFadeRef.current = null;
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) initCanvas(ctx);
    if (blindFade) {
      const off = document.createElement('canvas');
      off.width = PAD_SIZE;
      off.height = PAD_SIZE;
      const octx = off.getContext('2d');
      if (octx) initCanvas(octx);
      backupCanvasRef.current = off;
    } else {
      backupCanvasRef.current = null;
    }
    return () => {
      if (fadeTimerRef.current) window.clearTimeout(fadeTimerRef.current);
      stopActiveFade();
    };
  }, [blindFade]);

  useEffect(() => {
    if (!started || secondsLeft <= 0 || skipped) return;
    const t = window.setTimeout(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [started, secondsLeft, skipped]);

  const pointFromEvent = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const emitCanvas = () => {
    const target = exportTarget();
    if (!target) return;
    let url = target.toDataURL('image/png');
    if (url.length >= 60_000) url = target.toDataURL('image/jpeg', 0.72);
    onChange(url);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (skipped) return;
    const canvas = canvasRef.current;
    const target = exportTarget();
    if (!canvas || !target) return;
    const ctx = canvas.getContext('2d');
    const bctx = blindFade ? backupCanvasRef.current?.getContext('2d') : null;
    if (!ctx) return;
    if (fadeTimerRef.current) {
      window.clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    if (blindFade && !activeFadeRef.current) {
      activeFadeRef.current = window.setInterval(() => {
        const c = canvasRef.current?.getContext('2d');
        if (!c) return;
        c.fillStyle = 'rgba(250, 247, 240, 0.24)';
        c.fillRect(0, 0, PAD_SIZE, PAD_SIZE);
      }, 120);
    }
    canvas.setPointerCapture(e.pointerId);
    historyRef.current.push(target.toDataURL('image/png'));
    if (historyRef.current.length > 20) historyRef.current.shift();
    const pt = pointFromEvent(e);
    drawingRef.current = true;
    lastPointRef.current = pt;
    if (!started) setStarted(true);
    for (const c of bctx ? [ctx, bctx] : [ctx]) {
      c.strokeStyle = PAD_INK;
      c.lineWidth = 4;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(pt.x, pt.y);
      c.lineTo(pt.x + 0.1, pt.y + 0.1);
      c.stroke();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || skipped) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const bctx = blindFade ? backupCanvasRef.current?.getContext('2d') : null;
    const prev = lastPointRef.current;
    if (!canvas || !ctx || !prev) return;
    const pt = pointFromEvent(e);
    for (const c of bctx ? [ctx, bctx] : [ctx]) {
      c.beginPath();
      c.moveTo(prev.x, prev.y);
      c.lineTo(pt.x, pt.y);
      c.stroke();
    }
    lastPointRef.current = pt;
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPointRef.current = null;
    stopActiveFade();
    setStrokeCount((c) => c + 1);
    emitCanvas();
    if (blindFade) {
      const ctx = canvasRef.current?.getContext('2d');
      fadeTimerRef.current = window.setTimeout(() => {
        if (ctx) initCanvas(ctx);
      }, 600);
    }
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const bctx = blindFade ? backupCanvasRef.current?.getContext('2d') : null;
    const prevUrl = historyRef.current.pop();
    if (!canvas || !ctx) return;
    if (!prevUrl) {
      initCanvas(ctx);
      if (bctx) initCanvas(bctx);
      setStrokeCount(0);
      onChange(null);
      return;
    }
    const img = new Image();
    img.onload = () => {
      if (blindFade && bctx) {
        initCanvas(bctx);
        bctx.drawImage(img, 0, 0);
        initCanvas(ctx);
      } else {
        initCanvas(ctx);
        ctx.drawImage(img, 0, 0);
      }
      const nextCount = Math.max(0, strokeCount - 1);
      setStrokeCount(nextCount);
      if (nextCount === 0 && historyRef.current.length === 0) onChange(null);
      else emitCanvas();
    };
    img.src = prevUrl;
  };

  const handleClear = () => {
    if (fadeTimerRef.current) {
      window.clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    const ctx = canvasRef.current?.getContext('2d');
    const bctx = blindFade ? backupCanvasRef.current?.getContext('2d') : null;
    if (!ctx) return;
    historyRef.current = [];
    initCanvas(ctx);
    if (bctx) initCanvas(bctx);
    setStrokeCount(0);
    setStarted(false);
    setSecondsLeft(SOFT_LIMIT_SECONDS);
    onChange(null);
  };

  const handleShare = async () => {
    const target = exportTarget();
    if (!target || !value) return;
    setShareNote(null);
    target.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], 'alibi-sketch.png', { type: 'image/png' });
      try {
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: 'My Alibi Sketch',
          });
          return;
        }
      } catch {
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'alibi-sketch.png';
      a.click();
      URL.revokeObjectURL(url);
      setShareNote('Sketch downloaded — drop it into WhatsApp!');
    }, 'image/png');
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-ink">{stepLabel}</span>
        <span className="text-[11px] font-mono text-ink-muted">
          {skipped
            ? 'Skipped'
            : started
              ? secondsLeft > 0
                ? `${secondsLeft}s guide`
                : 'Time — wrap up!'
              : '15s soft timer'}
        </span>
      </div>
      {blindFade && !skipped && (
        <p className="text-[11px] text-accent-2 leading-snug">
          Blind ink: strokes fade as you draw — your full drawing is revealed at Evening!
        </p>
      )}

      {!skipped && (
        <div className="flex flex-col items-center gap-2">
          <canvas
            ref={canvasRef}
            width={PAD_SIZE}
            height={PAD_SIZE}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerLeave={handlePointerUp}
            style={{ touchAction: 'none', backgroundColor: PAD_BG }}
            className="w-[240px] h-[240px] rounded-xl border-2 border-border cursor-crosshair shadow-inner"
          />
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {!blindFade && (
              <button
                type="button"
                disabled={strokeCount === 0}
                onClick={handleUndo}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg px-2.5 py-1 text-[11px] font-mono text-ink hover:bg-surface-alt disabled:opacity-40"
              >
                <Undo2 className="w-3 h-3" />
                Undo
              </button>
            )}
            <button
              type="button"
              disabled={strokeCount === 0}
              onClick={handleClear}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg px-2.5 py-1 text-[11px] font-mono text-ink-muted hover:text-danger disabled:opacity-40"
            >
              <Trash2 className="w-3 h-3" />
              Clear
            </button>
            {!blindFade && (
              <button
                type="button"
                disabled={!value}
                onClick={() => void handleShare()}
                className="inline-flex items-center gap-1 rounded-lg border border-accent-2/60 bg-surface-alt px-2.5 py-1 text-[11px] font-mono text-accent-2 hover:bg-accent-2/15 disabled:opacity-40"
              >
                <Share2 className="w-3 h-3" />
                Share Sketch to WhatsApp
              </button>
            )}
          </div>
          {shareNote && <p className="text-[11px] text-success">{shareNote}</p>}
        </div>
      )}

      <label className="flex items-center gap-2 text-[11px] text-ink-muted cursor-pointer pt-0.5">
        <input
          type="checkbox"
          checked={skipped}
          onChange={(e) => {
            onSkipChange(e.target.checked);
            if (e.target.checked) onChange(null);
            else if (strokeCount > 0) emitCanvas();
          }}
        />
        <span>Skip sketch this round</span>
      </label>
    </div>
  );
};

export const FakeArtistGallery: React.FC<{ sketches: SketchEntry[] }> = ({ sketches }) => {
  if (!Array.isArray(sketches) || sketches.length === 0) return null;
  return (
    <div className="space-y-1.5 border-t border-border/60 pt-2">
      <div className="text-[10px] font-mono uppercase tracking-wider text-accent-2 font-semibold">
        Sketch Gallery
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {sketches.map((s) => (
          <figure
            key={s.uid}
            className="rounded-lg border border-border bg-bg p-1.5 flex flex-col items-center gap-1"
          >
            <img
              src={s.dataUrl}
              alt={`${s.name}'s sketch`}
              className="w-full aspect-square object-contain rounded border border-border/60"
              style={{ backgroundColor: PAD_BG }}
            />
            <figcaption className="text-[11px] font-semibold text-ink truncate max-w-full">
              {s.name}
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
};
