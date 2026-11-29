import type { Config } from 'tailwindcss';

/**
 * Design tokens — PLAN.md §8 (approved canvas). Do not change without the owning task / human gate.
 */
export const tokens = {
  bg: '#F3F4F0',
  surface: '#FFFFFF',
  ink: '#16201A',
  'ink-2': '#3E4943',
  muted: '#55605A',
  line: '#D6DBD3',
  'line-strong': '#C5CCC3',
  accent: '#155E4B',
  'accent-hover': '#0E4436',
  'accent-soft': '#E4EFEA',
  go: '#1B6E45',
  'go-soft': '#E3F1E8',
  'go-text': '#145A37',
  caution: '#9A5B00',
  'caution-soft': '#FBEFD9',
  'caution-text': '#6B3F00',
  nogo: '#B42318',
  'nogo-soft': '#FDE7E4',
  'nogo-text': '#8E1B12',
  emergency: '#C2410C',
  'steep-1': '#B9D8C2',
  'steep-1-line': '#7FB38F',
  'steep-2': '#E9B949',
  'steep-3': '#D9621A',
  'steep-4': '#7A1B12',
  'help-bg': '#0F1512',
  'help-surface': '#18211C',
  'help-line': '#2C3A32',
  'help-text': '#F2F5F0',
  'help-muted': '#A9B5AD',
  'help-accent': '#8FD3B6',
} as const;

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: tokens,
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      fontWeight: {
        normal: '400',
        medium: '500',
        semibold: '600',
        bold: '700',
        extrabold: '800',
      },
      borderRadius: {
        control: '8px',
        button: '10px',
        card: '12px',
        panel: '14px',
        pill: '999px',
      },
      maxWidth: { page: '1440px' },
      height: { tabbar: '72px' },
      spacing: { tabbar: '72px' },
      minHeight: { touch: '44px' },
      minWidth: { touch: '44px' },
      flex: {
        side: '1 1 340px',
        content: '999 1 560px',
      },
    },
  },
  plugins: [],
};

export default config;
