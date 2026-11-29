import { useTranslation } from 'react-i18next';
import { tokens } from '../../tailwind.config';
import type { VerdictCode } from './Badge';

const RING_COLOR: Record<VerdictCode, string> = {
  go: tokens.go,
  caution: tokens.caution,
  no_go: tokens.nogo,
  unknown: tokens.muted,
};

/** Score ring 0..100. Greyed out when stale; the number is always printed (never colour alone). */
export function ScoreRing({
  score,
  verdict,
  stale = false,
  size = 96,
}: {
  score: number | null;
  verdict: VerdictCode;
  stale?: boolean;
  size?: number;
}) {
  const { t } = useTranslation();
  const r = 42;
  const c = 2 * Math.PI * r;
  const value = score ?? 0;
  const color = stale || score === null ? tokens['line-strong'] : RING_COLOR[verdict];
  const label = score === null ? t('summit.noScore') : t('summit.scoreLabel', { score: value });
  return (
    <div
      role="img"
      aria-label={stale ? `${label} — ${t('summit.staleShort')}` : label}
      className={`relative shrink-0 ${stale ? 'opacity-60 grayscale' : ''}`}
      style={{ width: size, height: size }}
      data-testid="score-ring"
      data-stale={stale ? 'true' : 'false'}
    >
      <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
        <circle cx="50" cy="50" r={r} fill="none" stroke={tokens.line} strokeWidth="10" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${(c * value) / 100} ${c}`}
          transform="rotate(-90 50 50)"
        />
      </svg>
      <span
        aria-hidden="true"
        className="absolute inset-0 flex items-center justify-center font-mono text-2xl font-bold text-ink"
      >
        {score ?? '–'}
      </span>
    </div>
  );
}
