import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Map as MapLibreMap,
  Marker,
  addProtocol,
  setWorkerUrl,
  type GeoJSONSource,
  type MapMouseEvent,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// maplibre-gl derives its worker URL from import.meta.url, which breaks once bundled.
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Protocol } from 'pmtiles';
import { useLanguage } from '../lib/i18n';
import type { LonLat } from '../lib/geo/polyline';
import { basemapArchive, loadGlyphs } from '../lib/offline/tiles';
import { hasWebGL } from './webgl';
import { BAND_LINE_COLOR, type Band } from '../ui/domain';
import { Icon } from '../ui/Icon';
import { cx } from '../ui/primitives';
import { buildStyle, hasBasemap } from './style';

export const GREECE_CENTER: LonLat = [22.9, 38.9];
export const GREECE_ZOOM = 5.6;

export type PointKind =
  | 'start'
  | 'end'
  | 'summit'
  /** A smaller peak, shown as the map zooms in. */
  | 'peak'
  | 'refuge'
  | 'water'
  | 'helipad'
  | 'roadhead'
  | 'position'
  | 'pick';

/** Visible area `[west, south, east, north]` and zoom, reported after every move. */
export interface MapView {
  bbox: [number, number, number, number];
  zoom: number;
}

export interface MapPoint {
  id: string;
  kind: PointKind;
  position: LonLat;
  label?: string;
}

export interface MapCell {
  id: string;
  rings: number[][][];
  tone: 'go' | 'caution' | 'nogo' | 'accent';
}

export interface RouteSegment {
  band: Band;
  coordinates: LonLat[];
}

export interface MapCanvasProps {
  /** Route coloured by steepness band. */
  route?: RouteSegment[] | null;
  /** Plain route line (e.g. before analysis). */
  line?: LonLat[] | null;
  exposed?: LonLat[][] | null;
  points?: MapPoint[];
  cells?: MapCell[];
  /** Hover marker synced with the elevation profile. */
  marker?: LonLat | null;
  /** Fit to these bounds whenever `fitKey` changes. */
  fit?: [LonLat, LonLat] | null;
  fitKey?: string;
  center?: LonLat;
  zoom?: number;
  minZoom?: number;
  onMapClick?: (pos: LonLat) => void;
  onPointClick?: (point: MapPoint) => void;
  /** Called once the map has loaded and after every pan or zoom. */
  onViewChange?: (view: MapView) => void;
  className?: string;
  label: string;
  children?: ReactNode;
}

let protocolReady = false;
function ensureProtocol(): void {
  if (protocolReady) return;
  setWorkerUrl(maplibreWorkerUrl);
  const protocol = new Protocol();
  protocol.add(basemapArchive()); // shares ranges saved for offline trips (Cache Storage)
  addProtocol('pmtiles', protocol.tile);
  // Label glyphs: network online, the copy saved with an offline area otherwise.
  addProtocol('zlapi-glyphs', async (params, abort) => ({
    data: await loadGlyphs(params.url, abort.signal),
  }));
  protocolReady = true;
}

const POINT_COLOR: Record<PointKind, string> = {
  start: '#155E4B',
  end: '#16201A',
  summit: '#16201A',
  peak: '#55605A',
  refuge: '#155E4B',
  water: '#2E7EA0',
  helipad: '#9A5B00',
  roadhead: '#55605A',
  position: '#C2410C',
  pick: '#C2410C',
};
const CELL_FILL = { go: '#E3F1E8', caution: '#FBEFD9', nogo: '#FDE7E4', accent: '#E4EFEA' };
const CELL_LINE = { go: '#1B6E45', caution: '#9A5B00', nogo: '#B42318', accent: '#155E4B' };

type Geometry =
  | { type: 'Point'; coordinates: LonLat }
  | { type: 'LineString'; coordinates: LonLat[] }
  | { type: 'Polygon'; coordinates: number[][][] };
interface Feature {
  type: 'Feature';
  id?: number;
  properties: Record<string, unknown>;
  geometry: Geometry;
}
interface FC {
  type: 'FeatureCollection';
  features: Feature[];
}
const empty = (): FC => ({ type: 'FeatureCollection', features: [] });

function routeFc(route: RouteSegment[] | null | undefined, line: LonLat[] | null | undefined): FC {
  if (route && route.length > 0) {
    return {
      type: 'FeatureCollection',
      features: route.map((s, i) => ({
        type: 'Feature',
        id: i,
        properties: { color: BAND_LINE_COLOR[s.band] },
        geometry: { type: 'LineString', coordinates: s.coordinates },
      })),
    };
  }
  if (line && line.length > 1) {
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { color: '#155E4B' },
          geometry: { type: 'LineString', coordinates: line },
        },
      ],
    };
  }
  return empty();
}

function linesFc(lines: LonLat[][] | null | undefined): FC {
  return {
    type: 'FeatureCollection',
    features: (lines ?? []).map((c) => ({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: c },
    })),
  };
}

function pointsFc(points: MapPoint[] | undefined): FC {
  return {
    type: 'FeatureCollection',
    features: (points ?? []).map((p) => ({
      type: 'Feature',
      properties: { id: p.id, kind: p.kind, label: p.label ?? '', color: POINT_COLOR[p.kind] },
      geometry: { type: 'Point', coordinates: p.position },
    })),
  };
}

function cellsFc(cells: MapCell[] | undefined): FC {
  return {
    type: 'FeatureCollection',
    features: (cells ?? []).map((c) => ({
      type: 'Feature',
      properties: { id: c.id, fill: CELL_FILL[c.tone], line: CELL_LINE[c.tone] },
      geometry: { type: 'Polygon', coordinates: c.rings },
    })),
  };
}

/** Adds the app's overlay sources and layers (after every style load). */
function addOverlays(map: MapLibreMap, withLabels: boolean): void {
  const src = (id: string) => {
    if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: empty() });
  };
  ['cells', 'route', 'exposed', 'points'].forEach(src);
  map.addLayer({
    id: 'cells-fill',
    type: 'fill',
    source: 'cells',
    paint: { 'fill-color': ['get', 'fill'], 'fill-opacity': 0.55 },
  });
  map.addLayer({
    id: 'cells-line',
    type: 'line',
    source: 'cells',
    paint: { 'line-color': ['get', 'line'], 'line-width': 2, 'line-dasharray': [2, 1] },
  });
  map.addLayer({
    id: 'route-casing',
    type: 'line',
    source: 'route',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#FFFFFF', 'line-width': 8 },
  });
  map.addLayer({
    id: 'route-line',
    type: 'line',
    source: 'route',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': 5 },
  });
  map.addLayer({
    id: 'exposed-line',
    type: 'line',
    source: 'exposed',
    layout: { 'line-cap': 'round' },
    paint: {
      'line-color': '#B42318',
      'line-width': 3,
      'line-dasharray': [1, 1.2],
      'line-offset': 6,
    },
  });
  map.addLayer({
    id: 'points-circle',
    type: 'circle',
    source: 'points',
    paint: {
      'circle-radius': [
        'match',
        ['get', 'kind'],
        ['start', 'end', 'pick', 'position'],
        7,
        'summit',
        6,
        'peak',
        4,
        5,
      ],
      'circle-color': ['get', 'color'],
      'circle-stroke-color': '#FFFFFF',
      'circle-stroke-width': 2,
    },
  });
  if (withLabels) {
    map.addLayer({
      id: 'points-label',
      type: 'symbol',
      source: 'points',
      filter: ['!=', ['get', 'label'], ''],
      layout: {
        'text-field': ['get', 'label'],
        'text-font': ['Noto Sans Medium'],
        'text-size': 12,
        'text-anchor': 'left',
        'text-offset': [0.9, 0],
        'text-optional': true,
      },
      paint: { 'text-color': '#16201A', 'text-halo-color': '#FFFFFF', 'text-halo-width': 1.6 },
    });
  }
}

/**
 * The app's map (T-006): MapLibre + local PMTiles basemap. Works without the basemap (plain canvas,
 * still interactive) and without WebGL (text fallback). Overlays are declarative props.
 */
export function MapCanvas(props: MapCanvasProps) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const propsRef = useRef(props);
  useEffect(() => {
    propsRef.current = props;
  });
  const [ready, setReady] = useState(false);
  const [basemap, setBasemap] = useState<boolean | null>(null);
  const [webgl] = useState(hasWebGL);
  const [pitched, setPitched] = useState(false);

  useEffect(() => {
    let alive = true;
    void hasBasemap().then((ok) => alive && setBasemap(ok));
    return () => {
      alive = false;
    };
  }, []);

  // Create the map once the basemap check has finished; recreate on language change (labels).
  useEffect(() => {
    if (!webgl || basemap === null || !container.current) return;
    ensureProtocol();
    const p = propsRef.current;
    const map = new MapLibreMap({
      container: container.current,
      style: buildStyle(lang, basemap),
      center: mapRef.current?.getCenter() ?? p.center ?? GREECE_CENTER,
      zoom: mapRef.current?.getZoom() ?? p.zoom ?? GREECE_ZOOM,
      minZoom: p.minZoom ?? 4,
      maxZoom: 16,
      maxBounds: [
        [16.5, 33.0],
        [32.5, 43.5],
      ],
      attributionControl: false,
      dragRotate: true,
      cooperativeGestures: false,
    });
    mapRef.current = map;
    if (import.meta.env.DEV) Object.assign(globalThis, { __zlapiMap: map }); // debugging aid in dev only
    const reportView = () => {
      const b = map.getBounds();
      propsRef.current.onViewChange?.({
        bbox: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()],
        zoom: map.getZoom(),
      });
    };
    map.on('load', () => {
      addOverlays(map, basemap);
      setReady(true);
      reportView();
    });
    map.on('moveend', reportView);
    // Keep the canvas in step with layout changes (panels opening, header strips appearing).
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => map.resize()) : null;
    observer?.observe(container.current);
    const onClick = (e: MapMouseEvent) => {
      const hit = map.queryRenderedFeatures(e.point, { layers: ['points-circle'] })[0];
      const id = hit?.properties.id as string | undefined;
      const point = id ? propsRef.current.points?.find((pt) => pt.id === id) : undefined;
      if (point && propsRef.current.onPointClick) {
        propsRef.current.onPointClick(point);
        return;
      }
      propsRef.current.onMapClick?.([e.lngLat.lng, e.lngLat.lat]);
    };
    map.on('click', onClick);
    map.on('mousemove', (e) => {
      const over =
        map.getLayer('points-circle') &&
        map.queryRenderedFeatures(e.point, { layers: ['points-circle'] }).length > 0;
      map.getCanvas().style.cursor =
        over && propsRef.current.onPointClick
          ? 'pointer'
          : propsRef.current.onMapClick
            ? 'crosshair'
            : '';
    });
    return () => {
      observer?.disconnect();
      setReady(false);
      markerRef.current?.remove();
      markerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, [webgl, basemap, lang]);

  // Overlay data.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    void map.getSource<GeoJSONSource>('route')?.setData(routeFc(props.route, props.line));
    void map.getSource<GeoJSONSource>('exposed')?.setData(linesFc(props.exposed));
    void map.getSource<GeoJSONSource>('points')?.setData(pointsFc(props.points));
    void map.getSource<GeoJSONSource>('cells')?.setData(cellsFc(props.cells));
  }, [ready, props.route, props.line, props.exposed, props.points, props.cells]);

  // Fit bounds when the key changes.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !props.fit) return;
    map.resize();
    const [[w, s], [e, n]] = props.fit;
    const single = Math.abs(e - w) < 1e-4 && Math.abs(n - s) < 1e-4;
    if (single) map.flyTo({ center: [w, s], zoom: Math.max(map.getZoom(), 12), duration: 600 });
    else
      map.fitBounds(
        [
          [w, s],
          [e, n],
        ],
        { padding: { top: 48, bottom: 48, left: 48, right: 48 }, maxZoom: 14, duration: 600 },
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, props.fitKey]);

  // Hover marker.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    if (!props.marker) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    if (!markerRef.current) {
      const el = document.createElement('div');
      el.className = 'h-4 w-4 rounded-full border-[3px] border-white bg-ink shadow-md';
      markerRef.current = new Marker({ element: el }).setLngLat(props.marker).addTo(map);
    } else {
      markerRef.current.setLngLat(props.marker);
    }
  }, [ready, props.marker]);

  // Zoom floor (e.g. so a 5 km wildlife cell is never drawn smaller than ~40 px, D-10).
  useEffect(() => {
    if (ready && mapRef.current && props.minZoom !== undefined)
      mapRef.current.setMinZoom(props.minZoom);
  }, [ready, props.minZoom]);

  if (!webgl) {
    return (
      <div
        className={cx(
          'flex items-center justify-center bg-[#E7EBE3] p-6 text-center text-sm text-ink-2',
          props.className,
        )}
        role="note"
      >
        <p className="max-w-xs">{t('map.noWebGL')}</p>
      </div>
    );
  }

  const locate = () => {
    if (!('geolocation' in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      (p) => mapRef.current?.flyTo({ center: [p.coords.longitude, p.coords.latitude], zoom: 13 }),
      () => undefined,
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };
  const toggle3d = () => {
    const next = !pitched;
    setPitched(next);
    mapRef.current?.easeTo({ pitch: next ? 55 : 0, bearing: next ? -15 : 0, duration: 500 });
  };

  return (
    <div
      className={cx(
        'overflow-hidden bg-[#E7EBE3]',
        /\b(absolute|fixed|sticky)\b/.test(props.className ?? '') ? '' : 'relative',
        props.className,
      )}
    >
      {/* MapLibre forces position:relative on its container, so size it explicitly. */}
      <div ref={container} className="h-full w-full" role="region" aria-label={props.label} />
      {props.children}
      <div className="absolute right-2 top-2 z-10 flex flex-col overflow-hidden rounded-button border border-line bg-surface/95 shadow-sm">
        <MapButton icon="plus" label={t('map.zoomIn')} onClick={() => mapRef.current?.zoomIn()} />
        <MapButton
          icon="minus"
          label={t('map.zoomOut')}
          onClick={() => mapRef.current?.zoomOut()}
        />
        <MapButton icon="locate" label={t('map.locate')} onClick={locate} />
        <MapButton icon="cube" label={t('map.toggle3d')} onClick={toggle3d} pressed={pitched} />
      </div>
      <p className="absolute bottom-1 right-1 z-10 rounded bg-surface/85 px-1.5 py-0.5 text-[10px] text-ink-2">
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
          className="underline-offset-2 hover:underline"
        >
          © OpenStreetMap contributors
        </a>
        {basemap ? ' · Protomaps' : null}
      </p>
    </div>
  );
}

function MapButton({
  icon,
  label,
  onClick,
  pressed,
}: {
  icon: 'plus' | 'minus' | 'locate' | 'cube';
  label: string;
  onClick: () => void;
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={cx(
        'flex h-11 w-11 items-center justify-center border-b border-line text-ink-2 last:border-b-0 hover:bg-accent-soft hover:text-accent',
        pressed && 'bg-accent-soft text-accent',
      )}
    >
      <Icon name={icon} size={18} />
    </button>
  );
}

/** Bounding box of coordinates as [[w,s],[e,n]]. */
export function boundsOf(coords: readonly LonLat[]): [LonLat, LonLat] | null {
  if (coords.length === 0) return null;
  let w = Infinity,
    s = Infinity,
    e = -Infinity,
    n = -Infinity;
  for (const [x, y] of coords) {
    w = Math.min(w, x);
    e = Math.max(e, x);
    s = Math.min(s, y);
    n = Math.max(n, y);
  }
  return [
    [w, s],
    [e, n],
  ];
}
