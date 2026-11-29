import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations, gotoScenario, isRealBackend } from './support';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('zlapi.lang', 'en'));
});

test('search → open Mytikas → switch date → factors update', async ({ page }) => {
  await page.goto('/summits');
  await page.getByRole('searchbox', { name: 'Search summits' }).fill('mytikas');
  await page.getByTestId('search-results').getByRole('link').first().click();
  await expect(page.getByRole('heading', { level: 1, name: /Mytikas/ })).toBeVisible();
  const window = page.getByTestId('window');
  await expect(window).toBeVisible();
  await expect(page.getByTestId('factor-list')).toBeVisible();
  await expect(page.getByTestId('disclaimer').first()).toBeVisible();
  await expect(page.getByTestId('freshness')).toBeVisible();

  const firstDate = await window.getAttribute('data-date');
  const firstFactors = await page.getByTestId('factor-list').innerText();
  await page.getByTestId('date-strip').getByRole('button').nth(1).click();
  await expect(window).not.toHaveAttribute('data-date', firstDate ?? '');
  if (!isRealBackend()) {
    // MSW: day 0 = go, day 1 = caution.
    await expect(page.getByTestId('verdict-text')).toHaveText('Go with caution');
    await expect(page.getByTestId('factor-list')).not.toHaveText(firstFactors);
  }
  await expectNoSeriousA11yViolations(page);
});

test('stale forecast greys out the score', async ({ page }) => {
  test.skip(isRealBackend(), 'MSW scenario');
  await gotoScenario(page, '/summits/olympus-mytikas', 'stale');
  await expect(page.getByTestId('stale-message')).toContainText('The forecast is old');
  await expect(page.getByTestId('score-ring')).toHaveAttribute('data-stale', 'true');
});

test('climatology shows a seasonal outlook and no score', async ({ page }) => {
  test.skip(isRealBackend(), 'MSW scenario');
  await gotoScenario(page, '/summits/olympus-mytikas', 'climatology');
  await expect(page.getByTestId('seasonal-outlook')).toBeVisible();
  await expect(page.getByTestId('score-ring')).toHaveCount(0);
});
