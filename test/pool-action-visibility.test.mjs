import assert from "node:assert/strict";
import "./helpers/typescript-renderer.mjs";
import sharp from "sharp";
import test from "node:test";
import { onlyPublicPickRows, shouldShowPoolActionMatchup } from "../src/lib/pool-action-visibility.js";

const now = "2026-09-13T18:00:00.000Z";

test("Pool Action keeps future games and selected started games", () => {
  assert.equal(shouldShowPoolActionMatchup({ kickoffAt: "2026-09-13T20:00:00.000Z", now, hasSelections: false }), true);
  assert.equal(shouldShowPoolActionMatchup({ kickoffAt: "2026-09-13T17:00:00.000Z", now, hasSelections: true }), true);
  assert.equal(shouldShowPoolActionMatchup({ kickoffAt: "2026-09-13T17:00:00.000Z", now, hasSelections: false }), false);
});

test("public reveal images omit players without a revealed selection", () => {
  assert.deepEqual(onlyPublicPickRows([
    { name: "Tyler", wins: 1, picks: ["IND"] },
    { name: "Gary", wins: 2, picks: [] },
  ]), [{ name: "Tyler", wins: 1, picks: ["IND"] }]);
});

test("every public-pick email image applies the Pool Action row filter", async () => {
  // Drawn for real: a player with no revealed pick adds nothing to the image, so it is the same picture with or without them.
  const { renderEmailArtwork } = await import("../src/lib/email-artwork.tsx");
  const { emailArtworkSample } = await import("../src/lib/email-artwork-sample.ts");
  for (const category of ["sunday_early_reveal", "featured_window_reveal", "playoff_public_reveal"]) {
    const sample = emailArtworkSample(category);
    const pixels = async (rows) => {
      const response = await renderEmailArtwork({ ...sample, rows }, "reveal", { density: "compact" });
      return sharp(Buffer.from(await response.arrayBuffer())).raw().toBuffer({ resolveWithObject: true });
    };
    const shown = await pixels(sample.rows);
    const withHidden = await pixels([...sample.rows, { name: "Hidden", wins: 9, picks: [] }]);
    assert.equal(withHidden.info.height, shown.info.height, `${category}: a player with no revealed pick changed the image's height`);
    assert.ok(withHidden.data.equals(shown.data), `${category}: a player with no revealed pick changed the image`);
  }
});
