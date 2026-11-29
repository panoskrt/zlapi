import { useMemo } from 'react';
import type { Schemas } from '../../api/client';
import { decodeToLonLat, type LonLat } from '../../lib/geo/polyline';
import {
  highestPoint,
  measureLine,
  pointAtKm,
  segmentLines,
  sliceLine,
  type MeasuredLine,
} from '../../lib/geo/route';
import { boundsOf, type MapPoint, type RouteSegment } from '../../map/MapCanvas';

export interface RouteView {
  line: MeasuredLine;
  segments: RouteSegment[];
  exposed: LonLat[][];
  bounds: [LonLat, LonLat] | null;
  start: LonLat | null;
  end: LonLat | null;
  highest: { pos: LonLat; altM: number; km: number } | null;
  points: MapPoint[];
}

/** Map geometry derived from a route analysis (server-simplified polyline + km-based segments). */
export function useRouteView(
  analysis: Schemas['RouteAnalysis'] | undefined,
  labels: { start: string; end: string },
): RouteView | null {
  return useMemo(() => {
    if (!analysis) return null;
    const coords = decodeToLonLat(analysis.polyline);
    if (coords.length < 2) return null;
    const line = measureLine(coords, analysis.distanceKm);
    const segments = segmentLines(line, analysis.segments);
    const exposed = analysis.exposed
      .map((e) => sliceLine(line, e.fromKm, e.toKm))
      .filter((c) => c.length > 1);
    const start = coords[0] ?? null;
    const end = coords[coords.length - 1] ?? null;
    const highest = highestPoint(line, analysis.profile);
    const points: MapPoint[] = [];
    if (start) points.push({ id: 'start', kind: 'start', position: start, label: labels.start });
    if (end) points.push({ id: 'end', kind: 'end', position: end, label: labels.end });
    return { line, segments, exposed, bounds: boundsOf(coords), start, end, highest, points };
  }, [analysis, labels.start, labels.end]);
}

export function markerAt(view: RouteView | null, km: number | null): LonLat | null {
  return view && km !== null ? pointAtKm(view.line, km) : null;
}
