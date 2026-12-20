import '@testing-library/jest-dom/vitest';
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest';
import { cleanup, configure } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/node';
import { setScenario } from '../mocks/scenario';
import { setWebGLOverride } from '../map/webgl';
import { i18n } from '../lib/i18n';
import { __resetMemoryStore } from '../lib/offline/store';
import { useTrip } from '../state/trip';
import { resetMapMock } from './maplibreMock';

vi.mock('maplibre-gl', () => import('./maplibreMock'));

// jsdom does not implement scrollIntoView; tests spy on this no-op where scrolling matters.
Element.prototype.scrollIntoView = function scrollIntoView() {
  return undefined;
};

// Role queries on full screens are slow when every test file runs in parallel.
configure({ asyncUtilTimeout: 4000 });

const initialTrip = useTrip.getInitialState();

/** The basemap probe (`hasBasemap()`): unit tests run without the PMTiles archive. */
const noBasemap = http.get('*/tiles/greece.pmtiles', () => new HttpResponse(null, { status: 404 }));

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
beforeEach(async () => {
  server.use(noBasemap);
  setWebGLOverride(true);
  await i18n.changeLanguage('en');
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  setScenario('default');
  __resetMemoryStore();
  resetMapMock();
  globalThis.localStorage.clear();
  useTrip.setState(initialTrip, true);
});
afterAll(() => server.close());
