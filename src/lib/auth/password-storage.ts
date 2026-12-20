import { argon2idAsync } from '@noble/hashes/argon2.js';
import bcrypt from 'bcryptjs';
import { getPasswordPolicyError } from '@/lib/auth/password-policy';
import { assertPasswordNotCompromised } from '@/lib/auth/password-screening';
import { PasswordSecurityError } from '@/lib/auth/password-errors';
import { logError } from '@/lib/error-handler';

const PBKDF2_PREFIX = '$pbkdf2-sha256$';
// Cloudflare Workers WebCrypto caps PBKDF2 at 100,000 iterations.
export const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_MIN_ITERATIONS = 100_000;
const PBKDF2_MAX_ITERATIONS = 600_000;
const PBKDF2_SALT_BYTES = 16;
const PBKDF2_HASH_BYTES = 32;

const ARGON2_MIN_MEMORY_KIB = 8;
const ARGON2_MAX_MEMORY_KIB = 65_536;
const ARGON2_MIN_TIME_COST = 1;
const ARGON2_MAX_TIME_COST = 10;
const ARGON2_MIN_PARALLELISM = 1;
const ARGON2_MAX_PARALLELISM = 4;

const textEncoder = new TextEncoder();

function encodeBase64NoPad(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/=+$/, '');
}

function decodeBase64NoPad(encoded: string): Uint8Array | null {
  if (!encoded || !/^[A-Za-z0-9+/]+$/.test(encoded)) return null;
  const remainder = encoded.length % 4;
  if (remainder === 1) return null;
  const padded = remainder === 0 ? encoded : encoded + '='.repeat(4 - remainder);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function derivePbkdf2Sha256(
  normalizedPassword: string,
  salt: Uint8Array,
  iterations: number,
  hashBytes: number,
): Promise<Uint8Array> {
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    textEncoder.encode(normalizedPassword),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const saltBuffer = new Uint8Array(salt).buffer;
  const bits = await globalThis.crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBuffer, iterations, hash: 'SHA-256' },
    key,
    hashBytes * 8,
  );
  return new Uint8Array(bits);
}

/**
 * Computes a WebCrypto PBKDF2-SHA256 verifier without running policy or breach screening.
 * Production code should call `hashNewPassword` instead.
 */
export async function hashPasswordDigest(password: string): Promise<string> {
  const normalized = password.normalize('NFC');
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(PBKDF2_SALT_BYTES));
  const derived = await derivePbkdf2Sha256(normalized, salt, PBKDF2_ITERATIONS, PBKDF2_HASH_BYTES);
  return `${PBKDF2_PREFIX}i=${PBKDF2_ITERATIONS}$${encodeBase64NoPad(salt)}$${encodeBase64NoPad(derived)}`;
}

async function verifyPbkdf2Sha256(password: string, passwordHash: string): Promise<boolean> {
  // Format: $pbkdf2-sha256$i=<iterations>$<salt_b64>$<hash_b64>
  const parts = passwordHash.split('$');
  if (parts.length !== 5 || parts[0] !== '' || parts[1] !== 'pbkdf2-sha256') return false;

  const iterMatch = /^i=([1-9][0-9]*)$/.exec(parts[2]);
  if (!iterMatch) return false;
  const iterations = Number(iterMatch[1]);
  if (!Number.isSafeInteger(iterations) || iterations < PBKDF2_MIN_ITERATIONS || iterations > PBKDF2_MAX_ITERATIONS) {
    return false;
  }

  const salt = decodeBase64NoPad(parts[3]);
  const expected = decodeBase64NoPad(parts[4]);
  if (!salt || salt.length < 16 || salt.length > 64) return false;
  if (!expected || expected.length !== PBKDF2_HASH_BYTES) return false;

  const actual = await derivePbkdf2Sha256(password.normalize('NFC'), salt, iterations, expected.length);
  return constantTimeEqual(actual, expected);
}

async function verifyLegacyArgon2id(password: string, passwordHash: string): Promise<boolean> {
  // PHC format: $argon2id$v=19$m=<KiB>,t=<iter>,p=<lanes>$<salt_b64>$<hash_b64>
  const parts = passwordHash.split('$');
  if (parts.length !== 6 || parts[0] !== '' || parts[1] !== 'argon2id' || parts[2] !== 'v=19') {
    return false;
  }

  let m: number | null = null;
  let t: number | null = null;
  let p: number | null = null;
  for (const param of parts[3].split(',')) {
    const match = /^([mtp])=([1-9][0-9]*)$/.exec(param);
    if (!match) return false;
    const value = Number(match[2]);
    if (!Number.isSafeInteger(value)) return false;
    if (match[1] === 'm') {
      if (m !== null) return false;
      m = value;
    } else if (match[1] === 't') {
      if (t !== null) return false;
      t = value;
    } else if (match[1] === 'p') {
      if (p !== null) return false;
      p = value;
    }
  }

  if (
    m === null || m < ARGON2_MIN_MEMORY_KIB || m > ARGON2_MAX_MEMORY_KIB
    || t === null || t < ARGON2_MIN_TIME_COST || t > ARGON2_MAX_TIME_COST
    || p === null || p < ARGON2_MIN_PARALLELISM || p > ARGON2_MAX_PARALLELISM
  ) {
    return false;
  }

  const salt = decodeBase64NoPad(parts[4]);
  const expected = decodeBase64NoPad(parts[5]);
  if (!salt || salt.length < 8 || salt.length > 64) return false;
  if (!expected || expected.length < 16 || expected.length > 64) return false;

  const actual = await argon2idAsync(password.normalize('NFC'), salt, {
    t,
    m,
    p,
    dkLen: expected.length,
  });
  return constantTimeEqual(actual, expected);
}

export async function hashNewPassword(password: string): Promise<string> {
  const error = getPasswordPolicyError(password);
  if (error) throw new PasswordSecurityError('policy', error);
  const normalized = password.normalize('NFC');
  await assertPasswordNotCompromised(normalized);
  return hashPasswordDigest(normalized);
}

export const MAX_VERIFY_PASSWORD_LENGTH = 4096;

export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  try {
    // Verification must not impose today's creation policy on existing hashes,
    // but must cap oversized inputs before invoking PBKDF2, legacy Argon2id, or legacy bcrypt.
    if (password.length > MAX_VERIFY_PASSWORD_LENGTH) return false;
    if (passwordHash.startsWith(PBKDF2_PREFIX)) {
      return await verifyPbkdf2Sha256(password, passwordHash);
    }
    if (passwordHash.startsWith('$argon2id$')) {
      return await verifyLegacyArgon2id(password, passwordHash);
    }
    if (/^\$2[aby]\$/.test(passwordHash)) {
      // Legacy compatibility: bcrypt proves at most the first 72 bytes.
      // Never upgrade on login: the historical suffix cannot be authenticated.
      // An explicit password change/reset replaces this historical verifier.
      return await bcrypt.compare(password, passwordHash);
    }
    return false;
  } catch (error) {
    // Log structured error without password/hash/PII so Workers runtime caps
    // (e.g. WebCrypto PBKDF2 >100k iterations or Argon2id OOM/CPU errors) stay observable.
    logError(error, { action: 'auth.password.verify_failed' });
    return false;
  }
}
