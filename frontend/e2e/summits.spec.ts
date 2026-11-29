import { expect, test } from '@playwright/test';
import {
  dateInAthens,
  expectNoSeriousA11yViolations,
  gotoScenario,
  isRealBackend,
  setLanguage,
} from './support';

test.beforeEach(async ({ page }) => {
  await setLanguage(page);
});

test('search → open Mytikas → switch date → verdict updates', async ({ page }) => {
  await page.goto('/summits');
  await page.getByRole('searchbox', { name: 'Search summits' }).fill('mytikas');
  await expect(page.getByRole('heading', { name: 'Search results' })).toBeVisible();
  await page
    .getByRole('link', { name: /Mytikas/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Mytikas' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Why this score' })).toBeVisible();
  await expect(page.getByRole('table', { name: /Hourly forecast/ })).toBeAttached();
  await expect(page.getByText('Advisory only.').first()).toBeVisible();
  await expect(page.getByText(/Forecast fetched/)).toBeVisible();

  const days = page.getByRole('radiogroup', { name: 'Choose a date' }).getByRole('radio');
  await expect(days).toHaveCount(5);
  await expect(days.first()).toHaveAttribute('aria-checked', 'true');
  await days.nth(1).click();
  await expect(days.nth(1)).toHaveAttribute('aria-checked', 'true');
  await expect(page).toHaveURL(new RegExp(`date=${dateInAthens(1)}`));
  if (!isRealBackend()) {
    // MSW: day 0 = go, day 1 = caution.
    await expect(
      page.getByText('Marginal: storm risk later in the day, with strong gusts.'),
    ).toBeVisible();
  }
  await expectNoSeriousA11yViolations(page);
});

test('stale forecast greys out the score and says why', async ({ page }) => {
  test.skip(isRealBackend(), 'MSW scenario');
  await gotoScenario(page, '/summits/olympus-mytikas', 'stale');
  await expect(page.getByText('Forecast is old').first()).toBeVisible();
  await expect(page.getByText(/score is greyed out/)).toBeVisible();
  await expect(page.getByRole('list', { name: 'Warnings' })).toContainText(
    'The forecast is older than expected',
  );
});

test('climatology shows a seasonal outlook and no score', async ({ page }) => {
  test.skip(isRealBackend(), 'MSW scenario');
  await gotoScenario(page, '/summits/olympus-mytikas', 'climatology');
  await expect(page.getByText('Seasonal outlook').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Typical conditions' })).toBeVisible();
  await expect(page.getByText('of 100')).toHaveCount(0);
  await expect(page.getByRole('table')).toHaveCount(0);
});

test('summit page links on to wildlife and herds', async ({ page }) => {
  await page.goto('/summits/olympus-mytikas');
  await page.getByRole('link', { name: 'Wildlife & herds here' }).click();
  await expect(page).toHaveURL(/\/safety\?lat=/);
  await expect(page.getByText('The summit you were looking at')).toBeVisible();
});
