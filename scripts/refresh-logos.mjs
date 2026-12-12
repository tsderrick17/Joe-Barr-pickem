// Fetches the current logos and saves any that changed, so a renamed or redesigned bowl or NFL team never flies an old logo.
// Run by .github/workflows/logo-refresh.yml (bowls: the Friday two days before Selection Sunday; NFL: July 31), which pushes a
// branch and opens an issue when anything changed. Nothing goes live until the Commissioner merges it.
//   node scripts/refresh-logos.mjs bowl     every bowl's logo from its Wikipedia article (the infobox image), refitted by fit-bowl-logos
//   node scripts/refresh-logos.mjs nfl      all 32 NFL logos from ESPN (500 x 500), remeasured by measure-team-logos
// Writes a short Markdown summary of what changed to the file named by LOGO_SUMMARY (when set). A logo that cannot be fetched keeps
// the one already saved and is listed in the summary as not checked.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { BOWL_ARTICLES } from "./bowl-logo-articles.mjs";

const root = new URL("../", import.meta.url);
const AGENT = "JoeBarrPickemLogoRefresh/1.0 (https://github.com/tsderrick17/Joe-Barr-pickem)";
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** ESPN's own abbreviation where it differs from ours (ESPN writes Washington as WSH). */
export const ESPN_NFL = { WAS: "wsh" };

async function get(url) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetch(url, { headers: { "User-Agent": AGENT } });
    if (response.ok) return Buffer.from(await response.arrayBuffer());
    if (response.status !== 429 && response.status < 500) throw new Error(`${response.status} from ${url}`);
    await pause(5000 * (attempt + 1));
  }
  throw new Error(`no answer from ${url}`);
}

/** How far apart two logos look (0 = the same), compared at 200 x 200 so a drawing (.svg) and a picture of it (.png) compare fairly. */
async function difference(a, b) {
  const [x, y] = await Promise.all([a, b].map((image) => sharp(image, { density: 300 }).ensureAlpha().resize(200, 200, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).raw().toBuffer()));
  let off = 0;
  for (let i = 0; i < x.length; i += 1) off += Math.abs(x[i] - y[i]);
  return off / x.length;
}
const SAME = 6;

// The biggest change among the logos that changed (Infinity for a logo with none saved before): a redesign waits for a person (audit item 3).
let largest = 0;

async function refreshBowls() {
  const folder = new URL("assets/bowl-logos/", root);
  const saved = readdirSync(folder);
  const changed = [], missed = [];
  for (const [name, article] of Object.entries(BOWL_ARTICLES)) {
    try {
      // The page's own lead image, which for a bowl is its logo. (A logo is a non-free image, so pageprops' page_image, not
      // pageimages, which only offers free ones.) Then that file's full-size address.
      const props = `https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageprops&ppprop=page_image&titles=${encodeURIComponent(article)}`;
      const page = Object.values(JSON.parse((await get(props)).toString("utf8")).query?.pages ?? {})[0];
      const file = page?.pageprops?.page_image;
      if (!file) throw new Error("no infobox image");
      await pause(1500);
      const info = `https://en.wikipedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url&titles=${encodeURIComponent(`File:${file}`)}`;
      const source = Object.values(JSON.parse((await get(info)).toString("utf8")).query?.pages ?? {})[0]?.imageinfo?.[0]?.url;
      if (!source) throw new Error(`no address for File:${file}`);
      await pause(1500);
      const image = await get(source);
      const extension = (source.match(/\.(svg|png|webp|jpe?g)$/i)?.[1] ?? "png").toLowerCase().replace("jpeg", "jpg");
      const old = saved.find((file) => file.replace(/\.\w+$/, "") === name);
      const oldBytes = old ? readFileSync(new URL(old, folder)) : null;
      const apart = oldBytes ? (oldBytes.equals(image) ? 0 : await difference(oldBytes, image)) : Infinity;
      if (apart < SAME) continue;
      if (old) rmSync(new URL(old, folder));
      writeFileSync(new URL(`${name}.${extension}`, folder), image);
      changed.push(`${name} (${page.title}, ${Number.isFinite(apart) ? `difference ${apart.toFixed(1)}` : "new"})`);
      largest = Math.max(largest, apart);
      execFileSync(process.execPath, [fileURLToPath(new URL("scripts/fit-bowl-logos.mjs", root)), name], { stdio: "inherit" });
    } catch (error) {
      missed.push(`${name} (${article}): ${error.message}`);
    }
    await pause(1500);
  }
  return { changed, missed };
}

async function refreshNfl() {
  const folder = new URL("public/team-logos/", root);
  const changed = [], missed = [];
  for (const file of readdirSync(folder).filter((name) => name.endsWith(".png"))) {
    const team = file.replace(".png", "");
    try {
      const image = await get(`https://a.espncdn.com/i/teamlogos/nfl/500/${ESPN_NFL[team] ?? team.toLowerCase()}.png`);
      const fresh = await sharp(image).resize(500, 500, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
      const apart = await difference(readFileSync(new URL(file, folder)), fresh);
      if (apart < SAME) continue;
      writeFileSync(new URL(file, folder), fresh);
      changed.push(`${team} (difference ${apart.toFixed(1)})`);
      largest = Math.max(largest, apart);
    } catch (error) {
      missed.push(`${team}: ${error.message}`);
    }
    await pause(500);
  }
  if (changed.length) execFileSync(process.execPath, [fileURLToPath(new URL("scripts/measure-team-logos.mjs", root))], { stdio: "inherit" });
  return { changed, missed };
}

const kind = process.argv[2];
if (kind !== "bowl" && kind !== "nfl") throw new Error("Say which logos: bowl or nfl.");
const { changed, missed } = kind === "bowl" ? await refreshBowls() : await refreshNfl();
const label = kind === "bowl" ? "Bowl" : "NFL";
const summary = [
  changed.length ? `**${label} logos that changed (${changed.length}):**` : `No ${label} logo changed.`,
  ...changed.map((item) => `- ${item}`),
  ...(missed.length ? ["", `**Not checked (the saved logo stays):**`, ...missed.map((item) => `- ${item}`)] : []),
].join("\n");
console.log(summary);
if (process.env.LOGO_SUMMARY) writeFileSync(process.env.LOGO_SUMMARY, summary);
if (process.env.GITHUB_OUTPUT) writeFileSync(process.env.GITHUB_OUTPUT, `changed=${changed.length}\nmissed=${missed.length}\nlargest=${Number.isFinite(largest) ? largest.toFixed(1) : "new"}\n`, { flag: "a" });
