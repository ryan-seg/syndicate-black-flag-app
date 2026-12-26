import type { ThemeId } from '../types/game';

export function generatePresetAvatar(name: string, theme: ThemeId): string {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const initials = name
    .split(/\s+/)
    .map((p) => p[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase() || '?';

  if (theme === 'mafia') {
    ctx.fillStyle = '#25221d';
    ctx.fillRect(0, 0, 160, 160);
    // Mugshot height lines
    ctx.strokeStyle = 'rgba(242, 232, 207, 0.16)';
    ctx.lineWidth = 1;
    for (let y = 20; y < 160; y += 18) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(160, y);
      ctx.stroke();
    }
    ctx.fillStyle = '#f2e8cf';
    ctx.font = 'bold 54px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, 80, 74);

    // Placard
    ctx.fillStyle = '#141311';
    ctx.fillRect(16, 120, 128, 26);
    ctx.strokeStyle = '#d4a348';
    ctx.strokeRect(16, 120, 128, 26);
    ctx.fillStyle = '#f2e8cf';
    ctx.font = 'bold 11px monospace';
    ctx.fillText(name.slice(0, 14).toUpperCase(), 80, 134);
  } else if (theme === 'traitors') {
    ctx.fillStyle = '#13221d';
    ctx.fillRect(0, 0, 160, 160);
    ctx.strokeStyle = '#cfa852';
    ctx.lineWidth = 5;
    ctx.strokeRect(8, 8, 144, 144);
    ctx.strokeStyle = 'rgba(207, 168, 82, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(16, 16, 128, 128);
    ctx.fillStyle = '#f3ece0';
    ctx.font = 'bold 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, 80, 74);

    ctx.fillStyle = '#cfa852';
    ctx.font = 'bold 11px monospace';
    ctx.fillText(name.slice(0, 14).toUpperCase(), 80, 132);
  } else {
    ctx.fillStyle = '#e5d4b3';
    ctx.fillRect(0, 0, 160, 160);
    ctx.strokeStyle = '#5d4224';
    ctx.lineWidth = 5;
    ctx.strokeRect(6, 6, 148, 148);
    ctx.fillStyle = '#2c1d0e';
    ctx.font = 'bold 52px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, 80, 72);

    ctx.fillStyle = '#5d4224';
    ctx.font = 'bold 11px Georgia, serif';
    ctx.fillText('WANTED', 80, 128);
    ctx.font = 'bold 12px monospace';
    ctx.fillText(name.slice(0, 14).toUpperCase(), 80, 143);
  }

  return canvas.toDataURL('image/png');
}

export interface SelfieCropParams {
  zoom: number; // 1.0 to 3.0
  panX: number; // -1.0 to 1.0
  panY: number; // -1.0 to 1.0
}

export type CropSource = ImageBitmap | HTMLImageElement | HTMLCanvasElement;

function getSourceDims(src: CropSource): { width: number; height: number } {
  if ('naturalWidth' in src) {
    return {
      width: src.naturalWidth || src.width || 200,
      height: src.naturalHeight || src.height || 200,
    };
  }
  return { width: src.width || 200, height: src.height || 200 };
}

export function stylizeCroppedAvatar(
  source: CropSource,
  crop: SelfieCropParams,
  theme: ThemeId
): string {
  const canvas = document.createElement('canvas');
  canvas.width = 200;
  canvas.height = 200;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const dims = getSourceDims(source);
  const zoom = Math.max(1, Math.min(3, crop.zoom || 1));
  const panX = Math.max(-1, Math.min(1, crop.panX || 0));
  const panY = Math.max(-1, Math.min(1, crop.panY || 0));

  const minSide = Math.min(dims.width, dims.height);
  const cropSize = minSide / zoom;
  const maxPanX = Math.max(0, (dims.width - cropSize) / 2);
  const maxPanY = Math.max(0, (dims.height - cropSize) / 2);

  const sx = Math.max(0, Math.min(dims.width - cropSize, (dims.width - cropSize) / 2 - panX * maxPanX));
  const sy = Math.max(0, Math.min(dims.height - cropSize, (dims.height - cropSize) / 2 - panY * maxPanY));

  ctx.drawImage(source, sx, sy, cropSize, cropSize, 0, 0, 200, 200);

  const imgData = ctx.getImageData(0, 0, 200, 200);
  const data = imgData.data;

  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    if (theme === 'mafia') {
      // High-contrast monochrome halftone feel
      const contrast = lum > 122 ? Math.min(255, lum * 1.18) : Math.max(0, lum * 0.72);
      data[i] = contrast;
      data[i + 1] = contrast * 0.96;
      data[i + 2] = contrast * 0.88;
    } else {
      // Sepia ink wanted poster / Castle portrait
      data[i] = Math.min(255, lum * 1.08 + 22);
      data[i + 1] = Math.min(255, lum * 0.92 + 12);
      data[i + 2] = Math.min(255, lum * 0.68);
    }
  }
  ctx.putImageData(imgData, 0, 0);

  if (theme === 'pirates') {
    ctx.strokeStyle = '#4a3219';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 190, 190);
  } else {
    ctx.strokeStyle = '#d4a348';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 194, 194);
  }

  let dataUrl = canvas.toDataURL('image/jpeg', 0.84);
  if (dataUrl.length > 200_000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.68);
  }
  return dataUrl;
}

export async function stylizeUploadedAvatar(file: File, theme: ThemeId): Promise<string> {
  try {
    const bitmap = await createImageBitmap(file);
    return stylizeCroppedAvatar(bitmap, { zoom: 1, panX: 0, panY: 0 }, theme);
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed to load image'));
        el.src = url;
      });
      return stylizeCroppedAvatar(img, { zoom: 1, panX: 0, panY: 0 }, theme);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

/**
 * Prepares an optional Day 0 Evidence Locker object photo:
 * center-crops to 320x320 square (stripping EXIF and aspect ratio), applies a gentle uniform tint,
 * and compresses cleanly so it fits well inside RTDB limits while staying clearly recognisable.
 */
export async function stylizeEvidencePhotoWithCrop(
  file: File,
  theme: ThemeId
): Promise<{ imageDataUrl: string; macroCropDataUrl: string }> {
  const draw = (src: CropSource): { imageDataUrl: string; macroCropDataUrl: string } => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 320;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { imageDataUrl: '', macroCropDataUrl: '' };
    const dims = getSourceDims(src);
    const side = Math.min(dims.width, dims.height);
    const sx = Math.max(0, (dims.width - side) / 2);
    const sy = Math.max(0, (dims.height - side) / 2);
    ctx.drawImage(src, sx, sy, side, side, 0, 0, 320, 320);

    // Gentle theme wash so photos feel part of the dossier while keeping objects readable
    const tint =
      theme === 'mafia'
        ? 'rgba(30, 26, 22, 0.14)'
        : theme === 'pirates'
          ? 'rgba(112, 74, 34, 0.16)'
          : 'rgba(62, 52, 38, 0.14)';
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, 320, 320);

    let dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    if (dataUrl.length > 160_000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.62);
    }

    // Bake a real zoomed crop (134x134 from the 320x320 square, ~2.4x zoom) so uncropped pixels stay off public/
    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = 256;
    cropCanvas.height = 256;
    const cctx = cropCanvas.getContext('2d');
    let macroCropDataUrl = '';
    if (cctx) {
      const cropSize = 134;
      const maxOffset = 320 - cropSize;
      const cx = Math.floor(maxOffset * (0.2 + Math.random() * 0.6));
      const cy = Math.floor(maxOffset * (0.2 + Math.random() * 0.6));
      cctx.drawImage(canvas, cx, cy, cropSize, cropSize, 0, 0, 256, 256);
      macroCropDataUrl = cropCanvas.toDataURL('image/jpeg', 0.78);
      if (macroCropDataUrl.length >= 120_000) {
        macroCropDataUrl = cropCanvas.toDataURL('image/jpeg', 0.58);
      }
    }

    return { imageDataUrl: dataUrl, macroCropDataUrl };
  };

  try {
    const bitmap = await createImageBitmap(file);
    return draw(bitmap);
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = url;
      });
      return draw(img);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

export async function stylizeEvidencePhoto(file: File, theme: ThemeId): Promise<string> {
  const { imageDataUrl } = await stylizeEvidencePhotoWithCrop(file, theme);
  return imageDataUrl;
}
