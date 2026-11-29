import { setupWorker } from 'msw/browser';
import { handlers } from './handlers';
import { isScenario, setScenario } from './scenario';

const KEY = 'zlapi.scenario';

/** Starts the MSW browser worker (dev with VITE_MOCKS=1). `?scenario=` is remembered per session. */
export async function startMocks(): Promise<void> {
  const fromUrl = new URLSearchParams(window.location.search).get('scenario');
  let stored: string | null = null;
  try {
    if (fromUrl) sessionStorage.setItem(KEY, fromUrl);
    stored = sessionStorage.getItem(KEY);
  } catch {
    stored = fromUrl;
  }
  const scenario = fromUrl ?? stored;
  if (isScenario(scenario)) setScenario(scenario);
  await setupWorker(...handlers).start({ onUnhandledFrame: 'bypass', quiet: true });
}
