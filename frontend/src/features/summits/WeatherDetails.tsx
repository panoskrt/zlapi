import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Schemas } from '../../api/client';
import { formatNumber, formatTime } from '../../lib/format';
import { useLanguage } from '../../lib/i18n';
import { Icon, type IconName } from '../../ui/Icon';
import { Badge, Card, CardTitle, Notice, Stat, cx, type Tone } from '../../ui/primitives';
// The same rules the backend scores with (PLAN §11.5), so the explanations never drift from the score.
import scoringJson from '@data/scoring.json';
import type { Factor, SummitWindow } from './api';

interface Pair {
  caution: number;
  bad: number;
}
interface Scoring {
  verdict: { go: number; caution: number };
  penalties: {
    freezing_level: Pair & { cautionWithinM: number };
    wind_chill: Pair & { cautionBelowC: number; badBelowC: number };
    gusts: Pair & { cautionAboveKmh: number; badAboveKmh: number };
    storm: Pair & { cautionAbovePct: number; badAbovePct: number };
    fire: { high: number; very_high: number; extreme: number };
    visibility: Pair & { cautionBelowM: number; badBelowM: number };
    precip: Pair & { cautionAboveMmh: number; badAboveMmh: number };
  };
  hardStops: { stormAbovePct: number; gustsAboveKmh: number };
}
export const scoring = scoringJson as unknown as Scoring;

const HARD_STOP_HEADLINES = new Set([
  'summit.thunderstorms',
  'summit.dangerous_wind',
  'summit.extreme_fire',
]);

export const FACTOR_ICON: Record<Factor['code'], IconName> = {
  freezing_level: 'thermometer',
  wind_chill: 'thermometer',
  gusts: 'wind',
  storm: 'alert',
  fire: 'flame',
  visibility: 'globe',
  precip: 'water',
};
const STATUS_TONE: Record<Schemas['Status'], Tone> = {
  ok: 'go',
  caution: 'caution',
  bad: 'nogo',
  unknown: 'neutral',
};
const STATUS_DOT: Record<Schemas['Status'], string> = {
  ok: 'bg-go',
  caution: 'bg-caution',
  bad: 'bg-nogo',
  unknown: 'bg-line-strong',
};
const FIRE_LEVELS = ['very_low', 'low', 'moderate', 'high', 'very_high', 'extreme'] as const;

/** Interpolation values for each factor's rule sentence (`factorRule.<code>`). */
function ruleValues(code: Factor['code']): Record<string, number> {
  const p = scoring.penalties;
  switch (code) {
    case 'freezing_level':
      return { within: p.freezing_level.cautionWithinM };
    case 'wind_chill':
      return { caution: p.wind_chill.cautionBelowC, bad: p.wind_chill.badBelowC };
    case 'gusts':
      return {
        caution: p.gusts.cautionAboveKmh,
        bad: p.gusts.badAboveKmh,
        stop: scoring.hardStops.gustsAboveKmh,
      };
    case 'storm':
      return {
        caution: p.storm.cautionAbovePct,
        bad: p.storm.badAbovePct,
        stop: scoring.hardStops.stormAbovePct,
      };
    case 'fire':
      return {};
    case 'visibility':
      return { caution: p.visibility.cautionBelowM, bad: p.visibility.badBelowM };
    case 'precip':
      return { caution: p.precip.cautionAboveMmh, bad: p.precip.badAboveMmh };
  }
}

function FactorValue({ f }: { f: Factor }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  if (f.value === null) return <span className="text-muted">{t('status.unknown')}</span>;
  if (f.code === 'fire')
    return <>{t(`fire.level.${FIRE_LEVELS[Math.round(f.value)] ?? 'unavailable'}`)}</>;
  return (
    <>
      {formatNumber(f.value, lang, f.unit === '°C' || f.unit === 'mm/h' ? 1 : 0)}
      <span className="ml-0.5 text-xs text-muted">{f.unit}</span>
    </>
  );
}

/** Each factor with its worst value, the rule it was judged by, and the points it cost. */
export function ScoreBreakdown({ w }: { w: SummitWindow }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const deducted = w.factors.reduce((sum, f) => sum + f.penalty, 0);
  const hardStop = HARD_STOP_HEADLINES.has(w.headline);
  return (
    <Card>
      <CardTitle icon="info">{t('decide.summit.whyTitle')}</CardTitle>
      <p className="text-sm text-ink-2">{t('weather.breakdown.intro')}</p>
      <ul className="mt-2 divide-y divide-line">
        {w.factors.map((f) => (
          <li key={f.code} className="flex gap-3 py-3">
            <span
              className={cx('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-pill', STATUS_DOT[f.status])}
              aria-hidden="true"
            />
            <Icon name={FACTOR_ICON[f.code]} size={18} className="mt-0.5 shrink-0 text-muted" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-sm font-medium">{t(`factor.${f.code}`)}</span>
                <span className="font-mono text-sm">
                  <FactorValue f={f} />
                </span>
                <span className="ml-auto flex items-center gap-2">
                  <Badge tone={STATUS_TONE[f.status]} size="sm" icon={false}>
                    {t(`status.${f.status}`)}
                    {f.penalty > 0 ? ` −${f.penalty}` : ''}
                  </Badge>
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {t(
                  `weather.rule.${f.code}`,
                  Object.fromEntries(
                    Object.entries(ruleValues(f.code)).map(([k, v]) => [
                      k,
                      formatNumber(v, lang, Number.isInteger(v) ? 0 : 1),
                    ]),
                  ),
                )}
              </p>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2 rounded-control bg-bg px-3 py-2 text-sm">
        <span className="font-medium">{t('weather.breakdown.total')}</span>
        <span className="font-mono font-semibold">
          {t('weather.breakdown.math', {
            deducted: formatNumber(deducted, lang),
            score: w.score === null ? '–' : formatNumber(w.score, lang),
          })}
        </span>
      </div>
      <p className="mt-2 text-xs text-muted">
        {t('weather.breakdown.scale', {
          go: scoring.verdict.go,
          caution: scoring.verdict.caution,
        })}
      </p>
      {hardStop ? (
        <div className="mt-3">
          <Notice tone="nogo" icon="alert">
            {t('weather.breakdown.hardStop')}
          </Notice>
        </div>
      ) : null}
    </Card>
  );
}

/** Whole-day extremes from the hourly forecast. */
export function DayAtAGlance({ w }: { w: SummitWindow }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const h = w.hourly;
  if (h.length === 0) return null;
  const n = (v: number, d = 0) => formatNumber(v, lang, d);
  const temps = h.map((x) => x.tempC);
  const precip = h.reduce((s, x) => s + x.precipMm, 0);
  return (
    <Card>
      <CardTitle icon="sun">{t('weather.glance.title')}</CardTitle>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Stat
          icon="thermometer"
          label={t('weather.glance.temp')}
          value={`${n(Math.min(...temps))}…${n(Math.max(...temps))}`}
          unit="°C"
        />
        <Stat
          icon="thermometer"
          label={t('weather.glance.feels')}
          value={n(Math.min(...h.map((x) => x.windChillC)))}
          unit="°C"
        />
        <Stat
          icon="wind"
          label={t('weather.glance.wind')}
          value={n(Math.max(...h.map((x) => x.windKmh)))}
          unit="km/h"
        />
        <Stat
          icon="wind"
          label={t('weather.glance.gust')}
          value={n(Math.max(...h.map((x) => x.gustKmh)))}
          unit="km/h"
        />
        <Stat icon="water" label={t('weather.glance.precip')} value={n(precip, 1)} unit="mm" />
        <Stat
          icon="alert"
          label={t('weather.glance.storm')}
          value={n(Math.max(...h.map((x) => x.stormPct)))}
          unit="%"
        />
      </div>
      <p className="mt-2 text-xs text-muted">
        {t('weather.glance.note', {
          from: formatTime(h[0]?.time ?? '', lang),
          to: formatTime(h[h.length - 1]?.time ?? '', lang),
        })}
      </p>
    </Card>
  );
}

export function HourlyTable({ w }: { w: SummitWindow }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const p = scoring.penalties;
  const inBest = (time: string) =>
    w.bestWindow ? time >= w.bestWindow.start && time < w.bestWindow.end : false;
  const n = (v: number, d = 0) => formatNumber(v, lang, d);
  const level = (v: number, caution: number, bad: number) =>
    v > bad ? 'font-bold text-nogo-text' : v > caution ? 'text-caution-text' : '';
  return (
    <Card>
      <CardTitle icon="clock">{t('decide.summit.hourlyTitle')}</CardTitle>
      {/* Scrollable on narrow screens, so it must be reachable by keyboard. */}
      <div
        className="-mx-4 overflow-x-auto sm:-mx-5"
        role="region"
        aria-label={t('decide.summit.hourlyTitle')}
        // A scrollable region must be keyboard-focusable (axe scrollable-region-focusable).
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
      >
        <table className="w-full min-w-[520px] text-sm">
          <caption className="sr-only">{t('decide.summit.hourlyCaption')}</caption>
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              <th scope="col" className="px-4 py-2 text-left font-semibold sm:px-5">
                {t('decide.summit.time')}
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                {t('decide.summit.temp')}
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                {t('decide.summit.chill')}
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                {t('decide.summit.wind')}
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                {t('decide.summit.gust')}
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                {t('decide.summit.precip')}
              </th>
              <th scope="col" className="px-4 py-2 text-right font-semibold sm:px-5">
                {t('decide.summit.storm')}
              </th>
            </tr>
          </thead>
          <tbody className="font-mono">
            {w.hourly.map((h) => {
              const best = inBest(h.time);
              return (
                <tr
                  key={h.time}
                  className={cx('border-b border-line/70 last:border-0', best && 'bg-go-soft/70')}
                >
                  <th scope="row" className="px-4 py-2 text-left font-semibold sm:px-5">
                    {formatTime(h.time, lang)}
                    {best ? (
                      <span className="sr-only"> ({t('decide.summit.inBestWindow')})</span>
                    ) : null}
                  </th>
                  <td className="px-2 py-2 text-right">{n(h.tempC, 1)}°</td>
                  <td
                    className={cx(
                      'px-2 py-2 text-right',
                      h.windChillC < p.wind_chill.badBelowC
                        ? 'font-bold text-nogo-text'
                        : h.windChillC < p.wind_chill.cautionBelowC
                          ? 'text-caution-text'
                          : '',
                    )}
                  >
                    {n(h.windChillC, 1)}°
                  </td>
                  <td className="px-2 py-2 text-right">{n(h.windKmh)}</td>
                  <td
                    className={cx(
                      'px-2 py-2 text-right',
                      level(h.gustKmh, p.gusts.cautionAboveKmh, p.gusts.badAboveKmh),
                    )}
                  >
                    {n(h.gustKmh)}
                  </td>
                  <td
                    className={cx(
                      'px-2 py-2 text-right',
                      level(h.precipMm, p.precip.cautionAboveMmh, p.precip.badAboveMmh),
                    )}
                  >
                    {n(h.precipMm, 1)}
                  </td>
                  <td
                    className={cx(
                      'px-4 py-2 text-right sm:px-5',
                      level(h.stormPct, p.storm.cautionAbovePct, p.storm.badAbovePct),
                    )}
                  >
                    {n(h.stormPct)}%
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted">{t('decide.summit.hourlyNote')}</p>
    </Card>
  );
}

export function Climatology({ c }: { c: NonNullable<SummitWindow['climatology']> }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const row = (label: string, v: number[], unit: string) => (
    <div className="grid grid-cols-4 items-center gap-2 py-2 text-sm">
      <span className="text-ink-2">{label}</span>
      {v.map((x, i) => (
        <span key={i} className="text-right font-mono">
          {formatNumber(x, lang, 0)}
          <span className="ml-0.5 text-xs text-muted">{unit}</span>
        </span>
      ))}
    </div>
  );
  return (
    <Card>
      <CardTitle icon="calendar">{t('decide.summit.climatologyTitle')}</CardTitle>
      <div className="grid grid-cols-4 gap-2 border-b border-line pb-2 text-right text-xs font-semibold text-muted">
        <span />
        <span>{t('decide.summit.p10')}</span>
        <span>{t('decide.summit.p50')}</span>
        <span>{t('decide.summit.p90')}</span>
      </div>
      {row(t('decide.summit.tempMax'), c.tempMaxC, '°C')}
      {row(t('decide.summit.windMax'), c.windMaxKmh, 'km/h')}
      <p className="mt-1 text-xs text-muted">{t('decide.summit.climatologyNote')}</p>
    </Card>
  );
}

/** Everything behind a summit window's score: breakdown, whole-day extremes, hour by hour. */
export function WeatherDetailsBody({ w }: { w: SummitWindow }) {
  const { t } = useTranslation();
  if (w.kind === 'climatology')
    return w.climatology ? (
      <Climatology c={w.climatology} />
    ) : (
      <Notice icon="info">{t('decide.summit.noClimatology')}</Notice>
    );
  return (
    <div className="space-y-4">
      <ScoreBreakdown w={w} />
      <DayAtAGlance w={w} />
      <HourlyTable w={w} />
    </div>
  );
}

/** A "Weather details" disclosure for places that only show the score (the briefing). */
export function WeatherDetailsToggle({ w }: { w: SummitWindow }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className="no-print inline-flex min-h-touch items-center gap-2 rounded-button border border-line bg-surface px-3 text-sm font-semibold text-ink hover:border-accent"
      >
        <Icon name="right" size={16} className={cx('transition-transform', open && 'rotate-90')} />
        {open ? t('weather.toggle.hide') : t('weather.toggle.show')}
      </button>
      <div id={panelId} hidden={!open} className="mt-3">
        {open ? <WeatherDetailsBody w={w} /> : null}
      </div>
    </div>
  );
}
