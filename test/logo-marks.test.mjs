import assert from "node:assert/strict";
import test from "node:test";
import { dropMarks } from "../scripts/logo-marks.mjs";

// The yearly logo clean-up's trademark step (owner, 2026-12-09): a small mark standing apart from a logo is cleared; a mark touching the
// logo's own drawing stays, and a run of small letters is never mistaken for marks.
const canvas = (width, height) => ({ data: new Uint8Array(width * height * 4), info: { width, height, channels: 4 } });
const paint = ({ data, info }, left, top, w, h) => { for (let y = top; y < top + h; y++) for (let x = left; x < left + w; x++) data[(y * info.width + x) * 4 + 3] = 255; };
const inked = ({ data, info }, left, top, w, h) => { let n = 0; for (let y = top; y < top + h; y++) for (let x = left; x < left + w; x++) n += data[(y * info.width + x) * 4 + 3] ? 1 : 0; return n; };

test("a small mark standing apart from the logo is cleared, and the logo is left whole", () => {
  const image = canvas(400, 400);
  paint(image, 20, 20, 300, 300);   // the logo
  paint(image, 340, 330, 12, 12);   // a ® off its corner
  assert.equal(dropMarks(image).length, 1);
  assert.equal(inked(image, 340, 330, 12, 12), 0);
  assert.equal(inked(image, 20, 20, 300, 300), 300 * 300);
});

test("a mark made of two pieces close together (a ring and its R) goes as one", () => {
  const image = canvas(400, 400);
  paint(image, 20, 20, 300, 300);
  paint(image, 340, 330, 14, 3); paint(image, 340, 336, 14, 3);   // two strokes a few pixels apart
  assert.deepEqual(dropMarks(image).map((mark) => mark.height), [9]);
  assert.equal(inked(image, 340, 330, 14, 14), 0);
});

test("a mark on the logo's own drawing stays", () => {
  const image = canvas(400, 400);
  paint(image, 20, 20, 300, 300);
  paint(image, 320, 300, 12, 12);   // touching the logo's edge
  assert.deepEqual(dropMarks(image), []);
  assert.equal(inked(image, 320, 300, 12, 12), 144);
});

test("small lettering is never taken for marks: with more than two, nothing is cleared", () => {
  const image = canvas(400, 400);
  paint(image, 20, 20, 300, 260);
  for (let i = 0; i < 6; i++) paint(image, 30 + i * 40, 320, 12, 12);   // a word in small capitals under the logo
  assert.deepEqual(dropMarks(image), []);
  assert.equal(inked(image, 30, 320, 240, 12), 6 * 144);
});

test("a speck of a pixel or two is not a mark", () => {
  const image = canvas(400, 400);
  paint(image, 20, 20, 300, 300);
  paint(image, 360, 360, 2, 2);
  assert.deepEqual(dropMarks(image), []);
});
