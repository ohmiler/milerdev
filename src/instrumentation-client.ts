import * as Sentry from '@sentry/nextjs';
import {
  SENTRY_SAFE_DATA_COLLECTION,
  scrubSentryEvent,
} from '@/lib/observability/sentry-scrub';

const clientDsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();

if (clientDsn) {
  Sentry.init({
    dsn: clientDsn,
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || process.env.NODE_ENV,
    dataCollection: SENTRY_SAFE_DATA_COLLECTION,
    tracesSampleRate: 0.1,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    beforeSend: scrubSentryEvent,
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
