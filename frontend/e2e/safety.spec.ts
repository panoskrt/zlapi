import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations, gotoScenario, isRealBackend } from './support';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('zlapi.lang', 'en'));
});

test('herd card, species list and 5 km generalization note', async ({ page }) => {
  await page.goto('/safety?lat=40.08571&lon=22.35861&month=7');
  await expect(page.getByTestId('herd-risk')).toBeVisible();
  await expect(page.getByTestId('generalization-note')).toContainText('5 × 5 km');
  await expect(page.getByTestId('location-line')).toContainText('July');
  if (!isRealBackend()) {
    await expect(page.getByTestId('species-list').getByText('Brown bear')).toBeVisible();
    await expect(page.getByTestId('location-line')).toContainText('E76N887');
  }
  await expect(page.getByRole('button', { name: 'Wildlife' })).toBeVisible();
  await expect(page.getByTestId('map-attribution')).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});

test('uses the device location', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 40.1, longitude: 22.3 });
  await page.goto('/safety');
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(page).toHaveURL(/lat=40\.10000/);
});

test('error state', async ({ page }) => {
  test.skip(isRealBackend(), 'MSW scenario');
  await gotoScenario(page, '/safety', 'error');
  await expect(page.getByRole('alert').first()).toBeVisible();
});
