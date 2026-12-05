import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";

// The real Sentry setup files (browser, server, edge, the build config) run against a recording stand-in for the SDK, so
// these checks read what each file actually hands to Sentry rather than how its source is written.
const recorder = { inits: [], replays: [], added: [], buildOptions: [], loaded: [], captured: [] };
globalThis.sentrySetupRecorder = recorder;
const sdk = `const r = globalThis.sentrySetupRecorder;
export const init = (options) => { r.inits.push(options); };
export const replayIntegration = (options) => { r.replays.push(options); return { name: "Replay", options }; };
export const addIntegration = (integration) => { r.added.push(integration); };
export const captureException = (error) => { r.captured.push(error); };
export const captureRouterTransitionStart = (href) => { r.transitions = [...(r.transitions ?? []), href]; };`;
const buildConfig = "export const withSentryConfig = (config, options) => { globalThis.sentrySetupRecorder.buildOptions.push(options); return config; };";
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@sentry/nextjs") return { url: `data:text/javascript,${encodeURIComponent(sdk)}`, shortCircuit: true };
    if (specifier === "@sentry/nextjs/config") return { url: `data:text/javascript,${encodeURIComponent(buildConfig)}`, shortCircuit: true };
    if (specifier === "@/lib/sentry-replay" || specifier === "@/lib/sentry-browser") recorder.loaded.push(specifier);
    return nextResolve(specifier, context);
  },
});

// A browser that has finished loading the page, with a DSN set, whose idle callbacks run only when the test says so.
const idle = [];
const listeners = new Map();
globalThis.window = {
  requestIdleCallback: (callback) => idle.push(callback), setTimeout,
  addEventListener: (type, listener) => listeners.set(type, [...(listeners.get(type) ?? []), listener]),
  removeEventListener: (type, listener) => listeners.set(type, (listeners.get(type) ?? []).filter((each) => each !== listener)),
};
const fire = (type, event) => (listeners.get(type) ?? []).forEach((listener) => listener(event));
const settle = async (until) => { for (let wait = 0; wait < 100 && !until(); wait += 1) await new Promise((resolve) => setTimeout(resolve, 10)); };
globalThis.document = { readyState: "complete" };
process.env.NEXT_PUBLIC_SENTRY_DSN = "https://key@o0.ingest.invalid/1";
process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA = "browser-release";
process.env.VERCEL_GIT_COMMIT_SHA = "server-release";

const { PRIVATE_DATA_COLLECTION } = await import("../src/lib/sentry-data-collection.ts");
const { prepareSentryEvent, prepareBrowserSentryEvent } = await import("../src/lib/sentry-event-filter.ts");
const client = await import("../instrumentation-client.ts");
const { reportBrowserError } = await import("../src/lib/early-errors.ts");
// The page loads and something goes wrong before Sentry has started: a thrown error, a failed promise, the error page.
const beforeStart = { inits: recorder.inits.length, loaded: [...recorder.loaded], idle: idle.length };
const thrown = new Error("while the page loaded");
fire("error", { error: thrown, message: "while the page loaded" });
fire("unhandledrejection", { reason: "a promise failed early" });
reportBrowserError("the error page");
client.onRouterTransitionStart("/standings", "push");
// The browser goes idle: Sentry loads and starts.
idle.shift()();
await settle(() => recorder.inits.length === 1);
const [browser] = recorder.inits;
const recordedBeforeIdle = { replays: recorder.replays.length, loaded: recorder.loaded.filter((name) => name === "@/lib/sentry-replay").length };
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

test("Sentry is not part of the page's first download: it loads once the page has appeared and the browser is idle", () => {
  assert.deepEqual(beforeStart, { inits: 0, loaded: [], idle: 1 }, "nothing of Sentry before the page is idle; one idle callback starts it");
  assert.equal(recorder.loaded[0], "@/lib/sentry-browser");
});

test("errors from before Sentry started are kept and sent the moment it starts; after that Sentry hears them itself", () => {
  assert.deepEqual(recorder.captured.slice(0, 3), [thrown, "a promise failed early", "the error page"]);
  assert.deepEqual(listeners.get("error"), [], "the stand-in listener is removed once Sentry listens");
  assert.deepEqual(listeners.get("unhandledrejection"), []);
  reportBrowserError("later");
  assert.equal(recorder.captured.at(-1), "later", "the error page reports straight to Sentry once it has started");
});

test("page changes before Sentry starts are skipped quietly; after it starts they reach Sentry", () => {
  assert.equal(recorder.transitions, undefined);
  client.onRouterTransitionStart("/board", "push");
  assert.deepEqual(recorder.transitions, ["/board"]);
});

test("the screen recorder loads last, on the next idle moment after Sentry, text masked, media blocked", async () => {
  assert.deepEqual(recordedBeforeIdle, { replays: 0, loaded: 0 }, "nothing of the recorder until Sentry has started");
  assert.equal(idle.length, 1, "one more idle callback starts it");
  idle.shift()();
  await settle(() => recorder.added.length > 0);
  assert.deepEqual(recorder.loaded, ["@/lib/sentry-browser", "@/lib/sentry-replay"]);
  assert.deepEqual(recorder.replays, [{ maskAllText: true, blockAllMedia: true }]);
  assert.equal(recorder.added.length, 1);
});

test("a page that keeps throwing before Sentry starts keeps only the first 20", async () => {
  const { startSendingErrors } = await import("../src/lib/early-errors.ts");
  delete globalThis.window.__pickemEarlyErrors;   // a fresh page
  for (let n = 1; n <= 25; n += 1) reportBrowserError(`error ${n}`);
  const sent = [];
  startSendingErrors((error) => sent.push(error));
  assert.equal(sent.length, 20);
  assert.equal(sent.at(-1), "error 20");
});

test("the build drops the recorder parts the site never uses, through Sentry 11's config entry point", () => {
  assert.equal(recorder.buildOptions.length, 1, "next.config wraps the app with withSentryConfig from @sentry/nextjs/config");
  assert.deepEqual(recorder.buildOptions[0].bundleSizeOptimizations, { excludeDebugStatements: true, excludeReplayIframe: true, excludeReplayShadowDom: true });
});
