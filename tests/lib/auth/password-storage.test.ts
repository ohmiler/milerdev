import { beforeEach, describe, expect, it, vi } from 'vitest';
import { argon2id } from '@noble/hashes/argon2.js';
import bcrypt from 'bcryptjs';
import { hashNewPassword, MAX_VERIFY_PASSWORD_LENGTH, PBKDF2_ITERATIONS, verifyPassword } from '@/lib/auth/password-storage';
import { assertPasswordNotCompromised } from '@/lib/auth/password-screening';
import { PasswordSecurityError } from '@/lib/auth/password-errors';
import * as errorHandler from '@/lib/error-handler';
vi.mock('@/lib/auth/password-screening', () => ({ assertPasswordNotCompromised: vi.fn() }));
beforeEach(() => { vi.mocked(assertPasswordNotCompromised).mockReset().mockResolvedValue(undefined); });

describe('password storage boundary', () => {
  it('authenticates the entire password beyond bcrypt’s 72-byte boundary', async () => {
    const prefix = 'Aa1' + 'ก'.repeat(23);
    expect(Buffer.byteLength(prefix)).toBe(72);
    const chosen = prefix + 'X';
    const different = prefix + 'Y';
    const legacy = await bcrypt.hash(chosen, 4);
    expect(await bcrypt.compare(different, legacy)).toBe(true); // original reproduction
    const stored = await hashNewPassword(chosen);
    expect(stored.split('$').slice(1, 3)).toEqual(['pbkdf2-sha256', `i=${PBKDF2_ITERATIONS}`]);
    expect(await verifyPassword(chosen, stored)).toBe(true);
    expect(await verifyPassword(different, stored)).toBe(false);
    expect(await verifyPassword(prefix, stored)).toBe(false);
  });
  it('verifies legacy Argon2id PHC hashes in any m/t/p parameter order with NFC normalization', async () => {
    const salt = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    const password = 'é'.repeat(15);
    const derived = argon2id(password, salt, { m: 64, t: 2, p: 1, dkLen: 32 });
    const saltB64 = Buffer.from(salt).toString('base64').replace(/=+$/, '');
    const hashB64 = Buffer.from(derived).toString('base64').replace(/=+$/, '');
    const phcStandardOrder = `$argon2id$v=19$m=64,t=2,p=1$${saltB64}$${hashB64}`;
    const phcNodeArgon2Order = `$argon2id$v=19$m=64,p=1,t=2$${saltB64}$${hashB64}`;

    expect(await verifyPassword(password, phcStandardOrder)).toBe(true);
    expect(await verifyPassword('e\u0301'.repeat(15), phcNodeArgon2Order)).toBe(true);
    expect(await verifyPassword('wrong password value', phcStandardOrder)).toBe(false);
  });
  it('supports 128 Unicode code points and preserves spaces', async () => {
    const password = ' 🔐' + 'ก'.repeat(124) + ' ';
    const stored = await hashNewPassword(password);
    expect(await verifyPassword(password, stored)).toBe(true);
    expect(await verifyPassword(password.trim(), stored)).toBe(false);
  });
  it('screens and verifies the same NFC-normalized representation', async () => {
    const decomposed = 'e\u0301'.repeat(15);
    const stored = await hashNewPassword(decomposed);
    expect(assertPasswordNotCompromised).toHaveBeenCalledWith('é'.repeat(15));
    expect(await verifyPassword('é'.repeat(15), stored)).toBe(true);
    expect(await verifyPassword(decomposed, stored)).toBe(true);
  });
  it('keeps legacy short/raw Unicode passwords usable without screening or migration', async () => {
    const password = 'e\u0301Aa1!';
    const stored = await bcrypt.hash(password, 4);
    expect(await verifyPassword(password, stored)).toBe(true);
    expect(await verifyPassword(password.normalize('NFC'), stored)).toBe(false);
    expect(await verifyPassword('wrong', stored)).toBe(false);
    expect(assertPasswordNotCompromised).not.toHaveBeenCalled();
  });
  it('documents legacy truncation until an explicit reset replaces the digest', async () => {
    const prefix = 'a'.repeat(72);
    const stored = await bcrypt.hash(prefix + 'legacy suffix', 4);
    expect(await verifyPassword(prefix + 'different suffix', stored)).toBe(true);
    expect(assertPasswordNotCompromised).not.toHaveBeenCalled();
  });
  it('rejects invalid new passwords before external work', async () => {
    await expect(hashNewPassword('short')).rejects.toMatchObject({ kind: 'policy' });
    expect(assertPasswordNotCompromised).not.toHaveBeenCalled();
  });
  it.each(['compromised', 'screening_unavailable'] as const)('cannot mint a digest when screening returns %s', async (kind) => {
    vi.mocked(assertPasswordNotCompromised).mockRejectedValue(new PasswordSecurityError(kind, 'Unavailable'));
    await expect(hashNewPassword('a valid long passphrase')).rejects.toMatchObject({ kind });
  });
  it.each([
    '',
    '$pbkdf2-sha256$malformed',
    '$pbkdf2-sha256$i=10$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    '$argon2id$malformed',
    '$argon2id$v=19$m=99999999,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    '$2b$12$malformed',
    '$unknown$',
  ])('fails closed for invalid stored formats', async (stored) => {
    expect(await verifyPassword('a valid long passphrase', stored)).toBe(false);
  });
  it('caps oversized passwords at 4096 characters before calling legacy bcrypt.compare', async () => {
    const stored = await bcrypt.hash('a'.repeat(72), 4);
    const compareSpy = vi.spyOn(bcrypt, 'compare');
    try {
      expect(await verifyPassword('a'.repeat(MAX_VERIFY_PASSWORD_LENGTH + 1), stored)).toBe(false);
      expect(compareSpy).not.toHaveBeenCalled();

      expect(await verifyPassword('a'.repeat(MAX_VERIFY_PASSWORD_LENGTH), stored)).toBe(true);
      expect(compareSpy).toHaveBeenCalledTimes(1);
    } finally {
      compareSpy.mockRestore();
    }
  });
  it('logs a structured error without leaking credentials when WebCrypto verification throws', async () => {
    const stored = await hashNewPassword('a valid long passphrase');
    const logSpy = vi.spyOn(errorHandler, 'logError').mockImplementation(() => {});
    const subtleSpy = vi.spyOn(globalThis.crypto.subtle, 'deriveBits').mockRejectedValueOnce(new Error('Iterations exceeded Workers cap'));
    try {
      expect(await verifyPassword('a valid long passphrase', stored)).toBe(false);
      expect(logSpy).toHaveBeenCalledTimes(1);
      expect(logSpy).toHaveBeenCalledWith(expect.any(Error), { action: 'auth.password.verify_failed' });
    } finally {
      subtleSpy.mockRestore();
      logSpy.mockRestore();
    }
  });
});
