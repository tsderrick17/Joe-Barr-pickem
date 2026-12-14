import assert from "node:assert/strict";
import test from "node:test";
import { roundedEdge, snapshotFromZero, snapshotRibbonPath, snapshotRibbons } from "../src/lib/season-snapshot-chart.js";

// Each cubic segment as [x0,y0, c1x,c1y, c2x,c2y, x1,y1].
function segments(path) {
  const numbers = path.match(/-?\d+(\.\d+)?/g).map(Number);
  const out = [];
  for (let i = 2; i + 5 < numbers.length; i += 6) out.push([numbers[i - 2], numbers[i - 1], ...numbers.slice(i, i + 6)]);
  return out;
}

test("rounded bends pass through every week's point and never go past the totals on either side", () => {
  const pairs = [[0, 50], [40, 30], [80, 30], [120, 10], [160, 40]];
  const path = roundedEdge(pairs, "M");
  assert.match(path, /^M0,50 C/);
  const segs = segments(path);
  assert.equal(segs.length, pairs.length - 1);
  segs.forEach(([x0, y0, , c1y, , c2y, x1, y1], index) => {
    assert.deepEqual([x0, y0], pairs[index]);
    assert.deepEqual([x1, y1], pairs[index + 1]);
    const [low, high] = [Math.min(y0, y1), Math.max(y0, y1)];
    for (const c of [c1y, c2y]) assert.ok(c >= low - 1e-9 && c <= high + 1e-9, `control ${c} stays between ${low} and ${high}`);
  });
});

test("a flat stretch stays flat, and the straight ribbon is unchanged unless rounding is asked for", () => {
  const segs = segments(roundedEdge([[0, 20], [40, 20], [80, 20]], "M"));
  segs.forEach((seg) => assert.ok([seg[1], seg[3], seg[5], seg[7]].every((y) => y === 20)));
  const points = [{ x: 0, top: 50, bottom: 54 }, { x: 40, top: 30, bottom: 34 }];
  assert.equal(snapshotRibbonPath(points), "M0,50 L40,30 L40,34 L0,54 Z");
  assert.match(snapshotRibbonPath([...points, { x: 80, top: 10, bottom: 14 }], 0, 1, true), /^M0,50 C.* L80,14 C.* Z$/);
});

test("on the chalkboard a line drawn a week at a time still rounds its bends: each week's piece meets the next on the same curve", () => {
  // One player: a win, a loss week (flat), then two wins. The chart paints a piece a week.
  const weeks = [1, 1, 3].map((wins) => ({ scores: [{ playerId: "a", wins }] }));
  const ribbons = snapshotRibbons(weeks, [{ id: "a" }], {}, (week) => week * 40, (wins) => 100 - wins * 20, 3);
  assert.equal(ribbons.length, 3);
  const curves = ribbons.map((ribbon) => segments(snapshotRibbonPath(ribbon.points, 0, 1, true))[0]);
  curves.forEach((curve) => assert.equal(curve.length, 8, "each piece's top edge is a curve, not a straight line"));
  for (let i = 0; i + 1 < curves.length; i += 1) {
    const [, , , , c2x, c2y, x1, y1] = curves[i];
    const [x0, y0, c1x, c1y] = curves[i + 1];
    assert.deepEqual([x1, y1], [x0, y0], "the pieces meet");
    const out = (y1 - c2y) / (x1 - c2x), into = (c1y - y0) / (c1x - x0);
    assert.ok(Math.abs(out - into) < 0.02, `same slope either side of the join (${out} vs ${into})`);
  }
  // Into the flat week the rise eases off: the first piece arrives level, not at its own straight slope.
  const [x0, y0, , , c2x, c2y, x1, y1] = curves[0];
  assert.ok(Math.abs((y1 - c2y) / (x1 - c2x)) < Math.abs((y1 - y0) / (x1 - x0)) - 0.1);
  // The classic Pad keeps its straight lines.
  assert.doesNotMatch(snapshotRibbonPath(ribbons[0].points), /C/);
});

import { SNAPSHOT_ALL_UP_TO, snapshotPreset } from "../src/lib/season-snapshot-chart.js";

test("the Season Snapshot's quick choices: Top 5, you and the top five, everyone, nobody", () => {
  const ranked = Array.from({ length: 20 }, (_, index) => `p${index}`);
  assert.deepEqual([...snapshotPreset("top5", ranked, "p12")], ["p0", "p1", "p2", "p3", "p4"]);
  assert.deepEqual([...snapshotPreset("me-top5", ranked, "p12")], ["p0", "p1", "p2", "p3", "p4", "p12"]);
  assert.equal(snapshotPreset("me-top5", ranked, "p3").size, 5, "already in the top five: still five lines");
  assert.equal(snapshotPreset("me-top5", ranked, "someone-else").size, 5, "a viewer not in the pool adds nobody");
  assert.equal(snapshotPreset("all", ranked, null).size, 20);
  assert.equal(snapshotPreset("none", ranked, null).size, 0);
  assert.equal(SNAPSHOT_ALL_UP_TO, 8, "a pool of eight (today's) still opens with everyone on the chart");
});

test("Top 5 takes in everyone tied with fifth, and Me + Top 5 does the same", () => {
  const ranked = ["a", "b", "c", "d", "e", "f", "g", "h"];
  const totals = { a: 16, b: 15, c: 14, d: 12, e: 11, f: 11, g: 11, h: 9 };
  assert.deepEqual([...snapshotPreset("top5", ranked, null, totals)], ["a", "b", "c", "d", "e", "f", "g"]);
  assert.deepEqual([...snapshotPreset("me-top5", ranked, "h", totals)], ["a", "b", "c", "d", "e", "f", "g", "h"]);
  assert.deepEqual([...snapshotPreset("top5", ranked, null, { ...totals, f: 10, g: 10 })], ["a", "b", "c", "d", "e"]);
  assert.equal(snapshotPreset("top5", ranked, null).size, 5, "without totals: the first five");
});

test("a tap picks the line nearest the finger within a fingertip, the top one on a tie, and none when the chart is open there", async () => {
  const { snapshotNearestLine, SNAPSHOT_TAP_REACH } = await import("../src/lib/season-snapshot-chart.js");
  const seg = (playerId, x0, y0, x1, y1) => ({ playerId, points: [{ x: x0, top: y0 - 1.5, bottom: y0 + 1.5 }, { x: x1, top: y1 - 1.5, bottom: y1 + 1.5 }] });
  const ribbons = [seg("low", 0, 200, 100, 180), seg("high", 0, 100, 100, 60), seg("twin-under", 100, 60, 200, 40), seg("twin-over", 100, 60, 200, 40)];
  assert.equal(snapshotNearestLine(ribbons, 50, 85), "high", "5px off the middle of a line still picks it");
  assert.equal(snapshotNearestLine(ribbons, 50, 175), "low", "the nearer of two lines");
  assert.equal(snapshotNearestLine(ribbons, 50, 140), null, "open chart, more than a fingertip from both");
  assert.equal(snapshotNearestLine(ribbons, 150, 52), "twin-over", "lines on one path: the one drawn on top");
  assert.equal(snapshotNearestLine(ribbons, 205, 40), "twin-over", "just past the last week still counts");
  assert.equal(snapshotNearestLine(ribbons, 50, 80 + SNAPSHOT_TAP_REACH + 1), null);
});

// Owner, 2026-12-09: in the clubhouse 6 Wk view, a switch that sets everyone to zero at the start of the six-week stretch.
test("Start at 0 counts every total from the stretch's first week; earlier weeks go below zero; a player missing that week keeps their last total", () => {
  const weeks = [
    { scores: [{ playerId: "a", wins: 1 }, { playerId: "b", wins: 0 }] },
    { scores: [{ playerId: "a", wins: 3 }] },
    { scores: [{ playerId: "a", wins: 4 }, { playerId: "b", wins: 4 }] },
  ];
  const zeroed = snapshotFromZero(weeks, {}, 2);
  assert.deepEqual(zeroed.weeks[1].scores, [{ playerId: "a", wins: 0 }], "the stretch's first week is zero");
  assert.deepEqual(zeroed.weeks[2].scores, [{ playerId: "a", wins: 1 }, { playerId: "b", wins: 4 }], "b had 0 when last seen, so all 4 count");
  assert.deepEqual(zeroed.weeks[0].scores, [{ playerId: "a", wins: -2 }, { playerId: "b", wins: 0 }]);
  assert.deepEqual(snapshotFromZero(weeks, { a: 5 }, 0).baseline, { a: 0, b: 0 }, "from the very start, the baseline is zero");
});

test("the chalkboard's legend takes the first clear corner, else the roomiest open spot, else two columns, and never goes away", async () => {
  const { snapshotLegendSpot } = await import("../src/lib/season-snapshot-chart.js");
  const plot = { left: 0, top: 0, right: 300, bottom: 400 };
  const shapes = [{ width: 100, height: 200 }, { width: 180, height: 100 }];
  // Nothing drawn: one column in the top left, as before.
  assert.deepEqual(snapshotLegendSpot(plot, shapes, []), { shape: 0, corner: "top-left", left: 0, top: 0, clear: true });
  // A line through the top left: the top right.
  assert.deepEqual(snapshotLegendSpot(plot, shapes, [[50, 100]]), { shape: 0, corner: "top-right", left: 200, top: 0, clear: true });
  // Lines in every corner but open room in the middle: one column there, clear of every line.
  const corners = [[10, 10], [290, 10], [290, 390], [10, 390]];
  const middle = snapshotLegendSpot(plot, shapes, corners);
  assert.equal(middle.shape, 0);
  assert.ok(corners.every(([x, y]) => x < middle.left - 4 || x > middle.left + 104 || y < middle.top - 4 || y > middle.top + 204));
  // Lines across the chart every 150 pixels: no room for one tall column, but two short ones fit between the lines.
  const ruled = (/** @type {number} */ every) => { const out = []; for (let y = every / 2; y < 400; y += every) for (let x = 0; x <= 300; x += 2) out.push([x, y]); return out; };
  const two = snapshotLegendSpot(plot, shapes, ruled(150));
  assert.equal(two.shape, 1);
  // Lines every 50 pixels leave room for neither: still two columns, never hidden.
  const crowded = snapshotLegendSpot(plot, shapes, ruled(50));
  assert.equal(crowded.shape, 1);
  assert.equal(crowded.clear, false);
});

test("the legend stays where it is, in its shape, while that spot is clear: sliding week to week does not flip it", async () => {
  const { snapshotLegendSpot } = await import("../src/lib/season-snapshot-chart.js");
  const plot = { left: 0, top: 0, right: 300, bottom: 400 };
  const shapes = [{ width: 100, height: 200 }, { width: 180, height: 100 }];
  // In two columns at the top left: with nothing in the way it stays so, though one column would now fit there too.
  assert.deepEqual(snapshotLegendSpot(plot, shapes, [], 4, { shape: 1, left: 0, top: 0 }), { shape: 1, corner: "top-left", left: 0, top: 0, clear: true });
  // Its spot covered: it tries its own shape first, at the first clear corner.
  assert.deepEqual(snapshotLegendSpot(plot, shapes, [[50, 50]], 4, { shape: 1, left: 0, top: 0 }), { shape: 1, corner: "top-right", left: 120, top: 0, clear: true });
  // Held somewhere off the plot (the chart grew smaller): found afresh.
  assert.equal(snapshotLegendSpot(plot, shapes, [], 4, { shape: 0, left: 250, top: 0 }).left, 0);
});

test("the legend's points follow each line as it is drawn, both edges, only within the window", async () => {
  const { snapshotRibbonSamples, snapshotRibbonPath } = await import("../src/lib/season-snapshot-chart.js");
  const ribbon = { points: [{ x: 0, top: 100, bottom: 104, slopeTop: 0, slopeBottom: 0 }, { x: 60, top: 40, bottom: 44, slopeTop: 0, slopeBottom: 0 }] };
  const samples = snapshotRibbonSamples([ribbon], 0, 60, true);
  assert.ok(samples.length >= 26);
  // Both ends on the line's ends; flat at each end, so a third of the way across is well below the straight line's height (80).
  assert.ok(samples.some(([x, y]) => x === 0 && y === 100) && samples.some(([x, y]) => x === 60 && y === 44));
  const third = samples.find(([x, y]) => x === 20 && y < 100);
  assert.ok(third && third[1] > 80, "a rounded bend is sampled along its curve");
  assert.ok(snapshotRibbonPath(ribbon.points, 0, 1, true).startsWith("M0,100 C"));
  // Only the part within the window.
  assert.ok(snapshotRibbonSamples([ribbon], 30, 60, true).every(([x]) => x >= 30));
});

test("the axis makes room for the legend a win at a time, only when the legend has no clear spot", async () => {
  const { snapshotAxisWithRoom, snapshotAxis } = await import("../src/lib/season-snapshot-chart.js");
  assert.deepEqual(snapshotAxisWithRoom(3, 18, false, () => true), snapshotAxis(3, 18, false));
  const roomy = snapshotAxisWithRoom(3, 18, false, (axis) => axis.ceiling >= 22);
  assert.ok(roomy.ceiling >= 22 && roomy.ceiling <= 24);
  // Starting below the lowest line also counts when the axis does not start at zero.
  const lower = snapshotAxisWithRoom(6, 18, false, (axis) => axis.low <= 4);
  assert.ok(lower.low <= 4 && lower.low < snapshotAxis(6, 18, false).low);
  // No fit within half as much again: the axis as drawn.
  assert.deepEqual(snapshotAxisWithRoom(3, 18, false, () => false), snapshotAxis(3, 18, false));
});

test("a line gliding to its new place passes through every point on the way, from where it was to where it is going", async () => {
  const { snapshotMixPoints } = await import("../src/lib/season-snapshot-chart.js");
  const from = [{ x: 0, top: 100, bottom: 103, slopeTop: 0, slopeBottom: 0 }, { x: 40, top: 60, bottom: 63, slopeTop: -1, slopeBottom: -1 }];
  const to = [{ x: 10, top: 80, bottom: 83, slopeTop: -0.5, slopeBottom: -0.5 }, { x: 70, top: 20, bottom: 23, slopeTop: -1.5, slopeBottom: -1.5 }];
  assert.deepEqual(snapshotMixPoints(from, to, 0), from);
  assert.deepEqual(snapshotMixPoints(from, to, 1), to);
  assert.deepEqual(snapshotMixPoints(from, to, 0.5)[1], { x: 55, top: 40, bottom: 43, slopeTop: -1.25, slopeBottom: -1.25 });
});
