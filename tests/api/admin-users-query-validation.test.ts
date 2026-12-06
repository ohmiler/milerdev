import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  logError: vi.fn(),
  select: vi.fn(),
}));

vi.mock('@/lib/auth/helpers', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/error-handler', () => ({ logError: mocks.logError }));
vi.mock('@/lib/db', () => ({
  db: {
    select: mocks.select,
  },
}));

import { GET } from '@/app/api/admin/users/route';

const adminSession = {
  session: {
    user: { id: 'admin-a', role: 'admin', name: 'Admin', email: 'admin@example.com' },
  },
};

describe('GET /api/admin/users query validation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAdmin.mockResolvedValue(adminSession);
  });

  it.each([
    '?page=0',
    '?page=-2',
    '?page=abc',
    '?limit=0',
    '?limit=101',
    '?limit=xyz',
    '?role=superadmin',
    '?status=disabled',
    '?sortBy=passwordHash',
    '?sortOrder=sideways',
    '?dateFrom=not-a-date',
    '?dateTo=not-a-date',
  ])('rejects invalid query parameter %s with 400 INVALID_FILTER before querying DB', async (query) => {
    const response = await GET(new Request(`http://localhost/api/admin/users${query}`));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: 'INVALID_FILTER' });
    expect(mocks.select).not.toHaveBeenCalled();
  });
});
