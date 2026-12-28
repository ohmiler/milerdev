import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';

vi.mock('@/lib/auth/rate-limit', () => ({
  consumeAuthRateLimit: vi.fn().mockResolvedValue({ success: true, remaining: 10, resetTime: Date.now() + 60_000 }),
  authRateLimitUnavailableResponse: () => new Response(null, { status: 503 }),
}));

import { accounts, authSessions, users } from '@/lib/db/schema';
import { hashPasswordDigest } from '@/lib/auth/password-storage';
import { countDatabaseWaits } from './database-waits';

/**
 * Every signed-in page starts by reading the session. Better Auth reads the session and its user in
 * one joined query (`advanced.database.joins`); these tests hold that query to the same answers as
 * the two separate ones, for real rows, including everyone it must turn away.
 */

let db: typeof import('@/lib/db').db;
let authModule: typeof import('@/lib/auth');
const suffix = randomBytes(6).toString('hex');
const password = randomBytes(18).toString('hex');
const userIds: string[] = [];
let counter = 0;

async function signedInMember(role: 'student' | 'admin' = 'student') {
  const userId = `sr-${suffix}-${counter++}`;
  const email = `${userId}@example.test`;
  userIds.push(userId);
  await db.insert(users).values({
    id: userId, email, name: 'ผู้เรียนทดสอบ', role, avatarUrl: 'https://example.test/a.png',
    passwordHash: await hashPasswordDigest(password), emailVerified: true, emailVerifiedAt: new Date(),
  });
  const response = await authModule.handlers.POST(new Request('http://localhost:3000/api/auth/credentials/signin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000' },
    body: JSON.stringify({ email, password }),
  }));
  expect(response.status).toBe(200);
  const cookie = response.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ');
  return { userId, email, headers: () => new Headers({ cookie }) };
}

beforeAll(async () => {
  const { assertIsolatedIntegrationDb } = await import('./db-guard');
  assertIsolatedIntegrationDb();
  ({ db } = await import('@/lib/db'));
  authModule = await import('@/lib/auth');
  await db.run(sql`SELECT 1`);
});

afterAll(async () => {
  // Only the users created here; their sessions and accounts cascade.
  if (db && userIds.length > 0) await db.delete(users).where(inArray(users.id, userIds));
});

describe('reading the session from the real database', () => {
  it('returns the signed-in member after a single wait for the database', async () => {
    const member = await signedInMember();

    const { result, waits, statements } = await countDatabaseWaits(() => authModule.auth(member.headers()));

    expect(result?.user).toEqual({
      id: member.userId,
      email: member.email,
      name: 'ผู้เรียนทดสอบ',
      image: 'https://example.test/a.png',
      role: 'student',
    });
    expect(new Date(result!.expires).getTime()).toBeGreaterThan(Date.now());
    expect(waits).toBe(1);
    expect(statements).toHaveLength(1);
  });

  it('never hands the password hash to the code that reads the session', async () => {
    const member = await signedInMember();

    const session = await authModule.authServer.api.getSession({ headers: member.headers() });

    expect(session?.user.id).toBe(member.userId);
    const [{ passwordHash }] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, member.userId));
    expect(passwordHash).toBeTruthy();
    expect(JSON.stringify(session)).not.toContain(passwordHash);
  });

  it('reads the current role, so a demoted admin loses it on the next request', async () => {
    const admin = await signedInMember('admin');
    expect((await authModule.auth(admin.headers()))?.user.role).toBe('admin');

    await db.update(users).set({ role: 'student' }).where(eq(users.id, admin.userId));

    expect((await authModule.auth(admin.headers()))?.user.role).toBe('student');
  });

  it('turns away a deactivated member', async () => {
    const member = await signedInMember();
    await db.update(users).set({ deactivatedAt: new Date() }).where(eq(users.id, member.userId));

    expect(await authModule.auth(member.headers())).toBeNull();
  });

  it('turns away an expired, a deleted and a forged session', async () => {
    const expired = await signedInMember();
    await db.update(authSessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(authSessions.userId, expired.userId));
    expect(await authModule.auth(expired.headers())).toBeNull();

    const deleted = await signedInMember();
    await db.delete(authSessions).where(eq(authSessions.userId, deleted.userId));
    expect(await authModule.auth(deleted.headers())).toBeNull();

    const other = await signedInMember();
    const [{ token }] = await db.select({ token: authSessions.token }).from(authSessions).where(eq(authSessions.userId, other.userId));
    const forged = new Headers({ cookie: other.headers().get('cookie')!.replace(/=.*/, `=${token}.${randomBytes(32).toString('base64url')}`) });
    expect(await authModule.auth(forged)).toBeNull();
  });
});

describe('finding a Google account in the real database', () => {
  it('returns the owner of the account and the accounts of an email', async () => {
    const member = await signedInMember();
    const accountId = `google-${randomUUID()}`;
    await db.insert(accounts).values({ userId: member.userId, provider: 'google', providerAccountId: accountId });
    const { internalAdapter } = await authModule.authServer.$context;

    const owner = await internalAdapter.findAccountOwnerByKey({ providerId: 'google', accountId });
    expect(owner).toMatchObject({
      kind: 'owned',
      user: { id: member.userId, email: member.email, image: 'https://example.test/a.png' },
      account: { userId: member.userId, providerId: 'google', accountId },
    });
    expect(await internalAdapter.findAccountOwnerByKey({ providerId: 'google', accountId: 'someone-else' })).toBeNull();

    const byEmail = await internalAdapter.findUserByEmail(member.email, { includeAccounts: true });
    expect(byEmail).toMatchObject({
      user: { id: member.userId },
      accounts: [{ userId: member.userId, providerId: 'google', accountId }],
    });
  });

  it('finds a password member without any linked account', async () => {
    const member = await signedInMember();
    const { internalAdapter } = await authModule.authServer.$context;

    expect(await internalAdapter.findUserByEmail(member.email, { includeAccounts: true })).toMatchObject({
      user: { id: member.userId },
      accounts: [],
    });
  });
});
