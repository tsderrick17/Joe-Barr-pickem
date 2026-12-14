import { expect, test, type Page } from "@playwright/test";
import { openClubhouse } from "./clubhouse-helpers";

test.use({ hasTouch: true, isMobile: true });

// Owner, 2026-12-13: "The grab bar moves with the big board but not the trophies." On an iPhone a long list (the Trophy Room) stretched past
// its top inside the sheet while the sheet came down, so the content slid further than the grab bar. A move that pulls the sheet is never
// also the content's own scroll; a move that scrolls a long list is left to the list.
async function swipe(page: Page, y: number, by: number) {
  const cdp = await page.context().newCDPSession(page);
  await page.evaluate(() => {
    const seen = window as unknown as { held: boolean[] };
    seen.held = [];
    window.addEventListener("touchmove", (event) => seen.held.push(event.defaultPrevented), { once: false });
  });
  const handle = () => page.evaluate(() => document.querySelector("dialog[open] > .cw-sheet-body > .cw-handle")!.getBoundingClientRect().y);
  const before = await handle();
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 195, y }] });
  for (let step = 1; step <= 6; step++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 195, y: y + (step * by) / 6 }] });
  const moved = (await handle()) - before;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  const held = await page.evaluate(() => (window as unknown as { held: boolean[] }).held);
  return { moved, held };
}

test("pulling a long pop-up down from its top moves the sheet only; scrolling it is left to the list", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#trophies", homeExtra: { isCommissioner: true } });
  const list = page.locator("dialog[open] .club-wall-table");
  await expect(list).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  expect(await list.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true);   // long enough to scroll
  // Down from the top: the sheet (and its grab bar) comes down, and every move is held from the list.
  const pull = await swipe(page, 400, 60);
  expect(pull.moved).toBeGreaterThan(30);
  expect(pull.held.every(Boolean)).toBe(true);
  await page.waitForTimeout(900);
  // Up: the list scrolls; nothing is held back and the sheet stays put.
  const scroll = await swipe(page, 500, -60);
  expect(scroll.held.some(Boolean)).toBe(false);
  expect(Math.abs(scroll.moved)).toBeLessThan(2);
});

test("a pull the phone cancels part-way (a banner, a system swipe) springs the pop-up back to exactly where it rests", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#standings" });
  const body = page.locator("dialog[open] > .cw-sheet-body");
  await expect(body).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  const rest = await body.evaluate((node) => node.getBoundingClientRect().top);
  const cdp = await page.context().newCDPSession(page);
  const y = rest + 30;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 195, y }] });
  for (let step = 1; step <= 5; step++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 195, y: y + step * 8 }] });
  expect(await body.evaluate((node) => node.getBoundingClientRect().top)).toBeGreaterThan(rest + 30);   // it followed the finger
  await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
  await expect.poll(() => body.evaluate((node) => node.getBoundingClientRect().top)).toBe(rest);
  await expect(page.locator("dialog[open]")).toHaveCount(1);   // still open
});
