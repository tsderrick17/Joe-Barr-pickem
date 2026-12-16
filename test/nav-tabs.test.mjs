import "./helpers/typescript-renderer.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";

const { navTabsScript } = await import("../src/lib/nav-tabs.ts");

/** Runs the inline head script against a pretend page and returns the flags it set on <html>. */
function run(stored, now) {
  const dataset = {};
  vm.runInNewContext(navTabsScript(), {
    document: { documentElement: { dataset } },
    localStorage: { getItem: () => stored },
    Date: { now: () => now, UTC: Date.UTC },
    JSON,
  });
  return dataset;
}

test("the Commissioner's tab is decided before the first paint; NCAA Bowls is always there and needs no flag", () => {
  const before = Date.parse("2026-10-13T12:00:00Z");
  assert.deepEqual(run(null, before), {}, "first visit: no Commissioner tab");
  assert.deepEqual(run(JSON.stringify({ commissioner: true }), before), { navCommissioner: "1" }, "a commissioner's tab is remembered");
  assert.deepEqual(run(JSON.stringify({ bowls: true, commissioner: false }), before), {}, "an old remembered bowls flag means nothing now");
  assert.deepEqual(run("not json", before), {}, "a damaged memory is ignored, never an error");
});

test("a device with the clubhouse switch up is marked before the first paint, so the sign-in page is the front door from the start", () => {
  const before = Date.parse("2026-10-13T12:00:00Z");
  const runWith = (stored) => {
    const dataset = {};
    vm.runInNewContext(navTabsScript(), { document: { documentElement: { dataset } }, localStorage: { getItem: (key) => stored[key] ?? null }, Date: { now: () => before, UTC: Date.UTC }, JSON });
    return dataset;
  };
  assert.deepEqual(runWith({ "pickem-clubhouse-mode": "on" }), { clubhouseMode: "1" });
  assert.deepEqual(runWith({ "pickem-clubhouse-mode": "off" }), {});
  assert.deepEqual(runWith({}), {});
});

// Owner, 2026-12-09: opening the app with the clubhouse switch up sometimes showed the classic page headings first.
test("with the clubhouse switch up, the Standings address and the Bowl Pool page go to the clubhouse before the first paint", () => {
  const at = (pathname, { search = "", hash = "", mode = "on" } = {}) => {
    const went = [];
    vm.runInNewContext(navTabsScript(), {
      document: { documentElement: { dataset: {} } }, localStorage: { getItem: (key) => (key === "pickem-clubhouse-mode" ? mode : null) },
      Date: { now: () => Date.parse("2026-10-13T12:00:00Z"), UTC: Date.UTC }, JSON, location: { pathname, search, hash, replace: (to) => went.push(to) },
    });
    return went;
  };
  assert.deepEqual(at("/"), ["/clubhouse"]);
  assert.deepEqual(at("/", { hash: "#chat" }), ["/clubhouse#chat"]);
  assert.deepEqual(at("/bowl-pool"), ["/clubhouse#bowl"]);
  assert.deepEqual(at("/bowl-pool", { search: "?season=2025" }), [], "a past season stays on the classic page");
  assert.deepEqual(at("/board"), [], "other pages are left alone");
  assert.deepEqual(at("/", { mode: "off" }), [], "switch down: the classic site");
});
