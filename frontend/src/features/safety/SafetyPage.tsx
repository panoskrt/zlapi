import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import type { Schemas } from '../../api/client';
import { formatNumber, monthOf } from '../../lib/format';
import { useLanguage, useLocalized } from '../../lib/i18n';
import { cellMinZoom } from '../../lib/geo/cells';
import { decodeToLonLat, type LonLat } from '../../lib/geo/polyline';
import { highestPoint, measureLine } from '../../lib/geo/route';
import { useGeolocation } from '../../lib/geo/useGeolocation';
import { MapCanvas, boundsOf, type MapCell } from '../../map/MapCanvas';
import { useTrip } from '../../state/trip';
import { Icon } from '../../ui/Icon';
import { ErrorState, LoadingBlock, RISK_TONE, Sources, Warnings } from '../../ui/domain';
import {
  Badge,
  Button,
  Card,
  CardTitle,
  Eyebrow,
  Notice,
  inputClass,
  type Tone,
} from '../../ui/primitives';
import { useRouteAnalysis } from '../plan/api';
import { useHerdSafety, useWildlife } from './api';

type Source = 'link' | 'trip' | 'map' | 'gps';
interface Place {
  pos: LonLat;
  alt?: number | undefined;
  source: Source;
}

const PRESENCE_PCT = { possible: 33, likely: 66, very_likely: 100 } as const;
const HERD_TONE: Record<Schemas['RiskLevel'], Tone> = {
  low: 'go',
  moderate: 'caution',
  high: 'nogo',
};

function SpeciesCard({ s }: { s: Schemas['SpeciesPresence'] }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const loc = useLocalized();
  return (
    <Card as="article">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-bold">{loc(s.names)}</h3>
          <p className="text-xs italic text-muted">{s.scientificName}</p>
        </div>
        <Badge
          tone={RISK_TONE[s.risk] ?? 'neutral'}
          icon={s.risk === 'high' || s.risk === 'high_if_close' ? 'alert' : false}
        >
          {t(`risk.${s.risk}`)}
        </Badge>
      </div>
      <div className="mt-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-ink-2">{t('safety.species.presence')}</span>
          <span className="font-semibold">{t(`presence.${s.presence}`)}</span>
        </div>
        <div
          className="mt-1 h-2 overflow-hidden rounded-pill bg-line"
          role="img"
          aria-label={`${t('safety.species.presence')}: ${t(`presence.${s.presence}`)}`}
        >
          <div
            className="h-full rounded-pill bg-accent"
            style={{ width: `${PRESENCE_PCT[s.presence]}%` }}
          />
        </div>
      </div>
      <ul className="mt-3 space-y-1.5 text-sm text-ink-2">
        {s.guidance.map((g, i) => (
          <li key={i} className="flex gap-2">
            <Icon name="check" size={16} className="mt-0.5 shrink-0 text-accent" />
            {loc(g)}
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {s.protection.map((p) => (
          <span
            key={p}
            className="rounded-pill border border-line bg-bg px-2 py-0.5 text-[11px] text-ink-2"
          >
            {p}
          </span>
        ))}
        <span className="ml-auto text-[11px] text-muted">
          {t('safety.species.records', {
            count: s.gbifRecordsNearby,
            n: formatNumber(s.gbifRecordsNearby, lang),
          })}
        </span>
      </div>
    </Card>
  );
}

/** Stay safe (§9 /safety): herds, sheepdogs and wildlife for the generalized 5 km cell around a place. */
export function SafetyPage() {
  const { t } = useTranslation();
  const loc = useLocalized();
  const monthId = useId();
  const [params] = useSearchParams();
  const trip = useTrip();
  const route = useRouteAnalysis(trip.polyline);
  const geo = useGeolocation();
  const [picked, setPicked] = useState<Place | null>(null);
  const [month, setMonth] = useState(() => monthOf(trip.date));

  const fromLink: Place | null = useMemo(() => {
    const lat = Number(params.get('lat'));
    const lon = Number(params.get('lon'));
    const alt = params.get('alt');
    return Number.isFinite(lat) && Number.isFinite(lon) && params.has('lat')
      ? { pos: [lon, lat], alt: alt ? Number(alt) : undefined, source: 'link' }
      : null;
  }, [params]);

  const fromTrip: Place | null = useMemo(() => {
    if (!route.data) return null;
    const hp = highestPoint(
      measureLine(decodeToLonLat(route.data.polyline), route.data.distanceKm),
      route.data.profile,
    );
    return hp ? { pos: hp.pos, alt: hp.altM, source: 'trip' } : null;
  }, [route.data]);

  const fromGps: Place | null = geo.position
    ? {
        pos: [geo.position.lon, geo.position.lat],
        alt: geo.position.alt ?? undefined,
        source: 'gps',
      }
    : null;
  const place = picked ?? (geo.status === 'ok' ? fromGps : null) ?? fromLink ?? fromTrip;

  const q = place ? { lat: place.pos[1], lon: place.pos[0], month, alt: place.alt } : null;
  const wildlife = useWildlife(q);
  const herd = useHerdSafety(q);
  const enabled = q !== null;

  const cell = wildlife.data?.cell ?? herd.data?.cell;
  const cells: MapCell[] = cell
    ? [
        {
          id: cell.id,
          rings: cell.polygon.coordinates,
          tone: herd.data?.herdZone?.active
            ? herd.data.herdZone.risk === 'high'
              ? 'nogo'
              : herd.data.herdZone.risk === 'moderate'
                ? 'caution'
                : 'go'
            : 'accent',
        },
      ]
    : [];
  const cellBounds = cell ? boundsOf((cell.polygon.coordinates[0] ?? []) as LonLat[]) : null;
  // D-10: while a generalized cell is shown it is never drawn smaller than ~40 px.
  const minZoom = cell && place ? cellMinZoom(cell.sizeKm, place.pos[1]) : 4;

  return (
    <div className="flex flex-col lg:grid lg:h-[calc(100dvh-4rem)] lg:grid-cols-[minmax(380px,480px)_1fr]">
      <aside className="order-2 space-y-4 bg-bg/75 backdrop-blur-[2px] p-4 lg:order-1 lg:overflow-y-auto lg:border-r lg:border-line lg:p-6">
        <div>
          <Eyebrow>{t('safety.eyebrow')}</Eyebrow>
          <h1 className="mt-1 text-[28px] font-extrabold leading-tight tracking-tight">
            {t('safety.title')}
          </h1>
          <p className="mt-1.5 text-sm text-ink-2">{t('safety.body')}</p>
        </div>

        <Card>
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-pill bg-accent-soft text-accent">
              <Icon name="pin" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-muted">{t('safety.location')}</p>
              <p className="font-semibold">
                {place
                  ? t(`safety.source.${place.source}`, { name: trip.name ?? t('shell.myTrip') })
                  : t('safety.noLocation')}
              </p>
              {cell ? (
                <p className="font-mono text-xs text-muted">
                  {t('safety.cell', { id: cell.id, km: cell.sizeKm })}
                </p>
              ) : null}
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              size="sm"
              icon="locate"
              busy={geo.status === 'pending'}
              onClick={() => {
                setPicked(null);
                geo.request();
              }}
            >
              {t('safety.useGps')}
            </Button>
            <span className="self-center text-xs text-muted">{t('safety.orTap')}</span>
          </div>
          {geo.status === 'denied' || geo.status === 'unavailable' ? (
            <p className="mt-2 text-xs text-caution-text">{t(`geo.${geo.status}`)}</p>
          ) : null}
          <div className="mt-3 flex items-center gap-3">
            <label htmlFor={monthId} className="text-xs font-semibold text-ink-2">
              {t('safety.month')}
            </label>
            <select
              id={monthId}
              className={`${inputClass} max-w-[12rem]`}
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>
                  {t(`months.${m}`)}
                </option>
              ))}
            </select>
          </div>
        </Card>

        {!enabled ? (
          <Notice icon="info" title={t('safety.emptyTitle')}>
            {t('safety.emptyBody')}
          </Notice>
        ) : (
          <>
            <Card>
              <CardTitle
                icon="dog"
                action={
                  herd.data?.herdZone ? (
                    <Badge
                      tone={
                        herd.data.herdZone.active ? HERD_TONE[herd.data.herdZone.risk] : 'neutral'
                      }
                    >
                      {herd.data.herdZone.active
                        ? t(`risk.${herd.data.herdZone.risk}`)
                        : t('safety.herd.offSeason')}
                    </Badge>
                  ) : null
                }
              >
                {t('safety.herd.title')}
              </CardTitle>
              {herd.isPending ? (
                <LoadingBlock />
              ) : herd.isError ? (
                <ErrorState error={herd.error} onRetry={() => void herd.refetch()} />
              ) : (
                <>
                  <p className="text-sm text-ink-2">
                    {herd.data.herdZone
                      ? t('safety.herd.zone', {
                          from: t(`months.${herd.data.herdZone.season.fromMonth}`),
                          to: t(`months.${herd.data.herdZone.season.toMonth}`),
                          confidence: t(`safety.confidence.${herd.data.herdZone.confidence}`),
                        })
                      : t('safety.herd.noZone')}
                  </p>
                  <ul className="mt-3 space-y-2 text-sm">
                    {herd.data.guidance.map((g, i) => (
                      <li key={i} className="flex gap-2.5 rounded-control bg-bg px-3 py-2">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-pill bg-accent text-[11px] font-bold text-white">
                          {i + 1}
                        </span>
                        {loc(g)}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Card>

            <section aria-labelledby="species-title" className="space-y-3">
              <h2 id="species-title" className="flex items-center gap-2 text-[15px] font-bold">
                <Icon name="paw" size={18} className="text-accent" />
                {t('safety.species.title')}
              </h2>
              {wildlife.isPending ? (
                <Card>
                  <LoadingBlock lines={4} />
                </Card>
              ) : wildlife.isError ? (
                <ErrorState error={wildlife.error} onRetry={() => void wildlife.refetch()} />
              ) : wildlife.data.species.length === 0 ? (
                <p className="rounded-card border border-dashed border-line-strong p-4 text-sm text-muted">
                  {wildlife.data.meta.warnings.includes('gbif.unavailable')
                    ? t('safety.species.unavailable')
                    : t('safety.species.none')}
                </p>
              ) : (
                wildlife.data.species.map((s) => <SpeciesCard key={s.id} s={s} />)
              )}
            </section>

            <Notice icon="info">{t('safety.generalization', { km: cell?.sizeKm ?? 5 })}</Notice>
            <Warnings
              codes={[...(wildlife.data?.meta.warnings ?? []), ...(herd.data?.meta.warnings ?? [])]}
            />
            <Sources meta={wildlife.data?.meta} />
          </>
        )}
      </aside>

      <section
        className="relative order-1 h-[40vh] min-h-[260px] lg:order-2 lg:h-auto"
        aria-label={t('safety.mapRegion')}
      >
        <MapCanvas
          className="absolute inset-0"
          label={t('safety.mapLabel')}
          cells={cells}
          points={place ? [{ id: 'place', kind: 'pick', position: place.pos }] : []}
          fit={cellBounds}
          fitKey={cell?.id}
          minZoom={minZoom}
          onMapClick={(pos) => setPicked({ pos, source: 'map' })}
        />
      </section>
    </div>
  );
}
