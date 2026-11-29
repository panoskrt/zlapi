import { useTranslation } from 'react-i18next';
import { tokens } from '../../../tailwind.config';
import { VerdictBadge } from '../../components/Badge';
import { Card } from '../../components/Card';
import { Disclaimer } from '../../components/Disclaimer';
import { ScoreRing } from '../../components/ScoreRing';
import { useLanguage } from '../../lib/i18n';
import { formatDateTime, formatNumber, formatTime } from '../../lib/format';
import type { Factor, SummitWindow } from './api';

export const FIRE_LEVELS = ['very_low', 'low', 'moderate', 'high', 'very_high', 'extreme'] as const;

const STATUS_COLOR: Record<Factor['status'], string> = {
  ok: tokens.go,
  caution: tokens.caution,
  bad: tokens.nogo,
  unknown: tokens.muted,
};

/** Treats a window as stale if the server says so, or if a cached copy outlived `staleAfterHours`. */
export function isWindowStale(
  w: SummitWindow,
  fetchedAt: number,
  staleAfterHours: number,
  now: number = Date.now(),
): boolean {
  if (w.kind !== 'forecast') return false;
  return w.stale || now - fetchedAt > staleAfterHours * 3_600_000;
}

export function VerdictCard({
  window: w,
  stale,
  compact = false,
}: {
  window: SummitWindow;
  stale: boolean;
  compact?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = useLanguage();
  const climatology = w.kind === 'climatology';
  const headlineKey = `headline.${w.headline}`;
  return (
    <Card as="section" className={compact ? '' : 'p-5'}>
      <div className="flex items-center gap-4">
        {climatology ? null : <ScoreRing score={w.score} verdict={w.verdict} stale={stale} />}
        <div className="min-w-0">
          {climatology ? (
            <p className="text-lg font-bold" data-testid="seasonal-outlook">
              {t('summit.seasonalOutlook')}
            </p>
          ) : (
            <div
              className="flex flex-wrap items-center gap-2"
              data-stale={stale ? 'true' : undefined}
            >
              <VerdictBadge verdict={w.verdict} className="text-sm" muted={stale} />
              <span
                className={`text-lg font-bold ${stale ? 'text-ink-2 line-through decoration-1' : ''}`}
                data-testid="verdict-text"
              >
                {t(`summit.verdictText.${w.verdict}`)}
              </span>
            </div>
          )}
          <p className="mt-1 text-sm text-ink-2" data-testid="headline">
            {i18n.exists(headlineKey) ? t(headlineKey) : t('headline.summit.mixed_conditions')}
          </p>
        </div>
      </div>
      {stale ? (
        <p
          role="status"
          className="mt-3 rounded-control border border-caution bg-caution-soft px-3 py-2 text-sm text-caution-text"
          data-testid="stale-message"
        >
          {t('summit.stale', {
            time: w.forecastIssuedAt ? formatDateTime(w.forecastIssuedAt, lang) : '–',
          })}
        </p>
      ) : null}
      {climatology ? (
        <p className="mt-3 text-sm text-ink-2">{t('summit.climatologyNote')}</p>
      ) : null}
      <div className="mt-3">
        <Disclaimer />
      </div>
    </Card>
  );
}

export function factorValue(f: Factor, t: (k: string) => string, lang: 'el' | 'en'): string {
  if (f.value === null) return t('summit.factor.noData');
  if (f.code === 'fire') {
    const level = FIRE_LEVELS[Math.round(f.value)];
    return level ? t(`fire.level.${level}`) : t('summit.factor.noData');
  }
  const digits = Math.abs(f.value) < 10 && !Number.isInteger(f.value) ? 1 : 0;
  return `${formatNumber(f.value, lang, digits)} ${f.unit}`;
}

export function FactorList({ factors }: { factors: Factor[] }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  return (
    <Card title={t('summit.why')} titleId="why-title">
      <ul className="divide-y divide-line" data-testid="factor-list">
        {factors.map((f) => (
          <li key={f.code} className="flex items-center gap-3 py-2 text-sm" data-factor={f.code}>
            <span
              aria-hidden="true"
              className="inline-block h-3 w-3 shrink-0 rounded-pill"
              style={{ background: STATUS_COLOR[f.status] }}
            />
            <span className="min-w-0 flex-1">
              <span className="font-semibold">{t(`factor.${f.code}`)}</span>
              <span className="ml-2 text-ink-2">{t(`status.${f.status}`)}</span>
              {f.penalty > 0 ? (
                <span className="ml-2 text-xs text-muted">
                  {t('summit.factor.penalty', { penalty: f.penalty })}
                </span>
              ) : null}
            </span>
            <span className="font-mono font-semibold">{factorValue(f, t, lang)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function HourlyTable({ window: w }: { window: SummitWindow }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const best = w.bestWindow;
  const inBest = (time: string) => {
    if (!best) return false;
    const x = Date.parse(time);
    return x >= Date.parse(best.start) && x < Date.parse(best.end);
  };
  return (
    <Card
      title={t('summit.hourly.title', { alt: formatNumber(w.summit.altM, lang) })}
      titleId="hourly-title"
    >
      {best ? (
        <p className="mb-2 text-sm">
          <span className="rounded-pill bg-go-soft px-2 py-0.5 font-semibold text-go-text">
            {t('summit.hourly.best')}
          </span>{' '}
          <span className="font-mono">
            {formatTime(best.start, lang)}–{formatTime(best.end, lang)}
          </span>
        </p>
      ) : (
        <p className="mb-2 text-sm text-ink-2">{t('summit.hourly.noBest')}</p>
      )}
      {/* Focusable so keyboard users can scroll the table on narrow screens. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-labelledby="hourly-title">
        <table className="w-full min-w-[480px] text-sm">
          <caption className="sr-only">{t('summit.hourly.caption')}</caption>
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase text-muted">
              <th scope="col" className="py-1.5 pr-2">
                {t('summit.hourly.time')}
              </th>
              <th scope="col" className="py-1.5 pr-2">
                {t('summit.hourly.temp')}
              </th>
              <th scope="col" className="py-1.5 pr-2">
                {t('summit.hourly.chill')}
              </th>
              <th scope="col" className="py-1.5 pr-2">
                {t('summit.hourly.wind')}
              </th>
              <th scope="col" className="py-1.5 pr-2">
                {t('summit.hourly.gust')}
              </th>
              <th scope="col" className="py-1.5 pr-2">
                {t('summit.hourly.precip')}
              </th>
              <th scope="col" className="py-1.5">
                {t('summit.hourly.storm')}
              </th>
            </tr>
          </thead>
          <tbody className="font-mono">
            {w.hourly.map((h) => {
              const hit = inBest(h.time);
              return (
                <tr
                  key={h.time}
                  className={`border-b border-line ${hit ? 'bg-go-soft' : ''}`}
                  data-best={hit ? 'true' : undefined}
                >
                  <th scope="row" className="py-1.5 pr-2 text-left font-semibold">
                    {formatTime(h.time, lang)}
                    {hit ? <span className="sr-only"> — {t('summit.hourly.best')}</span> : null}
                    {hit ? (
                      <span aria-hidden="true" className="ml-1 text-go-text">
                        ●
                      </span>
                    ) : null}
                  </th>
                  <td className="py-1.5 pr-2">{formatNumber(h.tempC, lang, 1)}°</td>
                  <td className="py-1.5 pr-2">{formatNumber(h.windChillC, lang, 1)}°</td>
                  <td className="py-1.5 pr-2">{formatNumber(h.windKmh, lang)}</td>
                  <td className="py-1.5 pr-2">{formatNumber(h.gustKmh, lang)}</td>
                  <td className="py-1.5 pr-2">{formatNumber(h.precipMm, lang, 1)}</td>
                  <td className="py-1.5">{formatNumber(h.stormPct, lang)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted">{t('summit.hourly.units')}</p>
    </Card>
  );
}

export function ClimatologyCard({ window: w }: { window: SummitWindow }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const c = w.climatology;
  if (!c) return null;
  const rows = [
    { key: 'tempMax', values: c.tempMaxC, unit: '°C' },
    { key: 'windMax', values: c.windMaxKmh, unit: 'km/h' },
  ];
  return (
    <Card title={t('summit.climatology.title')} titleId="clim-title">
      <table className="w-full text-sm">
        <caption className="sr-only">{t('summit.climatology.title')}</caption>
        <thead>
          <tr className="text-left text-xs uppercase text-muted">
            <td className="py-1.5" />
            <th scope="col" className="py-1.5">
              {t('summit.climatology.p10')}
            </th>
            <th scope="col" className="py-1.5">
              {t('summit.climatology.p50')}
            </th>
            <th scope="col" className="py-1.5">
              {t('summit.climatology.p90')}
            </th>
          </tr>
        </thead>
        <tbody className="font-mono">
          {rows.map((r) => (
            <tr key={r.key} className="border-t border-line">
              <th scope="row" className="py-1.5 text-left font-sans font-semibold">
                {t(`summit.climatology.${r.key}`)}
              </th>
              {r.values.map((v, i) => (
                <td key={i} className="py-1.5">
                  {formatNumber(v, lang, 0)} {r.unit}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
