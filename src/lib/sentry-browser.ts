import * as Sentry from "@sentry/nextjs";
import { prepareBrowserSentryEvent } from "@/lib/sentry-event-filter";
import { PRIVATE_DATA_COLLECTION } from "@/lib/sentry-data-collection";
import { startSendingErrors } from "@/lib/early-errors";

/**
 * Starts the browser's error recorder. Loaded only after the page has appeared and the browser is idle
 * (instrumentation-client.ts), so its ~100 KB never slows a page down; errors from before then were kept and are sent now.
 */
export function startBrowserSentry() {
  Sentry.init({
    dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
    // This pool needs actionable error reports, not player behavior analytics.
    release: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA,
    tracesSampleRate: 0.05,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 1,
    dataCollection: PRIVATE_DATA_COLLECTION,
    beforeSend: prepareBrowserSentryEvent,
  });
  startSendingErrors((error) => { Sentry.captureException(error); });
  return Sentry.captureRouterTransitionStart;
}
