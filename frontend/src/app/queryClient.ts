import { QueryClient } from '@tanstack/react-query';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { kvStorage } from '../lib/offline/store';
import { ApiError } from '../api/errors';

const DAY = 24 * 60 * 60 * 1000;

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        gcTime: DAY,
        // Show cached data when offline instead of failing fast (offline-first PWA).
        networkMode: 'offlineFirst',
        refetchOnWindowFocus: false,
        retry: (count, error) =>
          count < 1 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
      },
      mutations: { networkMode: 'offlineFirst' },
    },
  });
}

/** TanStack Query cache persisted to IndexedDB (Dexie `kv` table). */
export const persister = createAsyncStoragePersister({
  storage: kvStorage,
  key: 'zlapi.query-cache',
  throttleTime: 1000,
});

export const PERSIST_MAX_AGE = DAY;
