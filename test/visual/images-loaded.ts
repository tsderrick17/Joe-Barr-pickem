import type { Page } from "@playwright/test";

/**
 * Waits for every image on the page to finish (loaded or failed). On a busy CI runner an image request now and then stalls and never finishes,
 * which used to hold a test for its whole minute and fail it. So: wait a while, ask again for any image still loading, wait again, and if one
 * still has not finished, fail naming it, so a real missing picture is told apart from a stalled request.
 */
export async function imagesLoaded(page: Page) {
  const allDone = () => [...document.images].every((image) => image.complete);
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
}
