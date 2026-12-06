import type { ErrorEvent, EventHint, init } from '@sentry/nextjs';

type SafeDataCollection = NonNullable<Parameters<typeof init>[0]['dataCollection']>;

/**
 * Strict Sentry v11 dataCollection policy: disable automatic collection of user PII,
 * cookies, request/response bodies, URL query strings, database parameters, and local
 * stack frame variables, allowing only safe correlation/content headers.
 */
export const SENTRY_SAFE_DATA_COLLECTION: SafeDataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: {
    request: { allow: ['x-request-id', 'content-type', 'accept'] },
    response: false,
  },
  httpBodies: [],
  urlQueryParams: false,
  databaseQueryData: false,
  stackFrameVariables: false,
};

const SENSITIVE_HEADER_NAMES = new Set([
  'authorization',
  'x-authorization',
  'cookie',
  'set-cookie',
  'x-forwarded-for',
  'x-real-ip',
  'cf-connecting-ip',
  'x-api-key',
  'stripe-signature',
]);

const SENSITIVE_KEY_PATTERN = /(?:password|passwd|secret|token|cookie|authorization|slip|email|phone|credit|card|cvv|promptpay|iban|account|transref|session)/i;

const SECRET_VALUE_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/mysql:\/\/[^\s'"]+/gi, 'mysql://[REDACTED]'],
  [/\b(?:sk|pk|rk|whsec)_(?:live|test)_[a-zA-Z0-9]+\b/g, '[REDACTED_STRIPE_KEY]'],
  [/\bBearer\s+[a-zA-Z0-9._~+/=-]+\b/gi, 'Bearer [REDACTED]'],
  [/\beyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\b/g, '[REDACTED_JWT]'],
  [/\b[a-f0-9]{64}\b/gi, '[REDACTED_TOKEN]'],
  [/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[REDACTED_EMAIL]'],
];

export function redactSensitiveString(input: string): string {
  let result = input;
  for (const [pattern, replacement] of SECRET_VALUE_PATTERNS) {
    result = result.replace(pattern, replacement);
  }
  return result;
}

function scrubUnknown(value: unknown, depth = 0): unknown {
  if (depth > 5) return '[TRUNCATED]';
  if (typeof value === 'string') return redactSensitiveString(value);
  if (Array.isArray(value)) return value.map((item) => scrubUnknown(item, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = scrubUnknown(entry, depth + 1);
      }
    }
    return out;
  }
  return value;
}

/**
 * Extracts the exact https:// origin of a Sentry DSN for CSP `connect-src`.
 * Returns null if unset or invalid so CSP stays closed by default.
 */
export function parseSentryDsnOrigin(rawDsn: string | undefined): string | null {
  const trimmed = rawDsn?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || !parsed.hostname) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function isServerSentryEnabled(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  return Boolean(env.SENTRY_DSN?.trim());
}

/**
 * Strips credentials, cookies, client IPs, emails, payment payloads, and tokens from Sentry
 * error events before they leave the process.
 */
export function scrubSentryEvent(event: ErrorEvent, _hint?: EventHint): ErrorEvent {
  void _hint;

  if (event.user) {
    const safeUser: typeof event.user = {};
    if (event.user.id !== undefined) safeUser.id = event.user.id;
    event.user = safeUser;
  }

  if (event.request) {
    delete event.request.cookies;
    delete event.request.data;
    if (event.request.query_string) {
      event.request.query_string = '[REDACTED]';
    }
    if (typeof event.request.url === 'string') {
      try {
        const parsed = new URL(event.request.url);
        event.request.url = `${parsed.origin}${parsed.pathname}`;
      } catch {
        event.request.url = redactSensitiveString(event.request.url.split('?')[0] ?? '');
      }
    }
    if (event.request.headers && typeof event.request.headers === 'object') {
      const safeHeaders: Record<string, string> = {};
      for (const [headerName, headerValue] of Object.entries(event.request.headers)) {
        if (!SENSITIVE_HEADER_NAMES.has(headerName.toLowerCase()) && typeof headerValue === 'string') {
          safeHeaders[headerName] = redactSensitiveString(headerValue);
        }
      }
      event.request.headers = safeHeaders;
    }
  }

  if (typeof event.message === 'string') {
    event.message = redactSensitiveString(event.message);
  }

  if (event.exception?.values) {
    for (const ex of event.exception.values) {
      if (typeof ex.value === 'string') {
        ex.value = redactSensitiveString(ex.value);
      }
    }
  }

  if (event.breadcrumbs) {
    for (const crumb of event.breadcrumbs) {
      if (typeof crumb.message === 'string') {
        crumb.message = redactSensitiveString(crumb.message);
      }
      if (crumb.data) {
        crumb.data = scrubUnknown(crumb.data) as Record<string, unknown>;
      }
    }
  }

  if (event.extra) {
    event.extra = scrubUnknown(event.extra) as Record<string, unknown>;
  }

  if (event.contexts) {
    event.contexts = scrubUnknown(event.contexts) as typeof event.contexts;
  }

  return event;
}
