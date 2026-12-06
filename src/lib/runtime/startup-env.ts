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

/**
 * Determines whether startup should enforce production runtime secrets.
 * Skips non-production runs, Next.js build phase, and loopback E2E/local servers.
 */
export function shouldEnforceProductionEnv(env: EnvRecord = process.env): boolean {
  if (env.NODE_ENV !== 'production') return false;
  if (env.NEXT_PHASE === 'phase-production-build') return false;

  const configuredAppUrls = [env.AUTH_URL, env.NEXTAUTH_URL, env.NEXT_PUBLIC_APP_URL]
    .filter((value): value is string => Boolean(value?.trim()));

  if (configuredAppUrls.some((url) => isLoopbackUrl(url))) {
    return false;
  }

  return true;
}

/**
 * Fails fast on missing or invalid critical production environment variables.
 * Never includes environment variable values in any thrown error message.
 */
export function assertProductionStartupEnv(env: EnvRecord = process.env): void {
  if (!shouldEnforceProductionEnv(env)) return;

  const problems: string[] = [];

  if (!env.AUTH_SECRET?.trim()) {
    problems.push('AUTH_SECRET (missing)');
  }

  const authUrl = env.AUTH_URL?.trim();
  const nextAuthUrl = env.NEXTAUTH_URL?.trim();
  if (!authUrl && !nextAuthUrl) {
    problems.push('NEXTAUTH_URL or AUTH_URL (missing)');
  } else {
    if (authUrl && !isValidHttpsUrl(authUrl)) {
      problems.push('AUTH_URL (must be a valid https:// URL)');
    }
    if (nextAuthUrl && !isValidHttpsUrl(nextAuthUrl)) {
      problems.push('NEXTAUTH_URL (must be a valid https:// URL)');
    }
  }

  if (!env.NEXT_PUBLIC_APP_URL?.trim()) {
    problems.push('NEXT_PUBLIC_APP_URL (missing)');
  } else if (!isValidHttpsUrl(env.NEXT_PUBLIC_APP_URL)) {
    problems.push('NEXT_PUBLIC_APP_URL (must be a valid https:// URL)');
  }

  const requiredSecrets = [
    'STRIPE_WEBHOOK_SECRET',
    'SLIPOK_API_KEY',
    'SLIPOK_BRANCH_ID',
    'BUNNY_STREAM_TOKEN_KEY',
  ] as const;

  for (const key of requiredSecrets) {
    if (!env[key]?.trim()) {
      problems.push(`${key} (missing)`);
    }
  }

  if (problems.length > 0) {
    throw new Error(
      `Missing or invalid required production environment configuration: ${problems.join(', ')}`,
    );
  }
}
