import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations, GPX, gotoScenario, isRealBackend } from './support';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('zlapi.lang', 'en'));
});

test('upload a GPX → stats, time range, grade and exposed sections', async ({ page }) => {
  await page.goto('/plan');
  const request = page.waitForRequest((r) => r.url().endsWith('/api/routes/analyze'));
  await page.getByTestId('route-file').setInputFiles({
    name: 'prionia.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(GPX),
  });
  const body = (await request).postDataJSON() as { polyline: string };
  expect(body.polyline.length).toBeGreaterThan(5);

  const result = page.getByTestId('route-result');
  await expect(result).toBeVisible();
  await expect(result.getByText('Distance')).toBeVisible();
  await expect(page.getByTestId('time-range')).toBeVisible();
  await expect(page.getByTestId('grade-code')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Exposed sections' })).toBeVisible();
  await expect(page).toHaveURL(/#r=/);
  if (!isRealBackend()) {
    await expect(result).toContainText('10.6');
    await expect(page.getByTestId('grade-code')).toHaveText('T4');
    await expect(page.getByTestId('exposed-list').getByRole('listitem')).toHaveCount(2);
  }
  await expect(page.getByTestId('map-attribution')).toContainText('© OpenStreetMap contributors');
  await expect(page.getByRole('slider', { name: 'Position along route' })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // Reloading the URL restores the analysis.
  await page.reload();
  await expect(page.getByTestId('route-result')).toBeVisible();
});

test('two-waypoint mode', async ({ page }) => {
  await page.goto('/plan');
  await page.getByRole('radio', { name: 'Two waypoints' }).click();
  const lat = page.getByLabel('Latitude');
  const lon = page.getByLabel('Longitude');
  await lat.nth(0).fill('40.0800');
  await lon.nth(0).fill('22.4200');
  await lat.nth(1).fill('40.0857');
  await lon.nth(1).fill('22.3586');
  const request = page.waitForRequest((r) => r.url().endsWith('/api/routes/analyze'));
  await page.getByRole('button', { name: 'Analyse route' }).click();
  expect((await request).postDataJSON()).toEqual({
    from: { lat: 40.08, lon: 22.42 },
    to: { lat: 40.0857, lon: 22.3586 },
  });
  await expect(page.getByTestId('route-result')).toBeVisible();
});

test('out-of-area route shows the error', async ({ page }) => {
  test.skip(isRealBackend(), 'MSW scenario');
  await gotoScenario(page, '/plan', 'out_of_area');
  await page
    .getByTestId('route-file')
    .setInputFiles({ name: 'x.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(GPX) });
  await expect(page.getByRole('alert')).toContainText('outside Greece');
});
