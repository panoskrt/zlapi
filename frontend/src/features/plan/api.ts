import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Schemas } from '../../api/client';
import { unwrap } from '../../api/errors';

export type RouteAnalysis = Schemas['RouteAnalysis'];
export type LatLon = Schemas['LatLon'];
export type AnalyzeBody = { polyline: string } | { from: LatLon; to: LatLon };

export const routeKey = (polyline: string) => ['route', polyline] as const;

function analyze(body: AnalyzeBody, signal?: AbortSignal): Promise<RouteAnalysis> {
  return unwrap(api.POST('/api/routes/analyze', { body, signal }));
}

/**
 * Analyses a full-resolution polyline or a waypoint pair. The result is cached under the
 * server-returned simplified polyline, which is what the URL fragment stores (PLAN §11.1 step 7).
 */
export function useAnalyzeRoute() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: AnalyzeBody) => analyze(body),
    onSuccess: (data) => client.setQueryData(routeKey(data.polyline), data),
  });
}

/** Restores an analysis from a (server-simplified) polyline, e.g. from `#r=` on reload. */
export function useRouteAnalysis(polyline: string | null) {
  return useQuery({
    queryKey: routeKey(polyline ?? ''),
    queryFn: ({ signal }) => analyze({ polyline: polyline ?? '' }, signal),
    enabled: Boolean(polyline),
    staleTime: 24 * 60 * 60 * 1000,
  });
}
