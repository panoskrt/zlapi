import type { Schemas } from '../../api/client';
import type { LonLat } from '../../lib/geo/polyline';
import { haversineKm } from '../../lib/geo/route';

/** The closest listed summit within `maxKm` of a position (used to link a route to its summit). */
export function nearestSummit(
  summits: readonly Schemas['SummitRef'][],
  pos: LonLat,
  maxKm = 2,
): Schemas['SummitRef'] | null {
  let best: { s: Schemas['SummitRef']; d: number } | null = null;
  for (const s of summits) {
    const d = haversineKm(pos, [s.lon, s.lat]);
    if (d <= maxKm && (!best || d < best.d)) best = { s, d };
  }
  return best?.s ?? null;
}
