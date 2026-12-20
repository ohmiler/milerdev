import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MySqlDialect } from 'drizzle-orm/mysql-core';
const mocks = vi.hoisted(() => ({ auth: vi.fn(), set: vi.fn(), where: vi.fn(), update: vi.fn(), limit: vi.fn(), select: vi.fn(), rate: vi.fn(), logError: vi.fn() }));
vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/lib/db', () => ({ db: { update: mocks.update, select: mocks.select } }));
vi.mock('@/lib/error-handler', () => ({ logError: mocks.logError }));
vi.mock('@/lib/auth/rate-limit', () => ({
  consumeAuthRateLimit: mocks.rate,
  authRateLimitUnavailableResponse: () => new Response(null, { status: 503 }),
}));
vi.mock('@/lib/security/rate-limit', () => ({ rateLimits: { api: { maxRequests: 30, windowMs: 60_000 } }, rateLimitResponse: () => new Response(null, { status: 429 }) }));
import { GET, PUT } from '@/app/api/profile/route';
const request = (body: unknown) => new Request('http://localhost/api/profile', { method: 'PUT', body: JSON.stringify(body) });
beforeEach(() => {
  vi.clearAllMocks(); mocks.auth.mockResolvedValue({ user: { id: 'owner' } });
  mocks.rate.mockResolvedValue({ success: true, remaining: 29, resetTime: Date.now() + 60_000 });
  mocks.update.mockReturnValue({ set: mocks.set }); mocks.set.mockReturnValue({ where: mocks.where }); mocks.where.mockResolvedValue(undefined);
  mocks.select.mockReturnValue({ from: () => ({ where: () => ({ limit: mocks.limit }) }) });
  mocks.limit.mockResolvedValue([{ id: 'owner', name: 'Name' }]);
});
describe('profile ownership and validation', () => {
  it('rejects unauthenticated reads and writes before database access', async () => {
    mocks.auth.mockResolvedValue(null);
    expect((await GET()).status).toBe(401); expect((await PUT(request({ name: 'Name' }))).status).toBe(401);
    expect(mocks.select).not.toHaveBeenCalled(); expect(mocks.update).not.toHaveBeenCalled();
  });
  it.each([{}, { name: '  ' }, { name: 'a' }, { name: 'a'.repeat(101) }, { name: 'Name', role: 'admin' }])('rejects invalid mutation %j without writes', async (body) => {
    expect((await PUT(request(body))).status).toBe(400); expect(mocks.update).not.toHaveBeenCalled();
  });
  it('returns 400 on malformed JSON without logging a 500 error', async () => {
    const res = await PUT(new Request('http://localhost/api/profile', { method: 'PUT', body: '{bad-json' }));
    expect(res.status).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.logError).not.toHaveBeenCalled();
  });
  it('normalizes the name and scopes the only write to the authenticated owner', async () => {
    const response = await PUT(request({ name: '  ผู้เรียน ทดสอบ  ' }));
    expect(response.status).toBe(200); expect(await response.json()).toMatchObject({ user: { name: 'ผู้เรียน ทดสอบ' } });
    expect(mocks.set).toHaveBeenCalledWith({ name: 'ผู้เรียน ทดสอบ', updatedAt: expect.any(Date) });
    const query = new MySqlDialect().sqlToQuery(mocks.where.mock.calls[0][0]);
    expect(query.params).toEqual(['owner']); expect(query.sql).toContain('`users`.`id`');
  });
  it('honors durable rate limits and fails closed with 503 before writing', async () => {
    mocks.rate.mockResolvedValueOnce({ success: false, remaining: 0, resetTime: Date.now() + 60_000 });
    expect((await PUT(request({ name: 'Name' }))).status).toBe(429);
    expect(mocks.update).not.toHaveBeenCalled();

    mocks.rate.mockRejectedValueOnce(new Error('Auth rate limiter unavailable'));
    expect((await PUT(request({ name: 'Name' }))).status).toBe(503);
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it('does not select secret fields and prevents caching private responses', async () => {
    const response = await GET(); expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(Object.keys(mocks.select.mock.calls[0][0])).toEqual(['id', 'name', 'email', 'avatarUrl', 'role', 'createdAt']);
  });
  it('logs structured errors via logError when GET or PUT fails', async () => {
    const fetchErr = new Error('db read down');
    mocks.limit.mockRejectedValueOnce(fetchErr);
    expect((await GET()).status).toBe(500);
    expect(mocks.logError).toHaveBeenCalledWith(fetchErr, { action: 'profile.fetch_failed' });

    const updateErr = new Error('db write down');
    mocks.where.mockRejectedValueOnce(updateErr);
    expect((await PUT(request({ name: 'Name' }))).status).toBe(500);
    expect(mocks.logError).toHaveBeenCalledWith(updateErr, { action: 'profile.update_failed' });
  });
});
