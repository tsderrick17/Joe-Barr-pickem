import assert from "node:assert/strict";
import test from "node:test";
import { drawSpring, LAUNCH, SNAP, slideFrom, springFrom } from "../src/lib/springs.ts";

const at = (curve, share) => { const points = curve.easing.slice(7, -1).split(", ").map(Number); return points[Math.round(share * (points.length - 1))]; };

test("the springs launch with speed instead of starting from a standstill, then settle softly and soon", () => {
  const launch = drawSpring(LAUNCH), snap = drawSpring(SNAP);
  // At a tenth of their time the old pop-up curve had gone 49% of the way; the first springs only 21% and felt sluggish.
  assert.ok(at(launch, 0.1) >= 0.4, `launch at a tenth: ${at(launch, 0.1)}`);
  assert.ok(at(snap, 0.1) >= 0.4, `snap at a tenth: ${at(snap, 0.1)}`);
  assert.ok(Math.max(...launch.easing.slice(7, -1).split(", ").map(Number)) <= 1.02, "launch goes only a hair past its mark");
  for (const spring of [launch, snap]) assert.ok(spring.duration >= 300 && spring.duration <= 420, `${spring.duration}ms`);
});

test("a flick hands its speed to the slide away; a slow pull gets the usual quick slide", () => {
  const usual = { duration: 240, easing: "ease-in" };
  assert.deepEqual(slideFrom(700, 0.1, usual), usual);
  const flick = slideFrom(700, 5, usual);   // a hard flick, 5 px/ms
  assert.ok(flick.duration < 240 && flick.duration >= 140, `${flick.duration}ms`);
});

test("a pop-up thrown back up keeps going past where it rests, further the harder the throw, then springs home", () => {
  globalThis.CSS ??= { supports: () => true };
  const past = (velocity) => { const curve = springFrom(120, velocity, { duration: 200, easing: "ease-out" }); return (Math.max(...curve.easing.slice(7, -1).split(", ").map(Number)) - 1) * 120; };
  const [gentle, easy, firm, hard, wild] = [0.2, 0.6, 1.5, 3, 20].map(past);
  assert.ok(gentle < 2, `let go gently: ${gentle}px past`);
  assert.ok(easy > 5 && easy < firm && firm < hard, `${easy} < ${firm} < ${hard}`);
  assert.ok(wild <= 36.5, `never more than 36px: ${wild}`);
  const curve = springFrom(120, 3, { duration: 200, easing: "ease-out" });
  assert.ok(curve.duration <= 600, `${curve.duration}ms`);
  assert.ok(curve.easing.endsWith(", 1)"), "it ends at rest");
});

test("the Commissioner's Pop-up bounce switch, off, lets a hard throw settle with no carry past rest", () => {
  globalThis.CSS ??= { supports: () => true };
  const stored = new Map([["pickem-bounce", "off"]]);
  globalThis.window = { localStorage: { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) } };
  try {
    const curve = springFrom(120, 3, { duration: 200, easing: "ease-out" });
    assert.ok(Math.max(...curve.easing.slice(7, -1).split(", ").map(Number)) <= 1.02, "only a hair past, as before the bounce");
  } finally {
    delete globalThis.window;
  }
});
