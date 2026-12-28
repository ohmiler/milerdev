import { completeRegistration } from './email-registration-helper';
import { expect, test, type Page } from '@playwright/test';

import { E2E_FIXTURES } from '../fixtures';
import { installRequiredE2EProviderMocks } from './provider-mock-adapter.mjs';

async function registerAndReturnTo(page: Page, destination: string, journeyName: string) {
  const uniqueId = crypto.randomUUID().replaceAll('-', '');
  const generatedPassword = 'Aa1!' + uniqueId;

  await expect(page).toHaveURL(/\/login\?/);
  expect(new URL(page.url()).searchParams.get('callbackUrl')).toBe(destination);

  await page.getByRole('link', { name: /สมัครสมาชิกฟรี/ }).click();
  await expect(page).toHaveURL(/\/register\?/);
  expect(new URL(page.url()).searchParams.get('callbackUrl')).toBe(destination);

  await completeRegistration(page, { name: 'Safe Return ' + journeyName, email: 'safe-return-' + uniqueId + '@example.test', password: generatedPassword });

  await page.waitForURL((url) => url.pathname === destination);
  expect(new URL(page.url()).pathname).toBe(destination);
  expect(new URL(page.url()).search).toBe('');
}

test('public paid product preserves its destination at the authentication boundary', async ({ page }, testInfo) => {
  const appBaseUrl = testInfo.project.use.baseURL;
  if (typeof appBaseUrl !== 'string') {
    throw new Error('Required E2E project must define a baseURL');
  }

  const network = await installRequiredE2EProviderMocks(page, appBaseUrl);

  const response = await page.request.get('/api/courses?limit=50');
  expect(response.ok(), 'fixture-backed course API must be available').toBe(true);
  const payload = await response.json() as {
    courses?: Array<{ id: string; slug: string; title: string }>;
  };
  const paidCourse = payload.courses?.find(
    ({ id }) => id === E2E_FIXTURES.courses.paid.id,
  );
  expect(paidCourse, 'named paid-course fixture must exist').toEqual(expect.objectContaining({
    slug: E2E_FIXTURES.courses.paid.slug,
    title: E2E_FIXTURES.courses.paid.title,
  }));

  await page.goto(`/courses/${E2E_FIXTURES.courses.paid.slug}`);
  await expect(page.getByRole('heading', {
    level: 1,
    name: E2E_FIXTURES.courses.paid.title,
  })).toBeVisible();

  await page.getByRole('button', { name: /ซื้อคอร์สนี้/ }).first().click();
  await expect(page).toHaveURL(/\/login\?/);

  const loginUrl = new URL(page.url());
  expect(loginUrl.pathname).toBe('/login');
  expect(loginUrl.searchParams.get('callbackUrl')).toBe(
    `/courses/${E2E_FIXTURES.courses.paid.slug}`,
  );
  expect(network.providerRequests, 'required journey must not invoke provider mocks').toEqual([]);
  expect(network.blockedRequests, 'required journey must not attempt unknown external traffic').toEqual([]);
});

test('desktop guest returns to the exact Course after registration', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const appBaseUrl = testInfo.project.use.baseURL;
  if (typeof appBaseUrl !== 'string') {
    throw new Error('Required E2E project must define a baseURL');
  }
  const network = await installRequiredE2EProviderMocks(page, appBaseUrl);
  const destination = `/courses/${E2E_FIXTURES.courses.paid.slug}`;

  await page.goto(destination);
  await page.getByRole('button', { name: /ซื้อคอร์สนี้/ }).first().click();
  await registerAndReturnTo(page, destination, 'Desktop Course');
  // Back signed in, the buyer meets the order review without pressing buy again.
  await expect(page.getByRole('dialog', { name: 'เลือกช่องทางชำระเงิน' }).getByText(E2E_FIXTURES.courses.paid.title, { exact: true })).toBeVisible();

  expect(network.providerRequests, 'credentials journey must not invoke provider mocks').toEqual([]);
  expect(network.blockedRequests, 'credentials journey must not attempt unknown external traffic').toEqual([]);
});

test('mobile guest returns to the exact Bundle after registration', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const appBaseUrl = testInfo.project.use.baseURL;
  if (typeof appBaseUrl !== 'string') {
    throw new Error('Required E2E project must define a baseURL');
  }
  const network = await installRequiredE2EProviderMocks(page, appBaseUrl);
  const response = await page.request.get('/api/bundles');
  expect(response.ok(), 'fixture-backed bundle API must be available').toBe(true);
  const payload = await response.json() as {
    bundles?: Array<{ slug: string; title: string }>;
  };
  const bundle = payload.bundles?.[0];
  expect(bundle, 'at least one published bundle fixture must exist').toBeTruthy();
  const destination = `/bundles/${bundle!.slug}`;

  await page.goto(destination);
  await expect(page.getByRole('heading', { level: 1, name: bundle!.title })).toBeVisible();
  await expect(page.getByRole('main').getByText('ชุดคอร์ส · 2 คอร์ส', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', {
    level: 3,
    name: E2E_FIXTURES.courses.paid.title,
  })).toBeVisible();
  await expect(page.getByRole('heading', {
    level: 3,
    name: E2E_FIXTURES.courses.free.title,
  })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'สรุปและการลงทะเบียนชุดคอร์ส' })
    .getByText('ซื้อแยกวันนี้', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: /ซื้อชุดคอร์ส/ }).first().click();
  await registerAndReturnTo(page, destination, 'Mobile Bundle');
  // Back signed in, the buyer meets the order review without pressing buy again.
  await expect(page.getByRole('dialog', { name: 'เลือกช่องทางชำระเงิน' }).getByText(bundle!.title, { exact: true })).toBeVisible();

  expect(network.providerRequests, 'credentials journey must not invoke provider mocks').toEqual([]);
  expect(network.blockedRequests, 'credentials journey must not attempt unknown external traffic').toEqual([]);
});

test('homepage section order, FAQ accordion, static public pages, and retired URL redirects work cleanly', async ({ page }, testInfo) => {
  const appBaseUrl = testInfo.project.use.baseURL;
  if (typeof appBaseUrl !== 'string') {
    throw new Error('Required E2E project must define a baseURL');
  }
  const network = await installRequiredE2EProviderMocks(page, appBaseUrl);

  // Homepage section order (ADR 0021, 0031) and keyboard-accessible FAQ accordion
  const HOME_SECTION_ORDER = [
    'hero',
    'partners',
    'courses',
    'lesson-preview',
    'studio-proof',
    'reviews',
    'sponsor',
    'faq',
    'closing',
  ] as const;
  const OPTIONAL_SECTIONS = new Set(['lesson-preview', 'reviews']);

  await page.goto('/');
  const rendered = await page.locator('[data-home-section]').evaluateAll((sections) =>
    sections.map((section) => section.getAttribute('data-home-section')),
  );
  expect(rendered).toEqual(
    HOME_SECTION_ORDER.filter((section) => !OPTIONAL_SECTIONS.has(section) || rendered.includes(section)),
  );

  const faq = page.locator('[data-home-section=faq]');
  const paymentQuestion = faq.getByRole('button', { name: 'ชำระเงินได้ช่องทางไหนบ้าง?' });
  await paymentQuestion.focus();
  await paymentQuestion.press('Enter');
  await expect(paymentQuestion).toHaveAttribute('aria-expanded', 'true');
  await expect(faq.getByText(/PromptPay/)).toBeVisible();

  // Static public pages load cleanly
  for (const path of ['/about', '/faq', '/contact', '/terms', '/privacy']) {
    const res = await page.goto(path);
    expect(res?.ok(), `expected ${path} to return 2xx`).toBe(true);
    await expect(page.locator('main')).toBeVisible();
  }

  // Retired URLs redirect permanently to active replacements
  for (const [retiredPath, expectedPathname] of [
    ['/blog', '/'],
    ['/blog/welcome-to-milerdev', '/'],
    ['/handbook', '/'],
    ['/stack', '/about'],
  ] as const) {
    await page.goto(retiredPath);
    expect(new URL(page.url()).pathname).toBe(expectedPathname);
  }

  // An unknown bundle is a real 404, not a not-found page answered with 200.
  const unknownBundle = await page.goto('/bundles/no-such-bundle');
  expect(unknownBundle?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1, name: 'ไม่พบหน้าที่คุณต้องการ' })).toBeVisible();

  // The sign-in form is in place from the first HTML, so nothing taller replaces a placeholder and moves the page.
  const loginHtml = await (await page.request.get('/login')).text();
  expect(loginHtml.slice(loginHtml.indexOf('<main'), loginHtml.indexOf('</main>'))).toContain('id="login-email"');

  expect(network.providerRequests, 'public pages must not invoke provider mocks').toEqual([]);
  expect(network.blockedRequests, 'public pages must not attempt unknown external traffic').toEqual([]);
});
