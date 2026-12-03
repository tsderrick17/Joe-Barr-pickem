import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("..", import.meta.url);
const read = (path) => fs.readFileSync(new URL(path, root), "utf8");

test("Sentry keeps production errors actionable and privacy-safe", () => {
  const browser = read("instrumentation-client.ts");
  const server = read("sentry.server.config.ts");
  const edge = read("sentry.edge.config.ts");
  const filter = read("src/lib/sentry-event-filter.ts");

  assert.match(browser, /tracesSampleRate:\s*0\.05/);
  assert.match(browser, /replaysSessionSampleRate:\s*0/);
  assert.match(browser, /replaysOnErrorSampleRate:\s*1/);
  const replay = read("src/lib/sentry-replay.ts");
  assert.match(replay, /maskAllText:\s*true/);
  assert.match(replay, /blockAllMedia:\s*true/);
  assert.doesNotMatch(browser, /replayIntegration/, "the recording loads after the page appears, not in the first download");
  assert.match(browser, /import\("@\/lib\/sentry-replay"\)/);
  assert.match(server, /prepareSentryEvent/);
  assert.match(edge, /prepareSentryEvent/);
  assert.match(filter, /app\.route/);
  assert.match(filter, /delete event\.user/);
});
