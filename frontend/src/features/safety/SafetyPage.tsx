import { useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { MapView, type MapApi } from '../../components/MapView';
import { ErrorState, Loading } from '../../components/QueryState';
import { Sources } from '../../components/Sources';
import { Warnings } from '../../components/Warnings';
import { btnSecondary } from '../../components/styles';
import { useConfig } from '../config/api';
import { formatDecimal } from '../../lib/geo/coords';
import { useGeolocation } from '../../lib/geo/useGeolocation';
import { useHerdSafety, useWildlife } from './api';
import { GeneralizationNote, HerdCard, SpeciesList, toCells } from './SafetyParts';

/** Mytikas (Olympus): default location until the user shares theirs or links one in. */
export const DEFAULT_LOCATION = { lat: 40.08571, lon: 22.35861 };

function num(v: string | null): number | null {
  if (v === null || v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function SafetyPage() {
  const { t } = useTranslation();
  const config = useConfig();
  const [params, setParams] = useSearchParams();
  const geo = useGeolocation();
  const mapRef = useRef<MapApi>(null);

  const lat = num(params.get('lat')) ?? DEFAULT_LOCATION.lat;
  const lon = num(params.get('lon')) ?? DEFAULT_LOCATION.lon;
  const alt = num(params.get('alt')) ?? undefined;
  const month = num(params.get('month')) ?? new Date().getMonth() + 1;
  const isDefault = params.get('lat') === null;

  useEffect(() => {
    if (geo.status === 'ok' && geo.position) {
      const next = new URLSearchParams(params);
      next.set('lat', geo.position.lat.toFixed(5));
      next.set('lon', geo.position.lon.toFixed(5));
      if (geo.position.alt !== null) next.set('alt', String(Math.round(geo.position.alt)));
      setParams(next, { replace: true });
    }
    // Only react to a new device fix.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo.position]);

  const wildlife = useWildlife({ lat, lon, month, alt });
  const herd = useHerdSafety({ lat, lon, month });

  const cells = useMemo(
    () => toCells(wildlife.data ? [wildlife.data] : [], herd.data ? [herd.data] : []),
    [wildlife.data, herd.data],
  );

  useEffect(() => {
    const map = mapRef.current;
    const first = cells[0];
    if (!map || !first) return;
    map.addCells(cells, { sizeKm: wildlife.data?.cell.sizeKm ?? herd.data?.cell.sizeKm ?? 5 });
    const ring = first.rings[0] ?? [];
    const xs = ring.map((p) => p[0] ?? 0);
    const ys = ring.map((p) => p[1] ?? 0);
    if (xs.length > 0) {
      map.fitBounds([
        [Math.min(...xs), Math.min(...ys)],
        [Math.max(...xs), Math.max(...ys)],
      ]);
    }
  }, [cells, wildlife.data, herd.data]);

  const cell = wildlife.data?.cell ?? herd.data?.cell;
  const metas = [wildlife.data?.meta, herd.data?.meta].filter((m) => m !== undefined);
  const warnings = metas.flatMap((m) => m.warnings);

  return (
    <div className="flex flex-wrap gap-4">
      <div className="flex min-w-0 flex-side flex-col gap-4">
        <div>
          <h1 className="text-2xl font-bold">{t('safety.title')}</h1>
          <p className="text-sm text-ink-2" data-testid="location-line">
            {t('safety.location', {
              place: isDefault ? t('safety.defaultPlace') : formatDecimal(lat, lon),
              month: t(`months.${month}`),
            })}
            {cell ? ` · ${t('safety.cell', { id: cell.id, size: cell.sizeKm })}` : ''}
          </p>
          <button
            type="button"
            className={`${btnSecondary} mt-2`}
            onClick={geo.request}
            disabled={geo.status === 'pending'}
          >
            {geo.status === 'pending' ? t('geo.locating') : t('safety.useMyLocation')}
          </button>
          {geo.status === 'denied' || geo.status === 'unavailable' ? (
            <p role="status" className="mt-1 text-sm text-caution-text">
              {t(`geo.${geo.status}`)}
            </p>
          ) : null}
        </div>

        {herd.isLoading ? <Loading /> : null}
        {herd.error ? <ErrorState error={herd.error} onRetry={() => void herd.refetch()} /> : null}
        {herd.data ? <HerdCard herd={herd.data} /> : null}

        {wildlife.isLoading ? <Loading /> : null}
        {wildlife.error ? (
          <ErrorState error={wildlife.error} onRetry={() => void wildlife.refetch()} />
        ) : null}
        {wildlife.data ? <SpeciesList wildlife={wildlife.data} /> : null}

        <Warnings codes={warnings} />
        <GeneralizationNote sizeKm={cell?.sizeKm ?? 5} />
        {metas.length > 0 ? <Sources meta={metas} /> : null}
      </div>
      <div className="min-w-0 flex-content">
        <MapView
          ref={mapRef}
          styleUrl={config.client.mapStyleUrl}
          label={t('safety.map.label')}
          center={[lon, lat]}
          zoom={10}
          height={480}
          pills={[
            { group: 'wildlife', label: t('safety.map.wildlife') },
            { group: 'herd', label: t('safety.map.herd') },
          ]}
          legend={<p className="text-xs text-ink-2">{t('safety.map.legend')}</p>}
        />
      </div>
    </div>
  );
}
