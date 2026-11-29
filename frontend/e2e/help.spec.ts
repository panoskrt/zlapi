import { expect, test, type BrowserContext } from '@playwright/test';
import {
  example,
  expectNoSeriousA11yViolations,
  isRealBackend,
  pwaBaseUrl,
  setLanguage,
  settle,
  tripHash,
} from './support';

const FIX = { latitude: 40.08391, longitude: 22.3627, accuracy: 12 };

test.describe('with GPS', () => {
  test.beforeEach(async ({ context, page }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(FIX);
    await setLanguage(page);
  });

  test('112, client-computed position, SMS body and nearest list (axe clean)', async ({ page }) => {
    await page.goto('/help');
    await expect(page.getByRole('heading', { level: 1, name: 'Get help' })).toBeVisible();
    const call = page.getByRole('button', { name: /Call 112/ });
    await expect(call).toHaveAccessibleDescription(/hold for 10 seconds/i);
    // A short press must not dial: it only shows the "released too early" hint.
    await call.dispatchEvent('pointerdown', { button: 0, pointerId: 1, isPrimary: true });
    await page.waitForTimeout(400);
    await call.dispatchEvent('pointerup', { button: 0, pointerId: 1, isPrimary: true });
    await expect(call).toContainText(/Released too early/);
    await expect(page.getByTestId('coord-decimal')).toHaveText('40.08391, 22.36270');
    await expect(page.getByTestId('coord-egsa')).toHaveText('X 360 258 · Y 4 438 068');
    await expect(page.getByText('40°05′02″N 22°21′46″E')).toBeVisible();
    await expect(page.getByText(/From your phone's GPS/)).toBeVisible();
    const sms = decodeURIComponent(
      (await page.getByRole('link', { name: 'Send by SMS' }).getAttribute('href')) ?? '',
    );
    expect(sms).toContain('40.08391, 22.36270');
    expect(sms).toContain('X 360 258 · Y 4 438 068');
    await expect(page.getByRole('heading', { name: 'Nearest help' })).toBeVisible();
    if (!isRealBackend()) await expect(page.getByText('Spilios Agapitos refuge (A)')).toBeVisible();
    await settle(page);
    await expectNoSeriousA11yViolations(page);
  });
});

test.describe('without GPS', () => {
  test.beforeEach(async ({ page }) => {
    await setLanguage(page);
  });

  test('falls back to the planned route, then to manual entry', async ({ page }) => {
    test.skip(isRealBackend(), 'needs an analysable example polyline');
    // A planned trip gives a fallback position.
    await page.goto(`/plan#${tripHash()}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Untitled route' })).toBeVisible();
    await page.goto('/help');
    await expect(page.getByText(/Highest point of your planned route/)).toBeVisible();
    await expect(page.getByTestId('coord-decimal')).toHaveText(/^40\.\d{5}, 22\.\d{5}$/);

    await page.getByText('Other ways to set the position').click();
    await page.getByLabel('Latitude').fill('40.1');
    await page.getByLabel('Longitude').fill('22.4');
    await expect(page.getByText('Entered by hand')).toBeVisible();
    await expect(page.getByTestId('coord-decimal')).toHaveText('40.10000, 22.40000');
  });
});

/** Mocks /api with the contract examples (the PWA build has no MSW; see playwright.config.ts). */
async function mockApi(context: BrowserContext): Promise<void> {
  await context.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const map: Record<string, string> = {
      '/api/config': 'getConfig.ok',
      '/api/rescue/context': 'getRescueContext.day',
      '/api/briefings': 'createBriefing.ok',
      '/api/routes/analyze': 'analyzeRoute.ok',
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
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(FIX);
    await setLanguage(page);
    if (!isRealBackend()) {
      await mockApi(context);
      // Save a trip (briefing + rescue context) while online.
      await page.goto(`/briefing#${tripHash()}`);
      await page.getByRole('button', { name: /Save offline/ }).click();
      await expect(page.getByText(/^Saved on this device/)).toBeVisible();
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
    await expect(page.getByText(/^Offline/)).toBeVisible();
    await expect(page.getByTestId('coord-decimal')).toHaveText('40.08391, 22.36270');
    await expect(page.getByTestId('coord-egsa')).toHaveText('X 360 258 · Y 4 438 068');
    if (!isRealBackend()) {
      await expect(page.getByText(/^Offline · saved/)).toBeVisible();
      await expect(page.getByText('Spilios Agapitos refuge (A)')).toBeVisible();
    }
    await expect(page.getByRole('button', { name: /Call 112/ })).toBeVisible();
    await context.setOffline(false);
  });
});
