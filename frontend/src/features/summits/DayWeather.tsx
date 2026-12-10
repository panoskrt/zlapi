import { useTranslation } from 'react-i18next';
import { formatNumber } from '../../lib/format';
import { useLanguage } from '../../lib/i18n';
import { Icon, type IconName } from '../../ui/Icon';
import type { SummitWindow } from './api';

export interface DaySummary {
  kind: 'forecast' | 'climatology';
  tempMinC: number;
  tempMaxC: number;
  gustKmh: number;
  precipMm: number;
}

/**
 * The day at the summit in four numbers. Forecast: extremes and total over the scored hours (the same
 * 08:00–16:00 hours the verdict uses). Climatology: the median (p50) daily max temperature and wind.
 */
export function summarizeDay(w: SummitWindow): DaySummary | null {
  const h = w.hourly;
  if (h.length > 0) {
    const temps = h.map((x) => x.tempC);
    return {
      kind: 'forecast',
      tempMinC: Math.min(...temps),
      tempMaxC: Math.max(...temps),
      gustKmh: Math.max(...h.map((x) => x.gustKmh)),
      precipMm: h.reduce((s, x) => s + x.precipMm, 0),
    };
  }
  const c = w.climatology;
  const temp = c?.tempMaxC[1];
  const wind = c?.windMaxKmh[1];
  if (temp === undefined || wind === undefined) return null;
  return { kind: 'climatology', tempMinC: temp, tempMaxC: temp, gustKmh: wind, precipMm: 0 };
}

function Row({ icon, children }: { icon: IconName; children: string }) {
  return (
    <span aria-hidden="true" className="flex items-center justify-center gap-0.5 whitespace-nowrap">
      <Icon name={icon} size={11} strokeWidth={2} className="shrink-0 text-muted" />
      {children}
    </span>
  );
}

/** Compact weather lines for a day button in the summit date strip. */
export function DayWeather({ w }: { w: SummitWindow }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const s = summarizeDay(w);
  if (!s) return null;
  const n = (v: number, d = 0) => formatNumber(v, lang, d);
  const forecast = s.kind === 'forecast';
  const temp = forecast ? `${n(s.tempMinC)}…${n(s.tempMaxC)}°` : `≈${n(s.tempMaxC)}°`;
  const wind = `${forecast ? '' : '≈'}${n(s.gustKmh)} km/h`;
  const spoken = forecast
    ? t('decide.summit.dayWeather', {
        min: n(s.tempMinC),
        max: n(s.tempMaxC),
        gust: n(s.gustKmh),
        precip: n(s.precipMm, 1),
      })
    : t('decide.summit.dayClimate', { temp: n(s.tempMaxC), wind: n(s.gustKmh) });
  return (
    <span className="flex flex-col items-center gap-0.5 text-[11px] tabular-nums leading-tight text-ink-2">
      <Row icon="thermometer">{temp}</Row>
      <Row icon="wind">{wind}</Row>
      {forecast ? <Row icon="water">{`${n(s.precipMm, 1)} mm`}</Row> : null}
      <span className="sr-only">{spoken}</span>
    </span>
  );
}
