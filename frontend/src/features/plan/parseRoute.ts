import { gpx, kml } from '@tmcw/togeojson';
import { encodeLonLat, type LonLat } from '../../lib/geo/polyline';

/** An XML parser producing something togeojson can walk (DOMParser on the main thread, miniDom in a worker). */
export type XmlParser = (text: string) => unknown;

export type ParseErrorCode = 'parse.unsupported' | 'parse.invalid' | 'parse.no_track';

export class RouteParseError extends Error {
  constructor(readonly code: ParseErrorCode) {
    super(code);
    this.name = 'RouteParseError';
  }
}

export interface ParsedRoute {
  /** Full-resolution encoded polyline (precision 5); never simplified on the client (PLAN §11.1). */
  polyline: string;
  points: number;
}

type Format = 'gpx' | 'kml' | 'geojson';

function detectFormat(name: string, text: string): Format {
  const lower = name.toLowerCase();
  if (lower.endsWith('.gpx')) return 'gpx';
  if (lower.endsWith('.kml')) return 'kml';
  if (lower.endsWith('.geojson') || lower.endsWith('.json')) return 'geojson';
  const head = text.trimStart().slice(0, 500);
  if (head.startsWith('{')) return 'geojson';
  if (head.includes('<gpx')) return 'gpx';
  if (head.includes('<kml')) return 'kml';
  throw new RouteParseError('parse.unsupported');
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

function toLonLat(p: unknown): LonLat | null {
  if (!Array.isArray(p) || p.length < 2) return null;
  const [lon, lat] = p as unknown[];
  if (typeof lon !== 'number' || typeof lat !== 'number') return null;
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
  return [lon, lat];
}

function linesOfGeometry(geom: unknown): LonLat[][] {
  if (!isRecord(geom)) return [];
  const coords = geom.coordinates;
  switch (geom.type) {
    case 'LineString':
      return Array.isArray(coords) ? [coords.map(toLonLat).filter((c) => c !== null)] : [];
    case 'MultiLineString':
      return Array.isArray(coords)
        ? coords.map((line) =>
            Array.isArray(line) ? line.map(toLonLat).filter((c) => c !== null) : [],
          )
        : [];
    case 'GeometryCollection':
      return Array.isArray(geom.geometries) ? geom.geometries.flatMap(linesOfGeometry) : [];
    default:
      return [];
  }
}

interface FeatureLike {
  geometry: unknown;
  properties: unknown;
}

function featuresOf(obj: unknown): FeatureLike[] {
  if (!isRecord(obj)) return [];
  if (obj.type === 'FeatureCollection' && Array.isArray(obj.features)) {
    return obj.features.flatMap(featuresOf);
  }
  if (obj.type === 'Feature') return [{ geometry: obj.geometry, properties: obj.properties }];
  if (typeof obj.type === 'string') return [{ geometry: obj, properties: null }];
  return [];
}

function gpxType(f: FeatureLike): string | undefined {
  return isRecord(f.properties) && typeof f.properties._gpxType === 'string'
    ? f.properties._gpxType
    : undefined;
}

/** Parses GPX (tracks, else routes), KML or GeoJSON and concatenates every segment in order. */
export function parseRouteText(name: string, text: string, parseXml: XmlParser): ParsedRoute {
  const format = detectFormat(name, text);
  let features: FeatureLike[];
  try {
    if (format === 'geojson') {
      features = featuresOf(JSON.parse(text) as unknown);
    } else {
      const doc = parseXml(text) as Document;
      const fc = format === 'gpx' ? gpx(doc) : kml(doc);
      features = featuresOf(fc);
      if (format === 'gpx') {
        const tracks = features.filter((f) => gpxType(f) === 'trk');
        features = tracks.length > 0 ? tracks : features.filter((f) => gpxType(f) === 'rte');
      }
    }
  } catch (e) {
    if (e instanceof RouteParseError) throw e;
    throw new RouteParseError('parse.invalid');
  }
  const coords = features.flatMap((f) => linesOfGeometry(f.geometry)).flat();
  if (coords.length < 2) throw new RouteParseError('parse.no_track');
  return { polyline: encodeLonLat(coords), points: coords.length };
}

export function domParseXml(text: string): Document {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) throw new Error('xml.invalid');
  return doc;
}
