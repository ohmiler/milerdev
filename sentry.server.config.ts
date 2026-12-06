import * as Sentry from '@sentry/nextjs';
import {
  isServerSentryEnabled,
  SENTRY_SAFE_DATA_COLLECTION,
  scrubSentryEvent,
} from '@/lib/observability/sentry-scrub';

if (isServerSentryEnabled()) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN?.trim(),
    environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV,
    dataCollection: SENTRY_SAFE_DATA_COLLECTION,
    tracesSampleRate: 0.1,
    beforeSend: scrubSentryEvent,
  });
}
