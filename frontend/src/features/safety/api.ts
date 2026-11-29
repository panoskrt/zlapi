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

export function useWildlife({ lat, lon, month, alt }: SafetyQuery) {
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
    staleTime: 60 * 60 * 1000,
  });
}

export function useHerdSafety({ lat, lon, month }: SafetyQuery) {
  const query = { lat: round(lat), lon: round(lon), month };
  return useQuery({
    queryKey: ['herd', query],
    queryFn: ({ signal }) => unwrap(api.GET('/api/safety/animals', { params: { query }, signal })),
    staleTime: 60 * 60 * 1000,
  });
}
