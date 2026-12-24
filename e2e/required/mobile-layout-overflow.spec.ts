import { expect, test, type Page } from '@playwright/test';

import { E2E_FIXTURES } from '../fixtures';
import { waitForOverlayReady } from './accessibility';
import { installRequiredE2EProviderMocks } from './provider-mock-adapter.mjs';

const MOBILE_VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 320, height: 568 },
] as const;

const LOADING = '[data-slot="spinner"], [data-slot="skeleton"], [aria-busy="true"]';

// Reduced motion keeps slide-in sheets and reveal sections at their resting geometry when measured.
test.use({ contextOptions: { reducedMotion: 'reduce' } });

type OverflowAudit = {
  innerWidth: number;
  documentClientWidth: number;
  documentScrollWidth: number;
  bodyScrollWidth: number;
  offendingDescendants: string[];
};

async function expectNoHorizontalOverflow(page: Page, label: string, width: number) {
  await expect(page.locator(LOADING)).toHaveCount(0);

  const report = await page.evaluate<OverflowAudit>(() => {
    const innerWidth = window.innerWidth;
    const documentClientWidth = document.documentElement.clientWidth;
    const documentScrollWidth = document.documentElement.scrollWidth;
    const bodyScrollWidth = document.body.scrollWidth;
    const tolerance = 1;
    const carouselSelector = '[data-carousel], [data-marquee], [aria-roledescription="carousel"], [data-slot="carousel"], [data-slot="carousel-content"]';

    const describeElement = (el: Element, rect: DOMRect) => {
      const tag = el.tagName.toLowerCase();
      const id = el.id ? `#${el.id}` : '';
      const slot = el.getAttribute('data-slot') ? `[data-slot="${el.getAttribute('data-slot')}"]` : '';
      const rawClass = typeof el.className === 'string' ? el.className : '';
      const classes = rawClass.trim().split(/\s+/).filter(Boolean).slice(0, 3).map((name) => `.${name}`).join('');
      const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
      return `${tag}${id}${slot}${classes} (right=${Math.round(rect.right)}px > ${innerWidth}px${text ? `, text="${text}"` : ''})`;
    };

    const isSkippedByBoundedContainer = (el: Element): boolean => {
      const isDecorative = el.closest('[aria-hidden="true"]') !== null;
      let ancestor = el.parentElement;
      while (ancestor && ancestor !== document.body && ancestor !== document.documentElement) {
        const ancestorStyle = getComputedStyle(ancestor);
        const ancestorRect = ancestor.getBoundingClientRect();
        const fitsViewport = ancestorRect.right <= innerWidth + tolerance;

        if (fitsViewport && (ancestorStyle.overflowX === 'auto' || ancestorStyle.overflowX === 'scroll')) {
          return true;
        }

        const clipsHorizontally = ancestorStyle.overflowX === 'hidden' || ancestorStyle.overflowX === 'clip';
        if (fitsViewport && clipsHorizontally && ancestor.tagName !== 'MAIN') {
          if (ancestor.matches(carouselSelector) || isDecorative) {
            return true;
          }
        }

        ancestor = ancestor.parentElement;
      }
      return false;
    };

    const offendingDescendants: string[] = [];
    const ignoredTags = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'LINK', 'META', 'TITLE']);

    for (const el of document.body.querySelectorAll('*')) {
      if (ignoredTags.has(el.tagName)) continue;

      const style = getComputedStyle(el);
      if (
        style.display === 'none'
        || style.visibility === 'hidden'
        || style.visibility === 'collapse'
        || Number.parseFloat(style.opacity) === 0
      ) {
        continue;
      }
      if (style.clip === 'rect(0px, 0px, 0px, 0px)' || style.clipPath === 'inset(50%)') {
        continue;
      }

      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      if (rect.width <= 1 && rect.height <= 1 && (style.overflow === 'hidden' || style.overflow === 'clip')) {
        continue;
      }
      if (rect.right <= innerWidth + tolerance) continue;
      if (isSkippedByBoundedContainer(el)) continue;

      offendingDescendants.push(describeElement(el, rect));
      if (offendingDescendants.length >= 8) break;
    }

    return {
      innerWidth,
      documentClientWidth,
      documentScrollWidth,
      bodyScrollWidth,
      offendingDescendants,
    };
  });

  expect(report.documentScrollWidth, `${label} documentElement.scrollWidth at ${width}px`).toBeLessThanOrEqual(
    report.documentClientWidth,
  );
  expect(report.bodyScrollWidth, `${label} document.body.scrollWidth at ${width}px`).toBeLessThanOrEqual(
    report.innerWidth,
  );
  expect(report.offendingDescendants, `${label} visible descendant overflow at ${width}px`).toEqual([]);
}

test('key public and storefront routes have no horizontal or clipped descendant overflow at 390px and 320px', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  const baseURL = String(testInfo.project.use.baseURL);
  const network = await installRequiredE2EProviderMocks(page, baseURL);

  const routes = [
    { path: '/', label: 'homepage' },
    { path: '/courses', label: 'courses catalog', expectedText: E2E_FIXTURES.courses.longThai.title },
    { path: `/courses/${E2E_FIXTURES.courses.paid.slug}`, label: `course detail /courses/${E2E_FIXTURES.courses.paid.slug}`, expectedHeading: E2E_FIXTURES.courses.paid.title },
    { path: `/courses/${E2E_FIXTURES.courses.longThai.slug}`, label: `course detail /courses/${E2E_FIXTURES.courses.longThai.slug}`, expectedHeading: E2E_FIXTURES.courses.longThai.title },
    { path: `/courses/${E2E_FIXTURES.courses.free.slug}/learn/${E2E_FIXTURES.lessons.freePreview.id}`, label: 'free preview learning workspace' },
    { path: `/bundles/${E2E_FIXTURES.bundle.slug}`, label: `bundle detail /bundles/${E2E_FIXTURES.bundle.slug}` },
    { path: '/sale', label: 'sale page' },
    { path: '/hostinger', label: 'hostinger sponsor page' },
    { path: '/faq', label: 'faq page' },
    { path: '/contact', label: 'contact page' },
    { path: '/privacy', label: 'privacy policy page' },
    { path: '/terms', label: 'terms of service page' },
    { path: '/login', label: 'login page' },
    { path: '/register', label: 'register page' },
    { path: `/certificate/${E2E_FIXTURES.certificates.active.code}`, label: 'active certificate page' },
  ];

  for (const viewport of MOBILE_VIEWPORTS) {
    await page.setViewportSize(viewport);

    for (const route of routes) {
      const response = await page.goto(route.path);
      expect(response, `Navigation response for ${route.path}`).not.toBeNull();
      expect(response!.status(), `Expected HTTP 200 for ${route.path}`).toBe(200);

      if (route.expectedHeading) {
        await expect(page.getByRole('heading', { level: 1, name: route.expectedHeading })).toBeVisible();
      } else {
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      }
      if (route.expectedText) {
        await expect(page.getByText(route.expectedText).first()).toBeVisible();
      }

      if (route.path === '/courses') {
        // The fixtures have few topics; production has enough for the strip to scroll sideways.
        await page.getByRole('navigation', { name: 'หัวข้อคอร์ส' }).getByRole('list').evaluate((list) => {
          for (let i = 0; i < 10; i++) list.append(list.lastElementChild!.cloneNode(true));
        });
      }

      await expectNoHorizontalOverflow(page, route.label, viewport.width);

      if (route.path === '/') {
        await page.getByRole('button', { name: 'เปิดเมนูหลัก' }).click();
        const dialog = page.getByRole('dialog', { name: 'MilerDev' });
        await waitForOverlayReady(page, dialog);
        const menu = dialog.getByRole('navigation', { name: 'ลิงก์หลัก' });
        await expect(menu.getByRole('link', { name: 'คอร์สทั้งหมด' })).toBeVisible();
        await expectNoHorizontalOverflow(page, 'homepage with mobile menu open', viewport.width);
      }
    }
  }

  for (const viewport of [
    { width: 768, height: 1024 },
    { width: 1024, height: 768 },
  ] as const) {
    await page.setViewportSize(viewport);
    const longCoursePath = `/courses/${E2E_FIXTURES.courses.longThai.slug}`;
    const response = await page.goto(longCoursePath);
    expect(response?.status(), `Expected HTTP 200 for ${longCoursePath}`).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name: E2E_FIXTURES.courses.longThai.title })).toBeVisible();
    await expectNoHorizontalOverflow(page, `course detail ${longCoursePath}`, viewport.width);
  }

  expect(network.blockedRequests).toEqual([]);
});

test('the sticky navigation and the purchase bar never cover the control that has keyboard focus', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });

  for (const key of ['Tab', 'Shift+Tab'] as const) {
    await page.goto(`/courses/${E2E_FIXTURES.courses.paid.slug}`);
    await expect(page.locator(LOADING)).toHaveCount(0);
    if (key === 'Shift+Tab') await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

    const covered: string[] = [];
    let focused = 0;
    for (; focused < 80; focused++) {
      await page.keyboard.press(key);
      const result = await page.evaluate(async () => {
        await new Promise(requestAnimationFrame);
        const control = document.activeElement;
        if (!control || control === document.body) return 'left the page';
        const box = control.getBoundingClientRect();
        if (box.width < 3) return null;
        const x = Math.min(Math.max(box.left + box.width / 2, 1), window.innerWidth - 1);
        const seen = [box.top + 2, box.top + box.height / 2, box.bottom - 2].some((y) => {
          const top = document.elementFromPoint(x, y);
          return top !== null && (control.contains(top) || top.contains(control));
        });
        return seen ? null : `covered: ${control.getAttribute('aria-label') ?? control.textContent?.trim().slice(0, 40)}`;
      });
      if (result === 'left the page') break;
      if (result) covered.push(result);
    }

    expect(focused, `controls reached with ${key}`).toBeGreaterThan(10);
    expect(covered, `controls covered while moving with ${key}`).toEqual([]);
  }
});
