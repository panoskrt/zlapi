import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Map as MapLibreMap,
  Marker,
  addProtocol,
  setWorkerUrl,
  type ExpressionSpecification,
  type GeoJSONSource,
  type LayerSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// maplibre-gl derives its worker URL from import.meta.url, which breaks once bundled: point it at
// the emitted worker asset instead.
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Protocol } from 'pmtiles';
import { tokens } from '../../../tailwind.config';
import type { LonLat } from '../../lib/geo/polyline';
import { cellMinZoom } from '../../lib/geo/cells';
import { basemapArchive } from '../../lib/offline/tiles';
import { BAND_LINE } from '../steepness';
import { hasWebGL } from './webgl';
import type {
  CellFeature,
  CellOptions,
  LayerGroup,
  MapApi,
  PointFeature,
  PointKind,
  RouteSegment,
} from './types';

let protocolRegistered = false;
function ensurePmtilesProtocol(): void {
  if (protocolRegistered) return;
  setWorkerUrl(maplibreWorkerUrl);
  const protocol = new Protocol();
  // Shared archive instance: serves ranges saved for offline trips from Cache Storage.
  protocol.add(basemapArchive());
  addProtocol('pmtiles', protocol.tile);
  protocolRegistered = true;
}

export const GREECE_CENTER: LonLat = [22.6, 39.2];

const POINT_COLORS: Record<PointKind, string> = {
  refuge: tokens.accent,
  water: tokens['steep-1-line'],
  helipad: tokens.caution,
  roadhead: tokens['ink-2'],
  summit: tokens.ink,
  position: tokens.nogo,
  waypoint: tokens['accent-hover'],
};

const CELL_FILL = {
  none: tokens['accent-soft'],
  low: tokens['go-soft'],
  moderate: tokens['caution-soft'],
  high: tokens['nogo-soft'],
};
const CELL_LINE = {
  none: tokens.accent,
  low: tokens.go,
  moderate: tokens.caution,
  high: tokens.nogo,
};

const GROUP_LAYERS: Record<Exclude<LayerGroup, 'points'>, string[]> = {
  route: ['route-casing', 'route-line'],
  exposed: ['exposed-line'],
  wildlife: ['cells-wildlife-fill', 'cells-wildlife-line'],
  herd: ['cells-herd-fill', 'cells-herd-line'],
};

function matchExpr(prop: string, values: Record<string, string>, fallback: string) {
  return [
    'match',
    ['get', prop],
    ...Object.entries(values).flat(),
    fallback,
  ] as unknown as ExpressionSpecification;
}

function upsertSource(map: MapLibreMap, id: string, data: GeoJSON.FeatureCollection): void {
  const existing = map.getSource<GeoJSONSource>(id);
  if (existing) void existing.setData(data);
  else map.addSource(id, { type: 'geojson', data });
}

function ensureLayer(map: MapLibreMap, layer: LayerSpecification): void {
  if (!map.getLayer(layer.id)) map.addLayer(layer);
}

export interface MapPill {
  group: LayerGroup;
  label: string;
}

interface MapViewProps {
  ref?: Ref<MapApi>;
  styleUrl: string;
  /** Accessible name of the map region. */
  label: string;
  center?: LonLat;
  zoom?: number;
  height?: number | string;
  onMapClick?: (position: LonLat) => void;
  legend?: ReactNode;
  pills?: MapPill[];
  /** Extra attribution next to the always-visible OSM line (e.g. data sources of overlays). */
  attribution?: string;
}

export function MapView({
  ref,
  styleUrl,
  label,
  center = GREECE_CENTER,
  zoom = 6,
  height = 360,
  onMapClick,
  legend,
  pills,
  attribution,
}: MapViewProps) {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const loadedRef = useRef(false);
  const pendingRef = useRef<((map: MapLibreMap) => void)[]>([]);
  const markerRef = useRef<Marker | null>(null);
  const positionMarkerRef = useRef<Marker | null>(null);
  const pointLayersRef = useRef<Set<string>>(new Set());
  const hiddenRef = useRef<Set<LayerGroup>>(new Set());
  const onClickRef = useRef(onMapClick);
  const [webgl] = useState(hasWebGL);
  const [pitched, setPitched] = useState(false);
  const [hidden, setHidden] = useState<Set<LayerGroup>>(new Set());
  const initial = useRef({ center, zoom, styleUrl });

  useEffect(() => {
    onClickRef.current = onMapClick;
  }, [onMapClick]);

  const run = (fn: (map: MapLibreMap) => void): void => {
    const map = mapRef.current;
    if (map && loadedRef.current) fn(map);
    else pendingRef.current.push(fn);
  };

  const applyVisibility = (map: MapLibreMap): void => {
    const groups: LayerGroup[] = ['route', 'exposed', 'points', 'wildlife', 'herd'];
    for (const g of groups) {
      const ids = g === 'points' ? [...pointLayersRef.current] : GROUP_LAYERS[g];
      for (const id of ids) {
        if (map.getLayer(id)) {
          map.setLayoutProperty(id, 'visibility', hiddenRef.current.has(g) ? 'none' : 'visible');
        }
      }
    }
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!webgl || !container) return;
    ensurePmtilesProtocol();
    const map = new MapLibreMap({
      container,
      style: initial.current.styleUrl,
      center: initial.current.center,
      zoom: initial.current.zoom,
      attributionControl: false,
      maxPitch: 70,
    });
    mapRef.current = map;
    map.on('load', () => {
      loadedRef.current = true;
      const queued = pendingRef.current;
      pendingRef.current = [];
      for (const fn of queued) fn(map);
    });
    map.on('click', (e) => onClickRef.current?.([e.lngLat.lng, e.lngLat.lat]));
    // Missing basemap tiles (before `make tiles`) must not break overlays.
    map.on('error', () => undefined);
    return () => {
      markerRef.current?.remove();
      positionMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
      loadedRef.current = false;
    };
  }, [webgl]);

  useImperativeHandle(
    ref,
    (): MapApi => ({
      addRoute(segments: RouteSegment[]) {
        run((map) => {
          upsertSource(map, 'route', {
            type: 'FeatureCollection',
            features: segments.map((s, i) => ({
              type: 'Feature',
              id: i,
              properties: { band: s.band },
              geometry: { type: 'LineString', coordinates: s.coordinates },
            })),
          });
          ensureLayer(map, {
            id: 'route-casing',
            type: 'line',
            source: 'route',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': tokens.surface, 'line-width': 8 },
          });
          ensureLayer(map, {
            id: 'route-line',
            type: 'line',
            source: 'route',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': matchExpr('band', BAND_LINE, tokens.accent), 'line-width': 5 },
          });
          applyVisibility(map);
        });
      },
      addExposed(lines: LonLat[][]) {
        run((map) => {
          upsertSource(map, 'exposed', {
            type: 'FeatureCollection',
            features: lines.map((coordinates) => ({
              type: 'Feature',
              properties: {},
              geometry: { type: 'LineString', coordinates },
            })),
          });
          ensureLayer(map, {
            id: 'exposed-line',
            type: 'line',
            source: 'exposed',
            paint: {
              'line-color': tokens.nogo,
              'line-width': 3,
              'line-dasharray': [1, 1.5],
              'line-offset': 6,
            },
          });
          applyVisibility(map);
        });
      },
      addPoints(kind: PointKind, features: PointFeature[]) {
        run((map) => {
          const id = `points-${kind}`;
          upsertSource(map, id, {
            type: 'FeatureCollection',
            features: features.map((f) => ({
              type: 'Feature',
              properties: { id: f.id, label: f.label ?? '' },
              geometry: { type: 'Point', coordinates: f.position },
            })),
          });
          ensureLayer(map, {
            id,
            type: 'circle',
            source: id,
            paint: {
              'circle-radius': 6,
              'circle-color': POINT_COLORS[kind],
              'circle-stroke-color': tokens.surface,
              'circle-stroke-width': 2,
            },
          });
          pointLayersRef.current.add(id);
          applyVisibility(map);
        });
      },
      addCells(cells: CellFeature[], options: CellOptions) {
        run((map) => {
          const lat = cells[0]?.rings[0]?.[0]?.[1] ?? GREECE_CENTER[1];
          const minzoom = cellMinZoom(options.sizeKm, lat);
          for (const group of ['wildlife', 'herd'] as const) {
            const source = `cells-${group}`;
            upsertSource(map, source, {
              type: 'FeatureCollection',
              features: cells
                .filter((c) => c.group === group)
                .map((c) => ({
                  type: 'Feature',
                  properties: { id: c.id, risk: c.risk },
                  geometry: { type: 'Polygon', coordinates: c.rings },
                })),
            });
            ensureLayer(map, {
              id: `${source}-fill`,
              type: 'fill',
              source,
              minzoom,
              paint: {
                'fill-color': matchExpr('risk', CELL_FILL, CELL_FILL.none),
                'fill-opacity': group === 'herd' ? 0.35 : 0.5,
              },
            });
            ensureLayer(map, {
              id: `${source}-line`,
              type: 'line',
              source,
              minzoom,
              paint: {
                'line-color': matchExpr('risk', CELL_LINE, CELL_LINE.none),
                'line-width': 2,
                ...(group === 'herd' ? { 'line-dasharray': [2, 1] } : {}),
              },
            });
          }
          // A 5 km cell must never shrink below ~40 px: cap how far the map can zoom out (D-10).
          map.setMinZoom(minzoom);
          applyVisibility(map);
        });
      },
      setMarker(position: LonLat | null) {
        run((map) => {
          if (!position) {
            markerRef.current?.remove();
            markerRef.current = null;
            return;
          }
          if (!markerRef.current) {
            markerRef.current = new Marker({ color: tokens.ink }).setLngLat(position).addTo(map);
          } else {
            markerRef.current.setLngLat(position);
          }
        });
      },
      fitBounds(bounds: [LonLat, LonLat]) {
        run((map) => map.fitBounds(bounds, { padding: 40, duration: 0, maxZoom: 15 }));
      },
      setLayerVisible(group: LayerGroup, visible: boolean) {
        if (visible) hiddenRef.current.delete(group);
        else hiddenRef.current.add(group);
        setHidden(new Set(hiddenRef.current));
        run(applyVisibility);
      },
    }),
    // The handle only closes over refs.
    [],
  );

  const locate = () => {
    if (!('geolocation' in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p: LonLat = [pos.coords.longitude, pos.coords.latitude];
        run((map) => {
          if (!positionMarkerRef.current) {
            positionMarkerRef.current = new Marker({ color: POINT_COLORS.position })
              .setLngLat(p)
              .addTo(map);
          } else positionMarkerRef.current.setLngLat(p);
          map.flyTo({ center: p, zoom: Math.max(map.getZoom(), 13) });
        });
      },
      () => undefined,
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const togglePitch = () => {
    const next = !pitched;
    setPitched(next);
    run((map) => map.easeTo({ pitch: next ? 60 : 0, duration: 400 }));
  };

  const togglePill = (group: LayerGroup) => {
    const visible = hiddenRef.current.has(group);
    if (visible) hiddenRef.current.delete(group);
    else hiddenRef.current.add(group);
    setHidden(new Set(hiddenRef.current));
    run(applyVisibility);
  };

  const ctrl =
    'flex h-11 w-11 items-center justify-center bg-surface text-lg font-semibold text-ink hover:bg-accent-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent';

  return (
    <div
      className="relative overflow-hidden rounded-panel border border-line bg-accent-soft"
      style={{ height }}
      role="region"
      aria-label={label}
    >
      {webgl ? (
        <div ref={containerRef} className="absolute inset-0" data-testid="map-canvas" />
      ) : (
        <div className="flex h-full items-center justify-center p-6 text-center text-sm text-ink-2">
          {t('map.noWebGL')}
        </div>
      )}

      {pills && pills.length > 0 ? (
        <div className="absolute left-2 top-2 flex flex-wrap gap-2">
          {pills.map((p) => {
            const on = !hidden.has(p.group);
            return (
              <button
                key={p.group}
                type="button"
                aria-pressed={on}
                onClick={() => togglePill(p.group)}
                className={`min-h-touch rounded-pill border px-3 text-xs font-semibold shadow-sm ${
                  on
                    ? 'border-accent bg-accent text-white'
                    : 'border-line-strong bg-surface text-ink'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      ) : null}

      {webgl ? (
        <div className="absolute right-2 top-2 flex flex-col overflow-hidden rounded-button border border-line-strong shadow-sm">
          <button
            type="button"
            className={ctrl}
            aria-label={t('map.zoomIn')}
            onClick={() => run((m) => m.zoomIn())}
          >
            <span aria-hidden="true">+</span>
          </button>
          <button
            type="button"
            className={`${ctrl} border-t border-line`}
            aria-label={t('map.zoomOut')}
            onClick={() => run((m) => m.zoomOut())}
          >
            <span aria-hidden="true">−</span>
          </button>
          <button
            type="button"
            className={`${ctrl} border-t border-line`}
            aria-label={t('map.locate')}
            onClick={locate}
          >
            <span aria-hidden="true">◎</span>
          </button>
          <button
            type="button"
            className={`${ctrl} border-t border-line text-xs`}
            aria-label={t('map.toggle3d')}
            aria-pressed={pitched}
            onClick={togglePitch}
          >
            <span aria-hidden="true">3D</span>
          </button>
        </div>
      ) : null}

      {legend ? (
        <div className="absolute bottom-8 left-2 max-w-[70%] rounded-control border border-line bg-surface/95 px-2 py-1.5">
          {legend}
        </div>
      ) : null}

      <div
        className="absolute bottom-0 right-0 max-w-full rounded-tl-control bg-surface/95 px-2 py-0.5 text-[11px] text-ink-2"
        data-testid="map-attribution"
      >
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
          className="underline"
        >
          © OpenStreetMap contributors
        </a>
        {' · '}
        <a href="https://protomaps.com" target="_blank" rel="noreferrer" className="underline">
          Protomaps
        </a>
        {attribution ? ` · ${attribution}` : ''}
      </div>
    </div>
  );
}
