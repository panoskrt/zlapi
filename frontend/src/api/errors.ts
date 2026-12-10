/** A failed API call. `code` is the RFC 9457 ProblemDetails extension (e.g. `route.too_large`). */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  /** The server's explanation (ProblemDetails `detail`), shown under the friendly message. */
  readonly detail: string | undefined;

  constructor(status: number, code: string, detail?: string) {
    super(detail ?? code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

function problemCode(body: unknown, status: number): { code: string; detail?: string } {
  if (typeof body === 'object' && body !== null) {
    const rec = body as Record<string, unknown>;
    const code = typeof rec.code === 'string' ? rec.code : undefined;
    const detail = typeof rec.detail === 'string' ? rec.detail : undefined;
    if (code) return detail ? { code, detail } : { code };
  }
  if (status === 0) return { code: 'network.offline' };
  if (status >= 500) return { code: 'upstream.unavailable' };
  return { code: 'http.' + String(status) };
}

interface FetchResult<T> {
  data?: T;
  error?: unknown;
  response: Response;
}

/** Turns an openapi-fetch result into data or a thrown {@link ApiError}. */
export async function unwrap<T>(promise: Promise<FetchResult<T>>): Promise<T> {
  let result: FetchResult<T>;
  try {
    result = await promise;
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ApiError(0, 'network.offline');
  }
  if (result.data !== undefined) return result.data;
  const { code, detail } = problemCode(result.error, result.response.status);
  throw new ApiError(result.response.status, code, detail);
}

export function errorCode(error: unknown): string {
  if (error instanceof ApiError) return error.code;
  return 'unknown';
}
