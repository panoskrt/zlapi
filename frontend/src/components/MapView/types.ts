import type { LonLat } from '../../lib/geo/polyline';
import type { Band } from '../steepness';

export type PointKind =
  'refuge' | 'water' | 'helipad' | 'roadhead' | 'summit' | 'position' | 'waypoint';

export interface PointFeature {
  id: string;
  position: LonLat;
  label?: string;
}

export interface RouteSegment {
  band: Band;
  coordinates: LonLat[];
}

export type CellRisk = 'none' | 'low' | 'moderate' | 'high';

export interface CellFeature {
  id: string;
  /** GeoJSON polygon rings, [lon, lat]. */
  rings: number[][][];
  risk: CellRisk;
  /** Layer group: wildlife presence cells or herd-zone cells. */
  group: 'wildlife' | 'herd';
}

export interface CellOptions {
  /** Generalized cell size, used to cap the zoom-out so a cell stays ≥ ~40 px wide. */
  sizeKm: number;
}

export type LayerGroup = 'route' | 'exposed' | 'points' | 'wildlife' | 'herd';

/** Imperative layer API of {@link MapView} (T-006). Calls before the map has loaded are queued. */
export interface MapApi {
  addRoute(segments: RouteSegment[]): void;
  addExposed(lines: LonLat[][]): void;
  addPoints(kind: PointKind, features: PointFeature[]): void;
  addCells(cells: CellFeature[], options: CellOptions): void;
  setMarker(position: LonLat | null): void;
  fitBounds(bounds: [LonLat, LonLat]): void;
  setLayerVisible(group: LayerGroup, visible: boolean): void;
}
