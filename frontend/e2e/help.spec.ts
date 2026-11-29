import { expect, test, type BrowserContext } from '@playwright/test';
import {
  example,
  examplePolyline,
  expectNoSeriousA11yViolations,
  isRealBackend,
  pwaBaseUrl,
  settle,
} from './support';

const FIX = { latitude: 40.08391, longitude: 22.3627, accuracy: 12 };

test.beforeEach(async ({ context, page }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation(FIX);
  await page.addInitScript(() => localStorage.setItem('zlapi.lang', 'en'));
});

test('dark theme, 112, client-computed position, SMS body and nearest list (axe clean)', async ({
  page,
}) => {
  await page.goto('/help');
  await expect(page.getByRole('heading', { level: 1, name: 'Get help' })).toBeVisible();
  await expect(page.locator('[data-theme="help-dark"]')).toBeVisible();
  await expect(page.getByTestId('call-112')).toHaveAttribute('href', 'tel:112');
  const position = page.getByTestId('position');
  await expect(position).toContainText('40.08391, 22.36270');
  await expect(position).toContainText('40°05′02″N 22°21′46″E');
  await expect(position).toContainText('X 360 258 · Y 4 438 068');
  const sms = decodeURIComponent((await page.getByTestId('sms-link').getAttribute('href')) ?? '');
  expect(sms).toContain('40.08391, 22.36270');
  expect(sms).toContain('X 360 258 · Y 4 438 068');
  await expect(page.getByTestId('nearest')).toBeVisible();
  await settle(page);
  await expectNoSeriousA11yViolations(page);
});

/** Mocks /api with the contract examples (the PWA build has no MSW; see playwright.config.ts). */
async function mockApi(context: BrowserContext): Promise<void> {
  await context.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const map: Record<string, string> = {
      '/api/config': 'getConfig.ok',
      '/api/rescue/context': 'getRescueContext.day',
      '/api/briefings': 'createBriefing.ok',
      '/api/summits': 'listSummits.ok',
    };
    const name = map[url.pathname];
    if (!name) return route.fulfill({ status: 404, json: { status: 404, code: 'not_found' } });
    return route.fulfill({ json: example(name) });
  });
  await context.route('**/tiles/greece.pmtiles', (route) =>
    route.fulfill({ status: 404, body: '' }),
  );
}

test.describe('offline', () => {
  test.use({ baseURL: pwaBaseUrl(), serviceWorkers: 'allow' });

  test('/help loads offline and shows coordinates + the last saved context', async ({
    page,
    context,
  }) => {
    if (!isRealBackend()) {
      await mockApi(context);
      // Save a trip (briefing + rescue context) while online.
      await page.goto(`/briefing#r=${encodeURIComponent(examplePolyline())}&d=2026-07-02&t=06:30`);
      await page.getByRole('button', { name: /Save offline/ }).click();
      await expect(page.getByText('Saved on this device.')).toBeVisible();
    }

    await page.goto('/help');
    await expect(page.getByRole('heading', { level: 1, name: 'Get help' })).toBeVisible();
    // Wait for the PWA service worker to precache the shell and control the page.
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))))
      await page.reload();
    await expect
      .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
      .toBe(true);

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Get help' })).toBeVisible();
    await expect(page.getByTestId('offline-badge')).toContainText('Offline');
    await expect(page.getByTestId('position')).toContainText('40.08391, 22.36270');
    await expect(page.getByTestId('position')).toContainText('X 360 258 · Y 4 438 068');
    if (!isRealBackend()) {
      await expect(page.getByTestId('saved-context')).toBeVisible();
      await expect(page.getByTestId('nearest')).toContainText('Spilios Agapitos refuge (A)');
    }
    await expect(page.getByTestId('call-112')).toBeVisible();
    await context.setOffline(false);
  });
});
