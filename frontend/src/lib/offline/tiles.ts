import {
  FetchSource,
  PMTiles,
  findTile,
  zxyToTileId,
  type RangeResponse,
  type Source,
} from 'pmtiles';
import type { LonLat } from '../geo/polyline';

/**
 * Offline map areas (T-503). Tiles come only from our own Protomaps archive, never from
 * tile.openstreetmap.org, whose usage policy forbids saving areas for later.
 *
 * A trip's area is saved as the exact byte ranges of the archive that MapLibre will ask for (header,
 * leaf directories, tile data) plus the label glyphs, each stored in Cache Storage under its own key.
 * Ranges are shared between overlapping trips, so a trip remembers its keys and deleting it removes
 * only the keys no other saved trip still needs.
 */

/** Basemap archive (served by the BFF; filled by `make tiles`). Style source: `pmtiles:///tiles/greece.pmtiles`. */
export const BASEMAP_URL = '/tiles/greece.pmtiles';
export const TILE_CACHE = 'zlapi-tiles-v1';
/** Zoom levels saved for an area; the map over-zooms the last one. */
export const OFFLINE_ZOOMS = [6, 7, 8, 9, 10, 11, 12, 13, 14] as const;
export const MAX_OFFLINE_TILES = 4000;
/** pmtiles reads the header and root directory with one request of this length. */
const HEADER_LENGTH = 16384;

/** Label glyphs (see `map/style.ts`): every font stack the style uses × the ranges for Greek and Latin. */
export const GLYPH_FONTS = ['Noto Sans Regular', 'Noto Sans Medium', 'Noto Sans Italic'] as const;
export const GLYPH_RANGES = [
  '0-255',
  '256-511',
  '768-1023',
  '1024-1279',
  '7936-8191',
  '8192-8447',
] as const;
export const glyphUrl = (font: string, range: string) =>
  `/tiles/fonts/${encodeURIComponent(font)}/${range}.pbf`;

const hasCaches = () => typeof caches !== 'undefined';
const openCache = () => caches.open(TILE_CACHE);
const offline = () => typeof navigator !== 'undefined' && !navigator.onLine;

export function rangeKey(offset: number, length: number): string {
  return `/__zlapi-tiles${BASEMAP_URL}/${offset}-${length}`;
}

async function cached(key: string): Promise<ArrayBuffer | null> {
  if (!hasCaches()) return null;
  // caches.match does not create the cache, unlike caches.open.
  const hit = await caches.match(key, { cacheName: TILE_CACHE });
  return hit ? hit.arrayBuffer() : null;
}

/**
 * A PMTiles source that reads the network while online (always current) and falls back to the ranges
 * saved in Cache Storage when offline or when the server cannot be reached.
 */
export class OfflineCapableSource implements Source {
  constructor(private readonly inner: Source) {}

  getKey(): string {
    return this.inner.getKey();
  }

  async getBytes(
    offset: number,
    length: number,
    signal?: AbortSignal,
    etag?: string,
  ): Promise<RangeResponse> {
    const key = rangeKey(offset, length);
    if (offline()) {
      const hit = await cached(key);
      if (hit) return { data: hit };
    }
    try {
      return await this.inner.getBytes(offset, length, signal, etag);
    } catch (error) {
      const hit = await cached(key);
      if (hit) return { data: hit };
      throw error;
    }
  }
}

let source: OfflineCapableSource | null = null;
let archive: PMTiles | null = null;

function shared(): { pm: PMTiles; src: Source } {
  source ??= new OfflineCapableSource(new FetchSource(BASEMAP_URL));
  archive ??= new PMTiles(source);
  return { pm: archive, src: source };
}

/** The shared archive instance registered with the MapLibre pmtiles protocol. */
export function basemapArchive(): PMTiles {
  return shared().pm;
}

/** Is a map available, online (archive served) or offline (a saved area)? */
export async function hasSavedHeader(): Promise<boolean> {
  return (await cached(rangeKey(0, HEADER_LENGTH))) !== null;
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

export function tilesInBBox(
  bbox: BBox,
  zooms: readonly number[] = OFFLINE_ZOOMS,
): [number, number, number][] {
  const [w, s, e, n] = bbox;
  const out: [number, number, number][] = [];
  for (const z of zooms) {
    for (let x = lonToX(w, z); x <= lonToX(e, z); x++) {
      for (let y = latToY(n, z); y <= latToY(s, z); y++) out.push([z, x, y]);
    }
  }
  return out;
}

export interface TileRange {
  key: string;
  offset: number;
  length: number;
}

/** Everything to download for an area: exact byte ranges and their total. */
export interface TilePlan {
  bbox: BBox;
  tiles: number;
  ranges: TileRange[];
  glyphs: string[];
  bytes: number;
}

/**
 * Lists the exact archive ranges an area needs by walking the archive's directories (only the small
 * directory ranges are read; no tile data is downloaded). Glyph sizes come from HEAD requests.
 */
export async function planArea(
  bbox: BBox,
  deps: { pm: PMTiles; src: Source } = shared(),
  zooms: readonly number[] = OFFLINE_ZOOMS,
): Promise<TilePlan> {
  const { pm, src } = deps;
  const header = await pm.getHeader();
  const ranges = new Map<string, TileRange>();
  const add = (offset: number, length: number) => {
    const key = rangeKey(offset, length);
    if (!ranges.has(key)) ranges.set(key, { key, offset, length });
  };
  add(0, HEADER_LENGTH);
  const tiles = tilesInBBox(bbox, zooms)
    .filter(([z]) => z >= header.minZoom && z <= header.maxZoom)
    .slice(0, MAX_OFFLINE_TILES);
  for (const [z, x, y] of tiles) {
    const id = zxyToTileId(z, x, y);
    let dirOffset = header.rootDirectoryOffset;
    let dirLength = header.rootDirectoryLength;
    for (let depth = 0; depth <= 3; depth++) {
      const entries = await pm.cache.getDirectory(src, dirOffset, dirLength, header);
      const entry = findTile(entries, id);
      if (!entry) break;
      if (entry.runLength > 0) {
        add(header.tileDataOffset + entry.offset, entry.length);
        break;
      }
      dirOffset = header.leafDirectoryOffset + entry.offset;
      dirLength = entry.length;
      add(dirOffset, dirLength);
    }
  }
  let bytes = [...ranges.values()].reduce((sum, r) => sum + r.length, 0);
  const glyphs = GLYPH_FONTS.flatMap((f) => GLYPH_RANGES.map((r) => glyphUrl(f, r)));
  for (const url of glyphs) {
    // Static files, not API calls: the generated client does not apply.
    // eslint-disable-next-line no-restricted-globals
    const head = await fetch(url, { method: 'HEAD' }).catch(() => null);
    bytes += Number(head?.headers.get('content-length') ?? 0);
  }
  return { bbox, tiles: tiles.length, ranges: [...ranges.values()], glyphs, bytes };
}

/**
 * Downloads a planned area into Cache Storage. Returns the stored keys (ranges and glyph URLs) and
 * the bytes stored. Ranges already saved by another trip are reused, not downloaded again.
 */
export async function downloadArea(
  plan: TilePlan,
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal,
  inner: Source = new FetchSource(BASEMAP_URL),
): Promise<{ keys: string[]; bytes: number }> {
  const cache = await openCache();
  const total = plan.ranges.length + plan.glyphs.length;
  let done = 0;
  let bytes = 0;
  const keys: string[] = [];
  for (const r of plan.ranges) {
    signal?.throwIfAborted();
    const hit = await cache.match(r.key);
    if (hit) {
      bytes += (await hit.arrayBuffer()).byteLength;
    } else {
      const res = await inner.getBytes(r.offset, r.length, signal);
      await cache.put(r.key, new Response(res.data.slice(0)));
      bytes += res.data.byteLength;
    }
    keys.push(r.key);
    onProgress?.(++done, total);
  }
  for (const url of plan.glyphs) {
    signal?.throwIfAborted();
    const hit = await cache.match(url);
    // eslint-disable-next-line no-restricted-globals
    const res = hit ?? (await fetch(url, { signal }));
    if (res.ok) {
      const data = await res.clone().arrayBuffer();
      if (!hit) await cache.put(url, res);
      bytes += data.byteLength;
      keys.push(url);
    }
    onProgress?.(++done, total);
  }
  return { keys, bytes };
}

/** Deletes saved keys that no other saved trip needs (`keep`). */
export async function releaseKeys(keys: readonly string[], keep: ReadonlySet<string>) {
  if (!hasCaches()) return;
  const cache = await openCache();
  await Promise.all(keys.filter((k) => !keep.has(k)).map((k) => cache.delete(k)));
}

/** Removes every saved map range (when no saved trip has a map left). */
export async function clearSavedTiles() {
  if (hasCaches()) await caches.delete(TILE_CACHE);
}

/** Label glyphs: network while online, saved copy offline (MapLibre protocol `zlapi-glyphs://`). */
export async function loadGlyphs(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  const path = url.replace(/^zlapi-glyphs:\/\//, '/');
  if (!offline()) {
    try {
      // eslint-disable-next-line no-restricted-globals
      const res = await fetch(path, { signal });
      if (res.ok) return await res.arrayBuffer();
    } catch {
      // fall back to the saved copy below
    }
  }
  const hit = await cached(path);
  if (hit) return hit;
  throw new Error(`glyphs unavailable: ${path}`);
}
