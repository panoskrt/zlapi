import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useSearchParams } from 'react-router';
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
import { useRouteView } from '../plan/useRouteView';
import { useSavedSummits, useToggleSummit } from '../saved/api';
import { Icon } from '../../ui/Icon';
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
import { Badge, Button, Card, CardTitle, LinkButton, cx } from '../../ui/primitives';
import { DayWeather } from './DayWeather';
import { SuggestedRoutes } from './SuggestedRoutes';
import { WeatherDetailsBody } from './WeatherDetails';
import {
  useSummit,
  useSummitWindow,
  useSummitWindows,
  type SuggestedRoute,
  type SummitWindow,
} from './api';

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
      // Phones: a sideways-scrolling row, so the verdict and weather lines are never squeezed.
      className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 sm:mx-0 sm:grid sm:grid-cols-5 sm:gap-2 sm:overflow-visible sm:px-0 sm:pb-0"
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
              'flex min-h-[112px] w-24 shrink-0 flex-col items-center justify-start gap-1.5 rounded-card border px-1 py-2 text-center transition-colors sm:w-auto',
              active
                ? 'border-accent bg-accent-soft'
                : 'border-line bg-surface hover:border-accent',
            )}
          >
            <span className="text-[11px] font-semibold text-ink-2">
              {i === 0 ? t('decide.summit.today') : formatDay(d, lang)}
            </span>
            {w ? (
              <>
                <VerdictBadge verdict={w.verdict} size="sm" />
                <DayWeather w={w} />
              </>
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
  const [picked, setPicked] = useState<SuggestedRoute | null>(null);
  // A route picked for another summit (navigating between summits) is not shown.
  const route = picked && summit.data?.summit.id === id ? picked : null;
  const labels = useMemo(() => ({ start: t('plan.map.start'), end: t('plan.map.end') }), [t]);
  const routeView = useRouteView(route?.analysis, labels);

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
              <WeatherDetailsBody w={win.data} />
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
                route={routeView?.segments ?? null}
                points={[
                  ...(routeView?.start
                    ? [
                        {
                          id: 'start',
                          kind: 'start' as const,
                          position: routeView.start,
                          label: route ? loc(route.start.names) : '',
                        },
                      ]
                    : []),
                  { id: s.id, kind: 'summit', position: [s.lon, s.lat], label: loc(s.names) },
                ]}
                fit={routeView?.bounds ?? null}
                fitKey={route?.start.id ?? ''}
                center={[s.lon, s.lat]}
                zoom={11.5}
              />
            </Card>
          ) : null}
          {s ? (
            <SuggestedRoutes summit={s} selectedId={route?.start.id ?? null} onSelect={setPicked} />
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
