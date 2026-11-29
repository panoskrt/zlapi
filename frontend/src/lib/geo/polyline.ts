import polyline from '@mapbox/polyline';

/** [lon, lat] — GeoJSON order (PLAN §5.1). */
export type LonLat = [number, number];

/** Google encoded polyline, precision 5 (PLAN §11.1). Input is [lon, lat]. */
export function encodeLonLat(coords: readonly LonLat[]): string {
  return polyline.encode(
    coords.map(([lon, lat]) => [lat, lon]),
    5,
  );
}

export function decodeToLonLat(encoded: string): LonLat[] {
  return polyline.decode(encoded, 5).map(([lat, lon]) => [lon, lat]);
}
