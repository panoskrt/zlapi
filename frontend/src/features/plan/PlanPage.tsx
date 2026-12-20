import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocalized } from '../../lib/i18n';
import type { LonLat } from '../../lib/geo/polyline';
import { MapCanvas, type MapPoint } from '../../map/MapCanvas';
import { useTrip, useTripHashSync } from '../../state/trip';
import { ElevationChart } from '../../ui/ElevationChart';
import { ErrorState, LoadingBlock } from '../../ui/domain';
import { Card } from '../../ui/primitives';
import { useSummits } from '../summits/api';
import { AtraposLink } from './AtraposLink';
import { useAnalyzeRoute, useRouteAnalysis, type AnalyzeBody } from './api';
import { nearestSummit } from './nearestSummit';
import { parseRouteFile } from './parseRouteFile';
import { RouteResults } from './RouteResults';
import { RouteStart } from './RouteStart';
import type { SampleRoute } from './samples';
import { markerAt, useRouteView } from './useRouteView';

function stripExtension(name: string): string {
  return name.replace(/\.(gpx|kml|geojson|json)$/i, '');
}

/**
 * Plan (§9 /plan): get a route in (file, two points or a sample), then read it like a field guide.
 * The route becomes the trip every other screen works from.
 */
export function PlanPage() {
  const { t } = useTranslation();
  const loc = useLocalized();
  useTripHashSync();
  const trip = useTrip();
  const analysis = useRouteAnalysis(trip.polyline);
  const analyze = useAnalyzeRoute();
  const featured = useSummits({ featured: true });
  const [drawing, setDrawing] = useState(false);
  const [picks, setPicks] = useState<LonLat[]>([]);
  const [hoverKm, setHoverKm] = useState<number | null>(null);
  const [parseError, setParseError] = useState<unknown>(null);
  const mapRef = useRef<HTMLElement>(null);

  const labels = useMemo(() => ({ start: t('plan.map.start'), end: t('plan.map.end') }), [t]);
  const view = useRouteView(analysis.data, labels);

  // The summit this route climbs: the trip's choice, else the nearest listed summit to the high point.
  const summitId = useMemo(() => {
    if (trip.summitId) return trip.summitId;
    if (!view?.highest || !featured.data) return null;
    return nearestSummit(featured.data.items, view.highest.pos, 1.5)?.id ?? null;
  }, [trip.summitId, view, featured.data]);

  const run = (body: AnalyzeBody, name: string | null, summit: string | null = null) => {
    setParseError(null);
    analyze.mutate(body, {
      onSuccess: (data) => {
        trip.setRoute(data.polyline, name);
        trip.setSummit(summit);
        setDrawing(false);
        setPicks([]);
      },
    });
  };

  const onFile = (file: File) => {
    setParseError(null);
    parseRouteFile(file)
      .then((parsed) => run({ polyline: parsed.polyline }, stripExtension(file.name)))
      .catch((e: unknown) => setParseError(e));
  };
  const onSample = (s: SampleRoute) => run({ polyline: s.polyline }, loc(s.name), s.summitId);
  const routeBetween = (a: LonLat, b: LonLat) =>
    run({ from: { lat: a[1], lon: a[0] }, to: { lat: b[1], lon: b[0] } }, t('plan.draw.name'));
  const onAnalysePicks = () => {
    const [a, b] = picks;
    if (a && b) routeBetween(a, b);
  };
  // Tapping the finish finds the route at once; a third tap starts over from a new start.
  const onPick = (pos: LonLat) => {
    analyze.reset();
    const [a] = picks;
    if (picks.length === 1 && a) {
      setPicks([a, pos]);
      routeBetween(a, pos);
    } else {
      setPicks([pos]);
    }
  };

  const busy = analyze.isPending;
  const hasRoute = Boolean(trip.polyline);
  const error = parseError ?? analyze.error ?? (hasRoute ? analysis.error : null);

  const mapPoints: MapPoint[] = drawing
    ? picks.map((p, i) => ({
        id: `pick-${i}`,
        kind: i === 0 ? 'start' : 'end',
        position: p,
        label: i === 0 ? 'A' : 'B',
      }))
    : (view?.points ?? []);

  return (
    <div className="flex flex-col lg:grid lg:h-[calc(100dvh-4rem)] lg:grid-cols-[minmax(380px,460px)_1fr]">
      <aside
        className="order-2 border-line bg-bg/75 backdrop-blur-[2px] p-4 lg:order-1 lg:overflow-y-auto lg:border-r lg:p-6"
        aria-label={t('plan.panel')}
      >
        {error ? (
          <div className="mb-4">
            <ErrorState
              error={error}
              onRetry={
                drawing && picks.length === 2
                  ? onAnalysePicks
                  : hasRoute
                    ? () => void analysis.refetch()
                    : undefined
              }
            />
          </div>
        ) : null}
        {hasRoute && !drawing ? (
          analysis.data ? (
            <RouteResults
              analysis={analysis.data}
              name={trip.name}
              summitId={summitId}
              showProfile
              onHover={setHoverKm}
              onClear={() => {
                trip.clearRoute();
                analyze.reset();
              }}
            />
          ) : analysis.isPending ? (
            <Card>
              <LoadingBlock lines={5} label={t('plan.analysing')} />
            </Card>
          ) : null
        ) : (
          <RouteStart
            busy={busy}
            drawing={drawing}
            picks={picks}
            onFile={onFile}
            onSample={onSample}
            onStartDrawing={() => {
              setDrawing(true);
              setPicks([]);
              // On phones the map sits above this panel: bring it (and its tap hint) back into view,
              // clear of the sticky header. A no-op on wide screens, where the map is always shown.
              mapRef.current?.scrollIntoView({ block: 'nearest' });
            }}
            onCancelDrawing={() => {
              setDrawing(false);
              setPicks([]);
            }}
            onAnalysePicks={onAnalysePicks}
            onResetPicks={() => {
              analyze.reset();
              setPicks([]);
            }}
          />
        )}
        <AtraposLink />
      </aside>

      <section
        ref={mapRef}
        className="relative order-1 h-[46vh] min-h-[300px] scroll-mt-16 lg:order-2 lg:h-auto"
        aria-label={t('plan.mapRegion')}
      >
        <MapCanvas
          className="absolute inset-0"
          label={t('plan.mapLabel')}
          route={drawing ? null : view?.segments}
          exposed={drawing ? null : view?.exposed}
          points={mapPoints}
          marker={markerAt(view, hoverKm)}
          fit={view?.bounds ?? null}
          fitKey={analysis.data?.routeKey}
          onMapClick={drawing && !busy ? onPick : undefined}
        >
          {drawing ? (
            <p className="absolute left-3 top-3 z-10 rounded-pill bg-ink px-3 py-1.5 text-xs font-semibold text-white shadow">
              {picks.length === 0
                ? t('plan.draw.hintStart')
                : picks.length === 1
                  ? t('plan.draw.hintEnd')
                  : t('plan.draw.hintDone')}
            </p>
          ) : null}
          {analysis.data && !drawing ? (
            <div className="absolute inset-x-3 bottom-8 z-10 hidden rounded-panel border border-line bg-surface/95 p-3 shadow-lg backdrop-blur lg:block">
              <ElevationChart profile={analysis.data.profile} onHover={setHoverKm} height={140} />
            </div>
          ) : null}
        </MapCanvas>
      </section>
    </div>
  );
}
