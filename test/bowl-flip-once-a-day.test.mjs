import assert from "node:assert/strict";
import test from "node:test";
import { rememberSpin, spunToday } from "../src/lib/split-flap.js";

test("a Bowl flip board spins once a day on each phone, each board on its own", () => {
  const saved = new Map();
  globalThis.window = { localStorage: { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) } };
  try {
    const morning = new Date(2026, 11, 29, 8), night = new Date(2026, 11, 29, 22), tomorrow = new Date(2026, 11, 30, 7);
    assert.equal(spunToday("sheet", morning), false);
    rememberSpin("sheet", morning);
    assert.equal(spunToday("sheet", night), true);
    assert.equal(spunToday("games-left", night), false);
    assert.equal(spunToday("sheet", tomorrow), false);
  } finally { delete globalThis.window; }
});

test("a phone that cannot remember just spins again", () => {
  globalThis.window = { localStorage: { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } } };
  try {
    rememberSpin("sheet");
    assert.equal(spunToday("sheet"), false);
  } finally { delete globalThis.window; }
});
