import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../api/errors';
import { Card } from '../../components/Card';
import { ElevationProfile } from '../../components/ElevationProfile';
import { MapView, type MapApi } from '../../components/MapView';
import { ErrorState, Loading } from '../../components/QueryState';
import { Sources } from '../../components/Sources';
import { SteepnessLegend } from '../../components/SteepnessBar';
import { Warnings } from '../../components/Warnings';
import { btnPrimary, btnSecondary, input } from '../../components/styles';
import { useConfig } from '../config/api';
import { useSummits } from '../summits/api';
import { buildHash, parseHash } from '../../lib/hash';
import { useLanguage } from '../../lib/i18n';
import { formatNumber, todayInAthens } from '../../lib/format';
import { decodeToLonLat, type LonLat } from '../../lib/geo/polyline';
import {
  bounds,
  highestPoint,
  measureLine,
  pointAtKm,
  segmentLines,
  sliceLine,
} from '../../lib/geo/route';
import { useAnalyzeRoute, useRouteAnalysis, type AnalyzeBody } from './api';
import { nearestSummit } from './nearestSummit';
import { parseRouteFile } from './parseRouteFile';
import { RouteParseError } from './parseRoute';
import { ExposedList, GradeCard, StatTiles, SteepnessCard, TimeCard } from './RouteSummary';

type Mode = 'file' | 'waypoints';

interface FileChip {
  name: string;
  points: number;
}

function parseCoord(v: string): number | null {
  const n = Number(v.replace(',', '.'));
  return v.trim() !== '' && Number.isFinite(n) ? n : null;
}

export function PlanPage() {
  const { t } = useTranslation();
  const lang = useLanguage();
  const config = useConfig();
  const location = useLocation();
  const navigate = useNavigate();
  const hashPolyline = parseHash(location.hash).r ?? null;

  const [mode, setMode] = useState<Mode>('file');
  const [chip, setChip] = useState<FileChip | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [from, setFrom] = useState({ lat: '', lon: '' });
  const [to, setTo] = useState({ lat: '', lon: '' });
  const mapRef = useRef<MapApi>(null);
  const dropRef = useRef<HTMLLabelElement>(null);
  const fileInputId = useId();

  const analyze = useAnalyzeRoute();
  const restored = useRouteAnalysis(hashPolyline);
  const route = restored.data;
  const featured = useSummits({ featured: true });

  const submit = useCallback(
    (body: AnalyzeBody) => {
      analyze.mutate(body, {
        onSuccess: (data) => {
          void navigate({ hash: buildHash({ r: data.polyline }) }, { replace: false });
        },
      });
    },
    [analyze, navigate],
  );

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setParseError(null);
    setParsing(true);
    try {
      const parsed = await parseRouteFile(file);
      setChip({ name: file.name, points: parsed.points });
      submit({ polyline: parsed.polyline });
    } catch (e) {
      setChip(null);
      setParseError(e instanceof RouteParseError ? e.code : 'parse.invalid');
    } finally {
      setParsing(false);
    }
  };

  const onFileRef = useRef(onFile);
  useEffect(() => {
    onFileRef.current = onFile;
  });

  // Native drag & drop listeners (the drop zone is the file input's <label>).
  useEffect(() => {
    const el = dropRef.current;
    if (!el) return;
    const over = (e: DragEvent) => {
      e.preventDefault();
      setDragOver(true);
    };
    const leave = () => setDragOver(false);
    const drop = (e: DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      void onFileRef.current(e.dataTransfer?.files[0]);
    };
    el.addEventListener('dragover', over);
    el.addEventListener('dragleave', leave);
    el.addEventListener('drop', drop);
    return () => {
      el.removeEventListener('dragover', over);
      el.removeEventListener('dragleave', leave);
      el.removeEventListener('drop', drop);
    };
  }, [mode]);

  const fromPos = useMemo(() => {
    const lat = parseCoord(from.lat);
    const lon = parseCoord(from.lon);
    return lat !== null && lon !== null ? { lat, lon } : null;
  }, [from]);
  const toPos = useMemo(() => {
    const lat = parseCoord(to.lat);
    const lon = parseCoord(to.lon);
    return lat !== null && lon !== null ? { lat, lon } : null;
  }, [to]);

  const onMapClick = useCallback(
    (pos: LonLat) => {
      if (mode !== 'waypoints') return;
      const value = { lat: pos[1].toFixed(5), lon: pos[0].toFixed(5) };
      if (!fromPos || toPos) {
        setFrom(value);
        setTo({ lat: '', lon: '' });
      } else {
        setTo(value);
      }
    },
    [mode, fromPos, toPos],
  );

  // Waypoint markers.
  useEffect(() => {
    if (mode !== 'waypoints') return;
    const pts = [
      ...(fromPos ? [{ id: 'from', position: [fromPos.lon, fromPos.lat] as LonLat }] : []),
      ...(toPos ? [{ id: 'to', position: [toPos.lon, toPos.lat] as LonLat }] : []),
    ];
    mapRef.current?.addPoints('waypoint', pts);
  }, [mode, fromPos, toPos]);

  const line = useMemo(
    () => (route ? measureLine(decodeToLonLat(route.polyline), route.distanceKm) : null),
    [route],
  );

  // Draw the analysed route coloured by steepness band.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !route || !line) return;
    map.addRoute(segmentLines(line, route.segments));
    map.addExposed(route.exposed.map((e) => sliceLine(line, e.fromKm, e.toKm)));
    const b = bounds(line.coords);
    if (b) map.fitBounds(b);
  }, [route, line]);

  const onHover = useCallback(
    (km: number | null) => {
      mapRef.current?.setMarker(km === null || !line ? null : pointAtKm(line, km));
    },
    [line],
  );

  const summit = useMemo(() => {
    if (!route || !line || !featured.data) return null;
    const top = highestPoint(line, route.profile);
    return top ? nearestSummit(featured.data.items, top.pos) : null;
  }, [route, line, featured.data]);

  const error = analyze.error ?? restored.error;
  const loading = parsing || analyze.isPending || (restored.isLoading && Boolean(hashPolyline));
  const errorCode =
    parseError ?? (error instanceof ApiError ? error.code : error ? 'unknown' : null);

  const briefingHash = route
    ? buildHash({ r: route.polyline, d: todayInAthens(), t: '07:00', s: summit?.id })
    : '';

  return (
    <div className="flex flex-wrap gap-4">
      <div className="flex min-w-0 flex-side flex-col gap-4">
        <div>
          <h1 className="text-2xl font-bold">{t('plan.title')}</h1>
          <p className="text-sm text-ink-2">{t('plan.subtitle')}</p>
        </div>

        <div
          role="radiogroup"
          aria-label={t('plan.mode.label')}
          className="grid grid-cols-2 gap-1 rounded-button border border-line bg-surface p-1"
        >
          {(['file', 'waypoints'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(m)}
              className={`min-h-touch rounded-control text-sm font-semibold ${mode === m ? 'bg-accent text-white' : 'text-ink-2 hover:bg-accent-soft'}`}
            >
              {t(`plan.mode.${m}`)}
            </button>
          ))}
        </div>

        {mode === 'file' ? (
          <div className="flex flex-col gap-3">
            <label
              ref={dropRef}
              htmlFor={fileInputId}
              className={`flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-panel border-2 border-dashed p-6 text-center ${dragOver ? 'border-accent bg-accent-soft' : 'border-line-strong bg-surface'}`}
            >
              <span className="font-semibold">{t('plan.drop.title')}</span>
              <span className="mt-1 text-sm text-ink-2">{t('plan.drop.formats')}</span>
              <span className={`${btnSecondary} mt-3`}>{t('plan.drop.choose')}</span>
            </label>
            <input
              id={fileInputId}
              type="file"
              accept=".gpx,.kml,.geojson,.json,application/gpx+xml,application/vnd.google-earth.kml+xml,application/geo+json"
              className="sr-only"
              data-testid="route-file"
              onChange={(e) => {
                void onFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            {chip ? (
              <p
                className="flex flex-wrap items-center gap-2 rounded-pill border border-line bg-surface px-3 py-2 text-sm"
                data-testid="file-chip"
              >
                <span aria-hidden="true">📄</span>
                <span className="font-semibold">{chip.name}</span>
                <span className="font-mono text-ink-2">
                  {route
                    ? t('plan.chip.pointsSimplified', {
                        points: formatNumber(route.inputPoints, lang),
                        simplified: formatNumber(route.simplifiedPoints, lang),
                      })
                    : t('plan.chip.points', { points: formatNumber(chip.points, lang) })}
                </span>
                {route ? (
                  <span className="font-mono text-ink-2">
                    {formatNumber(route.distanceKm, lang, 1)} km
                  </span>
                ) : null}
              </p>
            ) : null}
          </div>
        ) : (
          <form
            className="flex flex-col gap-3 rounded-panel border border-line bg-surface p-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (fromPos && toPos) submit({ from: fromPos, to: toPos });
            }}
          >
            <p className="text-sm text-ink-2">{t('plan.waypoints.hint')}</p>
            {(
              [
                ['from', from, setFrom],
                ['to', to, setTo],
              ] as const
            ).map(([key, value, set]) => (
              <fieldset key={key} className="grid grid-cols-2 gap-2">
                <legend className="mb-1 text-sm font-semibold">{t(`plan.waypoints.${key}`)}</legend>
                <label className="text-xs text-ink-2">
                  {t('plan.waypoints.lat')}
                  <input
                    className={input}
                    inputMode="decimal"
                    value={value.lat}
                    onChange={(e) => set({ ...value, lat: e.target.value })}
                  />
                </label>
                <label className="text-xs text-ink-2">
                  {t('plan.waypoints.lon')}
                  <input
                    className={input}
                    inputMode="decimal"
                    value={value.lon}
                    onChange={(e) => set({ ...value, lon: e.target.value })}
                  />
                </label>
              </fieldset>
            ))}
            <button
              type="submit"
              className={btnPrimary}
              disabled={!fromPos || !toPos || analyze.isPending}
            >
              {t('plan.waypoints.analyze')}
            </button>
          </form>
        )}

        {loading ? <Loading label={t('plan.analyzing')} /> : null}
        {errorCode && !loading ? (
          <ErrorState
            error={parseError ? new ApiError(0, parseError) : error}
            onRetry={hashPolyline && restored.error ? () => void restored.refetch() : undefined}
          />
        ) : null}

        {route && !loading ? (
          <div className="flex flex-col gap-4" data-testid="route-result">
            <StatTiles route={route} />
            <TimeCard route={route} />
            <GradeCard route={route} />
            <SteepnessCard route={route} />
            <ExposedList route={route} />
            <Warnings codes={route.meta.warnings} />
            <div className="flex flex-wrap gap-2">
              <Link to={summit ? `/summits/${summit.id}` : '/summits'} className={btnSecondary}>
                {t('plan.cta.window')}
              </Link>
              <Link to={{ pathname: '/briefing', hash: briefingHash }} className={btnPrimary}>
                {t('plan.cta.briefing')}
              </Link>
            </div>
            <Sources meta={route.meta} />
          </div>
        ) : null}

        {!route && !loading && !errorCode ? (
          <p className="text-sm text-muted">{t('plan.empty')}</p>
        ) : null}
      </div>

      <div className="flex min-w-0 flex-content flex-col gap-4">
        <MapView
          ref={mapRef}
          styleUrl={config.client.mapStyleUrl}
          label={t('plan.map.label')}
          height={460}
          onMapClick={onMapClick}
          pills={[
            { group: 'route', label: t('plan.map.layer.route') },
            { group: 'exposed', label: t('plan.map.layer.exposed') },
          ]}
          legend={<SteepnessLegend compact />}
        />
        {route ? (
          <Card title={t('plan.profile.title')} titleId="profile-title">
            <ElevationProfile profile={route.profile} onHover={onHover} />
          </Card>
        ) : null}
      </div>
    </div>
  );
}
