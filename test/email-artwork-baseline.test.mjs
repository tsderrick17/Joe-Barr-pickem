import "./helpers/typescript-renderer.mjs";
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import test from "node:test";
import sharp from "sharp";
const { renderEmailArtwork } = await import("../src/lib/email-artwork.tsx");
const { emailArtworkSample } = await import("../src/lib/email-artwork-sample.ts");
const { emailArtworkKinds } = await import("../src/lib/email-artwork-options.ts");

// Every check on the email images, in one file so each sample picture is drawn once and every check reads that same picture (drawing
// is most of the time; three files used to draw the same pictures again).
//
// The baseline: every outgoing email image, rendered from the fictional sample data and compared pixel for pixel with a committed
// picture. After an intended change:
//   EMAIL_BASELINE_UPDATE=1 node --test test/email-artwork-baseline.test.mjs
// The pictures are Linux ones (fonts rasterize differently per platform), recorded by the "Record Linux visual baselines" workflow and compared
// on Linux only: CI's unit tests run there. Elsewhere the comparison is skipped; every other check below still draws and inspects each picture.
// (A Windows set was kept until 2026-12-15; nothing re-recorded it after October, so on Windows it only ever failed.)
const CATEGORIES = ["weekly_recap", "playoff_day_recap", "sunday_early_reveal", "sunday_late_reveal", "featured_window_reveal", "playoff_public_reveal", "weekly", "final_lines", "early_lock", "bowl_daily_recap", "bowl_line_lock"];
const folder = new URL("./email-artwork-baselines/linux/", import.meta.url);
const comparedHere = process.platform === "linux" || process.env.EMAIL_BASELINE_UPDATE === "1";

async function draw(snapshot, kind, density = "compact") {
  const response = await renderEmailArtwork(snapshot, kind, { density });
  const png = Buffer.from(await response.arrayBuffer());
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { png, data, width: info.width, height: info.height, channels: info.channels };
}

// The sample pictures, drawn once each and shared by every check below.
const drawn = new Map();
function sample(category, kind, density = "compact") {
  const key = `${category}/${kind}/${density}`;
  if (!drawn.has(key)) drawn.set(key, draw(emailArtworkSample(category), kind, density));
  return drawn.get(key);
}
const everySample = CATEGORIES.flatMap((category) => emailArtworkKinds(category, emailArtworkSample(category)).map((kind) => [category, kind]));

test("email artwork baseline: every email image matches its committed picture", { skip: !comparedHere && "compared on Linux only (CI)" }, async () => {
  const update = process.env.EMAIL_BASELINE_UPDATE === "1";
  if (update) await mkdir(folder, { recursive: true });
  let checked = 0;
  for (const [category, kind] of everySample) {
    for (const density of ["compact", "comfortable"]) {
      const picture = await sample(category, kind, density);
      const file = new URL(`${category}-${kind}-${density}.png`, folder);
      checked += 1;
      if (update) { await writeFile(file, picture.png); continue; }
      const expected = await readFile(file).catch(() => null);
      assert.ok(expected, `No baseline for ${category}/${kind}/${density}. Record it with EMAIL_BASELINE_UPDATE=1.`);
      const { data, info } = await sharp(expected).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      assert.equal(`${picture.width}x${picture.height}`, `${info.width}x${info.height}`, `${category}/${kind}/${density} changed size`);
      assert.ok(picture.data.equals(data), `${category}/${kind}/${density} changed`);
    }
  }
  assert.ok(checked >= 20, `only ${checked} images covered`);
});

// The bottom padding is deliberate and small. Check the actual pixels to prevent a large blank tail from returning even if sizing code changes.
function assertContentFitted(picture, label) {
  let lastInk = -1;
  for (let y = 0; y < picture.height; y++) {
    for (let x = 0; x < picture.width; x++) {
      const p = (y * picture.width + x) * picture.channels;
      if (picture.data[p] < 160 && picture.data[p + 1] < 160 && picture.data[p + 2] < 160) { lastInk = y; break; }
    }
  }
  assert.ok(picture.height - lastInk < 50, `${label}: blank tail is ${picture.height - lastInk}px`);
  assert.equal(picture.width, 760, label);
}

test("every outgoing artwork is content-fitted, including short slates and Survivor", async () => {
  for (const [category, kind] of everySample) assertContentFitted(await sample(category, kind), `${category}/${kind}`);
});

test("recap combines standings and selections without two stacked rosters", async () => {
  const compact = await sample("weekly_recap", "summary");
  assert.ok(compact.height < 900, `11-player recap too tall: ${compact.height}`);
  const comfortable = await sample("weekly_recap", "summary", "comfortable");
  assert.ok(comfortable.height > compact.height);
});

test("long playoff selections and large rosters grow instead of clipping", async () => {
  // Taller than the first canvas the renderer tries, so this picture is the one drawn again on a taller canvas.
  const snapshot = emailArtworkSample("playoff_day_recap");
  snapshot.standings = Array.from({ length: 40 }, (_, i) => ({ name: `Player ${i + 1}`, wins: 40 - i }));
  snapshot.weeklySummary = snapshot.standings.map((item) => ({ ...item, wins: 3, picks: ["BUF W", "SEA L", "NE W", "PHI L", "DAL W", "HOU L"] }));
  const result = await draw(snapshot, "summary");
  assert.ok(result.height > 40 * 70);
  assertContentFitted(result, "40-player recap");
});

test("email images are palette PNGs, small enough to load quickly on a phone", async () => {
  for (const [category, kinds] of [["weekly_recap", ["summary", "survivor"]], ["weekly", ["fresh"]], ["final_lines", ["gameday"]], ["bowl_daily_recap", ["bowl"]]]) {
    for (const kind of kinds) {
      const picture = await sample(category, kind);
      const metadata = await sharp(picture.png).metadata();
      assert.equal(metadata.paletteBitDepth !== undefined || metadata.isPalette === true, true, `${kind}: expected a palette PNG`);
      // Full-color RGBA was 34-74 KB for these; the palette keeps each well under 30 KB.
      assert.ok(picture.png.length < 30_000, `${kind}: ${picture.png.length} bytes`);
      // Text and chips stay crisp: a palette this size must not collapse to a handful of colors.
      const colors = new Set();
      for (let i = 0; i < picture.data.length; i += picture.channels) colors.add((picture.data[i] << 16) | (picture.data[i + 1] << 8) | picture.data[i + 2]);
      assert.ok(colors.size > 8, `${kind}: only ${colors.size} colors`);
    }
  }
});

test("Sunday and featured reveals add a Survivor section for started games in the same image", async () => {
  const withSurvivor = await sample("sunday_early_reveal", "reveal");
  const without = await draw({ ...emailArtworkSample("sunday_early_reveal"), survivor: undefined }, "reveal");
  // Two lines of three Survivor picks plus the section heading.
  assert.ok(withSurvivor.height - without.height > 80, `Survivor section adds only ${withSurvivor.height - without.height}px`);
  // Older saved receipts have no Survivor field and render as before.
  assert.equal((await draw(emailArtworkSample("sunday_early_reveal", true), "reveal")).height, without.height);
});

test("every public-pick email image applies the Pool Action row filter", async () => {
  // Drawn for real: a player with no revealed pick adds nothing to the image, so it is the same picture with or without them.
  for (const category of ["sunday_early_reveal", "featured_window_reveal", "playoff_public_reveal"]) {
    const shown = await sample(category, "reveal");
    const snapshot = emailArtworkSample(category);
    const withHidden = await draw({ ...snapshot, rows: [...snapshot.rows, { name: "Hidden", wins: 9, picks: [] }] }, "reveal");
    assert.equal(withHidden.height, shown.height, `${category}: a player with no revealed pick changed the image's height`);
    assert.ok(withHidden.data.equals(shown.data), `${category}: a player with no revealed pick changed the image`);
  }
});
