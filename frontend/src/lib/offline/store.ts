import Dexie, { type Table } from 'dexie';
import type { Schemas } from '../../api/client';

/** A saved trip lives only on this device (D-05). */
export interface SavedTrip {
  id: string;
  name: string;
  savedAt: string;
  polyline: string;
  date: string;
  startTime: string;
  summitId: string | null;
  distanceKm: number | null;
  briefing: Schemas['Briefing'] | null;
  /** Last rescue context for this trip (offline /help). */
  rescue: Schemas['RescueContext'] | null;
  rescueSavedAt: string | null;
  tileArea: TileArea | null;
}

/** Map of the trip area saved on this device (lib/offline/tiles). */
export interface TileArea {
  bbox: [number, number, number, number];
  bytes: number;
  savedAt: string;
  /** Cache Storage keys holding this area; absent on areas saved before keys were tracked. */
  keys?: string[];
}

export interface SavedSummit {
  id: string;
  names: { el: string; en: string };
  altM: number;
  savedAt: string;
}

interface KvRow {
  key: string;
  value: string;
}

class ZlapiDb extends Dexie {
  trips!: Table<SavedTrip, string>;
  summits!: Table<SavedSummit, string>;
  kv!: Table<KvRow, string>;

  constructor() {
    super('zlapi');
    this.version(1).stores({ trips: 'id, savedAt', summits: 'id, savedAt', kv: 'key' });
  }
}

// Dexie in browsers; an in-memory fallback where IndexedDB is missing (unit tests, locked-down browsers).
const hasIdb = typeof indexedDB !== 'undefined';
let db: ZlapiDb | null = null;
function dexie(): ZlapiDb | null {
  if (!hasIdb) return null;
  db ??= new ZlapiDb();
  return db;
}

const mem = {
  trips: new Map<string, SavedTrip>(),
  summits: new Map<string, SavedSummit>(),
  kv: new Map<string, string>(),
};

function byNewest<T extends { savedAt: string }>(a: T, b: T): number {
  return b.savedAt.localeCompare(a.savedAt);
}

export async function listTrips(): Promise<SavedTrip[]> {
  const d = dexie();
  const rows = d ? await d.trips.toArray() : [...mem.trips.values()];
  return rows.sort(byNewest);
}

export async function getTrip(id: string): Promise<SavedTrip | undefined> {
  const d = dexie();
  return d ? d.trips.get(id) : mem.trips.get(id);
}

export async function putTrip(trip: SavedTrip): Promise<void> {
  const d = dexie();
  if (d) await d.trips.put(trip);
  else mem.trips.set(trip.id, structuredClone(trip));
}

export async function deleteTrip(id: string): Promise<void> {
  const d = dexie();
  if (d) await d.trips.delete(id);
  else mem.trips.delete(id);
}

/** The most recently saved rescue context across saved trips (shown on /help when offline). */
export async function latestRescue(): Promise<SavedTrip | undefined> {
  const trips = await listTrips();
  return trips
    .filter((t) => t.rescue !== null && t.rescueSavedAt !== null)
    .sort((a, b) => (b.rescueSavedAt ?? '').localeCompare(a.rescueSavedAt ?? ''))[0];
}

export async function listSummits(): Promise<SavedSummit[]> {
  const d = dexie();
  const rows = d ? await d.summits.toArray() : [...mem.summits.values()];
  return rows.sort(byNewest);
}

export async function putSummit(summit: SavedSummit): Promise<void> {
  const d = dexie();
  if (d) await d.summits.put(summit);
  else mem.summits.set(summit.id, summit);
}

export async function deleteSummit(id: string): Promise<void> {
  const d = dexie();
  if (d) await d.summits.delete(id);
  else mem.summits.delete(id);
}

/** Async key/value storage for the TanStack Query persister. */
export const kvStorage = {
  async getItem(key: string): Promise<string | null> {
    const d = dexie();
    if (!d) return mem.kv.get(key) ?? null;
    try {
      return (await d.kv.get(key))?.value ?? null;
    } catch {
      return null;
    }
  },
  async setItem(key: string, value: string): Promise<void> {
    const d = dexie();
    if (!d) {
      mem.kv.set(key, value);
      return;
    }
    try {
      await d.kv.put({ key, value });
    } catch {
      // quota or private mode: persistence is best-effort
    }
  },
  async removeItem(key: string): Promise<void> {
    const d = dexie();
    if (!d) {
      mem.kv.delete(key);
      return;
    }
    await d.kv.delete(key);
  },
};

export interface TripExport {
  format: 'zlapi.trips';
  version: 1;
  exportedAt: string;
  trips: SavedTrip[];
}

export async function exportTrips(now: Date = new Date()): Promise<TripExport> {
  return {
    format: 'zlapi.trips',
    version: 1,
    exportedAt: now.toISOString(),
    trips: await listTrips(),
  };
}

type TripCore = Pick<SavedTrip, 'id' | 'name' | 'polyline' | 'date' | 'startTime' | 'savedAt'> &
  Partial<SavedTrip>;

function isTrip(v: unknown): v is TripCore {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    typeof r.name === 'string' &&
    typeof r.polyline === 'string' &&
    typeof r.date === 'string' &&
    typeof r.startTime === 'string' &&
    typeof r.savedAt === 'string'
  );
}

/** Imports an export file; returns the number of trips added or replaced. Throws on an invalid file. */
export async function importTrips(json: string): Promise<number> {
  const parsed = JSON.parse(json) as unknown;
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    (parsed as Record<string, unknown>).format !== 'zlapi.trips' ||
    !Array.isArray((parsed as Record<string, unknown>).trips)
  ) {
    throw new Error('import.invalid');
  }
  const trips = ((parsed as Record<string, unknown>).trips as unknown[]).filter(isTrip);
  for (const t of trips) {
    // Map tiles never travel in an export file: keep this device's map of the same trip, if any.
    const local = await getTrip(t.id);
    await putTrip({
      summitId: null,
      distanceKm: null,
      briefing: null,
      rescue: null,
      rescueSavedAt: null,
      ...t,
      tileArea: local?.tileArea ?? null,
    });
  }
  return trips.length;
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && 'storage' in navigator) {
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    }
  } catch {
    // not supported
  }
  return false;
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/** Test helper: clears the in-memory backend. */
export function __resetMemoryStore(): void {
  mem.trips.clear();
  mem.summits.clear();
  mem.kv.clear();
}
