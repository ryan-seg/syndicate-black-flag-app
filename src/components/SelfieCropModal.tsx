import React, { useEffect, useRef, useState } from 'react';
import { Move, X, ZoomIn, ZoomOut } from 'lucide-react';
import { CropSource, stylizeCroppedAvatar } from '../services/avatarFilter';
import type { ThemeId } from '../types/game';

interface SelfieCropModalProps {
  file: File | null;
  theme: ThemeId;
  onCancel: () => void;
  onConfirm: (dataUrl: string) => void;
}

const VIEWPORT = 240;

export const SelfieCropModal: React.FC<SelfieCropModalProps> = ({
  file,
  theme,
  onCancel,
  onConfirm,
}) => {
  const [source, setSource] = useState<CropSource | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number }>({ w: 240, h: 240 });
  const [loadError, setLoadError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);

  useEffect(() => {
    if (!file) {
      setSource(null);
      setPreviewUrl(null);
      setLoadError(null);
      return;
    }
    const objUrl = URL.createObjectURL(file);
    setPreviewUrl(objUrl);
    setSource(null);
    setLoadError(null);
    setZoom(1);
    setPanX(0);
    setPanY(0);

    let cancelled = false;
    const loadViaImg = () => {
      const img = new Image();
      img.onload = () => {
        if (!cancelled) {
          setSource(img);
          setDims({ w: img.naturalWidth || img.width || 240, h: img.naturalHeight || img.height || 240 });
        }
      };
      img.onerror = () => {
        if (!cancelled) {
          setLoadError('Could not read this photo format. Try a JPEG/PNG photo or screenshot.');
        }
      };
      img.src = objUrl;
    };

    if (typeof createImageBitmap === 'function') {
      createImageBitmap(file)
        .then((bmp) => {
          if (!cancelled) {
            setSource(bmp);
            setDims({ w: bmp.width || 240, h: bmp.height || 240 });
          }
        })
        .catch(loadViaImg);
    } else {
      loadViaImg();
    }

    return () => {
      cancelled = true;
      URL.revokeObjectURL(objUrl);
    };
  }, [file]);

  if (!file || !previewUrl) return null;

  const w = dims.w;
  const h = dims.h;
  const minSide = Math.min(w, h);
  const cropSize = minSide / zoom;
  const scale = VIEWPORT / cropSize;
  const dispW = w * scale;
  const dispH = h * scale;
  const maxShiftX = Math.max(0, (dispW - VIEWPORT) / 2);
  const maxShiftY = Math.max(0, (dispH - VIEWPORT) / 2);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startPanX: panX,
      startPanY: panY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const nextPanX =
      maxShiftX > 0 ? Math.max(-1, Math.min(1, dragRef.current.startPanX + dx / maxShiftX)) : 0;
    const nextPanY =
      maxShiftY > 0 ? Math.max(-1, Math.min(1, dragRef.current.startPanY + dy / maxShiftY)) : 0;
    setPanX(nextPanX);
    setPanY(nextPanY);
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handleApply = () => {
    if (!source) return;
    const dataUrl = stylizeCroppedAvatar(source, { zoom, panX, panY }, theme);
    if (dataUrl) onConfirm(dataUrl);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-4 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-ink">Crop &amp; Zoom Selfie</h3>
            <p className="text-[11px] text-ink-muted flex items-center gap-1">
              <Move className="w-3 h-3 text-accent-2" />
              Drag photo to frame your face
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel crop"
            className="rounded-lg p-1.5 text-ink-muted hover:text-ink hover:bg-bg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex justify-center">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ width: VIEWPORT, height: VIEWPORT }}
            className="relative overflow-hidden rounded-xl border-2 border-accent-2 bg-bg touch-none select-none cursor-grab active:cursor-grabbing"
          >
            <img
              src={previewUrl}
              alt="Crop preview"
              draggable={false}
              style={{
                position: 'absolute',
                width: `${dispW}px`,
                height: `${dispH}px`,
                left: '50%',
                top: '50%',
                maxWidth: 'none',
                transform: `translate(calc(-50% + ${panX * maxShiftX}px), calc(-50% + ${panY * maxShiftY}px))`,
              }}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-mono text-ink-muted">
            <span>Zoom</span>
            <span>{zoom.toFixed(1)}×</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.2).toFixed(2))))}
              aria-label="Zoom out"
              className="rounded-lg border border-border bg-bg p-1.5 text-ink hover:bg-surface-alt"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="flex-1 accent-[var(--color-accent-2)]"
            />
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3, Number((z + 0.2).toFixed(2))))}
              aria-label="Zoom in"
              className="rounded-lg border border-border bg-bg p-1.5 text-ink hover:bg-surface-alt"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>
        </div>

        {loadError && (
          <div className="rounded-lg border border-danger/50 bg-danger/10 px-3 py-2 text-xs text-danger">
            {loadError}
          </div>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-lg border border-border bg-bg py-2 text-xs font-mono text-ink-muted hover:text-ink"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!source}
            onClick={handleApply}
            className="flex-1 rounded-lg bg-accent text-white py-2 text-xs font-semibold disabled:opacity-50"
          >
            Apply &amp; Stylise
          </button>
        </div>
      </div>
    </div>
  );
};
