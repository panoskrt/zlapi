import { clearSavedTiles, releaseKeys } from './tiles';
import { deleteTrip, getTrip, listTrips, putTrip, type SavedTrip } from './store';

/**
 * Frees the map ranges of `gone` that no trip in `remaining` still uses. When no remaining trip has a
 * map, the whole map cache is cleared; when a remaining map predates key tracking, nothing is deleted
 * (its ranges are unknown).
 */
export async function releaseMap(gone: SavedTrip['tileArea'], remaining: SavedTrip[]) {
  const maps = remaining.flatMap((t) => (t.tileArea ? [t.tileArea] : []));
  if (maps.length === 0) {
    await clearSavedTiles();
    return;
  }
  if (!gone?.keys || maps.some((m) => !m.keys)) return;
  await releaseKeys(gone.keys, new Set(maps.flatMap((m) => m.keys ?? [])));
}

/** Deletes a saved trip and the map ranges only it used. */
export async function deleteTripAndMap(id: string) {
  const gone = await getTrip(id);
  await deleteTrip(id);
  await releaseMap(gone?.tileArea ?? null, await listTrips());
}

/** Saves (or replaces) a trip; ranges of a replaced map that are no longer needed are freed. */
export async function saveTripAndMap(trip: SavedTrip) {
  const previous = await getTrip(trip.id);
  await putTrip(trip);
  if (previous?.tileArea) await releaseMap(previous.tileArea, await listTrips());
}
