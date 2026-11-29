import type { LonLat } from './polyline';

const EARTH_RADIUS_KM = 6371.0088;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineKm(a: LonLat, b: LonLat): number {
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Cumulative great-circle distance (km) at each vertex. */
export function cumulativeKm(coords: readonly LonLat[]): number[] {
  const out: number[] = [];
  let total = 0;
  coords.forEach((c, i) => {
    const prev = coords[i - 1];
    if (prev) total += haversineKm(prev, c);
    out.push(total);
  });
  return out;
}

/**
 * A route geometry with distances rescaled to the server's `distanceKm` (which is measured on the
 * projected grid), so profile/segment kilometres line up with the line drawn on the map.
 */
export interface MeasuredLine {
  coords: LonLat[];
  km: number[];
}

export function measureLine(coords: readonly LonLat[], totalKm?: number): MeasuredLine {
  const raw = cumulativeKm(coords);
  const last = raw[raw.length - 1] ?? 0;
  const scale = totalKm && last > 0 ? totalKm / last : 1;
  return { coords: [...coords], km: raw.map((k) => k * scale) };
}

function lerp(a: LonLat, b: LonLat, t: number): LonLat {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/** Interpolated position at `km` along the line (clamped to the ends). */
export function pointAtKm(line: MeasuredLine, km: number): LonLat | null {
  const { coords, km: cum } = line;
  const first = coords[0];
  if (!first) return null;
  if (km <= 0) return first;
  for (let i = 1; i < coords.length; i++) {
    const k1 = cum[i] ?? 0;
    if (k1 >= km) {
      const k0 = cum[i - 1] ?? 0;
      const a = coords[i - 1] ?? first;
      const b = coords[i] ?? first;
      const t = k1 === k0 ? 0 : (km - k0) / (k1 - k0);
      return lerp(a, b, t);
    }
  }
  return coords[coords.length - 1] ?? first;
}

/** Sub-line between two distances, including interpolated end points. */
export function sliceLine(line: MeasuredLine, fromKm: number, toKm: number): LonLat[] {
  const start = pointAtKm(line, fromKm);
  const end = pointAtKm(line, toKm);
  if (!start || !end) return [];
  const inner = line.coords.filter((_, i) => {
    const k = line.km[i] ?? 0;
    return k > fromKm && k < toKm;
  });
  return [start, ...inner, end];
}

export interface BandLine<B extends string> {
  band: B;
  coordinates: LonLat[];
}

export function segmentLines<B extends string>(
  line: MeasuredLine,
  segments: readonly { fromKm: number; toKm: number; band: B }[],
): BandLine<B>[] {
  return segments
    .map((s) => ({ band: s.band, coordinates: sliceLine(line, s.fromKm, s.toKm) }))
    .filter((s) => s.coordinates.length >= 2);
}

export function bounds(coords: readonly LonLat[]): [LonLat, LonLat] | null {
  const first = coords[0];
  if (!first) return null;
  let [minX, minY] = first;
  let [maxX, maxY] = first;
  for (const [x, y] of coords) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return [
    [minX, minY],
    [maxX, maxY],
  ];
}

/** Position of the highest profile point (for fire / rescue lookups). */
export function highestPoint(
  line: MeasuredLine,
  profile: readonly { km: number; altM: number }[],
): { pos: LonLat; altM: number; km: number } | null {
  let best: { km: number; altM: number } | undefined;
  for (const p of profile) if (!best || p.altM > best.altM) best = p;
  if (!best) return null;
  const pos = pointAtKm(line, best.km);
  return pos ? { pos, altM: best.altM, km: best.km } : null;
}
