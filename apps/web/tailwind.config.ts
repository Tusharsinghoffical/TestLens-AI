import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: ['class'],
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
      },
      colors: {
        bg: 'hsl(var(--bg))',
        surface: 'hsl(var(--surface))',
        border: 'hsl(var(--border))',
        text: 'hsl(var(--text))',
        muted: 'hsl(var(--muted))',
        brand: {
          DEFAULT: 'hsl(var(--brand))',
          foreground: 'hsl(var(--brand-foreground))',
        },
        rec: 'hsl(var(--rec))',
        severity: {
          critical: 'hsl(var(--sev-critical))',
          high: 'hsl(var(--sev-high))',
          medium: 'hsl(var(--sev-medium))',
          low: 'hsl(var(--sev-low))',
          info: 'hsl(var(--sev-info))',
        },
      },
    },
  },
  plugins: [],
};

export default config;
