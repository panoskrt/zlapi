import { useQueries, useQuery } from '@tanstack/react-query';
import { api, type Schemas } from '../../api/client';
import { unwrap } from '../../api/errors';

export type SummitRef = Schemas['SummitRef'];
export type SummitWindow = Schemas['SummitWindow'];
export type Factor = Schemas['Factor'];

export function useSummits(params: { q?: string; featured?: boolean }) {
  const q = params.q?.trim() ?? '';
  return useQuery({
    queryKey: ['summits', q, params.featured ?? null],
    queryFn: ({ signal }) =>
      unwrap(
        api.GET('/api/summits', {
          params: {
            query: {
              ...(q ? { q } : {}),
              ...(params.featured !== undefined ? { featured: params.featured } : {}),
            },
          },
          signal,
        }),
      ),
    staleTime: 60 * 60 * 1000,
  });
}

export function useSummit(id: string | undefined) {
  return useQuery({
    queryKey: ['summit', id],
    queryFn: ({ signal }) =>
      unwrap(api.GET('/api/summits/{id}', { params: { path: { id: id ?? '' } }, signal })),
    enabled: Boolean(id),
    staleTime: 60 * 60 * 1000,
  });
}

function windowQuery(id: string | undefined, date: string) {
  return {
    queryKey: ['summitWindow', id, date] as const,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      unwrap(
        api.GET('/api/summits/{id}/window', {
          params: { path: { id: id ?? '' }, query: { date } },
          signal,
        }),
      ),
    enabled: Boolean(id),
    staleTime: 15 * 60 * 1000,
  };
}

export function useSummitWindow(id: string | undefined, date: string) {
  return useQuery(windowQuery(id, date));
}

/** Windows for several dates (the 5-day strip). */
export function useSummitWindows(id: string | undefined, dates: string[]) {
  return useQueries({ queries: dates.map((d) => windowQuery(id, d)) });
}
