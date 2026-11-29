import { expect, test } from '@playwright/test';
import {
  dateInAthens,
  examplePolyline,
  expectNoSeriousA11yViolations,
  gotoScenario,
  isRealBackend,
  setLanguage,
  settle,
  tripHash,
} from './support';

test.beforeEach(async ({ page }) => {
  await setLanguage(page);
});

test('empty state without a trip', async ({ page }) => {
  await page.goto('/briefing');
  await expect(page.getByText('No trip yet')).toBeVisible();
  await page.getByRole('link', { name: 'Plan a route' }).click();
  await expect(page).toHaveURL(/\/plan$/);
});

test('briefing from a shareable URL shows every section', async ({ page }) => {
  test.skip(isRealBackend(), 'needs an analysable example polyline');
  const request = page.waitForRequest((r) => r.url().endsWith('/api/briefings'));
  await page.goto(`/briefing#${tripHash()}`);
  expect((await request).postDataJSON()).toEqual({
    polyline: examplePolyline(),
    date: dateInAthens(1),
    startTime: '06:30',
  });
  await expect(page.getByText('Looks good')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy link' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Print A4' })).toBeEnabled();
  await expect(page.getByRole('button', { name: /Save offline \(/ })).toBeEnabled();
  await expect(page.getByRole('article')).toHaveCount(4);
  await expect(page.getByText('Turn back by')).toBeVisible();
  await expect(page.getByText('Advisory only.').first()).toBeVisible();
  await expect(page.getByRole('link', { name: '© Open-Meteo' }).first()).toBeVisible();
  await settle(page);
  await expectNoSeriousA11yViolations(page);
});

test('changing the start time updates the link', async ({ page }) => {
  test.skip(isRealBackend(), 'needs an analysable example polyline');
  await page.goto(`/briefing#${tripHash()}`);
  await expect(page.getByText('Looks good')).toBeVisible();
  await page.getByLabel('Start time').fill('08:15');
  await expect(page).toHaveURL(/t=08%3A15/);
  await expect(page.getByText(/start 08:15/)).toBeVisible();
});

test('degraded fire section', async ({ page }) => {
  test.skip(isRealBackend(), 'MSW scenario');
  await gotoScenario(page, `/briefing#${tripHash()}`, 'fire_degraded');
  await expect(page.getByText('Looks good')).toBeVisible();
  await expect(page.getByText('Fire danger data is currently unavailable.')).toBeVisible();
  await expect(page.getByRole('article').filter({ hasText: 'Stay safe' })).toContainText(
    'Unavailable',
  );
});

test('save offline lists the trip under Saved', async ({ page }) => {
  test.skip(isRealBackend(), 'needs an analysable example polyline');
  await page.goto(`/briefing#${tripHash()}`);
  await expect(page.getByText('Looks good')).toBeVisible();
  await page.getByRole('button', { name: /Save offline \(/ }).click();
  await expect(page.getByText(/^Saved on this device/)).toBeVisible({ timeout: 30_000 });
  await page.goto('/saved');
  await expect(page.getByRole('heading', { name: 'My trip' })).toBeVisible();
  await expect(page.getByText('Briefing saved')).toBeVisible();
});

test('print preview fits one A4 page', async ({ page, browserName }, info) => {
  test.skip(isRealBackend(), 'needs an analysable example polyline');
  test.skip(browserName !== 'chromium' || info.project.name !== 'desktop', 'PDF once, in Chromium');
  await page.goto(`/briefing#${tripHash()}`);
  await expect(page.getByText('Looks good')).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true, printBackground: true });
  const pages = pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? [];
  expect(pages.length).toBe(1);
});
