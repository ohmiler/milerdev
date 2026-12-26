import { PHASE_PRODUCTION_BUILD } from 'next/constants';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  logError: vi.fn(),
  readSitePromotion: vi.fn(),
  getSaleCourses: vi.fn(),
  getPublishedBundles: vi.fn(),
  auth: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/error-handler', () => ({ logError: mocks.logError }));
vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/lib/courses/site-promotion', () => ({ readSitePromotion: mocks.readSitePromotion }));
vi.mock('@/lib/sale/sale-courses', () => ({ getSaleCourses: mocks.getSaleCourses }));
vi.mock('@/lib/bundles/published-bundles', () => ({ getPublishedBundles: mocks.getPublishedBundles }));
vi.mock('@/lib/home/proof', () => ({ getHomeReviews: async () => [], getHomeReviewSummary: async () => null }));
vi.mock('@/components/layout/Navbar', () => ({ default: () => <div data-layout="navbar" /> }));
vi.mock('@/components/layout/Footer', () => ({ default: () => <div data-layout="footer" /> }));

import SalePage from '@/app/sale/page';

describe('Sale page kept in the cache (ADR 0029)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.readSitePromotion.mockResolvedValue(null);
    mocks.getSaleCourses.mockResolvedValue([]);
    mocks.getPublishedBundles.mockResolvedValue([]);
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ['promotion', mocks.readSitePromotion],
    ['courses', mocks.getSaleCourses],
    ['bundles', mocks.getPublishedBundles],
  ])('fails when the %s cannot be read, so the last good page stays up instead of "the sale has ended"', async (_part, read) => {
    read.mockRejectedValue(new Error('D1_TRANSIENT_ERROR'));

    await expect(SalePage()).rejects.toThrow('D1_TRANSIENT_ERROR');
    expect(mocks.logError).toHaveBeenCalledWith(expect.any(Error), { action: 'sale.load_failed' });
  });

  it('says the sale has ended when there really is none, without asking who is visiting', async () => {
    const html = renderToStaticMarkup(await SalePage());

    expect(html).toContain('โปรโมชันนี้จบแล้ว');
    expect(mocks.auth).not.toHaveBeenCalled();
  });

  it('builds without a database', async () => {
    vi.stubEnv('NEXT_PHASE', PHASE_PRODUCTION_BUILD);
    mocks.readSitePromotion.mockRejectedValue(new Error('no database'));

    expect(renderToStaticMarkup(await SalePage())).toContain('โปรโมชันนี้จบแล้ว');
    expect(mocks.logError).not.toHaveBeenCalled();
  });
});
