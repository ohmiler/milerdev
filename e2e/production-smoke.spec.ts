import { expect, test } from '@playwright/test';

test.describe('Production deployment', () => {
  test('health endpoint confirms the app and database are ready', async ({ request }) => {
    const response = await request.get('/api/health');

    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
    expect(response.headers()['cache-control']).toContain('no-store');
  });

  test('homepage renders with hardened security headers', async ({ page }) => {
    const response = await page.goto('/');

    expect(response?.ok()).toBe(true);
    const headers = response?.headers() ?? {};
    expect(headers['strict-transport-security']).toContain('max-age=');
    expect(headers['content-security-policy']).toBeTruthy();
    expect(headers['x-content-type-options']).toBe('nosniff');
    await expect(page).toHaveTitle(/Miler/i);
    await expect(page.locator('main')).toBeVisible();
  });

  test('login page renders its credential fields', async ({ page }) => {
    const response = await page.goto('/login');

    expect(response?.ok()).toBe(true);
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
  });

  test('courses catalog and first published course detail page render', async ({ page }) => {
    const response = await page.goto('/courses');

    expect(response?.ok()).toBe(true);
    await expect(page.locator('main')).toBeVisible();
    await expect(page.locator('main h1')).toBeVisible();

    const firstCourseLink = page.locator('main a[href^="/courses/"]').first();
    await expect(firstCourseLink).toBeVisible();
    const href = await firstCourseLink.getAttribute('href');
    expect(href).toBeTruthy();

    const detailResponse = await page.goto(href!);
    expect(detailResponse?.ok()).toBe(true);
    await expect(page.locator('main')).toBeVisible();
    await expect(page.locator('main h1')).toBeVisible();
  });

  test('bundles API and sitemap XML respond cleanly', async ({ request }) => {
    const bundlesRes = await request.get('/api/bundles');
    expect(bundlesRes.status()).toBe(200);
    const bundlesPayload = await bundlesRes.json() as { bundles?: unknown };
    expect(Array.isArray(bundlesPayload.bundles)).toBe(true);

    const sitemapRes = await request.get('/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    expect(await sitemapRes.text()).toContain('<urlset');
  });

  test('sale page renders without error', async ({ page }) => {
    const response = await page.goto('/sale');

    expect(response?.ok()).toBe(true);
    await expect(page.locator('main')).toBeVisible();
    await expect(page.locator('main h1')).toBeVisible();
  });
});
