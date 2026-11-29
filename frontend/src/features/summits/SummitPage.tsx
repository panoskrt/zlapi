import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useSearchParams } from 'react-router';
import type { Schemas } from '../../api/client';
import {
  addDays,
  daysBetween,
  formatDay,
  formatDateTime,
  formatNumber,
  formatTime,
  todayInAthens,
} from '../../lib/format';
import { useLanguage, useLocalized } from '../../lib/i18n';
import { MapCanvas } from '../../map/MapCanvas';
import { useTrip } from '../../state/trip';
import { useConfig } from '../config/api';
import { useSavedSummits, useToggleSummit } from '../saved/api';
import { Icon, type IconName } from '../../ui/Icon';
import {
  Disclaimer,
  ErrorState,
  LoadingBlock,
  ScoreRing,
  Sources,
  VERDICT_TONE,
  VerdictBadge,
  Warnings,
} from '../../ui/domain';
import {
  Badge,
  Button,
  Card,
  CardTitle,
  LinkButton,
  Notice,
  cx,
  type Tone,
} from '../../ui/primitives';
import {
  useSummit,
  useSummitWindow,
  useSummitWindows,
  type Factor,
  type SummitWindow,
} from './api';

const FACTOR_ICON: Record<Factor['code'], IconName> = {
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

function DateStrip({
  id,
  selected,
  onSelect,
}: {
  id: string;
  selected: string;
  onSelect: (d: string) => void;
}) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const cfg = useConfig();
  const today = todayInAthens();
  const dates = useMemo(() => Array.from({ length: 5 }, (_, i) => addDays(today, i)), [today]);
  const windows = useSummitWindows(id, dates);
  return (
    <div
      role="radiogroup"
      aria-label={t('decide.summit.dates')}
      className="grid grid-cols-5 gap-1.5 sm:gap-2"
    >
      {dates.map((d, i) => {
        const w = windows[i]?.data;
        const beyond = daysBetween(today, d) >= cfg.client.forecastHorizonDays;
        const active = d === selected;
        return (
          <button
            key={d}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onSelect(d)}
            className={cx(
              'flex min-h-[72px] flex-col items-center justify-center gap-1 rounded-card border px-1 py-2 text-center transition-colors',
              active
                ? 'border-accent bg-accent-soft'
                : 'border-line bg-surface hover:border-accent',
            )}
          >
            <span className="text-[11px] font-semibold text-ink-2">
              {i === 0 ? t('decide.summit.today') : formatDay(d, lang)}
            </span>
            {w ? (
              <VerdictBadge verdict={w.verdict} size="sm" />
            ) : beyond ? (
              <Badge size="sm" icon={false}>
                {t('decide.summit.seasonal')}
              </Badge>
            ) : (
              <span className="h-5 w-12 animate-pulse rounded-pill bg-line" />
            )}
          </button>
        );
      })}
    </div>
  );
}

function VerdictHero({ w }: { w: SummitWindow }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const tone = VERDICT_TONE[w.verdict];
  const climatology = w.kind === 'climatology';
  return (
    <Card
      className={cx(
        'overflow-hidden',
        w.stale
          ? 'border-line'
          : tone === 'go'
            ? 'border-go/30'
            : tone === 'caution'
              ? 'border-caution/30'
              : tone === 'nogo'
                ? 'border-nogo/30'
                : '',
      )}
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
        {climatology ? (
          <span className="flex h-28 w-28 shrink-0 items-center justify-center rounded-pill bg-bg text-accent">
            <Icon name="calendar" size={40} />
          </span>
        ) : (
          <ScoreRing score={w.score} verdict={w.verdict} stale={w.stale} />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {climatology ? (
              <Badge tone="accent" icon="calendar">
                {t('decide.summit.seasonalOutlook')}
              </Badge>
            ) : (
              <VerdictBadge verdict={w.verdict} />
            )}
            {w.stale ? (
              <Badge tone="caution" icon="clock">
                {t('decide.summit.staleBadge')}
              </Badge>
            ) : null}
          </div>
          <p className="mt-2 text-xl font-bold leading-snug">
            {t(`headline.${w.headline}`, { defaultValue: t('headline.summit.mixed_conditions') })}
          </p>
          {w.bestWindow ? (
            <p className="mt-2 inline-flex items-center gap-2 rounded-control bg-go-soft px-2.5 py-1 text-sm font-semibold text-go-text">
              <Icon name="clock" size={16} />
              {t('decide.summit.bestWindow', {
                from: formatTime(w.bestWindow.start, lang),
                to: formatTime(w.bestWindow.end, lang),
              })}
            </p>
          ) : !climatology ? (
            <p className="mt-2 text-sm text-ink-2">{t('decide.summit.noWindow')}</p>
          ) : null}
          {w.stale ? (
            <p className="mt-2 text-sm text-caution-text">{t('decide.summit.staleBody')}</p>
          ) : null}
          {climatology ? (
            <p className="mt-2 text-sm text-ink-2">{t('decide.summit.climatologyBody')}</p>
          ) : null}
        </div>
      </div>
      <div className="mt-4">
        <Disclaimer />
      </div>
    </Card>
  );
}

function Climatology({ c }: { c: NonNullable<SummitWindow['climatology']> }) {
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

function Hourly({ w }: { w: SummitWindow }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const inBest = (time: string) =>
    w.bestWindow ? time >= w.bestWindow.start && time < w.bestWindow.end : false;
  const n = (v: number, d = 0) => formatNumber(v, lang, d);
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
                  <td className="px-2 py-2 text-right">{n(h.windChillC, 1)}°</td>
                  <td className="px-2 py-2 text-right">{n(h.windKmh)}</td>
                  <td
                    className={cx(
                      'px-2 py-2 text-right',
                      h.gustKmh > 70
                        ? 'font-bold text-nogo-text'
                        : h.gustKmh > 50
                          ? 'text-caution-text'
                          : '',
                    )}
                  >
                    {n(h.gustKmh)}
                  </td>
                  <td className="px-2 py-2 text-right">{n(h.precipMm, 1)}</td>
                  <td
                    className={cx(
                      'px-4 py-2 text-right sm:px-5',
                      h.stormPct > 40
                        ? 'font-bold text-nogo-text'
                        : h.stormPct > 20
                          ? 'text-caution-text'
                          : '',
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

/** One summit's go / no-go window for one date (§9 /summits/:id). */
export function SummitPage() {
  const { t } = useTranslation();
  const lang = useLanguage();
  const loc = useLocalized();
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const trip = useTrip();
  const today = todayInAthens();
  const requested = params.get('date');
  const date = requested && requested >= today ? requested : trip.date >= today ? trip.date : today;
  const summit = useSummit(id);
  const win = useSummitWindow(id, date);
  const saved = useSavedSummits();
  const toggle = useToggleSummit();
  const isSaved = Boolean(saved.data?.some((s) => s.id === id));

  const setDate = (d: string) =>
    setParams((p) => ({ ...Object.fromEntries(p), date: d }), { replace: true });

  if (summit.isError)
    return <ErrorState error={summit.error} onRetry={() => void summit.refetch()} />;
  const s = summit.data?.summit;

  return (
    <div className="space-y-5">
      <LinkButton to="/summits" variant="ghost" size="sm" icon="left">
        {t('decide.summit.back')}
      </LinkButton>
      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
                {t('decide.summit.eyebrow')}
              </p>
              <h1 className="mt-1 text-[30px] font-extrabold leading-tight tracking-tight">
                {s ? loc(s.names) : '…'}
              </h1>
              {s ? (
                <p className="mt-0.5 text-sm text-ink-2">
                  <span className="font-mono font-semibold text-ink">
                    {formatNumber(s.altM, lang)} m
                  </span>{' '}
                  · {loc(s.region)}
                </p>
              ) : null}
            </div>
            {s ? (
              <Button
                icon="bookmark"
                variant={isSaved ? 'primary' : 'secondary'}
                aria-pressed={isSaved}
                onClick={() =>
                  toggle.mutate({
                    summit: {
                      id: s.id,
                      names: s.names,
                      altM: s.altM,
                      savedAt: new Date().toISOString(),
                    },
                    saved: isSaved,
                  })
                }
              >
                {isSaved ? t('decide.summit.saved') : t('decide.summit.save')}
              </Button>
            ) : null}
          </div>

          {id ? <DateStrip id={id} selected={date} onSelect={setDate} /> : null}
          <p className="text-sm text-ink-2">
            {t('decide.summit.forDate', { date: formatDay(date, lang) })} ·{' '}
            {t('decide.summit.windowHours')}
          </p>

          {win.isPending ? (
            <Card>
              <LoadingBlock lines={4} />
            </Card>
          ) : win.isError ? (
            <ErrorState error={win.error} onRetry={() => void win.refetch()} />
          ) : (
            <>
              <VerdictHero w={win.data} />
              {win.data.kind === 'climatology' ? (
                win.data.climatology ? (
                  <Climatology c={win.data.climatology} />
                ) : (
                  <Notice icon="info">{t('decide.summit.noClimatology')}</Notice>
                )
              ) : (
                <>
                  <Card>
                    <CardTitle icon="info">{t('decide.summit.whyTitle')}</CardTitle>
                    <ul className="divide-y divide-line">
                      {win.data.factors.map((f) => (
                        <li key={f.code} className="flex items-center gap-3 py-2.5">
                          <span
                            className={cx(
                              'h-2.5 w-2.5 shrink-0 rounded-pill',
                              STATUS_DOT[f.status],
                            )}
                            aria-hidden="true"
                          />
                          <Icon
                            name={FACTOR_ICON[f.code]}
                            size={18}
                            className="shrink-0 text-muted"
                          />
                          <span className="min-w-0 flex-1 text-sm font-medium">
                            {t(`factor.${f.code}`)}
                          </span>
                          <span className="font-mono text-sm">
                            <FactorValue f={f} />
                          </span>
                          <Badge tone={STATUS_TONE[f.status]} size="sm" icon={false}>
                            {t(`status.${f.status}`)}
                            {f.penalty > 0 ? ` −${f.penalty}` : ''}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  </Card>
                  <Hourly w={win.data} />
                </>
              )}
              <Warnings codes={win.data.meta.warnings} />
              <p className="text-xs text-muted">
                {win.data.forecastIssuedAt
                  ? t('decide.summit.issued', {
                      time: formatDateTime(win.data.forecastIssuedAt, lang),
                    })
                  : null}
              </p>
              <Sources meta={win.data.meta} />
            </>
          )}
        </div>

        <aside className="space-y-4">
          {s ? (
            <Card className="overflow-hidden p-0 sm:p-0">
              <MapCanvas
                className="h-64"
                label={t('decide.summit.mapLabel')}
                points={[
                  { id: s.id, kind: 'summit', position: [s.lon, s.lat], label: loc(s.names) },
                ]}
                center={[s.lon, s.lat]}
                zoom={11.5}
              />
            </Card>
          ) : null}
          <Card>
            <CardTitle icon="route">{t('decide.summit.nextTitle')}</CardTitle>
            <p className="text-sm text-ink-2">
              {trip.polyline ? t('decide.summit.nextWithTrip') : t('decide.summit.nextNoTrip')}
            </p>
            <div className="mt-3 grid gap-2">
              {trip.polyline ? (
                <LinkButton
                  to="/briefing"
                  variant="primary"
                  icon="file"
                  onClick={() => {
                    trip.setDate(date);
                    if (id) trip.setSummit(id);
                  }}
                >
                  {t('decide.summit.toBriefing')}
                </LinkButton>
              ) : (
                <LinkButton to="/plan" variant="primary" icon="route">
                  {t('decide.summit.toPlan')}
                </LinkButton>
              )}
              {s ? (
                <LinkButton to={`/safety?lat=${s.lat}&lon=${s.lon}&alt=${s.altM}`} icon="paw">
                  {t('decide.summit.toSafety')}
                </LinkButton>
              ) : null}
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
