import React, { useEffect, useRef } from 'react';
import type { ThemeId } from '../types/game';

const PALETTES: Record<ThemeId, string[]> = {
  traitors: ['#cfa852', '#57966e', '#f3ece0', '#e6c875'],
  pirates: ['#c89b3c', '#4ea8a6', '#f4ebd9', '#e5be67'],
  mafia: ['#d4a348', '#b8322f', '#f2e8cf', '#e8c474'],
};

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vRot: number;
  color: string;
  alpha: number;
}

/** Lightweight, zero-dependency canvas sparkle burst for the finale verdict & debrief. */
export const VictoryBurst: React.FC<{ theme: ThemeId }> = ({ theme }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const root = document.documentElement;
    if (
      root.getAttribute('data-plain-mode') === 'true' ||
      root.getAttribute('data-display-mode') === 'high_contrast'
    ) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.scale(dpr, dpr);

    const colors = PALETTES[theme] || PALETTES.mafia;
    const originX = width * 0.5;
    const originY = height * 0.34;
    const particles: Particle[] = Array.from({ length: 56 }, (_, i) => {
      const angle = (Math.PI * 2 * i) / 56 + (Math.random() - 0.5) * 0.35;
      const speed = 2.4 + Math.random() * 5.2;
      return {
        x: originX,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2.6,
        size: 4 + Math.random() * 4.5,
        rot: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 0.24,
        color: colors[i % colors.length],
        alpha: 1,
      };
    });

    const durationMs = 2600;
    const start = performance.now();
    let rafId = 0;

    const draw = (now: number) => {
      const elapsed = now - start;
      ctx.clearRect(0, 0, width, height);
      if (elapsed >= durationMs) return;

      const fade = Math.max(0, 1 - Math.max(0, elapsed - 1100) / (durationMs - 1100));
      for (const p of particles) {
        p.x += p.vx + Math.sin(elapsed * 0.005 + p.rot) * 0.35;
        p.y += p.vy;
        p.vy += 0.14;
        p.vx *= 0.985;
        p.rot += p.vRot;
        p.alpha = fade;

        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
        ctx.restore();
      }
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [theme]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-40 w-full h-full"
    />
  );
};
