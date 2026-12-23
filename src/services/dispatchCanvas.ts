import { THEMES } from '../config/themes';
import { PublicGameState, ThemeId, ToneId } from '../types/game';
import type { DispatchPayload } from './dispatchPayload';

export type { DispatchPayload } from './dispatchPayload';
export { buildDispatchPayload } from './dispatchPayload';

const W = 900;
const H = 620;
/** Rendered at 2x so text stays sharp after WhatsApp recompresses the image. */
const SCALE = 2;
const MONO = '"Courier Prime", "Courier New", Courier, monospace';
const SERIF = 'Georgia, "Times New Roman", serif';

interface Look {
  paper: string;
  ink: string;
  frameOuter: string;
  frameInner: string;
  meta: string;
  stamp: string;
  footer: string;
  dayWord: string;
  ruled: boolean;
}

const LOOKS: Record<ThemeId, Look> = {
  // Aged newsprint
  mafia: {
    paper: '#e8dcc2',
    ink: '#1d1a16',
    frameOuter: '#1d1a16',
    frameInner: '#1d1a16',
    meta: '#8b2422',
    stamp: '#a62626',
    footer: '#5c5144',
    dayWord: 'DAY',
    ruled: true,
  },
  // Weathered parchment / captain's log
  pirates: {
    paper: '#dfcca4',
    ink: '#2d1c0c',
    frameOuter: '#3d2814',
    frameInner: '#9b7430',
    meta: '#1c425e',
    stamp: '#7c1e1e',
    footer: '#5c4a30',
    dayWord: 'VOYAGE DAY',
    ruled: false,
  },
  // Castle letter: cream card with green and gold
  traitors: {
    paper: '#efe8d8',
    ink: '#16201d',
    frameOuter: '#1e3a32',
    frameInner: '#b8933f',
    meta: '#942937',
    stamp: '#942937',
    footer: '#4f5f58',
    dayWord: 'DAY',
    ruled: false,
  },
};

/** Waits for web fonts so the first render doesn't use fallback metrics. */
export async function fontsReady(): Promise<void> {
  try {
    await (document as any).fonts?.ready;
  } catch {
    // ignore
  }
}

export function renderDispatchCanvas(
  game: PublicGameState,
  themeId: ThemeId,
  tone: ToneId,
  payload: DispatchPayload
): HTMLCanvasElement {
  const themeCopy = THEMES[themeId]?.copy[tone] ?? THEMES.mafia.copy.pg;
  const look = LOOKS[themeId] ?? LOOKS.mafia;
  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(SCALE, SCALE);

  ctx.fillStyle = look.paper;
  ctx.fillRect(0, 0, W, H);
  if (look.ruled) {
    ctx.strokeStyle = 'rgba(30, 24, 18, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 0; i < H; i += 6) {
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(W, i);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = look.frameOuter;
  ctx.lineWidth = 6;
  ctx.strokeRect(24, 24, W - 48, H - 48);
  ctx.strokeStyle = look.frameInner;
  ctx.lineWidth = 2;
  ctx.strokeRect(34, 34, W - 68, H - 68);

  // Masthead
  ctx.fillStyle = look.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `bold 20px ${MONO}`;
  ctx.fillText(fitOneLine(ctx, themeCopy.dispatchHeader, 780), W / 2, 74);
  ctx.strokeStyle = look.ink;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(60, 92);
  ctx.lineTo(W - 60, 92);
  ctx.stroke();

  // Headline: shrink to fit rather than chopping names mid-word
  let size = 42;
  ctx.font = `bold ${size}px ${SERIF}`;
  while (size > 26 && ctx.measureText(payload.headline).width > 780) {
    size -= 2;
    ctx.font = `bold ${size}px ${SERIF}`;
  }
  ctx.fillText(fitOneLine(ctx, payload.headline, 780), W / 2, 148);

  ctx.font = `bold 18px ${MONO}`;
  ctx.fillStyle = look.meta;
  ctx.fillText(
    `${look.dayWord} ${game.day}${payload.hideMeter ? '' : `  •  ${themeCopy.dangerMeterName.toUpperCase()}: ${game.dangerMeter}%`}`,
    W / 2,
    190
  );

  // Body: wrap by measured width; shrink if needed so nothing runs into the stamp or footer
  const left = 68;
  const maxWidth = W - left * 2;
  const top = 248;
  const bottom = 452;
  ctx.textAlign = 'left';
  ctx.fillStyle = look.ink;
  let fontSize = 24;
  let layout: string[][] = [];
  for (; fontSize >= 17; fontSize -= 2) {
    ctx.font = `${fontSize}px ${MONO}`;
    layout = payload.bodyLines.map((l) => wrapByWidth(ctx, l, maxWidth));
    const lh = Math.round(fontSize * 1.4);
    const height = layout.reduce((h, ls) => h + ls.length * lh + 8, 0);
    if (height <= bottom - top + lh) break;
  }
  fontSize = Math.max(fontSize, 17);
  ctx.font = `${fontSize}px ${MONO}`;
  const lh = Math.round(fontSize * 1.4);
  let y = top;
  outer: for (const para of layout) {
    for (let i = 0; i < para.length; i++) {
      if (y > bottom) break outer;
      const last = y + lh > bottom && (i < para.length - 1 || para !== layout[layout.length - 1]);
      ctx.fillText(last ? fitOneLine(ctx, `${para[i]}…`, maxWidth) : para[i], left, y);
      y += lh;
    }
    y += 8;
  }

  // Tilted ink stamp, sized to its text
  ctx.save();
  ctx.translate(700, 505);
  ctx.rotate(-0.12);
  ctx.font = `bold 28px ${MONO}`;
  const stampW = Math.max(200, ctx.measureText(payload.stampText).width + 48);
  ctx.strokeStyle = look.stamp;
  ctx.lineWidth = 5;
  ctx.strokeRect(-stampW / 2, -30, stampW, 60);
  ctx.fillStyle = look.stamp;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(payload.stampText, 0, 2);
  ctx.restore();

  // Footer
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = look.footer;
  ctx.font = `15px ${MONO}`;
  ctx.fillText(`Alibi • ${themeCopy.brandTitle} — open the app to make your move`, W / 2, 568);

  return canvas;
}

function fitOneLine(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

function wrapByWidth(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const next = current ? `${current} ${w}` : w;
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines.map((l) => fitOneLine(ctx, l, maxWidth));
}

export function formatWhatsAppText(
  game: PublicGameState,
  themeId: ThemeId,
  tone: ToneId,
  payload: DispatchPayload
): string {
  const copy = THEMES[themeId]?.copy[tone] ?? THEMES.mafia.copy.pg;
  // WhatsApp treats * _ ~ as formatting: strip them from player-written text inside bold runs
  const plain = (s: string) => s.replace(/[*_~]/g, '');
  return [
    `*${plain(copy.dispatchHeader)}*`,
    `*${plain(payload.headline)}*`,
    payload.hideMeter ? `Day ${game.day}` : `Day ${game.day} | ${copy.dangerMeterName}: ${game.dangerMeter}%`,
    '',
    ...payload.bodyLines.map((l) => `• ${l}`),
    '',
    `[${payload.stampText}] — Open Alibi to make your move.`,
  ].join('\n');
}
