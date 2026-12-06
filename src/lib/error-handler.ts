/**
 * Centralized server logging and Sentry forwarding utilities.
 * Production stdout remains strictly redacted (zero messages, stacks, or PII).
 */
import * as Sentry from '@sentry/nextjs';
import { isServerSentryEnabled } from '@/lib/observability/sentry-scrub';

type ErrorContext = {
    action?: string;
    requestId?: string;
};

type LogLevel = 'info' | 'warn' | 'error';

const SAFE_ERROR_CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,40}$/;
const SAFE_REQUEST_ID_PATTERN = /^[a-zA-Z0-9._-]{8,64}$/;

function normalizeLogLabel(value: string | undefined, fallback: string): string {
    return value && /^[a-zA-Z0-9._:-]{1,100}$/.test(value)
        ? value
        : fallback;
}

function extractSafeErrorCode(rawError: unknown): string | undefined {
    const seen = new Set<object>();
    let current: unknown = rawError;

    while (current && typeof current === 'object' && !seen.has(current)) {
        seen.add(current);
        const candidate = current as { code?: unknown; cause?: unknown };
        if (typeof candidate.code === 'string' && SAFE_ERROR_CODE_PATTERN.test(candidate.code)) {
            return candidate.code;
        }
        current = candidate.cause;
    }

    return undefined;
}

function normalizeRequestId(value: string | undefined): string | undefined {
    const trimmed = value?.trim();
    return trimmed && SAFE_REQUEST_ID_PATTERN.test(trimmed) ? trimmed : undefined;
}

export function logEvent(event: string, level: LogLevel = 'info'): void {
    const payload = JSON.stringify({
        timestamp: new Date().toISOString(),
        level,
        event: normalizeLogLabel(event, 'application.event'),
    });

    if (level === 'error') {
        console.error(payload);
    } else if (level === 'warn') {
        console.warn(payload);
    } else {
        console.log(payload);
    }
}

export function logError(rawError: unknown, context?: ErrorContext): void {
    const error = rawError instanceof Error ? rawError : new Error(String(rawError));
    const action = normalizeLogLabel(context?.action, 'application.error');
    const errorCode = extractSafeErrorCode(rawError);
    const requestId = normalizeRequestId(context?.requestId);

    const productionErrorInfo = {
        timestamp: new Date().toISOString(),
        level: 'error' as const,
        event: action,
        errorType: normalizeLogLabel(error.name, 'Error'),
        ...(errorCode ? { errorCode } : {}),
        ...(requestId ? { requestId } : {}),
    };

    if (process.env.NODE_ENV === 'development') {
        console.error('[Error]', JSON.stringify({
            ...productionErrorInfo,
            message: error.message,
            stack: error.stack,
        }, null, 2));
    } else {
        console.error(JSON.stringify(productionErrorInfo));
    }

    if (isServerSentryEnabled()) {
        Sentry.captureException(error, {
            tags: {
                action,
                ...(errorCode ? { errorCode } : {}),
                ...(requestId ? { requestId } : {}),
            },
        });
    }
}
