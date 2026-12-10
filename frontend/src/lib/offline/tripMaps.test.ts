import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeCaches } from '../../test/fakeCaches';
import { putTrip, type SavedTrip } from './store';
import { TILE_CACHE } from './tiles';
import { deleteTripAndMap, saveTripAndMap } from './tripMaps';

const trip = (id: string, keys: string[] | undefined): SavedTrip => ({
  id,
  name: id,
  savedAt: '2026-12-10T10:00:00+02:00',
  polyline: 'o~rsFqgwfC',
  date: '2026-12-12',
  startTime: '07:00',
  summitId: null,
  distanceKm: 6,
  briefing: null,
  rescue: null,
  rescueSavedAt: null,
  tileArea: { bbox: [22, 40, 22.4, 40.2], bytes: 10, savedAt: '2026-12-10T10:00:00+02:00', keys },
});

let fake: FakeCaches;
beforeEach(async () => {
  fake = new FakeCaches();
  vi.stubGlobal('caches', fake);
  const cache = await caches.open(TILE_CACHE);
  for (const k of ['/k1', '/k2', '/k3', '/k4']) await cache.put(k, new Response('x'));
});
afterEach(() => vi.unstubAllGlobals());

describe('trip maps', () => {
  it('removing a trip removes the map ranges only it used', async () => {
    await putTrip(trip('a', ['/k1', '/k2']));
    await putTrip(trip('b', ['/k2', '/k3']));

    await deleteTripAndMap('a');
    expect(fake.keys(TILE_CACHE).sort()).toEqual(['/k2', '/k3', '/k4']);

    await deleteTripAndMap('b');
    expect(fake.stores.has(TILE_CACHE)).toBe(false); // no trip has a map left
  });

  it('keeps everything while a remaining map predates key tracking', async () => {
    await putTrip(trip('a', ['/k1']));
    await putTrip(trip('legacy', undefined));
    await deleteTripAndMap('a');
    expect(fake.keys(TILE_CACHE)).toHaveLength(4);
    await deleteTripAndMap('legacy');
  });

  it('re-saving a trip frees ranges its new map no longer needs', async () => {
    await putTrip(trip('a', ['/k1', '/k2']));
    await saveTripAndMap(trip('a', ['/k2', '/k3']));
    expect(fake.keys(TILE_CACHE).sort()).toEqual(['/k2', '/k3', '/k4']);
    await deleteTripAndMap('a');
  });
});
