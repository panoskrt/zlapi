import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { deleteTripAndMap, saveTripAndMap } from '../../lib/offline/tripMaps';
import {
  deleteSummit,
  importTrips,
  latestRescue,
  listSummits,
  listTrips,
  putSummit,
  type SavedSummit,
  type SavedTrip,
} from '../../lib/offline/store';

/**
 * Device-local data (Dexie). These use TanStack Query for caching/invalidation only; the `local`
 * keys are never persisted to the query cache.
 */
export const localKeys = {
  trips: ['local', 'trips'] as const,
  summits: ['local', 'summits'] as const,
  latestRescue: ['local', 'latestRescue'] as const,
};

export function useSavedTrips() {
  return useQuery({ queryKey: localKeys.trips, queryFn: listTrips, networkMode: 'always' });
}

export function useSavedSummits() {
  return useQuery({ queryKey: localKeys.summits, queryFn: listSummits, networkMode: 'always' });
}

export function useLatestRescue() {
  return useQuery({
    queryKey: localKeys.latestRescue,
    queryFn: async () => (await latestRescue()) ?? null,
    networkMode: 'always',
  });
}

function useInvalidateLocal() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: ['local'] });
}

export function useSaveTrip() {
  const invalidate = useInvalidateLocal();
  return useMutation({
    mutationFn: (trip: SavedTrip) => saveTripAndMap(trip),
    onSuccess: invalidate,
    networkMode: 'always',
  });
}

export function useDeleteTrip() {
  const invalidate = useInvalidateLocal();
  return useMutation({
    mutationFn: (id: string) => deleteTripAndMap(id),
    onSuccess: invalidate,
    networkMode: 'always',
  });
}

export function useImportTrips() {
  const invalidate = useInvalidateLocal();
  return useMutation({
    mutationFn: (json: string) => importTrips(json),
    onSuccess: invalidate,
    networkMode: 'always',
  });
}

export function useToggleSummit() {
  const invalidate = useInvalidateLocal();
  return useMutation({
    mutationFn: async ({ summit, saved }: { summit: SavedSummit; saved: boolean }) => {
      if (saved) await deleteSummit(summit.id);
      else await putSummit(summit);
    },
    onSuccess: invalidate,
    networkMode: 'always',
  });
}
