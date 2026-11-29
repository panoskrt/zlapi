import { useQuery } from '@tanstack/react-query';
import { api, type Schemas } from '../../api/client';
import { unwrap } from '../../api/errors';

export type RescueContext = Schemas['RescueContext'];

const round = (v: number) => Math.round(v * 1e4) / 1e4;

/** Rescue context; `alt` from device geolocation is passed when known (PLAN §11.8). */
export function useRescueContext(pos: { lat: number; lon: number; alt?: number | null } | null) {
  const query = pos
    ? {
        lat: round(pos.lat),
        lon: round(pos.lon),
        ...(pos.alt !== undefined && pos.alt !== null ? { alt: Math.round(pos.alt) } : {}),
      }
    : null;
  return useQuery({
    queryKey: ['rescue', query],
    queryFn: ({ signal }) =>
      unwrap(
        api.GET('/api/rescue/context', {
          params: { query: query ?? { lat: 0, lon: 0 } },
          signal,
        }),
      ),
    enabled: query !== null,
    staleTime: 10 * 60 * 1000,
  });
}
