import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { http, HttpResponse } from 'msw';
import { PMTiles, type RangeResponse, type Source } from 'pmtiles';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../../mocks/node';
import { FakeCaches } from '../../test/fakeCaches';
import {
  GLYPH_FONTS,
  GLYPH_RANGES,
  OfflineCapableSource,
  TILE_CACHE,
  downloadArea,
  hasSavedHeader,
  planArea,
  rangeKey,
  releaseKeys,
  tilesInBBox,
} from './tiles';

/** 45 KB extract of the Protomaps build around Mytikas, z11–13 (6 tiles). */
const fixture = readFileSync(resolve(process.cwd(), 'src/test/fixtures/mini.pmtiles'));
const bytes = fixture.buffer.slice(fixture.byteOffset, fixture.byteOffset + fixture.byteLength);
const BBOX: [number, number, number, number] = [22.34, 40.07, 22.38, 40.1];
const ZOOMS = [11, 12, 13];
const GLYPH_BYTES = 100;

class BufferSource implements Source {
  reads: string[] = [];
  getKey() {
    return 'mini';
  }
  getBytes(offset: number, length: number): Promise<RangeResponse> {
    this.reads.push(`${offset}-${length}`);
    return Promise.resolve({ data: bytes.slice(offset, offset + length) });
  }
}

let fake: FakeCaches;
beforeEach(() => {
  fake = new FakeCaches();
  vi.stubGlobal('caches', fake);
  server.use(
    http.all('*/tiles/fonts/*', () =>
      HttpResponse.arrayBuffer(new ArrayBuffer(GLYPH_BYTES), {
        headers: { 'content-length': String(GLYPH_BYTES) },
      }),
    ),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function deps() {
  const src = new BufferSource();
  return { src, pm: new PMTiles(src) };
}

describe('offline map areas', () => {
  it('plans the exact ranges of an area without downloading tile data', async () => {
    const d = deps();
    const plan = await planArea(BBOX, d, ZOOMS);
    expect(plan.tiles).toBe(6);
    // Header + root directory, then one data range per tile.
    expect(plan.ranges[0]).toMatchObject({ offset: 0, length: 16384 });
    expect(plan.ranges).toHaveLength(7);
    const glyphs = GLYPH_FONTS.length * GLYPH_RANGES.length;
    expect(plan.glyphs).toHaveLength(glyphs);
    const tileBytes = plan.ranges.reduce((s, r) => s + r.length, 0);
    expect(plan.bytes).toBe(tileBytes + glyphs * GLYPH_BYTES);
    expect(d.src.reads).toEqual(['0-16384']); // the root directory came with the header
  });

  it('downloads the planned ranges and glyphs, and reads them back offline', async () => {
    const d = deps();
    const plan = await planArea(BBOX, d, ZOOMS);
    const progress: number[] = [];
    const saved = await downloadArea(plan, (done) => progress.push(done), undefined, d.src);
    expect(saved.keys).toHaveLength(plan.ranges.length + plan.glyphs.length);
    expect(saved.bytes).toBe(plan.bytes);
    expect(progress.at(-1)).toBe(saved.keys.length);
    expect(await hasSavedHeader()).toBe(true);

    // Offline: the map reads the archive from the saved ranges only.
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const dead: Source = {
      getKey: () => 'mini',
      getBytes: () => Promise.reject(new Error('offline')),
    };
    const offlinePm = new PMTiles(new OfflineCapableSource(dead));
    const tiles = tilesInBBox(BBOX, ZOOMS);
    expect(tiles).toHaveLength(6);
    for (const [z, x, y] of tiles) {
      const live = await d.pm.getZxy(z, x, y);
      const fromCache = await offlinePm.getZxy(z, x, y);
      expect(fromCache?.data.byteLength).toBeGreaterThan(0);
      expect(fromCache?.data.byteLength).toBe(live?.data.byteLength);
    }
  });

  it('releases only the keys no other trip uses', async () => {
    const cache = await caches.open(TILE_CACHE);
    for (const k of ['a', 'b', 'c'])
      await cache.put(rangeKey(0, k.charCodeAt(0)), new Response('x'));
    const keys = ['a', 'b', 'c'].map((k) => rangeKey(0, k.charCodeAt(0)));
    await releaseKeys(keys, new Set([keys[1] ?? '']));
    expect(fake.keys(TILE_CACHE)).toEqual([new URL(keys[1] ?? '', 'http://x').pathname]);
  });
});
