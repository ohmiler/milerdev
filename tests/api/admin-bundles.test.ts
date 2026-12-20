import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  getAuditContext: vi.fn(),
  revalidateBundleCatalog: vi.fn(),
  createBundleWithIntegrity: vi.fn(),
  logError: vi.fn(),
  selectResults: [] as unknown[][],
  shouldThrow: false,
}));

vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/lib/auditLog', () => ({ getAuditContext: mocks.getAuditContext }));
vi.mock('@/lib/content/revalidate', () => ({
  revalidateBundleCatalog: mocks.revalidateBundleCatalog,
}));
vi.mock('@/lib/commerce/bundle-mutation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/commerce/bundle-mutation')>();
  return {
    BundleMutationError: actual.BundleMutationError,
    createBundleWithIntegrity: mocks.createBundleWithIntegrity,
  };
});
vi.mock('@/lib/error-handler', () => ({ logError: mocks.logError }));
vi.mock('@/lib/db', () => {
  const select = () => {
    const chain: Record<string, unknown> = {
      from: () => chain,
      innerJoin: () => chain,
      where: () => chain,
      orderBy: () => chain,
      then: (
        resolve: (rows: unknown[]) => unknown,
        reject?: (err: unknown) => unknown,
      ) => {
        if (mocks.shouldThrow) {
          const err = new Error('DB bundle read error');
          return reject ? reject(err) : Promise.reject(err);
        }
        return resolve(mocks.selectResults.shift() ?? []);
      },
    };
    return chain;
  };
  return { db: { select } };
});

import { GET, POST } from '@/app/api/admin/bundles/route';
import { BundleMutationError } from '@/lib/commerce/bundle-mutation';

const adminSession = { user: { id: 'admin-1', role: 'admin' } };
const studentSession = { user: { id: 'student-1', role: 'student' } };

function jsonPost(body: unknown) {
  return new Request('http://localhost/api/admin/bundles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('GET /api/admin/bundles', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.selectResults.length = 0;
    mocks.shouldThrow = false;
    mocks.auth.mockResolvedValue(adminSession);
  });

  it('returns 401 for unauthenticated and 403 for non-admin requests', async () => {
    mocks.auth.mockResolvedValueOnce(null);
    expect((await GET()).status).toBe(401);

    mocks.auth.mockResolvedValueOnce(studentSession);
    expect((await GET()).status).toBe(403);
  });

  it('returns bundles enriched with course counts, original price totals, and discount percentage', async () => {
    mocks.selectResults.push(
      [
        { id: 'bundle-1', title: 'Fullstack Pack', slug: 'fullstack-pack', price: '2500.00', status: 'published' },
        { id: 'bundle-2', title: 'Empty Draft', slug: 'empty-draft', price: '1000.00', status: 'draft' },
      ],
      [
        { id: 'bc-1', courseId: 'c-1', orderIndex: 0, courseTitle: 'React', courseSlug: 'react', coursePrice: '2000.00', courseThumbnail: null, courseStatus: 'published' },
        { id: 'bc-2', courseId: 'c-2', orderIndex: 1, courseTitle: 'Node', courseSlug: 'node', coursePrice: '3000.00', courseThumbnail: null, courseStatus: 'published' },
      ],
      [],
    );

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.bundles).toHaveLength(2);
    expect(body.bundles[0]).toMatchObject({
      id: 'bundle-1',
      courseCount: 2,
      totalOriginalPrice: 5000,
      discount: 50,
    });
    expect(body.bundles[1]).toMatchObject({
      id: 'bundle-2',
      courseCount: 0,
      totalOriginalPrice: 0,
      discount: 0,
    });
  });

  it('logs error and returns 500 when database fails', async () => {
    mocks.shouldThrow = true;

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body).toEqual({ error: 'เกิดข้อผิดพลาด' });
    expect(mocks.logError).toHaveBeenCalledWith(
      expect.any(Error),
      { action: 'admin.bundles.fetch_failed' },
    );
  });
});

describe('POST /api/admin/bundles', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue(adminSession);
    mocks.getAuditContext.mockResolvedValue({ ipAddress: '127.0.0.1' });
    mocks.createBundleWithIntegrity.mockResolvedValue({ bundleId: 'bundle-new' });
  });

  it('returns 401 for unauthenticated and 403 for non-admin requests', async () => {
    const payload = {
      title: 'Pack',
      price: 1990,
      status: 'draft',
      courseIds: ['c-1', 'c-2'],
    };

    mocks.auth.mockResolvedValueOnce(null);
    expect((await POST(jsonPost(payload))).status).toBe(401);

    mocks.auth.mockResolvedValueOnce(studentSession);
    expect((await POST(jsonPost(payload))).status).toBe(403);
    expect(mocks.createBundleWithIntegrity).not.toHaveBeenCalled();
  });

  it.each([
    ['missing title', { price: 1000, status: 'draft', courseIds: ['c-1', 'c-2'] }],
    ['blank title', { title: '   ', price: 1000, status: 'draft', courseIds: ['c-1', 'c-2'] }],
    ['fewer than 2 courses', { title: 'Pack', price: 1000, status: 'draft', courseIds: ['c-1'] }],
    ['duplicate courseIds', { title: 'Pack', price: 1000, status: 'draft', courseIds: ['c-1', 'c-1'] }],
    ['negative price', { title: 'Pack', price: -50, status: 'draft', courseIds: ['c-1', 'c-2'] }],
    ['empty string price', { title: 'Pack', price: '', status: 'draft', courseIds: ['c-1', 'c-2'] }],
    ['whitespace price', { title: 'Pack', price: '   ', status: 'draft', courseIds: ['c-1', 'c-2'] }],
    ['sub-satang string price', { title: 'Pack', price: '199.999', status: 'draft', courseIds: ['c-1', 'c-2'] }],
    ['sub-satang number price', { title: 'Pack', price: 0.004, status: 'draft', courseIds: ['c-1', 'c-2'] }],
    ['scientific notation price', { title: 'Pack', price: '1e3', status: 'draft', courseIds: ['c-1', 'c-2'] }],
    ['hex price', { title: 'Pack', price: '0x10', status: 'draft', courseIds: ['c-1', 'c-2'] }],
    ['comma-formatted price', { title: 'Pack', price: '1,000', status: 'draft', courseIds: ['c-1', 'c-2'] }],
    ['signed price', { title: 'Pack', price: '+100', status: 'draft', courseIds: ['c-1', 'c-2'] }],
    ['overflowing price', { title: 'Pack', price: 100_000_000, status: 'draft', courseIds: ['c-1', 'c-2'] }],
    ['javascript thumbnailUrl', { title: 'Pack', price: 1000, status: 'draft', thumbnailUrl: 'javascript:alert(1)', courseIds: ['c-1', 'c-2'] }],
    ['data URI thumbnailUrl', { title: 'Pack', price: 1000, status: 'draft', thumbnailUrl: 'data:text/html,<script>alert(1)</script>', courseIds: ['c-1', 'c-2'] }],
    ['invalid status', { title: 'Pack', price: 1000, status: 'deleted', courseIds: ['c-1', 'c-2'] }],
    ['unknown extra field', { title: 'Pack', price: 1000, status: 'draft', courseIds: ['c-1', 'c-2'], extra: true }],
  ])('rejects %s with 400 without calling createBundleWithIntegrity', async (_label, payload) => {
    const res = await POST(jsonPost(payload));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body).toEqual({ error: 'Invalid bundle data' });
    expect(mocks.createBundleWithIntegrity).not.toHaveBeenCalled();
    expect(mocks.revalidateBundleCatalog).not.toHaveBeenCalled();
  });

  it('creates bundle with normalized slug and price, then revalidates catalog', async () => {
    const res = await POST(
      jsonPost({
        title: '  Fullstack Web & AI!  ',
        description: 'Complete bundle',
        price: 2990,
        status: 'published',
        thumbnailUrl: 'https://cdn.example.com/bundle.png',
        courseIds: ['c-1', 'c-2'],
      }),
    );
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.message).toBe('สร้าง Bundle สำเร็จ');
    expect(typeof body.bundleId).toBe('string');
    expect(mocks.createBundleWithIntegrity).toHaveBeenCalledWith({
      actorId: 'admin-1',
      bundleId: body.bundleId,
      input: {
        title: 'Fullstack Web & AI!',
        slug: 'fullstack-web-ai',
        description: 'Complete bundle',
        price: '2990.00',
        status: 'published',
        thumbnailUrl: 'https://cdn.example.com/bundle.png',
        courseIds: ['c-1', 'c-2'],
      },
      auditContext: { ipAddress: '127.0.0.1' },
    });
    expect(mocks.revalidateBundleCatalog).toHaveBeenCalledTimes(1);
  });

  it('falls back to bundleId as slug when sanitized slug is empty', async () => {
    const res = await POST(
      jsonPost({
        title: '!!!',
        price: '0',
        status: 'draft',
        courseIds: ['c-1', 'c-2'],
      }),
    );
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(mocks.createBundleWithIntegrity).toHaveBeenCalledWith(
      expect.objectContaining({
        bundleId: body.bundleId,
        input: expect.objectContaining({
          slug: body.bundleId,
          price: '0.00',
          description: null,
          thumbnailUrl: null,
        }),
      }),
    );
  });

  it('maps BundleMutationError to its status, code, and blockingCourseIds', async () => {
    mocks.createBundleWithIntegrity.mockRejectedValueOnce(
      new BundleMutationError('BUNDLE_CHILD_NOT_PUBLISHED', 409, ['c-2']),
    );

    const res = await POST(
      jsonPost({
        title: 'Pack',
        price: 1990,
        status: 'published',
        courseIds: ['c-1', 'c-2'],
      }),
    );
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body).toEqual({
      error: 'BUNDLE_CHILD_NOT_PUBLISHED',
      blockingCourseIds: ['c-2'],
    });
    expect(mocks.revalidateBundleCatalog).not.toHaveBeenCalled();
    expect(mocks.logError).not.toHaveBeenCalled();
  });

  it('logs error and returns 500 on unexpected failure', async () => {
    mocks.createBundleWithIntegrity.mockRejectedValueOnce(new Error('unexpected failure'));

    const res = await POST(
      jsonPost({
        title: 'Pack',
        price: 1990,
        status: 'draft',
        courseIds: ['c-1', 'c-2'],
      }),
    );
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body).toEqual({ error: 'เกิดข้อผิดพลาด กรุณาลองใหม่' });
    expect(mocks.logError).toHaveBeenCalledWith(
      expect.any(Error),
      { action: 'admin.bundles.create_failed' },
    );
  });
});
