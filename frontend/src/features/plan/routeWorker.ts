/// <reference lib="webworker" />
import { parseXml } from '../../lib/geo/miniDom';
import { parseRouteText, RouteParseError } from './parseRoute';
import type { WorkerRequest, WorkerResponse } from './parseRouteFile';

declare const self: DedicatedWorkerGlobalScope;

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { name, text } = event.data;
  let response: WorkerResponse;
  try {
    const parsed = parseRouteText(name, text, parseXml);
    response = { ok: true, ...parsed };
  } catch (e) {
    response = { ok: false, code: e instanceof RouteParseError ? e.code : 'parse.invalid' };
  }
  self.postMessage(response);
};
