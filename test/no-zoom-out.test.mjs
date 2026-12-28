import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the page cannot zoom out past the phone's width, and can still be pinched larger", () => {
  const layout = read("src/app/layout.tsx");
  assert.match(layout, /export const viewport: Viewport = \{[^}]*minimumScale: 1/);
  assert.doesNotMatch(layout, /maximumScale|userScalable/);
});
