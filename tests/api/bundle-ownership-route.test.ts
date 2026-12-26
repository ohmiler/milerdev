import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth, readOwnedBundleCourseIds, logError } = vi.hoisted(() => ({
  auth: vi.fn(),
  readOwnedBundleCourseIds: vi.fn(),
  logError: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ auth }));
vi.mock('@/lib/bundles/bundle-detail', () => ({ readOwnedBundleCourseIds }));
vi.mock('@/lib/error-handler', () => ({ logError }));

import { GET } from '@/app/api/bundles/[id]/ownership/route';

const ask = (id = 'bundle-1') => GET(
  new Request(`http://localhost/api/bundles/${id}/ownership?userId=someone-else`),
  { params: Promise.resolve({ id }) },
);

describe('GET /api/bundles/[id]/ownership', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.mockResolvedValue({ user: { id: 'member-1' } });
    readOwnedBundleCourseIds.mockResolvedValue(['course-1']);
  });

  it('answers for the signed-in member only, and is never stored by a cache', async () => {
    const response = await ask();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ownedCourseIds: ['course-1'] });
    expect(readOwnedBundleCourseIds).toHaveBeenCalledWith('member-1', 'bundle-1');
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('reads nothing for a visitor', async () => {
    auth.mockResolvedValue(null);

    const response = await ask();

    expect(response.status).toBe(401);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(readOwnedBundleCourseIds).not.toHaveBeenCalled();
  });

  it('rejects an id no bundle can have', async () => {
    expect((await ask('x'.repeat(37))).status).toBe(400);
    expect(readOwnedBundleCourseIds).not.toHaveBeenCalled();
  });

  it('says it failed instead of answering "owns nothing"', async () => {
    readOwnedBundleCourseIds.mockRejectedValue(new Error('database down'));

    const response = await ask();

    expect(response.status).toBe(500);
    expect(await response.json()).not.toHaveProperty('ownedCourseIds');
    expect(logError).toHaveBeenCalledWith(expect.any(Error), { action: 'bundles.ownership.fetch_failed' });
  });
});
