import { useQuery } from '@tanstack/react-query';
import { api, type Schemas } from '../../api/client';
import { unwrap } from '../../api/errors';

export type ClientConfig = Schemas['ClientConfig'];

/** Used until /api/config answers (and if it never does, e.g. offline on first run). */
export const DEFAULT_CONFIG: ClientConfig = {
  features: { calibratedTimeModel: false, offlineMapDownload: false },
  client: {
    mapStyleUrl: '/tiles/style.json',
    supportedLanguages: ['el', 'en'],
    forecastHorizonDays: 14,
    staleAfterHours: 6,
  },
};

export function useConfig(): ClientConfig {
  const query = useQuery({
    queryKey: ['config'],
    queryFn: ({ signal }) => unwrap(api.GET('/api/config', { signal })),
    staleTime: 60 * 60 * 1000,
  });
  return query.data ?? DEFAULT_CONFIG;
}
