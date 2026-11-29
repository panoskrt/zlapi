import { expect, test } from '@playwright/test';
import {
  examplePolyline,
  expectNoSeriousA11yViolations,
  gotoScenario,
  isRealBackend,
} from './support';

const hash = () => `r=${encodeURIComponent(examplePolyline())}&d=2026-07-02&t=06:30`;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('zlapi.lang', 'en'));
});

test('briefing from a shareable URL shows every section', async ({ page }) => {
  test.skip(isRealBackend(), 'needs an analysable example polyline');
  const request = page.waitForRequest((r) => r.url().endsWith('/api/briefings'));
  await page.goto(`/briefing#${hash()}`);
  expect((await request).postDataJSON()).toEqual({
    polyline: examplePolyline(),
    date: '2026-07-02',
    startTime: '06:30',
  });
  await expect(page.getByTestId('verdict-banner')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy link' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Print A4' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Save offline \(/ })).toBeVisible();
  await expect(page.getByTestId('stage-cards').getByRole('article')).toHaveCount(4);
  await expect(page.getByTestId('schedule').locator('[data-code="turnaround"]')).toBeVisible();
  await expect(page.getByLabel('Data sources')).toContainText('Open-Meteo');
  await expectNoSeriousA11yViolations(page);
});

test('degraded fire section', async ({ page }) => {
  test.skip(isRealBackend(), 'MSW scenario');
  await gotoScenario(page, `/briefing#${hash()}`, 'fire_degraded');
  await expect(page.getByTestId('verdict-banner')).toBeVisible();
  await expect(page.getByText('Fire danger data is currently unavailable.')).toBeVisible();
});

test('print preview fits one A4 page', async ({ page, browserName }, info) => {
  test.skip(isRealBackend(), 'needs an analysable example polyline');
  test.skip(browserName !== 'chromium' || info.project.name !== 'desktop', 'PDF once, in Chromium');
  await page.goto(`/briefing#${hash()}`);
  await expect(page.getByTestId('verdict-banner')).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true, printBackground: true });
  const pages = pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? [];
  expect(pages.length).toBe(1);
});
