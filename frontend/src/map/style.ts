import type { ExpressionSpecification, StyleSpecification } from 'maplibre-gl';
import type { Language } from '../lib/i18n';
import { hasSavedHeader } from '../lib/offline/tiles';

export const BASEMAP_PATH = '/tiles/greece.pmtiles';
/** Served from /tiles/fonts; the protocol falls back to glyphs saved with an offline area (lib/offline/tiles). */
export const GLYPHS = 'zlapi-glyphs://tiles/fonts/{fontstack}/{range}.pbf';
const ATTRIBUTION = '© OpenStreetMap contributors · Protomaps';
/** Online fallback when the local archive is not served: the OpenStreetMap standard raster tiles. */
export const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION = '© OpenStreetMap contributors';

/** Light topographic palette derived from PLAN §8 (limestone, deep green, steepness ochres). */
const C = {
  earth: '#F3F4F0',
  forest: '#D3E4CF',
  grass: '#E3EBD8',
  barren: '#ECE8DF',
  farmland: '#ECEFE0',
  urban: '#E6E6E0',
  glacier: '#FAFBFA',
  park: '#DDEAD6',
  water: '#B9D6E2',
  waterLine: '#8DBCD0',
  boundary: '#A3ACA5',
  highway: '#F1C56A',
  roadCasing: '#C9CEC6',
  road: '#FFFFFF',
  path: '#8A5B2D',
  track: '#A98458',
  building: '#D9D7CF',
  label: '#3E4943',
  labelHalo: '#F7F8F5',
  peak: '#16201A',
  waterLabel: '#4A7C91',
};

function name(lang: Language): ExpressionSpecification {
  return [
    'coalesce',
    ['get', `name:${lang}`],
    ['get', 'name'],
    ['get', lang === 'el' ? 'name:en' : 'name:el'],
  ];
}

/**
 * Local basemap served (`make tiles`): Protomaps vector tiles + local glyphs, saved with offline trips.
 * Otherwise: OpenStreetMap raster tiles straight from tile.openstreetmap.org (online only; the OSM tile
 * usage policy forbids bulk prefetching, so offline trips are saved without map tiles).
 */
export function buildStyle(lang: Language, hasBasemap: boolean): StyleSpecification {
  if (!hasBasemap) {
    return {
      version: 8,
      sources: {
        osm: {
          type: 'raster',
          tiles: [OSM_TILES],
          tileSize: 256,
          maxzoom: 19,
          attribution: OSM_ATTRIBUTION,
        },
      },
      layers: [
        { id: 'background', type: 'background', paint: { 'background-color': '#E7EBE3' } },
        { id: 'osm', type: 'raster', source: 'osm' },
      ],
    };
  }
  const src = 'protomaps';
  return {
    version: 8,
    glyphs: GLYPHS,
    sources: {
      [src]: { type: 'vector', url: `pmtiles://${BASEMAP_PATH}`, attribution: ATTRIBUTION },
    },
    layers: [
      // Protomaps has no ocean polygons: the sea is the background, land comes from `earth`.
      { id: 'background', type: 'background', paint: { 'background-color': C.water } },
      {
        id: 'earth',
        type: 'fill',
        source: src,
        'source-layer': 'earth',
        paint: { 'fill-color': C.earth },
      },
      {
        id: 'landcover',
        type: 'fill',
        source: src,
        'source-layer': 'landcover',
        paint: {
          'fill-color': [
            'match',
            ['get', 'kind'],
            'forest',
            C.forest,
            ['grassland', 'scrub'],
            C.grass,
            'barren',
            C.barren,
            'farmland',
            C.farmland,
            'urban_area',
            C.urban,
            'glacier',
            C.glacier,
            C.earth,
          ],
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 5, 1, 12, 0.6],
        },
      },
      {
        id: 'landuse',
        type: 'fill',
        source: src,
        'source-layer': 'landuse',
        filter: [
          'in',
          ['get', 'kind'],
          [
            'literal',
            [
              'forest',
              'wood',
              'park',
              'nature_reserve',
              'national_park',
              'protected_area',
              'grassland',
              'scrub',
            ],
          ],
        ],
        paint: {
          'fill-color': ['match', ['get', 'kind'], ['forest', 'wood'], C.forest, C.park],
          'fill-opacity': 0.55,
        },
      },
      {
        id: 'protected-outline',
        type: 'line',
        source: src,
        'source-layer': 'landuse',
        filter: [
          'in',
          ['get', 'kind'],
          ['literal', ['nature_reserve', 'national_park', 'protected_area']],
        ],
        minzoom: 8,
        paint: {
          'line-color': '#155E4B',
          'line-opacity': 0.35,
          'line-width': 1.2,
          'line-dasharray': [3, 2],
        },
      },
      {
        id: 'water',
        type: 'fill',
        source: src,
        'source-layer': 'water',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': C.water },
      },
      {
        id: 'waterways',
        type: 'line',
        source: src,
        'source-layer': 'water',
        filter: ['==', ['geometry-type'], 'LineString'],
        minzoom: 9,
        paint: {
          'line-color': C.waterLine,
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.6, 15, 2],
        },
      },
      {
        id: 'buildings',
        type: 'fill',
        source: src,
        'source-layer': 'buildings',
        minzoom: 13,
        paint: { 'fill-color': C.building, 'fill-opacity': 0.8 },
      },
      {
        id: 'boundaries',
        type: 'line',
        source: src,
        'source-layer': 'boundaries',
        paint: {
          'line-color': C.boundary,
          'line-width': ['match', ['get', 'kind'], 'country', 1.4, 0.7],
          'line-dasharray': [4, 2],
        },
      },
      {
        id: 'roads-casing',
        type: 'line',
        source: src,
        'source-layer': 'roads',
        filter: ['in', ['get', 'kind'], ['literal', ['highway', 'major_road', 'minor_road']]],
        minzoom: 9,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': C.roadCasing,
          'line-width': [
            'interpolate',
            ['exponential', 1.5],
            ['zoom'],
            9,
            ['match', ['get', 'kind'], 'highway', 2.5, 'major_road', 1.8, 1],
            15,
            ['match', ['get', 'kind'], 'highway', 12, 'major_road', 9, 6],
          ],
        },
      },
      {
        id: 'roads',
        type: 'line',
        source: src,
        'source-layer': 'roads',
        filter: ['in', ['get', 'kind'], ['literal', ['highway', 'major_road', 'minor_road']]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['match', ['get', 'kind'], 'highway', C.highway, C.road],
          'line-width': [
            'interpolate',
            ['exponential', 1.5],
            ['zoom'],
            6,
            ['match', ['get', 'kind'], 'highway', 1, 0.4],
            15,
            ['match', ['get', 'kind'], 'highway', 9, 'major_road', 7, 4],
          ],
        },
      },
      {
        id: 'tracks',
        type: 'line',
        source: src,
        'source-layer': 'roads',
        filter: ['all', ['==', ['get', 'kind'], 'path'], ['==', ['get', 'kind_detail'], 'track']],
        minzoom: 11,
        paint: {
          'line-color': C.track,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.8, 15, 2],
          'line-dasharray': [4, 2],
        },
      },
      {
        id: 'paths',
        type: 'line',
        source: src,
        'source-layer': 'roads',
        filter: ['all', ['==', ['get', 'kind'], 'path'], ['!=', ['get', 'kind_detail'], 'track']],
        minzoom: 11,
        paint: {
          'line-color': C.path,
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.7, 15, 1.8],
          'line-dasharray': [2, 1.5],
        },
      },
      {
        id: 'water-labels',
        type: 'symbol',
        source: src,
        'source-layer': 'water',
        filter: ['has', 'name'],
        minzoom: 7,
        layout: {
          'text-field': name(lang),
          'text-font': ['Noto Sans Italic'],
          'text-size': 12,
          'text-max-width': 8,
        },
        paint: {
          'text-color': C.waterLabel,
          'text-halo-color': C.labelHalo,
          'text-halo-width': 1.2,
        },
      },
      {
        id: 'peaks',
        type: 'circle',
        source: src,
        'source-layer': 'pois',
        filter: ['all', ['==', ['get', 'kind'], 'peak'], ['has', 'name']],
        minzoom: 9,
        paint: {
          'circle-radius': 2.6,
          'circle-color': C.peak,
          'circle-stroke-color': C.labelHalo,
          'circle-stroke-width': 1,
        },
      },
      {
        id: 'peak-labels',
        type: 'symbol',
        source: src,
        'source-layer': 'pois',
        filter: ['all', ['==', ['get', 'kind'], 'peak'], ['has', 'name']],
        minzoom: 9,
        layout: {
          'text-field': [
            'format',
            name(lang),
            { 'font-scale': 1 },
            '\n',
            {},
            [
              'case',
              ['has', 'elevation'],
              ['concat', ['to-string', ['round', ['to-number', ['get', 'elevation']]]], ' m'],
              '',
            ],
            { 'font-scale': 0.85, 'text-font': ['literal', ['Noto Sans Regular']] },
          ],
          'text-font': ['Noto Sans Medium'],
          'text-size': 11.5,
          'text-anchor': 'top',
          'text-offset': [0, 0.5],
          'text-max-width': 9,
          'symbol-sort-key': ['-', 0, ['to-number', ['coalesce', ['get', 'elevation'], 0]]],
        },
        paint: { 'text-color': C.peak, 'text-halo-color': C.labelHalo, 'text-halo-width': 1.4 },
      },
      {
        id: 'place-labels',
        type: 'symbol',
        source: src,
        'source-layer': 'places',
        filter: ['in', ['get', 'kind'], ['literal', ['locality', 'region', 'country']]],
        layout: {
          'text-field': name(lang),
          'text-font': ['Noto Sans Medium'],
          'text-size': [
            'interpolate',
            ['linear'],
            ['zoom'],
            5,
            ['match', ['get', 'kind'], 'country', 13, 'region', 11, 10],
            13,
            ['match', ['get', 'kind'], 'locality', 14, 12],
          ],
          'text-transform': ['match', ['get', 'kind'], 'region', 'uppercase', 'none'],
          'text-letter-spacing': ['match', ['get', 'kind'], 'region', 0.1, 0],
          'text-max-width': 8,
          'symbol-sort-key': ['coalesce', ['get', 'min_zoom'], 20],
        },
        paint: { 'text-color': C.label, 'text-halo-color': C.labelHalo, 'text-halo-width': 1.5 },
      },
    ],
  };
}

let basemapCheck: Promise<boolean> | null = null;

/**
 * Is the local basemap available? Served (`make tiles` / a deploy that ships it), checked once per page
 * load with a 2-byte range read; or, when the network is unreachable, an area saved for offline use.
 */
export function hasBasemap(): Promise<boolean> {
  // A static file, not an API call, so the generated client does not apply.
  // eslint-disable-next-line no-restricted-globals
  basemapCheck ??= fetch(BASEMAP_PATH, { headers: { Range: 'bytes=0-1' } })
    // Guard against SPA fallbacks answering 200 with index.html for a missing file.
    .then(
      (r) =>
        (r.ok || r.status === 206) && !(r.headers.get('content-type') ?? '').includes('text/html'),
    )
    .catch(() => hasSavedHeader());
  return basemapCheck;
}
