import { expect, test, type Page } from '@playwright/test';

function monitorRuntimeErrors(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const failedSameOriginResponses: string[] = [];

  page.on('pageerror', (error) => {
    pageErrors.push(error.message);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text());
    }
  });
  page.on('response', (response) => {
    if (response.status() < 400) return;
    const currentUrl = page.url();
    if (!currentUrl || currentUrl === 'about:blank') return;
    try {
      const responseOrigin = new URL(response.url()).origin;
      const pageOrigin = new URL(currentUrl).origin;
      if (responseOrigin === pageOrigin) {
        failedSameOriginResponses.push(`${response.status()} ${response.url()}`);
      }
    } catch {
      // Ignore non-HTTP URLs
    }
  });

  return {
    assertClean() {
      expect(pageErrors, 'unexpected uncaught pageerror events').toEqual([]);
      expect(consoleErrors, 'unexpected browser console.error logs').toEqual([]);
      expect(failedSameOriginResponses, 'unexpected same-origin >=400 responses').toEqual([]);
    },
  };
}

/**
 * A streamed page holds its loading skeleton and the real page side by side for a moment, even after the
 * load event. Wait for the skeleton to go, then require exactly one main landmark with its heading.
 */
async function expectLoadedPage(page: Page) {
  await expect(page.locator('main[aria-busy="true"], main [aria-busy="true"]'), 'the page finishes loading').toHaveCount(0);
  await expect(page.locator('main'), 'the page has one main landmark').toHaveCount(1);
  await expect(page.locator('main')).toBeVisible();
  await expect(page.locator('main h1')).toBeVisible();
}

test.describe('Production deployment', () => {
  test('health endpoint confirms the app and database are ready', async ({ request }) => {
    const response = await request.get('/api/health');

    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
    expect(response.headers()['cache-control']).toContain('no-store');
  });

  test('homepage renders with hardened security headers and zero runtime errors', async ({ page }) => {
    const monitor = monitorRuntimeErrors(page);
    const response = await page.goto('/');

    expect(response?.ok()).toBe(true);
    const headers = response?.headers() ?? {};
    expect(headers['strict-transport-security']).toContain('max-age=');
    expect(headers['content-security-policy']).toBeTruthy();
    expect(headers['x-content-type-options']).toBe('nosniff');
    await expect(page).toHaveTitle(/Miler/i);
    await expectLoadedPage(page);
    monitor.assertClean();
  });

  test('login page renders its credential fields without runtime errors', async ({ page }) => {
    const monitor = monitorRuntimeErrors(page);
    const response = await page.goto('/login');

    expect(response?.ok()).toBe(true);
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    monitor.assertClean();
  });

  test('unauthenticated /admin redirects cleanly to login', async ({ request, page }) => {
    const rawResponse = await request.get('/admin', { maxRedirects: 0 });
    expect([302, 303, 307, 308]).toContain(rawResponse.status());
    expect(rawResponse.headers()['location']).toContain('/login?error=unauthorized');

    const monitor = monitorRuntimeErrors(page);
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/login\?error=unauthorized/);
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    monitor.assertClean();
  });

  test('courses catalog and first published course detail page render cleanly', async ({ page }) => {
    const monitor = monitorRuntimeErrors(page);
    const response = await page.goto('/courses');

    expect(response?.ok()).toBe(true);
    await expectLoadedPage(page);

    const firstCourseLink = page.locator('main a[href^="/courses/"]').first();
    await expect(firstCourseLink).toBeVisible();
    const href = await firstCourseLink.getAttribute('href');
    expect(href).toBeTruthy();

    const detailResponse = await page.goto(href!);
    expect(detailResponse?.ok()).toBe(true);
    await expectLoadedPage(page);
    monitor.assertClean();
  });

  test('courses API, bundles API, and sitemap XML respond cleanly', async ({ request }) => {
    const coursesRes = await request.get('/api/courses');
    expect(coursesRes.status()).toBe(200);
    const coursesPayload = await coursesRes.json() as { courses?: unknown; pagination?: unknown };
    expect(Array.isArray(coursesPayload.courses)).toBe(true);
    expect(coursesPayload.pagination).toBeTruthy();

    const bundlesRes = await request.get('/api/bundles');
    expect(bundlesRes.status()).toBe(200);
    const bundlesPayload = await bundlesRes.json() as { bundles?: unknown };
    expect(Array.isArray(bundlesPayload.bundles)).toBe(true);

    const sitemapRes = await request.get('/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    expect(await sitemapRes.text()).toContain('<urlset');
  });

  test('sale page renders without error', async ({ page }) => {
    const monitor = monitorRuntimeErrors(page);
    const response = await page.goto('/sale');

    expect(response?.ok()).toBe(true);
    await expectLoadedPage(page);
    monitor.assertClean();
  });
});
