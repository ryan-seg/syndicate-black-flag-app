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

export async function stylizeUploadedAvatar(file: File, theme: ThemeId): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = 200;
  canvas.height = 200;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const minSide = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - minSide) / 2;
  const sy = (bitmap.height - minSide) / 2;
  ctx.drawImage(bitmap, sx, sy, minSide, minSide, 0, 0, 200, 200);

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
      // Sepia ink wanted poster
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

  return canvas.toDataURL('image/jpeg', 0.86);
}
