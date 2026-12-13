import 'server-only';

import { NextResponse } from 'next/server';
import { logError } from '@/lib/error-handler';
import { shouldEnforceProductionEnv } from '@/lib/runtime/startup-env';

export const DEFAULT_TURNSTILE_SITE_KEY = '0x4AAAAAAGnmlADxAAImkm3Q';
const TURNSTILE_SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TURNSTILE_MAX_TOKEN_LENGTH = 2048;
const TURNSTILE_TIMEOUT_MS = 10_000;

export type TurnstileAction = 'register' | 'contact' | 'forgot-password';

type TurnstileSiteverifyResponse = {
  success?: boolean;
  action?: string;
  hostname?: string;
  'error-codes'?: string[];
};

export type TurnstileVerifyResult =
  | { ok: true; skipped?: boolean }
  | { ok: false; reason: string };

function getTurnstileSecret(): string | null {
  const secret = process.env.TURNSTILE_SECRET?.trim();
  return secret ? secret : null;
}

function getAllowedHostnames(): Set<string> {
  return new Set(
    (process.env.TURNSTILE_HOSTNAMES ?? '')
      .split(',')
      .map((hostname) => hostname.trim().toLowerCase())
      .filter(Boolean),
  );
}

/**
 * Turnstile enforcement is active whenever `TURNSTILE_SECRET` is configured.
 * Local dev, unit tests, and CI E2E leave `TURNSTILE_SECRET` unset so they
 * remain deterministic without solving live CAPTCHA challenges.
 */
export function isTurnstileEnabled(): boolean {
  return getTurnstileSecret() !== null;
}

/**
 * Returns the public site key when server-side Turnstile enforcement is active,
 * or `null` when Turnstile is disabled in this environment.
 */
export function getPublicTurnstileSiteKey(): string | null {
  if (!isTurnstileEnabled()) return null;
  return process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || DEFAULT_TURNSTILE_SITE_KEY;
}

export function turnstileRejectedResponse(): NextResponse {
  return NextResponse.json(
    {
      error: 'การยืนยันความปลอดภัยไม่ผ่าน กรุณาลองใหม่อีกครั้ง',
      code: 'TURNSTILE_FAILED',
    },
    { status: 403 },
  );
}

export async function verifyTurnstileToken(params: {
  token: unknown;
  expectedAction: TurnstileAction;
  clientIp?: string | null;
}): Promise<TurnstileVerifyResult> {
  const secret = getTurnstileSecret();
  if (!secret) {
    if (shouldEnforceProductionEnv(process.env)) {
      logError(new Error('TURNSTILE_SECRET is not configured in production'), {
        action: 'security.turnstile.secret_missing',
      });
      return { ok: false, reason: 'missing_secret' };
    }
    return { ok: true, skipped: true };
  }

  const allowedHostnames = getAllowedHostnames();
  if (allowedHostnames.size === 0) {
    return { ok: false, reason: 'missing_allowed_hostnames' };
  }

  if (
    typeof params.token !== 'string' ||
    params.token.length === 0 ||
    params.token.length > TURNSTILE_MAX_TOKEN_LENGTH
  ) {
    return { ok: false, reason: 'invalid_token_format' };
  }

  const body = new URLSearchParams({
    secret,
    response: params.token,
  });
  const remoteIp = params.clientIp?.trim();
  if (remoteIp && remoteIp !== 'unknown') {
    body.set('remoteip', remoteIp);
  }

  let result: TurnstileSiteverifyResponse;
  try {
    const response = await fetch(TURNSTILE_SITEVERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: AbortSignal.timeout(TURNSTILE_TIMEOUT_MS),
      body,
    });
    if (!response.ok) {
      throw new Error(`Turnstile siteverify HTTP ${response.status}`);
    }
    result = (await response.json()) as TurnstileSiteverifyResponse;
  } catch (error) {
    logError(error, { action: 'security.turnstile.siteverify_failed' });
    return { ok: false, reason: 'siteverify_error' };
  }

  const responseHostname = typeof result.hostname === 'string' ? result.hostname.trim().toLowerCase() : '';
  if (
    result.success !== true ||
    result.action !== params.expectedAction ||
    !allowedHostnames.has(responseHostname)
  ) {
    return { ok: false, reason: 'verification_rejected' };
  }

  return { ok: true };
}
