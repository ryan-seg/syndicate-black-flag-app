import React, { useEffect, useRef, useState } from 'react';
import { Copy, Download, Share2, X } from 'lucide-react';
import {
  DispatchPayload,
  fontsReady,
  formatWhatsAppText,
  renderDispatchCanvas,
} from '../services/dispatchCanvas';
import { GameBundle } from '../types/game';

interface DispatchModalProps {
  open: boolean;
  onClose: () => void;
  bundle: GameBundle;
  payload: DispatchPayload;
}

export const DispatchModal: React.FC<DispatchModalProps> = ({
  open,
  onClose,
  bundle,
  payload,
}) => {
  const [imageUrl, setImageUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fontsReady().then(() => {
      if (cancelled) return;
      const canvas = renderDispatchCanvas(
        bundle.public,
        bundle.config.theme,
        bundle.config.tone,
        payload
      );
      canvasRef.current = canvas;
      setImageUrl(canvas.toDataURL('image/png'));
    });
    return () => {
      cancelled = true;
    };
  }, [open, bundle.public, bundle.config.theme, bundle.config.tone, payload]);

  if (!open) return null;

  const waText = formatWhatsAppText(
    bundle.public,
    bundle.config.theme,
    bundle.config.tone,
    payload
  );

  const handleShare = async () => {
    if (!canvasRef.current) return;
    canvasRef.current.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], `dispatch-day-${bundle.public.day}.png`, {
        type: 'image/png',
      });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: payload.headline,
            text: waText,
          });
          return;
        } catch (err) {
          // The person closed the share sheet: don't download a file they didn't ask for
          if ((err as Error)?.name === 'AbortError') return;
        }
      }
      handleDownload();
    });
  };

  const handleDownload = () => {
    if (!imageUrl) return;
    const a = document.createElement('a');
    a.href = imageUrl;
    a.download = `dispatch-day-${bundle.public.day}.png`;
    a.click();
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(waText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-bg p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">WhatsApp Visual Dispatch</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg border border-border bg-surface text-ink-muted"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {imageUrl && (
          <img
            src={imageUrl}
            alt="Dispatch preview"
            className="w-full rounded-lg border border-border"
          />
        )}

        <div className="grid grid-cols-3 gap-2 text-xs font-semibold">
          <button
            type="button"
            onClick={handleShare}
            className="flex items-center justify-center gap-1.5 rounded-lg bg-accent text-white py-2.5"
          >
            <Share2 className="w-4 h-4" /> Share
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-border bg-surface py-2.5"
          >
            <Download className="w-4 h-4" /> Save PNG
          </button>
          <button
            type="button"
            onClick={handleCopyText}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-border bg-surface py-2.5"
          >
            <Copy className="w-4 h-4" /> {copied ? 'Copied!' : 'Copy Text'}
          </button>
        </div>
      </div>
    </div>
  );
};
