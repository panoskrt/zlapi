import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

export type Tone = 'go' | 'caution' | 'nogo' | 'neutral' | 'accent';

const TONES: Record<Tone, string> = {
  go: 'bg-go-soft text-go-text border-go',
  caution: 'bg-caution-soft text-caution-text border-caution',
  nogo: 'bg-nogo-soft text-nogo-text border-nogo',
  neutral: 'bg-bg text-ink-2 border-line-strong',
  accent: 'bg-accent-soft text-accent border-accent',
};

export function Badge({
  tone = 'neutral',
  children,
  className = '',
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-pill border px-2.5 py-0.5 text-xs font-semibold ${TONES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export type VerdictCode = 'go' | 'caution' | 'no_go' | 'unknown';

export function verdictTone(v: VerdictCode): Tone {
  if (v === 'go') return 'go';
  if (v === 'caution') return 'caution';
  if (v === 'no_go') return 'nogo';
  return 'neutral';
}

/** A verdict always carries its text label, never colour alone (PLAN §5.3). */
export function VerdictBadge({
  verdict,
  className,
  muted = false,
}: {
  verdict: VerdictCode;
  className?: string;
  /** Greyed out (e.g. stale forecast) — neutral tone that keeps text contrast. */
  muted?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Badge tone={muted ? 'neutral' : verdictTone(verdict)} className={className}>
      <span aria-hidden="true">{verdictSymbol(verdict)}</span>
      {t(`verdict.${verdict}`)}
    </Badge>
  );
}

export function verdictSymbol(v: VerdictCode): string {
  if (v === 'go') return '✓';
  if (v === 'caution') return '!';
  if (v === 'no_go') return '✕';
  return '?';
}

export type RiskCode = 'low' | 'moderate' | 'high' | 'high_if_close' | 'rockfall';

export function riskTone(r: RiskCode): Tone {
  if (r === 'high' || r === 'high_if_close') return 'nogo';
  if (r === 'moderate' || r === 'rockfall') return 'caution';
  return 'go';
}

export function RiskBadge({ risk }: { risk: RiskCode }) {
  const { t } = useTranslation();
  return <Badge tone={riskTone(risk)}>{t(`risk.${risk}`)}</Badge>;
}
