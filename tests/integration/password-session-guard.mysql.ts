import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash, randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  consumeAuthRateLimit: vi.fn(),
  assertPasswordNotCompromised: vi.fn(),
  onBeforeHashResolve: null as null | (() => Promise<void>),
}));

vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/lib/auth/rate-limit', () => ({
  consumeAuthRateLimit: mocks.consumeAuthRateLimit,
  authRateLimitUnavailableResponse: () => new Response(JSON.stringify({ error: 'unavailable' }), { status: 503 }),
}));
vi.mock('@/lib/auth/password-screening', () => ({
  assertPasswordNotCompromised: async (password: string) => {
    mocks.assertPasswordNotCompromised(password);
    if (mocks.onBeforeHashResolve) {
      const hook = mocks.onBeforeHashResolve;
      mocks.onBeforeHashResolve = null;
      await hook();
    }
  },
}));

import { authSessions, users } from '@/lib/db/schema';
import { hashPasswordDigest } from '@/lib/auth/password-storage';
import { POST as changePasswordPost } from '@/app/api/auth/change-password/route';
import { POST as resetConfirmPost } from '@/app/api/auth/reset-password/confirm/route';

let db: typeof import('@/lib/db').db;
const createdUserIds: string[] = [];

beforeAll(async () => {
  const { assertIsolatedIntegrationDb } = await import('./db-guard');
  assertIsolatedIntegrationDb();

  ({ db } = await import('@/lib/db'));
  await db.run(sql`SELECT 1`);
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.onBeforeHashResolve = null;
  mocks.consumeAuthRateLimit.mockResolvedValue({
    success: true,
    remaining: 10,
    resetTime: Date.now() + 60_000,
  });
});

afterAll(async () => {
  if (!db || createdUserIds.length === 0) return;
  await db.delete(authSessions).where(inArray(authSessions.userId, createdUserIds));
  await db.delete(users).where(inArray(users.id, createdUserIds));
});

async function seedUserWithSession(opts: {
  password: string;
  rawResetToken?: string | null;
}) {
  const userId = `pw-guard-user-${randomUUID()}`;
  const sessionId = `pw-guard-sess-${randomUUID()}`;
  createdUserIds.push(userId);

  const passwordHash = await hashPasswordDigest(opts.password);
  const resetTokenHash = opts.rawResetToken
    ? createHash('sha256').update(opts.rawResetToken).digest('hex')
    : null;

  await db.insert(users).values({
    id: userId,
    email: `${userId}@example.test`,
    name: 'Session Guard Test',
    passwordHash,
    role: 'student',
    resetToken: resetTokenHash,
    resetExpires: resetTokenHash ? new Date(Date.now() + 600_000) : null,
  });

  await db.insert(authSessions).values({
    id: sessionId,
    token: `tok-${randomUUID()}`,
    userId,
    expiresAt: new Date(Date.now() + 3_600_000),
  });

  return { userId, sessionId, passwordHash };
}

describe('real SQLite/D1 password route session deletion EXISTS guard', () => {
  it('POST /api/auth/change-password preserves sessions on losing race (409) and deletes them on winning update (200)', async () => {
    const initialPassword = 'Initial strong passphrase 1234!';
    const { userId } = await seedUserWithSession({ password: initialPassword });
    mocks.auth.mockResolvedValue({ user: { id: userId, role: 'student' } });

    // Simulate a concurrent account deactivation occurring between the initial SELECT and db.batch.
    mocks.onBeforeHashResolve = async () => {
      await db.update(users).set({ deactivatedAt: new Date() }).where(eq(users.id, userId));
    };

    const raceRes = await changePasswordPost(new Request('http://localhost:3000/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentPassword: initialPassword,
        newPassword: 'Raced new passphrase 5678!',
      }),
    }));
    expect(raceRes.status).toBe(409);

    const sessionsAfterRace = await db.select().from(authSessions).where(eq(authSessions.userId, userId));
    expect(sessionsAfterRace).toHaveLength(1);

    // Restore active state and execute a winning password change -> sessions deleted atomically.
    await db.update(users).set({ deactivatedAt: null }).where(eq(users.id, userId));
    const winRes = await changePasswordPost(new Request('http://localhost:3000/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentPassword: initialPassword,
        newPassword: 'Winning new passphrase 9012!',
      }),
    }));
    expect(winRes.status).toBe(200);

    const sessionsAfterWin = await db.select().from(authSessions).where(eq(authSessions.userId, userId));
    expect(sessionsAfterWin).toHaveLength(0);
  });

  it('POST /api/auth/reset-password/confirm preserves sessions on losing race (400) and deletes them on winning reset (200)', async () => {
    const rawToken = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');
    const { userId } = await seedUserWithSession({
      password: 'Old reset passphrase 1234!',
      rawResetToken: rawToken,
    });

    // Simulate a concurrent replay consuming the reset token between SELECT and db.batch.
    mocks.onBeforeHashResolve = async () => {
      await db.update(users).set({ resetToken: null, resetExpires: null }).where(eq(users.id, userId));
    };

    const raceRes = await resetConfirmPost(new Request('http://localhost:3000/api/auth/reset-password/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: rawToken,
        newPassword: 'Raced reset passphrase 5678!',
      }),
    }));
    expect(raceRes.status).toBe(400);

    const sessionsAfterRace = await db.select().from(authSessions).where(eq(authSessions.userId, userId));
    expect(sessionsAfterRace).toHaveLength(1);

    // Re-arm a fresh reset token and execute a winning confirm -> sessions deleted atomically.
    const freshToken = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');
    const freshHash = createHash('sha256').update(freshToken).digest('hex');
    await db.update(users).set({
      resetToken: freshHash,
      resetExpires: new Date(Date.now() + 600_000),
    }).where(eq(users.id, userId));

    const winRes = await resetConfirmPost(new Request('http://localhost:3000/api/auth/reset-password/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: freshToken,
        newPassword: 'Winning reset passphrase 9012!',
      }),
    }));
    expect(winRes.status).toBe(200);

    const sessionsAfterWin = await db.select().from(authSessions).where(eq(authSessions.userId, userId));
    expect(sessionsAfterWin).toHaveLength(0);
  });
});
