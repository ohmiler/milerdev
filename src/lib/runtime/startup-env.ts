import { logEvent } from '@/lib/error-handler';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

type EnvRecord = Readonly<Record<string, string | undefined>>;

function parseUrlSafely(rawValue: string | undefined): URL | null {
  const trimmed = rawValue?.trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed);
  } catch {
    return null;
  }
}

function isLoopbackUrl(rawValue: string | undefined): boolean {
  const parsed = parseUrlSafely(rawValue);
  if (!parsed) return false;
  return LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
}

function isValidHttpsUrl(rawValue: string | undefined): boolean {
  const parsed = parseUrlSafely(rawValue);
  return Boolean(parsed && parsed.protocol === 'https:' && parsed.hostname);
}

function isValidMysqlUrl(rawValue: string | undefined): boolean {
  const parsed = parseUrlSafely(rawValue);
  return Boolean(parsed && parsed.protocol === 'mysql:' && parsed.hostname);
}

/**
 * Determines whether startup should enforce production runtime configuration checks.
 * Skips non-production runs, Next.js build phase, and explicit/exclusively loopback local E2E servers.
 */
export function shouldEnforceProductionEnv(env: EnvRecord = process.env): boolean {
  if (env.NODE_ENV !== 'production') return false;
  if (env.NEXT_PHASE === 'phase-production-build') return false;
  if (env.E2E_LOCAL_MODE === '1') return false;

  const configuredAppUrls = [env.AUTH_URL, env.NEXTAUTH_URL, env.NEXT_PUBLIC_APP_URL]
    .filter((value): value is string => Boolean(value?.trim()));

  if (configuredAppUrls.length > 0 && configuredAppUrls.every((url) => isLoopbackUrl(url))) {
    return false;
  }

  return true;
}

const RECOMMENDED_PRODUCTION_VARS = [
  ['NEXT_PUBLIC_APP_URL', 'runtime.env.next_public_app_url_missing'],
  ['STRIPE_SECRET_KEY', 'runtime.env.stripe_secret_key_missing'],
  ['STRIPE_WEBHOOK_SECRET', 'runtime.env.stripe_webhook_secret_missing'],
  ['RESEND_API_KEY', 'runtime.env.resend_api_key_missing'],
  ['SLIPOK_API_KEY', 'runtime.env.slipok_api_key_missing'],
  ['SLIPOK_BRANCH_ID', 'runtime.env.slipok_branch_id_missing'],
  ['PROMPTPAY_ID', 'runtime.env.promptpay_id_missing'],
  ['BUNNY_LIBRARY_ID', 'runtime.env.bunny_library_id_missing'],
  ['BUNNY_STREAM_TOKEN_KEY', 'runtime.env.bunny_stream_token_key_missing'],
  ['TURNSTILE_SECRET', 'runtime.env.turnstile_secret_missing'],
  ['TURNSTILE_HOSTNAMES', 'runtime.env.turnstile_hostnames_missing'],
] as const;

/**
 * Validates critical production environment variables on startup.
 *
 * Hard-throws ONLY for guaranteed-fatal misconfigurations:
 * - Missing AUTH_SECRET
 * - Missing or invalid DATABASE_URL (must be a valid mysql:// URL)
 * - Explicitly configured AUTH_URL / NEXTAUTH_URL / NEXT_PUBLIC_APP_URL that is not a valid https:// URL
 *
 * Emits structured warnings (never logging values) for missing fallback-supported or provider-specific
 * variables so an unconfigured optional provider or fallback env cannot crash-loop the whole app on boot.
 */
export function assertProductionStartupEnv(env: EnvRecord = process.env): void {
  if (!shouldEnforceProductionEnv(env)) return;

  const fatalProblems: string[] = [];

  if (!env.AUTH_SECRET?.trim()) {
    fatalProblems.push('AUTH_SECRET (missing)');
  }

  if (!env.DATABASE_URL?.trim()) {
    fatalProblems.push('DATABASE_URL (missing)');
  } else if (!isValidMysqlUrl(env.DATABASE_URL)) {
    fatalProblems.push('DATABASE_URL (must be a valid mysql:// URL)');
  }

  const authUrl = env.AUTH_URL?.trim();
  const nextAuthUrl = env.NEXTAUTH_URL?.trim();
  if (authUrl && !isValidHttpsUrl(authUrl)) {
    fatalProblems.push('AUTH_URL (must be a valid https:// URL)');
  }
  if (nextAuthUrl && !isValidHttpsUrl(nextAuthUrl)) {
    fatalProblems.push('NEXTAUTH_URL (must be a valid https:// URL)');
  }

  const appUrl = env.NEXT_PUBLIC_APP_URL?.trim();
  if (appUrl && !isValidHttpsUrl(appUrl)) {
    fatalProblems.push('NEXT_PUBLIC_APP_URL (must be a valid https:// URL)');
  }

  if (fatalProblems.length > 0) {
    throw new Error(
      `Missing or invalid required production environment configuration: ${fatalProblems.join(', ')}`,
    );
  }

  if (!authUrl && !nextAuthUrl) {
    logEvent('runtime.env.auth_url_missing', 'warn');
  }

  for (const [key, eventName] of RECOMMENDED_PRODUCTION_VARS) {
    if (!env[key]?.trim()) {
      logEvent(eventName, 'warn');
    }
  }
}
