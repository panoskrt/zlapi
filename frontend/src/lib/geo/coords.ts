import proj4 from 'proj4';

/**
 * Client-side coordinate formats (PLAN §11.8) so /help works offline.
 * EGSA87 / EPSG:2100 uses the official TOWGS84 shift -199.87,74.79,246.62,0,0,0,0.
 */
export const EPSG_2100 =
  '+proj=tmerc +lat_0=0 +lon_0=24 +k=0.9996 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=-199.87,74.79,246.62,0,0,0,0 +units=m +no_defs';
const WGS84 = 'EPSG:4326';

function utmDef(zone: number): string {
  return `+proj=utm +zone=${zone} +datum=WGS84 +units=m +no_defs`;
}

/** Groups an integer with spaces: 4437520 → "4 437 520". */
export function groupDigits(value: number): string {
  const n = Math.round(value);
  const sign = n < 0 ? '-' : '';
  return sign + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function formatDecimal(lat: number, lon: number): string {
  return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
}

function dmsPart(value: number, pos: string, neg: string): string {
  const hemi = value < 0 ? neg : pos;
  let totalSec = Math.round(Math.abs(value) * 3600);
  const deg = Math.floor(totalSec / 3600);
  totalSec -= deg * 3600;
  const min = Math.floor(totalSec / 60);
  const sec = totalSec - min * 60;
  return `${deg}°${String(min).padStart(2, '0')}′${String(sec).padStart(2, '0')}″${hemi}`;
}

/** DMS rounded to the nearest second, e.g. `40°05′02″N 22°21′46″E`. */
export function formatDms(lat: number, lon: number): string {
  return `${dmsPart(lat, 'N', 'S')} ${dmsPart(lon, 'E', 'W')}`;
}

export interface Grid {
  x: number;
  y: number;
  text: string;
}

export function toEgsa87(lat: number, lon: number): Grid {
  const [x, y] = proj4(WGS84, EPSG_2100, [lon, lat]);
  return { x: Math.round(x), y: Math.round(y), text: `X ${groupDigits(x)} · Y ${groupDigits(y)}` };
}

export interface Utm {
  zone: string;
  e: number;
  n: number;
  text: string;
}

/** UTM 34N west of 24°E, 35N east of it (Greece spans both). */
export function toUtm(lat: number, lon: number): Utm {
  const zone = lon < 24 ? 34 : 35;
  const [e, n] = proj4(WGS84, utmDef(zone), [lon, lat]);
  const label = `${zone}N`;
  return {
    zone: label,
    e: Math.round(e),
    n: Math.round(n),
    text: `${label} ${groupDigits(e)} E ${groupDigits(n)} N`,
  };
}

export interface CoordinateFormats {
  decimal: string;
  dms: string;
  egsa87: Grid;
  utm: Utm;
}

export function coordinateFormats(lat: number, lon: number): CoordinateFormats {
  return {
    decimal: formatDecimal(lat, lon),
    dms: formatDms(lat, lon),
    egsa87: toEgsa87(lat, lon),
    utm: toUtm(lat, lon),
  };
}

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
export type Compass = (typeof COMPASS)[number];

export function compassPoint(bearingDeg: number): Compass {
  const idx = Math.round((((bearingDeg % 360) + 360) % 360) / 45) % 8;
  return COMPASS[idx] ?? 'N';
}
