import { useDeferredValue, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { formatNumber } from '../../lib/format';
import { useLanguage, useLocalized } from '../../lib/i18n';
import { MapCanvas, boundsOf, type MapPoint, type MapView } from '../../map/MapCanvas';
import { useTrip } from '../../state/trip';
import { Icon } from '../../ui/Icon';
import { ErrorState, LoadingBlock, Sources } from '../../ui/domain';
import { Eyebrow, inputClass } from '../../ui/primitives';
import { PEAKS_IN_VIEW_MIN_ZOOM, usePeaksInView, useSummits, type SummitRef } from './api';

function SummitRow({ s, highlight }: { s: SummitRef; highlight?: boolean }) {
  const loc = useLocalized();
  const lang = useLanguage();
  const { t } = useTranslation();
  return (
    <Link
      to={`/summits/${s.id}`}
      className={`group flex items-center gap-3 rounded-card border p-3 transition-colors hover:border-accent ${highlight ? 'border-accent/40 bg-accent-soft' : 'border-line bg-surface'}`}
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control bg-bg text-ink">
        <Icon name="peak" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{loc(s.names)}</span>
        <span className="block truncate text-xs text-muted">
          {loc(s.region)}
          {highlight ? ` · ${t('decide.list.tripSummit')}` : ''}
        </span>
      </span>
      <span className="font-mono text-sm font-semibold">
        {formatNumber(s.altM, lang)}
        <span className="ml-0.5 text-xs text-muted">m</span>
      </span>
      <Icon name="right" size={18} className="text-muted group-hover:text-accent" />
    </Link>
  );
}

/** Decide (§9 /summits): find a summit by name or on the map, then open its go / no-go window. */
export function SummitsPage() {
  const { t } = useTranslation();
  const loc = useLocalized();
  const navigate = useNavigate();
  const searchId = useId();
  const [q, setQ] = useState('');
  const query = useDeferredValue(q.trim());
  const tripSummit = useTrip((s) => s.summitId);
  const featured = useSummits({ featured: true });
  const search = useSummits({ q: query });
  const list = query ? search : featured;
  const [view, setView] = useState<MapView | null>(null);
  const inView = usePeaksInView(query ? null : view);
  const showInView = !query && view !== null && view.zoom >= PEAKS_IN_VIEW_MIN_ZOOM;

  const points: MapPoint[] = useMemo(() => {
    const main = list.data?.items ?? [];
    const ids = new Set(main.map((s) => s.id));
    // Featured summits (or search results) first; zoomed in, the other peaks in view as smaller dots.
    const extra = showInView ? (inView.data?.items ?? []).filter((s) => !ids.has(s.id)) : [];
    return [
      ...main.map((s) => ({ s, kind: 'summit' as const })),
      ...extra.map((s) => ({ s, kind: 'peak' as const })),
    ].map(({ s, kind }) => ({
      id: s.id,
      kind,
      position: [s.lon, s.lat] as [number, number],
      label: loc(s.names),
    }));
  }, [list.data, inView.data, showInView, loc]);
  const bounds = useMemo(
    () => (query ? boundsOf(points.map((p) => p.position)) : null),
    [points, query],
  );
  const trip = featured.data?.items.find((s) => s.id === tripSummit);

  return (
    <div className="flex flex-col lg:grid lg:h-[calc(100dvh-4rem)] lg:grid-cols-[minmax(360px,440px)_1fr]">
      <aside className="order-2 bg-bg/75 backdrop-blur-[2px] p-4 lg:order-1 lg:overflow-y-auto lg:border-r lg:border-line lg:p-6">
        <Eyebrow>{t('decide.list.eyebrow')}</Eyebrow>
        <h1 className="mt-1 text-[28px] font-extrabold leading-tight tracking-tight">
          {t('decide.list.title')}
        </h1>
        <p className="mt-1.5 text-sm text-ink-2">{t('decide.list.body')}</p>

        <div className="relative mt-4">
          <label htmlFor={searchId} className="sr-only">
            {t('decide.list.search')}
          </label>
          <Icon
            name="search"
            size={18}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
          />
          <input
            id={searchId}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('decide.list.placeholder')}
            className={`${inputClass} pl-10`}
            autoComplete="off"
          />
        </div>

        {trip && !query ? (
          <div className="mt-4">
            <SummitRow s={trip} highlight />
          </div>
        ) : null}

        <h2 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-[0.08em] text-muted">
          {query ? t('decide.list.results') : t('decide.list.featured')}
        </h2>
        {list.isPending ? (
          <LoadingBlock lines={6} />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : list.data.items.length === 0 ? (
          <p className="rounded-card border border-dashed border-line-strong p-4 text-sm text-muted">
            {t('decide.list.none')}
          </p>
        ) : (
          <ul className="space-y-2">
            {list.data.items.map((s) => (
              <li key={s.id}>
                <SummitRow s={s} highlight={s.id === tripSummit} />
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4">
          <Sources meta={list.data?.meta} />
        </div>
      </aside>

      <section
        className="relative order-1 h-[40vh] min-h-[260px] lg:order-2 lg:h-auto"
        aria-label={t('decide.list.mapRegion')}
      >
        <MapCanvas
          className="absolute inset-0"
          label={t('decide.list.mapLabel')}
          points={points}
          fit={bounds}
          fitKey={query}
          onPointClick={(p) => void navigate(`/summits/${p.id}`)}
          onViewChange={setView}
        />
      </section>
    </div>
  );
}
