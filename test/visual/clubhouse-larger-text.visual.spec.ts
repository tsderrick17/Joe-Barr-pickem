// Larger text (audit A1, 2026-12-11). An iPhone set to Larger Text lays the clubhouse out 320 wide; Safari's text zoom of 150% lays it out
// about 260 wide. At both, every word on the Big Board, the ticket, Survivor, the Bowl Pool and the Trophy Room is whole: nothing is cut off.
import { expect, test, type Page } from "@playwright/test";
import { holdStill, imagesLoaded } from "./images-loaded";
import { homeResponse } from "./standings-fixtures.mjs";
import { bowlRead, openClubhouse } from "./clubhouse-helpers";

const LARGER = { "larger-320": { width: 320, height: 693 }, "zoom-260": { width: 260, height: 563 } } as const;
const BOWL_SEASON = { survivorComplete: true, survivorChampionName: "Walt", survivorCrownedAt: "2026-09-20T12:00:00Z", serverTime: "2026-12-10T18:00:00Z" };
const still = "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }";

/** Words cut short in the open pop-up: a box that hides what does not fit and has more than fits. Words read aloud only are left out. */
function cutWords(page: Page) {
  return page.evaluate(() => {
    const dialog = document.querySelector('dialog[open], [role="dialog"]');
    if (!dialog) return ["no pop-up open"];
    return [...dialog.querySelectorAll<HTMLElement>("*")].filter((node) => {
      const box = node.getBoundingClientRect();
      const words = (node.innerText ?? "").trim();
      if (box.width < 2 || box.height < 2 || !words || node.closest(".sr-only, thead")) return false;
      const overflow = getComputedStyle(node).overflowX;
      return (overflow === "hidden" || overflow === "clip") && node.scrollWidth > node.clientWidth + 1;   // a box that scrolls sideways on purpose is not cut
    }).map((node) => `${node.className || node.tagName}: ${(node.innerText ?? "").replace(/\s+/g, " ").trim()}`);
  });
}

async function openPane(page: Page, button: string, pane: string) {
  // At these widths your ticket at the foot of the room can lie over a name plate, so the plate is pressed directly.
  await page.getByRole("navigation", { name: "Clubhouse rooms" }).getByRole("button", { name: button, exact: true }).dispatchEvent("click");
  await expect(page.getByRole("dialog", { name: pane })).toBeVisible();
  await page.waitForTimeout(400);   // the sheet settles
}

const WEEKS: { label: string; options: Parameters<typeof openClubhouse>[1]; panes: [string, string][] }[] = [
  { label: "a regular week", options: { scenarios: ["live-mixed-locks-survivor"] }, panes: [["The Big Board", "The Big Board"], ["Survivor", "Survivor"], ["Make your picks", "Your ticket"], ["Trophy Room", "Trophy Room"]] },
  { label: "a week with a third pick", options: { scenarios: ["playoff-live"] }, panes: [["The Big Board", "The Big Board"], ["Make your picks", "Your ticket"]] },
  { label: "the Wild Card round", options: { homeExtra: homeResponse("playoff-wildcard"), scenarios: ["playoff-upcoming"] }, panes: [["The Big Board", "The Big Board"], ["Make your picks", "Your ticket"]] },
  { label: "the Bowl Pool", options: { bowl: bowlRead(), homeExtra: BOWL_SEASON }, panes: [["Bowl Pool", "Bowl Pool"]] },
];

for (const [size, viewport] of Object.entries(LARGER)) {
  for (const week of WEEKS) {
    test(`the clubhouse keeps every word whole with larger text, ${week.label}, at ${size}`, async ({ page }) => {
      await openClubhouse(page, { ...week.options, size: viewport });
      await expect(page.getByRole("navigation", { name: "Clubhouse rooms" })).toBeVisible({ timeout: 30_000 });
      for (const [button, pane] of week.panes) {
        await openPane(page, button, pane);
        expect(await cutWords(page), `${pane} at ${size}`).toEqual([]);
        await page.keyboard.press("Escape");
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
      }
    });
  }
}

for (const [size, viewport] of Object.entries(LARGER)) {
  test(`the Big Board's player names are whole with larger text, beside the picks at 320 and over them at 260, at ${size}`, async ({ page }) => {
    await openClubhouse(page, { scenarios: ["live-mixed-locks-survivor"], size: viewport });
    await openPane(page, "The Big Board", "The Big Board");
    const names = page.getByRole("dialog", { name: "The Big Board" }).locator("tbody .club-tote-name");
    await expect(names.first()).toBeVisible();
    for (const name of await names.all()) {
      expect(await name.evaluate((node) => node.scrollWidth <= node.clientWidth + 1), `${await name.innerText()} at ${size}`).toBe(true);
    }
    // At 260 each name has the row to itself, over the picks.
    const [nameBox, pickBox] = await Promise.all([names.first().boundingBox(), page.locator("tbody tr").first().locator(".club-tote-slip, .club-tote-cover").first().boundingBox()]);
    if (size === "zoom-260") expect(pickBox!.y).toBeGreaterThan(nameBox!.y + nameBox!.height - 1);
    else expect(Math.abs(pickBox!.y + pickBox!.height / 2 - (nameBox!.y + nameBox!.height / 2))).toBeLessThan(12);
  });
}

for (const [size, viewport] of Object.entries(LARGER)) {
  test(`with larger text the Big Board and the ticket stay neat, at ${size}`, async ({ page }) => {
    await openClubhouse(page, { scenarios: ["live-mixed-locks-survivor"], size: viewport });
    await expect(page.getByRole("navigation", { name: "Clubhouse rooms" })).toBeVisible({ timeout: 30_000 });
    await page.addStyleTag({ content: still });
    await imagesLoaded(page);
    await expect(page).toHaveScreenshot(`clubhouse-larger-text-room-${size}.png`, { maxDiffPixels: 40 });
    await openPane(page, "The Big Board", "The Big Board");
    await expect(page).toHaveScreenshot(`clubhouse-larger-text-big-board-${size}.png`, { maxDiffPixels: 40 });
    await page.getByRole("dialog", { name: "The Big Board" }).getByRole("button", { name: "Ticket", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Your ticket" })).toBeVisible();
    await holdStill(page);
    await expect(page).toHaveScreenshot(`clubhouse-larger-text-ticket-${size}.png`, { maxDiffPixels: 40 });
  });
}
