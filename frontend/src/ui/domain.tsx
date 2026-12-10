import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { Schemas } from '../api/client';
import { ApiError, errorCode } from '../api/errors';
import { formatDateTime } from '../lib/format';
import { useLanguage } from '../lib/i18n';
import { Icon } from './Icon';
import { Badge, Button, Notice, Skeleton, Spinner, cx, type Tone } from './primitives';

export type Verdict = Schemas['Verdict'];
export type Band = Schemas['Band'];

export const VERDICT_TONE: Record<Verdict, Tone> = {
  go: 'go',
  caution: 'caution',
  no_go: 'nogo',
  unknown: 'neutral',
};

export function VerdictBadge({ verdict, size }: { verdict: Verdict; size?: 'sm' | 'md' }) {
  const { t } = useTranslation();
  return (
    <Badge
      tone={VERDICT_TONE[verdict]}
      icon={verdict === 'unknown' ? 'info' : undefined}
      size={size}
    >
      {t(`verdict.${verdict}`)}
    </Badge>
  );
}

const RING: Record<Verdict, string> = {
  go: '#1B6E45',
  caution: '#9A5B00',
  no_go: '#B42318',
  unknown: '#55605A',
};

/** Go/no-go score ring; greyed out when stale or unknown. The number is always shown as text. */
export function ScoreRing({
  score,
  verdict,
  stale,
  size = 112,
}: {
  score: number | null;
  verdict: Verdict;
  stale?: boolean;
  size?: number;
}) {
  const { t } = useTranslation();
  const r = 42;
  const c = 2 * Math.PI * r;
  const pct = score === null ? 0 : Math.max(0, Math.min(100, score)) / 100;
  const color = stale ? '#A6AEA8' : RING[verdict];
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
        <circle cx="50" cy="50" r={r} fill="none" stroke="#E7EAE4" strokeWidth="9" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={`${c * pct} ${c}`}
          transform="rotate(-90 50 50)"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className={cx(
            'font-mono text-3xl font-bold leading-none',
            stale ? 'text-muted' : 'text-ink',
          )}
        >
          {score ?? '–'}
        </span>
        <span className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
          {t('ui.scoreOf100')}
        </span>
      </div>
    </div>
  );
}

export const BAND_COLOR: Record<Band, string> = {
  lt10: '#B9D8C2',
  '10to25': '#E9B949',
  '25to40': '#D9621A',
  gt40: '#7A1B12',
};
export const BAND_LINE_COLOR: Record<Band, string> = {
  lt10: '#7FB38F',
  '10to25': '#E9B949',
  '25to40': '#D9621A',
  gt40: '#7A1B12',
};
export const BANDS: Band[] = ['lt10', '10to25', '25to40', 'gt40'];

export function SteepnessBar({ shares }: { shares: { band: Band; sharePct: number }[] }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const fmt = (v: number) =>
    new Intl.NumberFormat(lang === 'el' ? 'el-GR' : 'en-GB', { maximumFractionDigits: 0 }).format(
      v,
    );
  return (
    <div>
      <div
        className="flex h-3 overflow-hidden rounded-pill bg-line"
        role="img"
        aria-label={shares
          .map((s) => `${t(`steepness.band.${s.band}`)}: ${fmt(s.sharePct)}%`)
          .join(', ')}
      >
        {shares.map((s) =>
          s.sharePct > 0 ? (
            <div key={s.band} style={{ width: `${s.sharePct}%`, background: BAND_COLOR[s.band] }} />
          ) : null,
        )}
      </div>
      <ul className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
        {BANDS.map((b) => {
          const share = shares.find((s) => s.band === b)?.sharePct ?? 0;
          return (
            <li key={b} className="flex items-center gap-1.5 text-ink-2">
              <span
                className="h-2.5 w-2.5 rounded-sm"
                style={{ background: BAND_COLOR[b] }}
                aria-hidden="true"
              />
              <span>{t(`steepness.band.${b}`)}</span>
              <span className="ml-auto font-mono text-ink sm:ml-0">{fmt(share)}%</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Next to every go/no-go score and rescue estimate (§7.2). Text comes from i18n (H1). */
export function Disclaimer({ compact, dark }: { compact?: boolean; dark?: boolean }) {
  const { t } = useTranslation();
  return (
    <p
      className={cx(
        'flex gap-2 text-xs leading-relaxed',
        dark ? 'text-help-muted' : 'text-muted',
        compact ? '' : 'rounded-control border border-dashed p-2.5',
        dark ? 'border-help-line' : 'border-line-strong',
      )}
    >
      <Icon name="info" size={14} className="mt-0.5 shrink-0" />
      <span>
        <strong className={dark ? 'text-help-text' : 'text-ink-2'}>
          {t('disclaimer.shortTitle')}
        </strong>{' '}
        {t('disclaimer.short')}{' '}
        <Link
          to="/disclaimer"
          className={cx(
            'font-semibold underline underline-offset-2',
            dark ? 'text-help-accent' : 'text-accent',
          )}
        >
          {t('disclaimer.readMore')}
        </Link>
      </span>
    </p>
  );
}

/** Attribution wherever upstream data is displayed (§7.2). */
export function Sources({
  meta,
  dark,
}: {
  meta: Schemas['Meta'] | undefined | null;
  dark?: boolean;
}) {
  const { t } = useTranslation();
  const lang = useLanguage();
  if (!meta) return null;
  return (
    <p className={cx('text-[11px] leading-relaxed', dark ? 'text-help-muted' : 'text-muted')}>
      <span className="font-semibold">{t('sources.label')}:</span>{' '}
      {meta.sources.map((s, i) => (
        <span key={s.name}>
          {i > 0 ? ' · ' : ''}
          <a
            href={s.url}
            target="_blank"
            rel="noreferrer"
            className="underline decoration-dotted underline-offset-2 hover:text-accent"
          >
            © {s.name}
          </a>{' '}
          ({s.licence})
        </span>
      ))}
      {' · '}
      {t('sources.updated', { time: formatDateTime(meta.dataUpdatedAt, lang) })}
      {meta.provisional ? ` · ${t('sources.provisional')}` : ''}
    </p>
  );
}

export function Warnings({
  codes,
  dark,
}: {
  codes: readonly string[] | undefined;
  dark?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const list = (codes ?? []).filter((c, i, a) => a.indexOf(c) === i);
  if (list.length === 0) return null;
  return (
    <ul
      className={cx(
        'space-y-1.5 rounded-control border p-3 text-xs',
        dark
          ? 'border-help-line bg-help-surface text-help-text'
          : 'border-caution/25 bg-caution-soft text-caution-text',
      )}
      aria-label={t('warnings.label')}
    >
      {list.map((code) => (
        <li key={code} className="flex gap-2">
          <Icon name="alert" size={14} className="mt-0.5 shrink-0" />
          <span>
            {i18n.exists(`warnings.${code}`)
              ? t(`warnings.${code}`)
              : t('warnings.generic', { code })}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Human message for an API/parse error code. */
export function useErrorMessage(): (error: unknown) => string {
  const { t, i18n } = useTranslation();
  return (error) => {
    const code =
      error instanceof Error && 'code' in error && typeof error.code === 'string'
        ? error.code
        : errorCode(error);
    return i18n.exists(`errors.${code}`) ? t(`errors.${code}`) : t('errors.unknown');
  };
}

/** Exactly what failed: the server's reason, the error code and the HTTP status. */
export function ErrorDetails({ error }: { error: unknown }) {
  const { t } = useTranslation();
  if (!(error instanceof ApiError)) {
    return error instanceof Error && error.message ? (
      <span className="mt-1.5 block font-mono text-xs opacity-80">{error.message}</span>
    ) : null;
  }
  const status = error.status > 0 ? ` · HTTP ${String(error.status)}` : '';
  return (
    <span className="mt-1.5 block text-xs opacity-80">
      {error.detail ? (
        <span className="block">
          {t('state.errorDetail')}: {error.detail}
        </span>
      ) : null}
      <span className="block font-mono">
        {error.code}
        {status}
      </span>
    </span>
  );
}

export function ErrorState({
  error,
  onRetry,
  title,
}: {
  error: unknown;
  onRetry?: () => void;
  title?: ReactNode;
}) {
  const { t } = useTranslation();
  const message = useErrorMessage();
  return (
    <Notice
      tone="nogo"
      icon="alert"
      title={title ?? t('state.errorTitle')}
      action={
        onRetry ? (
          <Button size="sm" icon="route" onClick={onRetry}>
            {t('actions.retry')}
          </Button>
        ) : undefined
      }
    >
      {message(error)}
      <ErrorDetails error={error} />
    </Notice>
  );
}

export function LoadingBlock({ lines = 3, label }: { lines?: number; label?: string }) {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={label ?? t('state.loading')} className="space-y-2.5">
      <p className="flex items-center gap-2 text-sm text-muted">
        <Spinner size={16} />
        {label ?? t('state.loading')}
      </p>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cx('h-4', i === lines - 1 ? 'w-2/3' : 'w-full')} />
      ))}
    </div>
  );
}

export const RISK_TONE: Record<string, Tone> = {
  low: 'go',
  moderate: 'caution',
  high: 'nogo',
  high_if_close: 'nogo',
  rockfall: 'caution',
};
