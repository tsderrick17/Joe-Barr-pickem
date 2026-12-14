import { expect, test, type Page } from "@playwright/test";
import { bowlRead, openClubhouse } from "./clubhouse-helpers";

/**
 * Readability (UX audit 2026-12-13): on a phone, every word a player sees (even one hidden from screen readers because it is said another way) in the clubhouse is at least 12 px, and every control a finger uses is
 * at least 44 x 44 px to the finger (an invisible layer reaches past a small control's edges; nothing looks bigger). Checked on the room and every pop-up.
 */
const PANES = ["", "standings", "slate", "survivor", "bowl", "trophies", "rules", "notifications", "snapshot"];

/** The words on screen under 12 px: each element's own text wherever it shows on screen (not the screen-reader-only words, nor the room's little video boards, drawn as part of the picture). */
const smallWords = (page: Page) => page.evaluate(() => {
  const found: string[] = [];
  const scopes = [document.querySelector("[role=dialog]"), document.querySelector(".site-nav"), document.querySelector(".club-room-ticket, .slip")].filter(Boolean) as Element[];
  for (const scope of scopes.length ? scopes : [document.body]) for (const element of scope.querySelectorAll<HTMLElement>("*")) {
    const box = element.getBoundingClientRect(), style = getComputedStyle(element);
    if (!box.width || !box.height || style.visibility === "hidden" || Number(style.opacity) === 0 || element.closest(".sr-only, .club-room-screen")) continue;
    const words = [...element.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim()).map((node) => node.textContent!.trim()).join(" ");
    if (words && parseFloat(style.fontSize) < 12) found.push(`${style.fontSize} "${words.slice(0, 30)}"`);
  }
  return [...new Set(found)];
});

/** The controls a finger misses 21 px from its centre (up, down, left or right): the page's hit test, so anything clipping a layer counts too. */
const smallTargets = (page: Page) => page.evaluate(() => {
  const found: string[] = [];
  const scopes = [document.querySelector("[role=dialog]"), document.querySelector(".site-nav")].filter(Boolean) as Element[];
  for (const scope of scopes) for (const control of scope.querySelectorAll<HTMLElement>("button, a[href], select, [role=tab]")) {
    const box = control.getBoundingClientRect();
    if (!box.width || !box.height || control.closest("[aria-hidden=true], .sr-only") || getComputedStyle(control).visibility === "hidden") continue;
    if (box.width >= 44 && box.height >= 44) continue;
    const x = box.left + box.width / 2, y = box.top + box.height / 2;
    const reach = [[x, y - 21], [x, y + 21], [x - 21, y], [x + 21, y]].filter(([px, py]) => px >= 0 && py >= 0 && px < innerWidth && py < innerHeight);
    const missed = reach.filter(([px, py]) => { const hit = document.elementFromPoint(px, py); return !hit || !(control.contains(hit) || hit.contains(control) && hit === control); });
    if (missed.length) found.push(`${Math.round(box.width)}x${Math.round(box.height)} ${(control.getAttribute("aria-label") ?? control.textContent ?? "").trim().slice(0, 30)}`);
  }
  return [...new Set(found)];
});

for (const pane of PANES) test(`readable on a phone: ${pane || "the room"}`, async ({ page }) => {
  await openClubhouse(page, { at: `/clubhouse${pane ? `#${pane}` : ""}`, ...(pane === "bowl" ? { bowl: bowlRead() } : {}) });
  if (pane) await expect(page.getByRole("dialog")).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(800);
  expect(await smallWords(page), "words under 12 px").toEqual([]);
  if (pane) expect(await smallTargets(page), "controls under 44 px to the finger").toEqual([]);
});
