import type { Locator, Page } from "@playwright/test";

/**
 * Waits for every image on the page to finish (loaded or failed), lazy ones included. On a busy CI runner an image request now and then stalls and never finishes,
 * which used to hold a test for its whole minute and fail it. So: wait a while, ask again for any image still loading, wait again, and if one
 * still has not finished, fail naming it, so a real missing picture is told apart from a stalled request.
 */
export async function imagesLoaded(page: Page) {
  const allDone = () => [...document.images].every((image) => image.complete);
  // A lazy image away from the screen never starts loading by itself, so waiting for it ran out the whole first wait (15 seconds, on
  // every such test) before the retry below fetched it. Load them all now instead; the retry stays for a request that stalls.
  await page.evaluate(() => document.querySelectorAll("img[loading=lazy]").forEach((image) => { (image as HTMLImageElement).loading = "eager"; }));
  try {
    await page.waitForFunction(allDone, undefined, { timeout: 15_000 });
    return;
  } catch { /* a stalled request: ask again below */ }
  await page.evaluate(() => {
    for (const image of [...document.images].filter((item) => !item.complete)) { const source = image.src; image.removeAttribute("src"); image.src = source; }
  });
  try {
    await page.waitForFunction(allDone, undefined, { timeout: 20_000 });
  } catch {
    const pending = await page.evaluate(() => [...document.images].filter((image) => !image.complete).map((image) => image.currentSrc || image.src));
    throw new Error(`These images never finished loading: ${pending.join(", ")}`);
  }
  await backgroundsLoaded(page);
}

/**
 * Pictures drawn by the stylesheet (the clubhouse room behind a sheet is a CSS background) are not in document.images, so a capture could
 * catch the room before it was drawn: a recording on 2026-12-15 re-recorded a playoff ticket with grey where the room should be. Each
 * background picture in use is fetched (from the cache the page uses) and decoded before the screenshot.
 */
async function backgroundsLoaded(page: Page) {
  await page.evaluate(async () => {
    const urls = new Set<string>();
    for (const element of document.querySelectorAll("*")) {
      for (const pseudo of [null, "::before", "::after"]) {
        for (const match of getComputedStyle(element, pseudo).backgroundImage.matchAll(/url\("?([^")]+)"?\)/g)) if (!match[1].startsWith("data:")) urls.add(match[1]);
      }
    }
    await Promise.all([...urls].map((url) => { const image = new Image(); image.src = url; return image.decode().catch(() => undefined); }));
  });
}

/**
 * Scrolls the whole page once, top to bottom and back, so images that load only near the screen start loading. The pauses are the test's own
 * (a page whose clock the test has installed runs its timers on that clock, and a wait inside the page could stall on a busy runner), and the
 * walk stops after 200 steps whatever the page does.
 */
export async function scrollThrough(page: Page) {
  for (let y = 0, step = 0; step < 200; y += 600, step += 1) {
    const height = await page.evaluate((top) => { window.scrollTo(0, top); return document.body.scrollHeight; }, y);
    if (y >= height) break;
    await page.waitForTimeout(30);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
}

/**
 * Waits until nothing on the page moves, in place of a fixed pause before a screenshot or a measurement: the browser's own animations
 * and transitions (a click's starts on the next frame, so two frames pass first) run to their end, then two screenshots a moment apart
 * must match, for motion a script draws, which the browser's animation list does not hold. Usually a few hundred milliseconds where the
 * pauses were 0.6 to 3.6 seconds whatever the page did. An endless animation (the neon OPEN sign) is left running; the screenshot
 * assertions freeze those themselves. Gives up quietly after `timeout`, so the assertion that follows reports what is wrong.
 */
export async function holdStill(page: Page, target?: Locator, { timeout = 5_000 } = {}) {
  await page.evaluate(async () => {
    const frames = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    await frames();
    await Promise.all(document.getAnimations().filter((animation) => animation.effect?.getTiming().iterations !== Infinity).map((animation) => animation.finished.catch(() => undefined)));
    await frames();
  });
  const shot = () => (target ?? page).screenshot({ animations: "disabled", caret: "hide" });
  const end = Date.now() + timeout;
  let last = await shot();
  while (Date.now() < end) {
    await page.waitForTimeout(100);
    const next = await shot();
    if (next.equals(last)) return;
    last = next;
  }
}
