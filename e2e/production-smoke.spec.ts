import { expect, test } from '@playwright/test';

test.describe('Production deployment', () => {
  test('health endpoint confirms the app and database are ready', async ({ request }) => {
    const response = await request.get('/api/health');

    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
    expect(response.headers()['cache-control']).toContain('no-store');
  });

  test('homepage renders', async ({ page }) => {
    const response = await page.goto('/');

    expect(response?.ok()).toBe(true);
    await expect(page).toHaveTitle(/Miler/i);
    await expect(page.locator('main')).toBeVisible();
  });

  test('login page renders its credential fields', async ({ page }) => {
    const response = await page.goto('/login');

    expect(response?.ok()).toBe(true);
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
  });

  test('courses catalog renders published courses', async ({ page }) => {
    const response = await page.goto('/courses');

    expect(response?.ok()).toBe(true);
    await expect(page.locator('main')).toBeVisible();
    await expect(page.locator('main h1')).toBeVisible();
    await expect(page.locator('main a[href^="/courses/"]').first()).toBeVisible();
  });

  test('sale page renders without error', async ({ page }) => {
    const response = await page.goto('/sale');

    expect(response?.ok()).toBe(true);
    await expect(page.locator('main')).toBeVisible();
    await expect(page.locator('main h1')).toBeVisible();
  });
});
