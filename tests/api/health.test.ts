import { beforeEach, describe, expect, it, vi } from 'vitest';

const { run } = vi.hoisted(() => ({
  run: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  db: { run },
}));

import { GET } from '@/app/api/health/route';

describe('GET /api/health', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 200 when the application can reach the database', async () => {
    run.mockResolvedValueOnce(undefined);

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    await expect(response.json()).resolves.toEqual({ status: 'ok' });
    expect(run).toHaveBeenCalledOnce();
  });

  it('returns a generic 503 response without leaking the database error', async () => {
    run.mockRejectedValueOnce(new Error('connection details'));

    const response = await GET();

    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    await expect(response.json()).resolves.toEqual({ status: 'unavailable' });
  });
});
