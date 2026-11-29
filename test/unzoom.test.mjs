import assert from "node:assert/strict";
import test from "node:test";
import { unzoom } from "../src/lib/unzoom.js";

function page(scale) {
  let content = "width=device-width, initial-scale=1, viewport-fit=cover";
  const seen = [];
  const meta = { getAttribute: () => content, setAttribute: (_name, value) => { content = value; seen.push(value); } };
  const timers = [];
  const win = { visualViewport: { scale }, setTimeout: (run) => timers.push(run) };
  return { win, doc: { querySelector: () => meta }, seen, timers, content: () => content };
}

test("a pinch-zoomed page is zoomed back out before a pop-up opens, and may be zoomed again after", () => {
  const at = page(2.4);
  assert.equal(unzoom(at.win, at.doc), true);
  assert.equal(at.seen[0], "width=device-width, viewport-fit=cover, initial-scale=1, maximum-scale=1");
  at.timers.forEach((run) => run());
  assert.equal(at.content(), "width=device-width, initial-scale=1, viewport-fit=cover");
});

test("a page that is not zoomed is left alone", () => {
  const at = page(1);
  assert.equal(unzoom(at.win, at.doc), false);
  assert.deepEqual(at.seen, []);
});
