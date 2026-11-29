import '@testing-library/jest-dom/vitest';
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { server } from '../mocks/node';
import { setScenario } from '../mocks/scenario';
import { setWebGLOverride } from '../components/MapView/webgl';
import { i18n } from '../lib/i18n';
import { __resetMemoryStore } from '../lib/offline/store';

vi.mock('maplibre-gl', () => import('./maplibreMock'));
vi.mock('uplot', () => import('./uplotMock'));

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
beforeEach(async () => {
  setWebGLOverride(true);
  await i18n.changeLanguage('en');
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  setScenario('default');
  __resetMemoryStore();
});
afterAll(() => server.close());
