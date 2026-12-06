import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { execute, logError } = vi.hoisted(() => ({
  execute: vi.fn(),
  logError: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  db: { execute },
}));
vi.mock('@/lib/error-handler', () => ({
  logError,
}));

import { GET } from '@/app/api/health/route';

describe('GET /api/health', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns 200 when the application can reach the database', async () => {
    execute.mockResolvedValueOnce(undefined);

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    await expect(response.json()).resolves.toEqual({ status: 'ok' });
    expect(execute).toHaveBeenCalledOnce();
    expect(logError).not.toHaveBeenCalled();
  });

  it('returns a generic 503 response and logs structured error without leaking the database error', async () => {
    execute.mockRejectedValueOnce(new Error('connection details'));

    const response = await GET();

    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    await expect(response.json()).resolves.toEqual({ status: 'unavailable' });
    expect(logError).toHaveBeenCalledWith(expect.any(Error), { action: 'health.db_check_failed' });
  });

  it('fails closed with 503 when the database check hangs past the 3.5s timeout', async () => {
    vi.useFakeTimers();
    execute.mockReturnValueOnce(new Promise(() => {}));

    const pending = GET();
    await vi.advanceTimersByTimeAsync(3500);
    const response = await pending;

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ status: 'unavailable' });
    expect(logError).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'HEALTH_CHECK_TIMEOUT' }),
      { action: 'health.db_check_failed' },
    );
  });
});
