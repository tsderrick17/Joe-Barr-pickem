import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { drawSpring, LAUNCH, SNAP, slideFrom } from "../src/lib/springs.ts";

const css = readFileSync(new URL("../src/styles/81h-clubhouse-page.css", import.meta.url), "utf8");
const at = (curve, share) => { const points = curve.easing.slice(7, -1).split(", ").map(Number); return points[Math.round(share * (points.length - 1))]; };

test("the clubhouse's CSS springs are the same curves the code draws", () => {
  assert.ok(css.includes(`--spring-launch: ${drawSpring(LAUNCH).easing};`), "--spring-launch is out of step with springs.ts");
  assert.ok(css.includes(`--spring-snap: ${drawSpring(SNAP).easing};`), "--spring-snap is out of step with springs.ts");
});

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
