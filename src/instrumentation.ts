import type { Instrumentation } from 'next';
import { isServerSentryEnabled } from '@/lib/observability/sentry-scrub';

export async function register() {
    if (process.env.NEXT_RUNTIME !== 'nodejs') {
        return;
    }

    if (isServerSentryEnabled()) {
        await import('../sentry.server.config');
    }

    const { registerGracefulShutdown } = await import('@/lib/runtime/graceful-shutdown');
    registerGracefulShutdown();

    if (process.env.NODE_ENV !== 'production') {
        return;
    }

    const { assertProductionStartupEnv } = await import('@/lib/runtime/startup-env');
    assertProductionStartupEnv();

    const { startMemoryDiagnostics } = await import('@/lib/memory-diagnostics');
    startMemoryDiagnostics();
}

export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
    const rawHeader = request.headers['x-request-id'];
    const requestId = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;

    const { logError } = await import('@/lib/error-handler');
    logError(err, {
        action: 'next.request.failed',
        ...(requestId ? { requestId } : {}),
    });

    if (isServerSentryEnabled()) {
        const Sentry = await import('@sentry/nextjs');
        await Sentry.captureRequestError(err, request, context);
    }
};
