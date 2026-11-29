import { useQuery } from '@tanstack/react-query';
import { api, type Schemas } from '../../api/client';
import { unwrap } from '../../api/errors';

export type SpeciesAtCell = Schemas['SpeciesAtCell'];
export type HerdSafety = Schemas['HerdSafety'];
export type FireDanger = Schemas['FireDanger'];

const round = (v: number) => Math.round(v * 1e4) / 1e4;

export interface SafetyQuery {
  lat: number;
  lon: number;
  month: number;
  alt?: number | undefined;
}

export function useWildlife(q: SafetyQuery | null) {
  const { lat, lon, month, alt } = q ?? { lat: 0, lon: 0, month: 1, alt: undefined };
  const query = {
    lat: round(lat),
    lon: round(lon),
    month,
    ...(alt !== undefined ? { alt: Math.round(alt) } : {}),
  };
  return useQuery({
    queryKey: ['wildlife', query],
    queryFn: ({ signal }) =>
      unwrap(api.GET('/api/wildlife/species', { params: { query }, signal })),
    enabled: q !== null,
    staleTime: 60 * 60 * 1000,
  });
}

export function useHerdSafety(q: SafetyQuery | null) {
  const { lat, lon, month } = q ?? { lat: 0, lon: 0, month: 1 };
  const query = { lat: round(lat), lon: round(lon), month };
  return useQuery({
    queryKey: ['herd', query],
    queryFn: ({ signal }) => unwrap(api.GET('/api/safety/animals', { params: { query }, signal })),
    enabled: q !== null,
    staleTime: 60 * 60 * 1000,
  });
}
