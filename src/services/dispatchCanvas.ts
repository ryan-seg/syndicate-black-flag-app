import { THEMES } from '../config/themes';
import { PublicGameState, ThemeId, ToneId } from '../types/game';

export interface DispatchPayload {
  headline: string;
  bodyLines: string[];
  stampText: string;
}

export function renderDispatchCanvas(
  game: PublicGameState,
  themeId: ThemeId,
  tone: ToneId,
  payload: DispatchPayload
): HTMLCanvasElement {
  const themeCopy = THEMES[themeId].copy[tone];
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 620;
  const ctx = canvas.getContext('2d')!;

  if (themeId === 'mafia') {
    // Aged newsprint / manila card
    ctx.fillStyle = '#e8dcc2';
    ctx.fillRect(0, 0, 900, 620);

    // Subtle paper grain lines
    ctx.strokeStyle = 'rgba(30, 24, 18, 0.08)';
    for (let i = 0; i < 620; i += 6) {
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(900, i);
      ctx.stroke();
    }

    ctx.strokeStyle = '#1d1a16';
    ctx.lineWidth = 6;
    ctx.strokeRect(24, 24, 852, 572);
    ctx.lineWidth = 2;
    ctx.strokeRect(34, 34, 832, 552);

    ctx.fillStyle = '#1d1a16';
    ctx.font = 'bold 20px "Courier Prime", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(themeCopy.dispatchHeader, 450, 74);

    ctx.beginPath();
    ctx.moveTo(60, 92);
    ctx.lineTo(840, 92);
    ctx.stroke();

    ctx.font = 'bold 42px Georgia, serif';
    ctx.fillText(payload.headline.slice(0, 38), 450, 148);

    ctx.font = 'bold 18px "Courier Prime", monospace';
    ctx.fillStyle = '#8b2422';
    ctx.fillText(
      `DAY ${game.day}  •  ${themeCopy.dangerMeterName.toUpperCase()}: ${game.dangerMeter}%`,
      450,
      192
    );
  } else {
    // Weathered parchment / Captain's Log
    ctx.fillStyle = '#dfcca4';
    ctx.fillRect(0, 0, 900, 620);

    ctx.strokeStyle = '#3d2814';
    ctx.lineWidth = 8;
    ctx.strokeRect(20, 20, 860, 580);
    ctx.strokeStyle = '#9b7430';
    ctx.lineWidth = 2;
    ctx.strokeRect(34, 34, 832, 552);

    ctx.fillStyle = '#2d1c0c';
    ctx.font = 'bold 20px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(themeCopy.dispatchHeader, 450, 74);

    ctx.font = 'bold 40px Georgia, serif';
    ctx.fillText(payload.headline.slice(0, 38), 450, 145);

    ctx.font = 'bold 18px "Courier Prime", monospace';
    ctx.fillStyle = '#1c425e';
    ctx.fillText(
      `VOYAGE DAY ${game.day}  •  ${themeCopy.dangerMeterName.toUpperCase()}: ${game.dangerMeter}%`,
      450,
      188
    );
  }

  // Body lines
  ctx.textAlign = 'left';
  ctx.fillStyle = '#1c1814';
  ctx.font = '24px "Courier Prime", monospace';
  let y = 250;
  payload.bodyLines.forEach((line) => {
    const wrapped = wrapText(line, 52);
    wrapped.forEach((wl) => {
      ctx.fillText(wl, 68, y);
      y += 34;
    });
    y += 10;
  });

  // Tilted ink stamp
  ctx.save();
  ctx.translate(710, 480);
  ctx.rotate(-0.18);
  ctx.strokeStyle = themeId === 'mafia' ? '#a62626' : '#7c1e1e';
  ctx.lineWidth = 5;
  ctx.strokeRect(-110, -34, 220, 68);
  ctx.fillStyle = themeId === 'mafia' ? '#a62626' : '#7c1e1e';
  ctx.font = 'bold 28px "Courier Prime", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(payload.stampText, 0, 2);
  ctx.restore();

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#5c5144';
  ctx.font = '15px "Courier Prime", monospace';
  ctx.fillText(`Alibi • ${themeCopy.brandTitle} — Open the app to cast your move`, 450, 565);

  return canvas;
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length > maxChars) {
      if (current) lines.push(current.trim());
      current = w;
    } else {
      current = (current + ' ' + w).trim();
    }
  }
  if (current) lines.push(current.trim());
  return lines;
}

export function formatWhatsAppText(
  game: PublicGameState,
  themeId: ThemeId,
  tone: ToneId,
  payload: DispatchPayload
): string {
  const copy = THEMES[themeId].copy[tone];
  return [
    `*ALIBI — ${copy.dispatchHeader}*`,
    `*${payload.headline}*`,
    `Day ${game.day} | ${copy.dangerMeterName}: ${game.dangerMeter}%`,
    '',
    ...payload.bodyLines.map((l) => `• ${l}`),
    '',
    `[${payload.stampText}] — Open Alibi to act.`,
  ].join('\n');
}
