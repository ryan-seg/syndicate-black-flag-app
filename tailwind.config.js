const tint = (name) => ({ opacityValue }) =>
  // Plain classes stay a plain variable (works on every phone); only explicit tints use color-mix.
  opacityValue === undefined || opacityValue === '1' || String(opacityValue).startsWith('var(')
    ? `var(${name})`
    : `color-mix(in srgb, var(${name}) calc(${opacityValue} * 100%), transparent)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['var(--font-display)', 'system-ui', 'sans-serif'],
        body: ['var(--font-body)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
      },
      // Theme colours are CSS variables; tint() makes opacity classes like bg-danger/10 work with them.
      colors: {
        bg: tint('--color-bg'),
        surface: tint('--color-surface'),
        'surface-alt': tint('--color-surface-alt'),
        ink: tint('--color-ink'),
        'ink-muted': tint('--color-ink-muted'),
        accent: tint('--color-accent'),
        'accent-2': tint('--color-accent-2'),
        danger: tint('--color-danger'),
        success: tint('--color-success'),
        border: tint('--color-border'),
      },
    },
  },
  plugins: [],
};
