import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";
import { deploymentIdFor } from "./src/lib/deployment-id.js";

function configuredSupabaseSources() {
  try {
    const configuredUrl = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
    const websocketProtocol = configuredUrl.protocol === "https:" ? "wss:" : "ws:";

    return {
      http: configuredUrl.origin,
      websocket: `${websocketProtocol}//${configuredUrl.host}`,
    };
  } catch {
    // Builds without runtime configuration cannot serve the app, but retaining
    // Supabase's hosted wildcard keeps their generated policy syntactically valid.
    return {
      http: "https://*.supabase.co",
      websocket: "wss://*.supabase.co",
    };
  }
}

const supabaseSources = configuredSupabaseSources();
// This build's id (none outside Vercel): Next's deployment id, and the build an app left open compares with the live one (src/lib/app-release.js).
const release = deploymentIdFor(process.env.VERCEL_GIT_COMMIT_SHA, process.env.VERCEL_DEPLOYMENT_ID);

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabaseSources.http}`,
  "font-src 'self' data:",
  `connect-src 'self' ${supabaseSources.http} ${supabaseSources.websocket} https://*.ingest.sentry.io https://*.ingest.us.sentry.io https://vitals.vercel-insights.com`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

const nextConfig: NextConfig = {
  reactCompiler: true,
  // A phone that kept the app open across a deploy still runs the old build. With an id per deploy, Next notices on the next tap and loads the
  // page fresh; without one the links on that old page quietly stop working. Builds outside Vercel (tests, local) have no commit and no id.
  // Each deployment's id is its own, so redeploying the same commit (after adding a secret) is not refused as a repeat.
  ...(release ? { deploymentId: release, env: { NEXT_PUBLIC_APP_RELEASE: release } } : {}),
  // Browser rehearsals run beside a normal local server. Give that temporary
  // server its own build directory so Next never contends for .next/dev.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  // The screenshot suite serves images as they are: the on-demand resizer builds each
  // logo the first time it is asked for and can stall pages under load. Never set in production.
  ...(process.env.NEXT_IMAGE_UNOPTIMIZED === "1" ? { images: { unoptimized: true } } : {}),
  // Past weeks (/archive) and the rehearsal (/preview) were removed on 2026-12-03; an old bookmark lands on Standings. The rule book's
  // own page went on 2026-12-16: the Rulebook lives in the clubhouse, so its old address opens it there.
  async redirects() {
    return [
      { source: "/archive", destination: "/", permanent: false },
      { source: "/preview", destination: "/", permanent: false },
      { source: "/clubhouse/rules", destination: "/clubhouse#rules", permanent: false },
    ];
  },
  async headers() {
    // The pictures that rarely change (trophy turntable frames, the loading football, team logos) are kept by the phone for a day and then
    // refreshed in the background, instead of being re-checked one by one on every page view. A re-rendered trophy shows within a day.
    const keptForADay = [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=2592000" }];
    return [
      // Every API answer names the live build, so an app left open across a deploy loads the new one when it comes back (owner, 2026-12-13).
      ...(release ? [{ source: "/api/:path*", headers: [{ key: "X-App-Release", value: release }] }] : []),
      { source: "/trophies/:path*", headers: keptForADay },
      { source: "/team-logos/:path*", headers: keptForADay },
      { source: "/football-spin.webp", headers: keptForADay },
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), geolocation=(), microphone=()",
          },
        ],
      },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: true,
  widenClientFileUpload: true,
  // Leave out recorder parts this site never uses: debug logging and the recording of iframes and shadow DOM.
  bundleSizeOptimizations: {
    excludeDebugStatements: true,
    excludeReplayIframe: true,
    excludeReplayShadowDom: true,
  },
  sourcemaps: {
    deleteSourcemapsAfterUpload: true,
  },
});
