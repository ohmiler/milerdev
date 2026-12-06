import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  logAudit: vi.fn(),
  revalidateTagPages: vi.fn(),
  revalidateCoursePagesById: vi.fn(),
  logError: vi.fn(),
  selectResults: [] as unknown[][],
  updatedValues: [] as unknown[],
  insertedValues: [] as unknown[],
}));

vi.mock('@/lib/auth/helpers', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/auditLog', () => ({ logAudit: mocks.logAudit }));
vi.mock('@/lib/content/revalidate', () => ({ revalidateTagPages: mocks.revalidateTagPages }));
vi.mock('@/lib/courses/revalidate', () => ({ revalidateCoursePagesById: mocks.revalidateCoursePagesById }));
vi.mock('@/lib/error-handler', () => ({ logError: mocks.logError }));
vi.mock('@/lib/db', () => {
  const select = () => {
    const chain: Record<string, unknown> = {};
    for (const method of ['from', 'leftJoin', 'where', 'orderBy', 'limit', 'offset']) {
      chain[method] = () => chain;
    }
    chain.then = (resolve: (rows: unknown[]) => unknown) => resolve(mocks.selectResults.shift() ?? []);
    return chain;
  };
  const insert = () => ({
    values: async (val: unknown) => {
      mocks.insertedValues.push(val);
    },
  });
  const update = () => ({
    set: (val: unknown) => {
      mocks.updatedValues.push(val);
      return { where: async () => undefined };
    },
  });
  const del = () => ({ where: async () => undefined });
  return { db: { select, insert, update, delete: del } };
});

import { POST as createTag } from '@/app/api/admin/tags/route';
import { PUT as updateTag } from '@/app/api/admin/tags/[id]/route';
import { GET as listAdminReviews } from '@/app/api/admin/reviews/route';
import { PUT as updateAdminReview } from '@/app/api/admin/reviews/[id]/route';
import { toSafeHttpsUrl } from '@/lib/url';

const adminSession = { session: { user: { id: 'admin-1', role: 'admin' } } };
const idParams = { params: Promise.resolve({ id: 'item-1' }) };

function jsonReq(url: string, method: string, body: unknown) {
  return new Request(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('Admin tags Zod validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.selectResults.length = 0;
    mocks.insertedValues.length = 0;
    mocks.updatedValues.length = 0;
    mocks.requireAdmin.mockResolvedValue(adminSession);
  });

  it('rejects malformed JSON, blank names, overlong names, symbol-only names, and extra fields with 400', async () => {
    const malformed = await createTag(
      new Request('http://localhost/api/admin/tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{bad',
      }),
    );
    expect(malformed.status).toBe(400);

    for (const payload of [
      {},
      { name: '   ' },
      { name: 123 },
      { name: 'x'.repeat(101) },
      { name: '!!!' },
      { name: 'React', extra: true },
    ]) {
      expect((await createTag(jsonReq('http://localhost/api/admin/tags', 'POST', payload))).status).toBe(400);
      expect((await updateTag(jsonReq('http://localhost/api/admin/tags/item-1', 'PUT', payload), idParams)).status).toBe(400);
    }

    expect(mocks.insertedValues).toHaveLength(0);
    expect(mocks.updatedValues).toHaveLength(0);
    expect(mocks.logError).not.toHaveBeenCalled();
  });
});

describe('Admin reviews query & mutation Zod validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.selectResults.length = 0;
    mocks.updatedValues.length = 0;
    mocks.requireAdmin.mockResolvedValue(adminSession);
  });

  it.each([
    'rating=abc',
    'rating=0',
    'rating=6',
    'rating=3.5',
    'hidden=maybe',
    'page=abc',
    'page=0',
    'limit=-1',
    'dateFrom=not-a-date',
    'dateTo=invalid-date',
    'dateFrom=2026-12-10&dateTo=2026-12-01',
  ])('returns 400 for invalid GET /api/admin/reviews query %s', async (query) => {
    const res = await listAdminReviews(new Request(`http://localhost/api/admin/reviews?${query}`));

    expect(res.status).toBe(400);
    expect(mocks.logError).not.toHaveBeenCalled();
  });

  it('accepts valid rating, hidden, and dateFrom/dateTo query filters', async () => {
    mocks.selectResults.push([], [{ count: 0 }], [{ total: 0, avgRating: null, hidden: 0, verified: 0 }], []);

    const res = await listAdminReviews(
      new Request('http://localhost/api/admin/reviews?rating=5&hidden=false&dateFrom=2026-01-01&dateTo=2026-12-31'),
    );

    expect(res.status).toBe(200);
  });

  it('rejects malformed JSON, empty body, invalid rating, and extra fields on PUT /api/admin/reviews/[id] with 400', async () => {
    const malformed = await updateAdminReview(
      new Request('http://localhost/api/admin/reviews/item-1', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: '{bad',
      }),
      idParams,
    );
    expect(malformed.status).toBe(400);

    for (const payload of [
      {},
      { isHidden: 'true' },
      { rating: 0 },
      { rating: 6 },
      { rating: 4.5 },
      { rating: '5' },
      { comment: 'a'.repeat(2001) },
      { isHidden: true, unknownField: 1 },
    ]) {
      const res = await updateAdminReview(
        jsonReq('http://localhost/api/admin/reviews/item-1', 'PUT', payload),
        idParams,
      );
      expect(res.status).toBe(400);
    }

    expect(mocks.updatedValues).toHaveLength(0);
    expect(mocks.logError).not.toHaveBeenCalled();
  });

  it('updates review cleanly with valid strict payload and strips HTML from comments', async () => {
    mocks.selectResults.push([{ id: 'item-1', courseId: 'course-1' }]);

    const res = await updateAdminReview(
      jsonReq('http://localhost/api/admin/reviews/item-1', 'PUT', {
        isHidden: false,
        rating: 5,
        comment: '  <b>Great!</b>  ',
      }),
      idParams,
    );

    expect(res.status).toBe(200);
    expect(mocks.updatedValues).toHaveLength(1);
    expect(mocks.updatedValues[0]).toMatchObject({
      isHidden: false,
      rating: 5,
      comment: 'Great!',
    });
  });
});

describe('toSafeHttpsUrl (admin payments legacy slipUrl check)', () => {
  it('allows only well-formed https:// URLs without embedded credentials', () => {
    expect(toSafeHttpsUrl('https://cdn.milerdev.b-cdn.net/slips/123.jpg')).toBe(
      'https://cdn.milerdev.b-cdn.net/slips/123.jpg',
    );
    expect(toSafeHttpsUrl('  https://example.com/slip.png  ')).toBe('https://example.com/slip.png');
  });

  it.each([
    null,
    undefined,
    '',
    '   ',
    'http://insecure.example.com/slip.jpg',
    'http:javascript:alert(1)',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'https://user:pass@example.com/slip.jpg',
    'SLIP-REF-123456',
  ])('rejects unsafe or non-HTTPS slipUrl %j', (value) => {
    expect(toSafeHttpsUrl(value)).toBeNull();
  });
});
