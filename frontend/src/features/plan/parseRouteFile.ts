import {
  domParseXml,
  parseRouteText,
  RouteParseError,
  type ParsedRoute,
  type ParseErrorCode,
} from './parseRoute';

export interface WorkerRequest {
  name: string;
  text: string;
}

export type WorkerResponse = ({ ok: true } & ParsedRoute) | { ok: false; code: ParseErrorCode };

export const MAX_FILE_BYTES = 20 * 1024 * 1024;

function readText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new RouteParseError('parse.invalid'));
    reader.readAsText(file);
  });
}

/** Parses a route file in a Web Worker (falls back to the main thread where workers don't exist). */
export async function parseRouteFile(file: File): Promise<ParsedRoute> {
  if (file.size > MAX_FILE_BYTES) throw new RouteParseError('parse.invalid');
  const text = await readText(file);
  if (typeof Worker === 'undefined') {
    return parseRouteText(file.name, text, domParseXml);
  }
  const worker = new Worker(new URL('./routeWorker.ts', import.meta.url), { type: 'module' });
  try {
    const result = await new Promise<WorkerResponse>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent<WorkerResponse>) => resolve(e.data);
      worker.onerror = () => reject(new RouteParseError('parse.invalid'));
      const req: WorkerRequest = { name: file.name, text };
      worker.postMessage(req);
    });
    if (!result.ok) throw new RouteParseError(result.code);
    return { polyline: result.polyline, points: result.points };
  } finally {
    worker.terminate();
  }
}
