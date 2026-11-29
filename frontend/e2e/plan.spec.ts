import { expect, test, type Page } from '@playwright/test';
import {
  expectNoSeriousA11yViolations,
  GPX,
  gotoScenario,
  isRealBackend,
  setLanguage,
} from './support';

test.beforeEach(async ({ page }) => {
  await setLanguage(page);
});

const visible = (page: Page, name: string) =>
  page.getByRole('slider', { name }).filter({ visible: true });

test('upload a GPX → stats, time, grade, exposed sections and profile', async ({ page }) => {
  await page.goto('/plan');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Where are you heading?' }),
  ).toBeVisible();
  const request = page.waitForRequest((r) => r.url().endsWith('/api/routes/analyze'));
  await page.getByLabel('Choose a file').setInputFiles({
    name: 'prionia.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(GPX),
  });
  const body = (await request).postDataJSON() as { polyline: string };
  expect(body.polyline.length).toBeGreaterThan(5);

  await expect(page.getByRole('heading', { level: 1, name: 'prionia' })).toBeVisible();
  await expect(page.getByText('Distance', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Moving time' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Steep and exposed sections' })).toBeVisible();
  await expect(page).toHaveURL(/#r=/);
  if (!isRealBackend()) {
    await expect(page.getByText('T4 · Alpine hike')).toBeVisible();
    await expect(page.getByText('4,123 points → 312 after simplification')).toBeVisible();
  }
  await expect(
    page.getByRole('link', { name: '© OpenStreetMap contributors' }).first(),
  ).toBeVisible();
  const slider = visible(page, 'Position on route');
  await expect(slider).toBeVisible();
  await slider.fill('2');
  await expect(page.getByText(/^2\.0 km · /).filter({ visible: true })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // Reloading restores the trip (URL fragment + device storage).
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'prionia' })).toBeVisible();
});

test('sample route → trip → briefing', async ({ page }) => {
  test.skip(isRealBackend(), 'MSW echoes the sample geometry');
  await page.goto('/plan');
  await page.getByRole('button', { name: /Vikos gorge: Monodendri → Vikos/ }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Vikos gorge: Monodendri → Vikos' }),
  ).toBeVisible();
  // The trip chip appears in the header and leads to the briefing.
  await expect(
    page.getByRole('link', { name: /Vikos gorge: Monodendri → Vikos/ }).filter({ visible: true }),
  ).toHaveAttribute('href', '/briefing');
  await page.getByRole('link', { name: 'Build trip briefing' }).click();
  await expect(page).toHaveURL(/\/briefing#r=/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Vikos gorge: Monodendri → Vikos' }),
  ).toBeVisible();
  await expect(page.getByText('Looks good')).toBeVisible();
});

test('two points picked on the map', async ({ page }) => {
  await page.goto('/plan');
  await page.getByRole('button', { name: /Draw it on the map/ }).click();
  await expect(page.getByRole('heading', { name: 'Pick start and finish' })).toBeVisible();
  const map = page.getByRole('region', { name: 'Map of the route, coloured by steepness' });
  test.skip((await map.count()) === 0, 'no WebGL in this browser');
  await expect(page.getByText('Tap the start point')).toBeVisible();
  const box = await map.boundingBox();
  if (!box) throw new Error('map has no box');
  await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.5);
  await expect(page.getByText('Now tap the finish')).toBeVisible();
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.45);
  await expect(page.getByText('Ready — or tap again to restart')).toBeVisible();
  const request = page.waitForRequest((r) => r.url().endsWith('/api/routes/analyze'));
  await page.getByRole('button', { name: 'Find route' }).click();
  const body = (await request).postDataJSON() as { from: unknown; to: unknown };
  expect(body.from).toEqual({ lat: expect.any(Number), lon: expect.any(Number) });
  expect(body.to).toEqual({ lat: expect.any(Number), lon: expect.any(Number) });
  await expect(
    page.getByRole('heading', { level: 1, name: 'Route between two points' }),
  ).toBeVisible();
});

test('a file without a track shows a parse error', async ({ page }) => {
  await page.goto('/plan');
  await page.getByLabel('Choose a file').setInputFiles({
    name: 'empty.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from('<gpx></gpx>'),
  });
  await expect(page.getByRole('alert')).toContainText('No track or route line');
});

test('out-of-area route shows the error', async ({ page }) => {
  test.skip(isRealBackend(), 'MSW scenario');
  await gotoScenario(page, '/plan', 'out_of_area');
  await page
    .getByLabel('Choose a file')
    .setInputFiles({ name: 'x.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(GPX) });
  await expect(page.getByRole('alert')).toContainText('outside Greece');
});
