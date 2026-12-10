import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { Schemas } from '../../api/client';
import {
  addDays,
  formatBytes,
  formatDay,
  formatDuration,
  formatDateTime,
  formatNumber,
  formatTime,
  todayInAthens,
} from '../../lib/format';
import { useLanguage, useLocalized } from '../../lib/i18n';
import { decodeToLonLat } from '../../lib/geo/polyline';
import { bounds, measureLine, segmentLines } from '../../lib/geo/route';
import type { TileArea } from '../../lib/offline/store';
import { paddedBBox } from '../../lib/offline/tiles';
import { MapCanvas } from '../../map/MapCanvas';
import { hasBasemap } from '../../map/style';
import { useTrip, useTripHashSync } from '../../state/trip';
import { Icon, type IconName } from '../../ui/Icon';
import {
  Disclaimer,
  ErrorState,
  LoadingBlock,
  RISK_TONE,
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
  EmptyState,
  Field,
  LinkButton,
  Notice,
  cx,
  inputClass,
} from '../../ui/primitives';
import { useConfig } from '../config/api';
import { useSaveTrip } from '../saved/api';
import { WeatherDetailsToggle } from '../summits/WeatherDetails';
import { useBriefing, type Briefing } from './api';
import { SaveOfflinePanel } from './SaveOffline';

type T = ReturnType<typeof useTranslation>['t'];

/** One line naming what cost points ("Wind gusts −15 · Thunderstorm risk −20"), or that nothing did. */
function topFactors(w: NonNullable<Briefing['window']>, t: T): string {
  const hits = w.factors.filter((f) => f.penalty > 0).sort((a, b) => b.penalty - a.penalty);
  return hits.length === 0
    ? t('weather.summary.none')
    : t('weather.summary.some', {
        list: hits.map((f) => `${t(`factor.${f.code}`)} −${f.penalty}`).join(' · '),
      });
}

const SCHEDULE_ICON: Record<Schemas['ScheduleCode'], IconName> = {
  start: 'route',
  refuge: 'hut',
  highest_point: 'peak',
  turnaround: 'alert',
  sunset: 'sun',
};

function StageCard({
  step,
  title,
  icon,
  to,
  state,
  children,
}: {
  step: number;
  title: string;
  icon: IconName;
  to: string;
  state?: Schemas['SectionState'];
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Card as="article" className="flex flex-col">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[15px] font-bold">
          <span className="flex h-7 w-7 items-center justify-center rounded-pill bg-accent text-xs font-bold text-white">
            {step}
          </span>
          <Icon name={icon} size={18} className="text-accent" />
          {title}
        </h2>
        {state && state !== 'ok' ? (
          <Badge tone={state === 'degraded' ? 'caution' : 'nogo'} size="sm">
            {t(`briefing.section.${state}`)}
          </Badge>
        ) : null}
      </div>
      <div className="flex-1 text-sm">{children}</div>
      <Link
        to={to}
        className="no-print mt-3 inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
      >
        {t('briefing.details')} <Icon name="right" size={14} />
      </Link>
    </Card>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line/70 py-1.5 last:border-0">
      <span className="text-ink-2">{label}</span>
      <span className="text-right font-mono font-semibold">{children}</span>
    </div>
  );
}

function BriefingDocument({ b, name }: { b: Briefing; name: string }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const loc = useLocalized();
  const r = b.route;
  const [lo, hi] = r.time.rangeMin as [number, number];
  const tone = VERDICT_TONE[b.verdict];
  // The same species can appear in several cells along the route: keep its strongest presence once.
  const topSpecies = [
    ...new Map(
      b.wildlife
        .flatMap((w) => w.species)
        .sort((x, y) => y.presenceScore - x.presenceScore)
        .map((s) => [s.id, s] as const)
        .reverse(),
    ).values(),
  ]
    .sort((x, y) => y.presenceScore - x.presenceScore)
    .slice(0, 3);
  const start = b.schedule.find((s) => s.code === 'start')?.time;
  const herd = b.safety.find((s) => s.herdZone?.active)?.herdZone ?? b.safety[0]?.herdZone ?? null;
  const refuge = b.rescue?.nearest.find((n) => n.kind === 'refuge');
  const road = b.rescue?.nearest.find((n) => n.kind === 'roadhead');
  const line = useMemo(() => measureLine(decodeToLonLat(r.polyline), r.distanceKm), [r]);
  const segments = useMemo(() => segmentLines(line, r.segments), [line, r.segments]);
  const fit = bounds(line.coords);
  const headline = b.window
    ? t(`headline.${b.window.headline}`, { defaultValue: '' })
    : t('briefing.verdict.noWindow');

  return (
    <div className="print-compact space-y-4">
      <section
        className={cx(
          'flex flex-col gap-4 rounded-panel border p-5 sm:flex-row sm:items-center',
          tone === 'go'
            ? 'border-go/30 bg-go-soft'
            : tone === 'caution'
              ? 'border-caution/30 bg-caution-soft'
              : tone === 'nogo'
                ? 'border-nogo/30 bg-nogo-soft'
                : 'border-line bg-surface',
        )}
        aria-labelledby="verdict-title"
      >
        {b.window?.score !== undefined && b.window.score !== null ? (
          <ScoreRing score={b.window.score} verdict={b.verdict} stale={b.window.stale} size={96} />
        ) : null}
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-2">
            {t('briefing.verdict.label')}
          </p>
          <div id="verdict-title" className="mt-1 flex flex-wrap items-center gap-2">
            <span className="text-2xl font-extrabold">{t(`briefing.verdict.${b.verdict}`)}</span>
            <VerdictBadge verdict={b.verdict} />
          </div>
          {headline ? <p className="mt-1 text-sm text-ink">{headline}</p> : null}
          {b.window && b.window.kind !== 'climatology' ? (
            <p className="mt-1 text-xs text-ink-2">{topFactors(b.window, t)}</p>
          ) : null}
        </div>
      </section>
      {b.window ? <WeatherDetailsToggle w={b.window} /> : null}

      <Disclaimer />
      <Warnings codes={b.meta.warnings} />

      <div className="print-grid grid gap-4 md:grid-cols-2">
        <StageCard step={1} title={t('briefing.stage.plan')} icon="route" to="/plan">
          <Row label={t('plan.result.distance')}>{formatNumber(r.distanceKm, lang, 1)} km</Row>
          <Row label={t('plan.result.ascent')}>{formatNumber(r.ascentM, lang)} m</Row>
          <Row label={t('plan.result.timeTitle')}>
            {formatDuration(lo, t)}–{formatDuration(hi, t)}
          </Row>
          <Row label={t('plan.result.difficulty')}>{r.grade.code}</Row>
          <Row label={t('plan.result.exposedTitle')}>{r.exposed.length}</Row>
        </StageCard>

        <StageCard
          step={2}
          title={t('briefing.stage.decide')}
          icon="sun"
          to={
            b.window && b.window.summit.id !== 'route-highest-point'
              ? `/summits/${b.window.summit.id}?date=${b.window.date}`
              : '/summits'
          }
          state={b.sections.window}
        >
          {b.window ? (
            <>
              <p className="font-semibold">{loc(b.window.summit.names)}</p>
              <Row label={t('briefing.decide.score')}>{b.window.score ?? '–'}</Row>
              <Row label={t('briefing.decide.verdict')}>{t(`verdict.${b.window.verdict}`)}</Row>
              <Row label={t('briefing.decide.window')}>
                {b.window.bestWindow
                  ? `${formatTime(b.window.bestWindow.start, lang)}–${formatTime(b.window.bestWindow.end, lang)}`
                  : t('briefing.decide.noWindow')}
              </Row>
              {b.window.stale ? (
                <p className="mt-1 text-xs text-caution-text">{t('decide.summit.staleBadge')}</p>
              ) : null}
            </>
          ) : (
            <p className="text-muted">{t('briefing.decide.unavailable')}</p>
          )}
        </StageCard>

        <StageCard
          step={3}
          title={t('briefing.stage.safety')}
          icon="paw"
          to="/safety"
          state={b.sections.wildlife === 'ok' ? b.sections.fire : b.sections.wildlife}
        >
          <Row label={t('briefing.safety.fire')}>
            {b.fire ? t(`fire.level.${b.fire.level}`) : t('fire.level.unavailable')}
          </Row>
          <Row label={t('briefing.safety.herds')}>
            {herd
              ? herd.active
                ? t(`risk.${herd.risk}`)
                : t('safety.herd.offSeason')
              : t('briefing.safety.noHerd')}
          </Row>
          {topSpecies.length > 0 ? (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {topSpecies.map((s) => (
                <li key={s.id}>
                  <Badge tone={RISK_TONE[s.risk] ?? 'neutral'} size="sm" icon={false}>
                    {loc(s.names)} · {t(`presence.${s.presence}`)}
                  </Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-xs text-muted">{t('safety.species.none')}</p>
          )}
        </StageCard>

        <StageCard
          step={4}
          title={t('briefing.stage.help')}
          icon="phone"
          to="/help"
          state={b.sections.rescue}
        >
          {b.rescue ? (
            <>
              {refuge ? (
                <Row label={t('help.kind.refuge')}>
                  {loc(refuge.names)} · {formatNumber(refuge.distanceKm, lang, 1)} km
                </Row>
              ) : null}
              {road ? (
                <Row label={t('help.kind.roadhead')}>
                  {loc(road.names)} · {formatNumber(road.distanceKm, lang, 1)} km
                </Row>
              ) : null}
              <Row label={t('help.rescue.title')}>
                {t('help.rescue.hours', {
                  min: formatNumber(b.rescue.rescueEstimate.groundHours[0] ?? 0, lang, 1),
                  max: formatNumber(b.rescue.rescueEstimate.groundHours[1] ?? 0, lang, 1),
                })}
              </Row>
              <p className="mt-2 text-xs text-muted">{t('briefing.help.note')}</p>
            </>
          ) : (
            <p className="text-muted">{t('briefing.help.unavailable')}</p>
          )}
          <a
            href="tel:112"
            className="mt-3 inline-flex min-h-touch items-center gap-2 rounded-button bg-emergency px-3 text-sm font-bold text-white"
          >
            <Icon name="phone" size={16} /> 112
          </a>
        </StageCard>
      </div>

      <div className="grid gap-4 md:grid-cols-[1fr_1.2fr]">
        <Card>
          <h2 className="mb-3 flex items-center gap-2 text-[15px] font-bold">
            <Icon name="clock" size={18} className="text-accent" />
            {t('briefing.schedule.title')}
          </h2>
          <ol className="relative ml-3 space-y-3 border-l-2 border-line pl-5">
            {b.schedule.map((s) => (
              <li key={`${s.code}-${s.time}`} className="relative">
                <span
                  className={cx(
                    'absolute -left-[31px] flex h-6 w-6 items-center justify-center rounded-pill border-2 border-surface',
                    s.code === 'turnaround'
                      ? 'bg-caution text-white'
                      : 'bg-accent-soft text-accent',
                  )}
                >
                  <Icon name={SCHEDULE_ICON[s.code]} size={13} />
                </span>
                <p className="flex items-baseline gap-2">
                  <span className="font-mono text-sm font-semibold">
                    {formatTime(s.time, lang)}
                  </span>
                  <span
                    className={cx(
                      'text-sm',
                      s.code === 'turnaround' ? 'font-bold text-caution-text' : 'font-medium',
                    )}
                  >
                    {t(`briefing.schedule.${s.code}`)}
                  </span>
                  {s.km !== null ? (
                    <span className="text-xs text-muted">{formatNumber(s.km, lang, 1)} km</span>
                  ) : null}
                </p>
                {s.code === 'turnaround' ? (
                  <p className="text-xs text-muted">
                    {start && s.time <= start ? (
                      <strong className="text-nogo-text">
                        {t('briefing.schedule.turnaroundBeforeStart')}{' '}
                      </strong>
                    ) : null}
                    {t('briefing.schedule.turnaroundNote')}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        </Card>
        <Card className="print-hide-detail overflow-hidden p-0 sm:p-0">
          <MapCanvas
            className="h-72"
            label={t('briefing.mapLabel', { name })}
            route={segments}
            fit={fit}
            fitKey={r.routeKey}
            points={[]}
          />
        </Card>
      </div>

      <Sources meta={b.meta} />
    </div>
  );
}

/** Trip briefing (§9 /briefing): one route, one date, all four stages on one A4 page. */
export function BriefingPage() {
  const { t } = useTranslation();
  const lang = useLanguage();
  useTripHashSync();
  const trip = useTrip();
  const dateId = useId();
  const timeId = useId();
  const params = trip.polyline
    ? {
        polyline: trip.polyline,
        date: trip.date,
        startTime: trip.startTime,
        summitId: trip.summitId,
      }
    : null;
  const briefing = useBriefing(params);
  const save = useSaveTrip();
  const [copied, setCopied] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  const bbox = useMemo(() => {
    if (!briefing.data) return null;
    const b = bounds(decodeToLonLat(briefing.data.route.polyline));
    return b ? paddedBBox(b) : null;
  }, [briefing.data]);
  // Map tiles are saved only from our own basemap archive (OSM's tile servers forbid saving areas),
  // and only where the deployment enables it (Features:OfflineMapDownload).
  const mapDownload = useConfig().features.offlineMapDownload;
  const [offering, setOffering] = useState(false);
  const [basemap, setBasemap] = useState(false);
  useEffect(() => {
    let alive = true;
    void hasBasemap().then((ok) => alive && setBasemap(ok));
    return () => {
      alive = false;
    };
  }, []);

  if (!trip.polyline) {
    return (
      <EmptyState
        as="h1"
        icon="file"
        title={t('briefing.empty.title')}
        action={
          <LinkButton to="/plan" variant="primary" icon="route">
            {t('briefing.empty.action')}
          </LinkButton>
        }
      >
        {t('briefing.empty.body')}
      </EmptyState>
    );
  }

  const name = trip.name ?? t('shell.myTrip');

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const saveTrip = (tileArea: TileArea | null) => {
    const b = briefing.data;
    setOffering(false);
    if (!b || !trip.polyline) return;
    const now = new Date().toISOString();
    save.mutate(
      {
        id: b.route.routeKey.slice(0, 16) + '-' + trip.date,
        name,
        savedAt: now,
        polyline: trip.polyline,
        date: trip.date,
        startTime: trip.startTime,
        summitId: trip.summitId,
        distanceKm: b.route.distanceKm,
        briefing: b,
        rescue: b.rescue,
        rescueSavedAt: b.rescue ? now : null,
        tileArea,
      },
      {
        onSuccess: () =>
          setSaveMsg(
            tileArea
              ? t('briefing.saved', { size: formatBytes(tileArea.bytes, lang) })
              : mapDownload && basemap
                ? t('briefing.savedWithoutMap')
                : t('briefing.savedNoTiles'),
          ),
      },
    );
  };

  const saveOffline = () => {
    setSaveMsg(null);
    if (mapDownload && basemap && bbox) setOffering(true);
    else saveTrip(null);
  };

  return (
    <div className="space-y-5">
      <nav aria-label={t('briefing.breadcrumb')} className="no-print text-xs text-muted">
        <Link to="/plan" className="hover:underline">
          {t('shell.nav.plan')}
        </Link>{' '}
        › <span className="text-ink-2">{t('shell.briefing')}</span>
      </nav>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
            {t('briefing.eyebrow')}
          </p>
          <h1 className="mt-1 text-[30px] font-extrabold leading-tight tracking-tight">{name}</h1>
          <p className="mt-1 text-sm text-ink-2">
            {formatDay(trip.date, lang)} · {t('briefing.startAt', { time: trip.startTime })}
            {briefing.data
              ? ` · ${formatNumber(briefing.data.route.distanceKm, lang, 1)} km · ${briefing.data.route.grade.code}`
              : ''}
          </p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <Button icon={copied ? 'check' : 'link'} onClick={() => void copyLink()}>
            {copied ? t('briefing.copied') : t('briefing.copyLink')}
          </Button>
          <Button icon="print" onClick={() => window.print()} disabled={!briefing.data}>
            {t('briefing.print')}
          </Button>
          <Button
            variant="primary"
            icon="download"
            onClick={saveOffline}
            busy={save.isPending}
            disabled={!briefing.data || offering}
          >
            {t('briefing.saveOffline')}
          </Button>
        </div>
      </div>

      <Card className="no-print">
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_2fr] sm:items-end">
          <Field label={t('plan.result.date')} htmlFor={dateId}>
            <input
              id={dateId}
              type="date"
              className={inputClass}
              value={trip.date}
              min={todayInAthens()}
              max={addDays(todayInAthens(), 60)}
              onChange={(e) => e.target.value && trip.setDate(e.target.value)}
            />
          </Field>
          <Field label={t('plan.result.start')} htmlFor={timeId}>
            <input
              id={timeId}
              type="time"
              className={inputClass}
              value={trip.startTime}
              step={300}
              onChange={(e) => e.target.value && trip.setStartTime(e.target.value)}
            />
          </Field>
          <p className="text-xs text-muted">{t('briefing.controlsNote')}</p>
        </div>
      </Card>

      {offering && bbox ? (
        <SaveOfflinePanel bbox={bbox} onSave={saveTrip} onCancel={() => setOffering(false)} />
      ) : null}

      {saveMsg ? (
        <Notice live tone="go" icon="check">
          {saveMsg}
        </Notice>
      ) : null}

      {briefing.data ? (
        <>
          {briefing.isPaused || briefing.isError ? (
            <Notice live tone="caution" icon="info">
              {t('briefing.offlineCopy', {
                time: formatDateTime(new Date(briefing.dataUpdatedAt).toISOString(), lang),
              })}
            </Notice>
          ) : null}
          <BriefingDocument b={briefing.data} name={name} />
        </>
      ) : briefing.isPending && briefing.isPaused ? (
        <Notice live tone="caution" icon="info">
          {t('briefing.offlineNone')}
        </Notice>
      ) : briefing.isPending ? (
        <Card>
          <LoadingBlock lines={6} label={t('briefing.loading')} />
        </Card>
      ) : (
        <ErrorState error={briefing.error} onRetry={() => void briefing.refetch()} />
      )}
    </div>
  );
}
