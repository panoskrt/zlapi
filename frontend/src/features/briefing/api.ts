import { useQuery } from '@tanstack/react-query';
import { api, type Schemas } from '../../api/client';
import { unwrap } from '../../api/errors';

export type Briefing = Schemas['Briefing'];

export interface BriefingParams {
  polyline: string;
  date: string;
  startTime: string;
  summitId?: string | null;
}

export const briefingKey = (p: BriefingParams) =>
  ['briefing', p.polyline, p.date, p.startTime, p.summitId ?? null] as const;

export function useBriefing(params: BriefingParams | null) {
  return useQuery({
    queryKey: params ? briefingKey(params) : ['briefing', null],
    queryFn: ({ signal }) =>
      unwrap(
        api.POST('/api/briefings', {
          body: {
            polyline: params?.polyline ?? '',
            date: params?.date ?? '',
            startTime: params?.startTime ?? '',
            ...(params?.summitId ? { summitId: params.summitId } : {}),
          },
          signal,
        }),
      ),
    enabled: params !== null,
    staleTime: 15 * 60 * 1000,
  });
}
