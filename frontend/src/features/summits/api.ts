import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query';
import { api, type Schemas } from '../../api/client';
import { unwrap } from '../../api/errors';

export type SummitRef = Schemas['SummitRef'];
export type SummitWindow = Schemas['SummitWindow'];
export type Factor = Schemas['Factor'];
export type SuggestedRoute = Schemas['SuggestedRoute'];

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

/** Below this zoom the map shows only the featured summits; from here on, the peaks in view. */
export const PEAKS_IN_VIEW_MIN_ZOOM = 7;

/**
 * Peaks inside the visible map area: the API returns the 100 highest there, so zooming in reveals
 * smaller peaks. The area is rounded outward to 0.05° so small pans reuse the same answer.
 */
export function usePeaksInView(
  view: { bbox: [number, number, number, number]; zoom: number } | null,
) {
  const step = 0.05;
  const bbox = view
    ? [
        Math.floor(view.bbox[0] / step) * step,
        Math.floor(view.bbox[1] / step) * step,
        Math.ceil(view.bbox[2] / step) * step,
        Math.ceil(view.bbox[3] / step) * step,
      ]
        .map((v) => v.toFixed(2))
        .join(',')
    : '';
  return useQuery({
    queryKey: ['summits', 'bbox', bbox],
    queryFn: ({ signal }) =>
      unwrap(api.GET('/api/summits', { params: { query: { bbox } }, signal })),
    enabled: view !== null && view.zoom >= PEAKS_IN_VIEW_MIN_ZOOM,
    placeholderData: keepPreviousData,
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

/** Suggested ascents to a summit from nearby road access points (routed and analysed server-side). */
export function useSuggestedRoutes(id: string | undefined) {
  return useQuery({
    queryKey: ['summitRoutes', id],
    queryFn: ({ signal }) =>
      unwrap(api.GET('/api/summits/{id}/routes', { params: { path: { id: id ?? '' } }, signal })),
    enabled: Boolean(id),
    staleTime: 24 * 60 * 60 * 1000,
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
