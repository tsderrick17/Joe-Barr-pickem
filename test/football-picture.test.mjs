import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { statSync } from "node:fs";
import test from "node:test";
import sharp from "sharp";

// The loading football is the ball the owner chose by eye (2026-10-12, #506/#525: "do not redraw it"). On 2026-12-05 its file was
// re-packed smaller (only the transparency layer, compressed losslessly), with every decoded pixel unchanged. This pins those pixels:
// any re-encode, resize or redraw changes the fingerprint and must come back to the owner first.
const CHOSEN_BALL = "5540efb542981a51fdc3ea3d5478549127ff8f373382eb9c81192f71cbb74040";

test("the loading football decodes to exactly the pixels of the ball the owner chose", async () => {
  const { data, info } = await sharp("public/football-spin.webp").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height], [3360, 3852]);
  assert.equal(createHash("sha256").update(data).digest("hex"), CHOSEN_BALL);
});

test("the football file stays the re-packed size, not the older heavier one", () => {
  assert.ok(statSync("public/football-spin.webp").size <= 570_000);
});
