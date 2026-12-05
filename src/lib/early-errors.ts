/**
 * Errors that happen before the error recorder (Sentry) has loaded. Sentry now loads after the page has appeared, so
 * anything that goes wrong while the page loads waits here and is sent the moment Sentry starts. Kept on `window`, so
 * every bundle on the page shares one list, and tiny, so it can sit in the page's first download.
 */
type Capture = (error: unknown) => void;
type EarlyErrors = { queue: unknown[]; capture: Capture | null };

/** At most this many are kept: a page that throws in a loop must not grow the list forever. */
export const EARLY_ERROR_LIMIT = 20;

function store(): EarlyErrors | null {
  if (typeof window === "undefined") return null;
  const holder = window as typeof window & { __pickemEarlyErrors?: EarlyErrors };
  return (holder.__pickemEarlyErrors ??= { queue: [], capture: null });
}

/** Sends an error to Sentry, or keeps it until Sentry has started. */
export function reportBrowserError(error: unknown) {
  const errors = store();
  if (!errors) return;
  if (errors.capture) errors.capture(error);
  else if (errors.queue.length < EARLY_ERROR_LIMIT) errors.queue.push(error);
}

/** Called once Sentry has started: sends what was kept, and from now on sends straight away. */
export function startSendingErrors(capture: Capture) {
  const errors = store();
  if (!errors) return;
  errors.capture = capture;
  for (const error of errors.queue.splice(0)) capture(error);
}
