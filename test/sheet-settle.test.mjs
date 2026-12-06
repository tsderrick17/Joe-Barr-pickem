import assert from "node:assert/strict";
import test from "node:test";
import { nearestStop } from "../src/lib/sheet-settle.js";

test("a scrolled sheet rests on the nearest whole bowl or row, as far along as it glided, and the very end is a resting place too", () => {
  const bowls = [0, 106, 212, 318, 424];
  assert.equal(nearestStop(20, bowls, 500), 0);
  assert.equal(nearestStop(80, bowls, 500), 106);
  assert.equal(nearestStop(338, bowls, 500), 318);          // a long glide rests where it reached, not one bowl along
  assert.equal(nearestStop(490, bowls, 500), 500);          // the far end, where the last bowls cannot sit flush
  assert.equal(nearestStop(450, [0, 106, 212, 318, 424, 530], 460), 460);   // a place past the end is never chosen
  assert.equal(nearestStop(0, [], 0), 0);
});
