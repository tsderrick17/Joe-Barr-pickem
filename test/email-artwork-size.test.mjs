import assert from "node:assert/strict";
import test from "node:test";
import { artworkFileName, artworkShownHeight, artworkSizeFrom } from "../src/lib/email-artwork-size.js";

test("an email picture's name carries its size, and the email gives it a matching height so the space is held while it loads", () => {
  assert.equal(artworkFileName("summary", 760, 963), "summary-760x963.png");
  const address = "https://example.supabase.co/storage/v1/object/public/email-artwork/v1/abc/summary-760x963.png";
  assert.deepEqual(artworkSizeFrom(address), { width: 760, height: 963 });
  assert.equal(artworkShownHeight(address, 560), 710);
  assert.equal(artworkShownHeight(`${address}?t=1`, 560), 710);
});

test("a picture of unknown size (older, or drawn on request) gets no height", () => {
  assert.equal(artworkShownHeight("https://example.supabase.co/storage/v1/object/public/email-artwork/v1/abc/summary.png", 560), null);
  assert.equal(artworkShownHeight("https://pickemjb.vercel.app/api/recap-image?reminder=r&kind=bowl&v=5&density=compact", 560), null);
  assert.equal(artworkShownHeight(undefined, 560), null);
});
