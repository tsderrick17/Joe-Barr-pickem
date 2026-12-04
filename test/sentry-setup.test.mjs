import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";

// The real Sentry setup files (browser, server, edge, the build config) run against a recording stand-in for the SDK, so
// these checks read what each file actually hands to Sentry rather than how its source is written.
const recorder = { inits: [], replays: [], added: [], buildOptions: [], loaded: [] };
globalThis.sentrySetupRecorder = recorder;
const sdk = `const r = globalThis.sentrySetupRecorder;
export const init = (options) => { r.inits.push(options); };
export const replayIntegration = (options) => { r.replays.push(options); return { name: "Replay", options }; };
export const addIntegration = (integration) => { r.added.push(integration); };
export const captureRouterTransitionStart = () => undefined;`;
const buildConfig = "export const withSentryConfig = (config, options) => { globalThis.sentrySetupRecorder.buildOptions.push(options); return config; };";
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@sentry/nextjs") return { url: `data:text/javascript,${encodeURIComponent(sdk)}`, shortCircuit: true };
    if (specifier === "@sentry/nextjs/config") return { url: `data:text/javascript,${encodeURIComponent(buildConfig)}`, shortCircuit: true };
    if (specifier === "@/lib/sentry-replay") recorder.loaded.push(specifier);
    return nextResolve(specifier, context);
  },
});

// A browser that has finished loading the page, with a DSN set, whose idle callbacks run only when the test says so.
const idle = [];
globalThis.window = { requestIdleCallback: (callback) => idle.push(callback), addEventListener: () => undefined, setTimeout };
globalThis.document = { readyState: "complete" };
process.env.NEXT_PUBLIC_SENTRY_DSN = "https://key@o0.ingest.invalid/1";
process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA = "browser-release";
process.env.VERCEL_GIT_COMMIT_SHA = "server-release";

const { PRIVATE_DATA_COLLECTION } = await import("../src/lib/sentry-data-collection.ts");
const { prepareSentryEvent, prepareBrowserSentryEvent } = await import("../src/lib/sentry-event-filter.ts");
await import("../instrumentation-client.ts");
const [browser] = recorder.inits;
const recordedBeforeIdle = { replays: recorder.replays.length, loaded: recorder.loaded.length };
await import("../sentry.server.config.ts");
const server = recorder.inits[1];
await import("../sentry.edge.config.ts");
const edge = recorder.inits[2];
await import("../next.config.ts");

test("the browser setup keeps 5% of traces, records only around an error, and names its release", () => {
  assert.equal(browser.tracesSampleRate, 0.05);
  assert.equal(browser.replaysSessionSampleRate, 0, "no recording of ordinary visits");
  assert.equal(browser.replaysOnErrorSampleRate, 1, "every error keeps its recording");
  assert.equal(browser.release, "browser-release");
  assert.equal(browser.beforeSend, prepareBrowserSentryEvent, "every browser event passes the privacy filter");
});

test("the server and edge setups keep 5% of traces, pass every event through the privacy filter, and name their release", () => {
  for (const [name, options] of [["server", server], ["edge", edge]]) {
    assert.equal(options.tracesSampleRate, 0.05, name);
    assert.equal(options.beforeSend, prepareSentryEvent, name);
    assert.equal(options.release, "server-release", name);
  }
});

test("every setup collects nothing about the player: the one shared setting, with every category off", () => {
  for (const [name, options] of [["browser", browser], ["server", server], ["edge", edge]]) {
    assert.equal(options.dataCollection, PRIVATE_DATA_COLLECTION, name);
    assert.equal("sendDefaultPii" in options, false, `${name} uses the removed sendDefaultPii`);
  }
  assert.deepEqual(PRIVATE_DATA_COLLECTION, {
    userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false,
    graphQL: { document: false, variables: false }, genAI: { inputs: false, outputs: false },
    databaseQueryData: false, queues: false, stackFrameVariables: false,
  });
});

test("the screen recorder is not part of the page's first download: it loads once the browser is idle, text masked, media blocked", async () => {
  assert.deepEqual(recordedBeforeIdle, { replays: 0, loaded: 0 }, "nothing of the recorder before the page is idle");
  assert.equal(idle.length, 1, "one idle callback starts it");
  idle.shift()();
  for (let wait = 0; wait < 50 && !recorder.added.length; wait += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(recorder.loaded, ["@/lib/sentry-replay"]);
  assert.deepEqual(recorder.replays, [{ maskAllText: true, blockAllMedia: true }]);
  assert.equal(recorder.added.length, 1);
});

test("the build drops the recorder parts the site never uses, through Sentry 11's config entry point", () => {
  assert.equal(recorder.buildOptions.length, 1, "next.config wraps the app with withSentryConfig from @sentry/nextjs/config");
  assert.deepEqual(recorder.buildOptions[0].bundleSizeOptimizations, { excludeDebugStatements: true, excludeReplayIframe: true, excludeReplayShadowDom: true });
});
