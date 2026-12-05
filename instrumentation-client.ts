import { reportBrowserError } from "@/lib/early-errors";

// The error recorder (Sentry, about 100 KB) loads after the page has appeared and the browser is idle, so it never slows
// a page down (owner, 2026-12-05). Until then any error is kept (early-errors.ts) and sent the moment it starts. The
// screen recording loads after that, the same way; it keeps a short buffer and uploads it only when an error happens.
// With no DSN (screenshot tests, local work) nothing can be sent, so nothing is loaded either.
type RouterTransition = (href: string, navigationType: string) => void;
let routerTransition: RouterTransition | null = null;

if (typeof window !== "undefined" && process.env.NEXT_PUBLIC_SENTRY_DSN) {
  const keep = (event: ErrorEvent) => reportBrowserError(event.error ?? event.message);
  const keepRejection = (event: PromiseRejectionEvent) => reportBrowserError(event.reason);
  window.addEventListener("error", keep);
  window.addEventListener("unhandledrejection", keepRejection);
  const whenIdle = (callback: () => void) => (window.requestIdleCallback ? window.requestIdleCallback(callback, { timeout: 3000 }) : window.setTimeout(callback, 2000));
  const start = () => whenIdle(() => void import("@/lib/sentry-browser").then((sentry) => {
    routerTransition = sentry.startBrowserSentry();
    // Sentry listens for errors itself from here on.
    window.removeEventListener("error", keep);
    window.removeEventListener("unhandledrejection", keepRejection);
    whenIdle(() => void import("@/lib/sentry-replay").then((replay) => replay.startErrorReplay()));
  }));
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
}

export const onRouterTransitionStart: RouterTransition = (href, navigationType) => routerTransition?.(href, navigationType);
