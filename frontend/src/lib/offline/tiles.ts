import { FetchSource, PMTiles, type RangeResponse, type Source } from 'pmtiles';
import type { LonLat } from '../geo/polyline';

/** Basemap archive (served by the BFF; filled by `make tiles`). Style source: `pmtiles:///tiles/greece.pmtiles`. */
export const BASEMAP_URL = '/tiles/greece.pmtiles';
const CACHE_NAME = 'zlapi-tiles-v1';
const ZOOMS = [8, 9, 10, 11, 12, 13, 14] as const;
/** Average Protomaps vector tile size used for the pre-save estimate. */
const AVG_TILE_BYTES = 30 * 1024;
export const MAX_OFFLINE_TILES = 2000;

const hasCaches = () => typeof caches !== 'undefined';

function cacheKey(offset: number, length: number): string {
  return `/__zlapi-tiles${BASEMAP_URL}/${offset}-${length}`;
}

/**
 * A PMTiles source that answers byte ranges from Cache Storage when present (offline), and records
 * fetched ranges while a trip area is being saved.
 */
class OfflineCapableSource implements Source {
  private readonly inner: FetchSource;
  recording = false;
  recordedBytes = 0;

  constructor(url: string) {
    this.inner = new FetchSource(url);
  }

  getKey(): string {
    return this.inner.getKey();
  }

  async getBytes(
    offset: number,
    length: number,
    signal?: AbortSignal,
    etag?: string,
  ): Promise<RangeResponse> {
    const key = cacheKey(offset, length);
    if (hasCaches()) {
      const hit = await (await caches.open(CACHE_NAME)).match(key);
      if (hit) return { data: await hit.arrayBuffer() };
    }
    const res = await this.inner.getBytes(offset, length, signal, etag);
    if (this.recording && hasCaches()) {
      await (await caches.open(CACHE_NAME)).put(key, new Response(res.data.slice(0)));
      this.recordedBytes += res.data.byteLength;
    }
    return res;
  }
}

let source: OfflineCapableSource | null = null;
let archive: PMTiles | null = null;

/** The shared archive instance registered with the MapLibre pmtiles protocol. */
export function basemapArchive(): PMTiles {
  source ??= new OfflineCapableSource(BASEMAP_URL);
  archive ??= new PMTiles(source);
  return archive;
}

function lonToX(lon: number, z: number): number {
  return Math.floor(((lon + 180) / 360) * 2 ** z);
}

function latToY(lat: number, z: number): number {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
}

export type BBox = [number, number, number, number];

/** Route bounds padded by `padKm` (≈ 0.009° per km). */
export function paddedBBox(b: [LonLat, LonLat], padKm = 2): BBox {
  const dLat = padKm * 0.009;
  const dLon = dLat / Math.cos((((b[0][1] + b[1][1]) / 2) * Math.PI) / 180);
  return [b[0][0] - dLon, b[0][1] - dLat, b[1][0] + dLon, b[1][1] + dLat];
}

export function tilesInBBox(bbox: BBox): [number, number, number][] {
  const [w, s, e, n] = bbox;
  const out: [number, number, number][] = [];
  for (const z of ZOOMS) {
    for (let x = lonToX(w, z); x <= lonToX(e, z); x++) {
      for (let y = latToY(n, z); y <= latToY(s, z); y++) out.push([z, x, y]);
    }
  }
  return out;
}

/** Size estimate shown before saving (T-503). */
export function estimateTileBytes(bbox: BBox): { tiles: number; bytes: number } {
  const tiles = Math.min(tilesInBBox(bbox).length, MAX_OFFLINE_TILES);
  return { tiles, bytes: tiles * AVG_TILE_BYTES };
}

/** Downloads the basemap tiles of an area into Cache Storage. Returns the bytes stored, or null if unavailable. */
export async function saveTileArea(bbox: BBox): Promise<number | null> {
  if (!hasCaches()) return null;
  const pm = basemapArchive();
  const src = source;
  if (!src) return null;
  try {
    await pm.getHeader();
  } catch {
    return null;
  }
  src.recording = true;
  src.recordedBytes = 0;
  try {
    for (const [z, x, y] of tilesInBBox(bbox).slice(0, MAX_OFFLINE_TILES)) {
      await pm.getZxy(z, x, y);
    }
    return src.recordedBytes;
  } catch {
    return src.recordedBytes > 0 ? src.recordedBytes : null;
  } finally {
    src.recording = false;
  }
}
