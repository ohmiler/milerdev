import { expect, test, type Page } from '@playwright/test';

// ADR 0021. The lesson preview appears only with a free lesson, reviews only with verified reviews.
const HOME_SECTION_ORDER = [
  'hero',
  'partners',
  'courses',
  'lesson-preview',
  'studio-proof',
  'reviews',
  'sponsor',
  'faq',
] as const;
const OPTIONAL_SECTIONS = new Set(['lesson-preview', 'reviews']);

async function renderedSections(page: Page) {
  return page.locator('[data-home-section]').evaluateAll((sections) =>
    sections.map((section) => section.getAttribute('data-home-section')),
  );
}

test.describe('public homepage', () => {
  test('keeps the mobile journey ordered, with both actions on the first screen and no page overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    const rendered = await renderedSections(page);
    expect(rendered).toEqual(HOME_SECTION_ORDER.filter((section) => !OPTIONAL_SECTIONS.has(section) || rendered.includes(section)));

    const positions = await page.locator('[data-home-section]').evaluateAll((sections) =>
      sections.map((section) => Math.round(section.getBoundingClientRect().top + window.scrollY)),
    );
    expect(positions).toEqual([...positions].sort((left, right) => left - right));

    const hero = page.locator('[data-home-section=hero]');
    for (const name of [/^ดูคอร์ส(ทั้งหมด|ลดราคา)$/, 'ดูบทเรียนแรกฟรี']) {
      const box = await hero.getByRole('link', { name }).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.y + box!.height).toBeLessThanOrEqual(844);
    }

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(hasHorizontalOverflow).toBe(false);

    await page.getByRole('button', { name: 'เปิดเมนูหลัก' }).click();
    const menu = page.getByRole('dialog', { name: 'MilerDev' }).getByRole('navigation', { name: 'ลิงก์หลัก' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('link', { name: 'คอร์สทั้งหมด' })).toBeVisible();
  });

  test('fits the hero in the desktop fold and keeps a measurable section rhythm', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    const heroBox = await page.locator('[data-home-section=hero]').boundingBox();
    expect(heroBox).not.toBeNull();
    expect(heroBox!.y + heroBox!.height).toBeLessThanOrEqual(900);

    // ADR 0021: the title takes at most three lines on desktop.
    const titleLines = await page.locator('#home-hero-title').evaluate((title) =>
      Math.round(title.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(title).lineHeight)),
    );
    expect(titleLines).toBeLessThanOrEqual(3);

    const paddings = await page
      .locator('[data-home-section]:not([data-home-section=hero]):not([data-home-section=partners])')
      .evaluateAll((sections) =>
        sections.map((section) => {
          const style = getComputedStyle(section);
          return { top: Number.parseFloat(style.paddingTop), bottom: Number.parseFloat(style.paddingBottom) };
        }),
      );
    for (const padding of paddings) {
      expect(padding.top).toBeGreaterThanOrEqual(88);
      expect(padding.bottom).toBeGreaterThanOrEqual(88);
    }

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(hasHorizontalOverflow).toBe(false);
  });

  test('leads the hero with the offer, the founder facing the camera and no moving parts', async ({ page }) => {
    await page.goto('/');

    const hero = page.locator('[data-home-section=hero]');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/เรียนเขียนโค้ด\s*&\s*AI\s*กับจารย์โอม/);
    await expect(hero.getByRole('img', { name: /ปฏิภาณ เพ็งเภา ผู้สอนของ MilerDev/ })).toBeVisible();
    await expect(hero.getByRole('definition').filter({ hasText: '190,000+' })).toBeVisible();
    await expect(hero.getByRole('button')).toHaveCount(0);
  });

  test('shows static teaching proof and canonical purchase answers', async ({ page }) => {
    await page.goto('/');

    const studio = page.locator('[data-home-section=studio-proof]');
    await expect(studio.getByRole('img')).toHaveCount(3);
    await expect(studio.getByRole('button')).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    const faq = page.locator('[data-home-section=faq]');
    const triggers = faq.locator('[data-slot=accordion-trigger]');
    await expect(triggers).toHaveCount(5);

    const paymentQuestion = faq.getByRole('button', { name: 'ชำระเงินได้ช่องทางไหนบ้าง?' });
    await paymentQuestion.focus();
    await paymentQuestion.press('Enter');
    await expect(paymentQuestion).toHaveAttribute('aria-expanded', 'true');
    await expect(faq.getByText(/PromptPay/)).toBeVisible();
    await expect(faq.getByText(/Stripe/)).toBeVisible();
  });
});
