import createClient from 'openapi-fetch';
import type { components, paths } from './schema';

export type Schemas = components['schemas'];

/**
 * Same-origin BFF (D-07). The generated paths already carry the `/api` prefix, so every request
 * goes to `/api/...`. The origin is made absolute when a window exists so Node test runtimes resolve it.
 */
function apiBase(): string {
  return typeof window !== 'undefined' ? window.location.origin : '';
}

/**
 * The generated openapi-fetch client. `fetch` is resolved lazily so test interceptors (MSW)
 * installed after module load still see the requests.
 */
export const api = createClient<paths>({
  baseUrl: apiBase(),
  fetch: (request: Request) => globalThis.fetch(request),
});
