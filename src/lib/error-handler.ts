/**
 * Centralized error handling utilities
 * Ready for Sentry integration when needed
 */

type ErrorContext = {
    action?: string;
};

type LogLevel = 'info' | 'warn' | 'error';

function normalizeLogLabel(value: string | undefined, fallback: string): string {
    return value && /^[a-zA-Z0-9._:-]{1,100}$/.test(value)
        ? value
        : fallback;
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

// Log error (can be extended to send to Sentry)
export function logError(rawError: unknown, context?: ErrorContext): void {
    const error = rawError instanceof Error ? rawError : new Error(String(rawError));
    const productionErrorInfo = {
        timestamp: new Date().toISOString(),
        level: 'error',
        event: normalizeLogLabel(context?.action, 'application.error'),
        errorType: normalizeLogLabel(error.name, 'Error'),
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

    // TODO: Add Sentry integration
    // if (process.env.SENTRY_DSN) {
    //     Sentry.captureException(error, {
    //         extra: context,
    //     });
    // }
}
