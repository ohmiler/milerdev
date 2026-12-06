const EXPLICIT_SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;
const VALID_FQDN_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export type BunnyHostEnv = {
  BUNNY_CDN_URL?: string;
  BUNNY_CDN_HOSTNAME?: string;
};

/**
 * Extracts and validates a Bunny CDN hostname from either an `https://` URL or a bare hostname
 * (matching `src/lib/bunny/storage.ts` and `src/lib/bunny/stream.ts`). Rejects explicit `http://`,
 * other schemes, embedded credentials, custom ports, wildcards, and malformed hostnames.
 */
export function parseBunnyHostname(rawValue: string | undefined): string | null {
  const trimmed = rawValue?.trim();
  if (!trimmed || /\s/.test(trimmed) || trimmed.includes('\\') || trimmed.includes('*')) {
    return null;
  }

  let candidate: string;
  if (EXPLICIT_SCHEME_RE.test(trimmed)) {
    if (!/^https:\/\//i.test(trimmed)) return null;
    candidate = trimmed;
  } else {
    if (
      trimmed.startsWith('/') ||
      trimmed.includes('@') ||
      trimmed.includes(':') ||
      trimmed.includes('?') ||
      trimmed.includes('#')
    ) {
      return null;
    }
    candidate = `https://${trimmed}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) {
      return null;
    }
    const hostname = parsed.hostname.toLowerCase();
    return VALID_FQDN_RE.test(hostname) ? hostname : null;
  } catch {
    return null;
  }
}

/**
 * Returns the deduplicated Bunny CDN host patterns allowed for Next.js Image Optimization and
 * share-image fetching.
 *
 * - Normalizes both `BUNNY_CDN_URL` and `BUNNY_CDN_HOSTNAME` (supporting bare hostnames and `https://`).
 * - Falls back to `**.b-cdn.net` when neither is configured/valid.
 * - Also retains `**.b-cdn.net` when a configured Bunny host is a custom non-`b-cdn.net` domain so
 *   legacy `*.b-cdn.net` covers and `src/lib/courses/cover-image.ts` never disagree with `next.config.ts`.
 */
export function resolveBunnyImageHostPatterns(
  env: BunnyHostEnv = {
    BUNNY_CDN_URL: process.env.BUNNY_CDN_URL,
    BUNNY_CDN_HOSTNAME: process.env.BUNNY_CDN_HOSTNAME,
  },
): string[] {
  const configured = [
    parseBunnyHostname(env.BUNNY_CDN_URL),
    parseBunnyHostname(env.BUNNY_CDN_HOSTNAME),
  ].filter((host): host is string => host !== null);

  const uniqueConfigured = [...new Set(configured)];
  if (uniqueConfigured.length === 0) {
    return ['**.b-cdn.net'];
  }

  const hasCustomNonBcdnHost = uniqueConfigured.some((host) => !host.endsWith('.b-cdn.net'));
  return hasCustomNonBcdnHost
    ? [...uniqueConfigured, '**.b-cdn.net']
    : uniqueConfigured;
}

/** Checks whether a cover/media hostname is allowed under the resolved Bunny host patterns. */
export function isAllowedBunnyHost(
  hostname: string,
  env: BunnyHostEnv = {
    BUNNY_CDN_URL: process.env.BUNNY_CDN_URL,
    BUNNY_CDN_HOSTNAME: process.env.BUNNY_CDN_HOSTNAME,
  },
): boolean {
  const normalized = hostname.toLowerCase();
  const patterns = resolveBunnyImageHostPatterns(env);

  return patterns.some((pattern) =>
    pattern === '**.b-cdn.net'
      ? normalized.endsWith('.b-cdn.net')
      : normalized === pattern,
  );
}
