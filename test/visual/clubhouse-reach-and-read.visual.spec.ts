// Easy to reach and easy to read (audit A2 + A3, 2026-12-11). Every small clubhouse control is 44 tall to the finger, however small it
// looks (the sheet's thin pull handle is left as it is: a sheet also closes by a tap above it or a drag anywhere on it); "OUT" and the names of players who are out still read at 4.5:1, by day and by night.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { bowlRead, openClubhouse } from "./clubhouse-helpers";

const BOWL_SEASON = { survivorComplete: true, survivorChampionName: "Walt", survivorCrownedAt: "2026-09-20T12:00:00Z", serverTime: "2026-12-10T18:00:00Z" };

/** How tall a control is to the finger: from its middle, how far up and down a press still lands on it (its unseen edges included). */
async function reach(control: Locator) {
  await control.scrollIntoViewIfNeeded();
  return control.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const middle = box.top + box.height / 2;
    const lands = (y: number) => { const hit = document.elementFromPoint(x, y); return Boolean(hit && (hit === node || node.contains(hit) || hit.contains(node) && hit.tagName === "LABEL")); };
    let top = middle, bottom = middle;
    while (top > 0 && lands(top - 1)) top -= 1;
    while (bottom < innerHeight && lands(bottom + 1)) bottom += 1;
    return Math.round(bottom - top + 1);
  });
}

/** The contrast of a piece of text against what is behind it, its own see-through colour laid over that. */
function contrast(text: Locator) {
  return text.evaluate((node) => {
    const parse = (value: string) => (value.match(/[\d.]+/g) ?? []).map(Number);
    let back = [0, 0, 0];
    for (let at: Element | null = node; at; at = at.parentElement) {
      const [r, g, b, a = 1] = parse(getComputedStyle(at).backgroundColor);
      if (a > 0) { back = [r, g, b]; break; }
    }
    const [r, g, b, a = 1] = parse(getComputedStyle(node).color);
    const ink = [r, g, b].map((value, index) => value * a + back[index] * (1 - a));
    const light = (rgb: number[]) => { const [lr, lg, lb] = rgb.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb; };
    const [hi, lo] = [light(ink), light(back)].sort((p, q) => q - p);
    return (hi + 0.05) / (lo + 0.05);
  });
}

async function openPane(page: Page, button: string, pane: string) {
  await page.getByRole("navigation", { name: "Clubhouse rooms" }).getByRole("button", { name: button, exact: true }).click();
  await expect(page.getByRole("dialog", { name: pane })).toBeVisible();
  await page.waitForTimeout(400);   // the sheet settles
}

test("every small clubhouse control is 44 tall to the finger", async ({ page }) => {
  await openClubhouse(page, { scenarios: ["live-mixed-locks-survivor"] });
  await expect(page.getByRole("navigation", { name: "Clubhouse rooms" })).toBeVisible({ timeout: 30_000 });
  const heights: Record<string, number> = {};
  heights["day/night"] = await reach(page.locator(".mobile-account-nav .theme-toggle"));
  heights["Classic view"] = await reach(page.locator(".mobile-account-nav .view-switch"));
  heights["Tuck your ticket away"] = await reach(page.getByRole("button", { name: "Tuck your ticket away" }));
  await openPane(page, "Make your picks", "Your ticket");
  const ticket = page.getByRole("dialog", { name: "Your ticket" });
  heights["Pick'em half"] = await reach(ticket.locator(".club-seg button").first());
  heights["Survivor half"] = await reach(ticket.locator(".club-seg button").last());
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await openPane(page, "Notifications", "Notifications");
  heights["notification switch"] = await reach(page.getByRole("dialog", { name: "Notifications" }).getByRole("switch").first());
  for (const [name, height] of Object.entries(heights)) expect(height, name).toBeGreaterThanOrEqual(44);
});

test("the Bowl Pool's Picks and Sheet are 44 tall to the finger", async ({ page }) => {
  await openClubhouse(page, { bowl: bowlRead(), homeExtra: BOWL_SEASON });
  await openPane(page, "Bowl Pool", "Bowl Pool");
  const view = page.getByRole("group", { name: "Bowl Pool view" });
  for (const button of await view.getByRole("button").all()) expect(await reach(button), await button.innerText()).toBeGreaterThanOrEqual(44);
});

for (const theme of ["day", "night"]) {
  test(`"OUT" and the names of players who are out read at 4.5:1 or better, by ${theme}`, async ({ page }) => {
    await openClubhouse(page, { theme, scenarios: ["live-mixed-locks-survivor"] });
    await openPane(page, "The Big Board", "The Big Board");
    const board = page.getByRole("dialog", { name: "The Big Board" });
    await expect(board.locator(".club-tote-out").first()).toBeVisible();
    for (const out of await board.locator(".club-tote-out").all()) expect(await contrast(out)).toBeGreaterThanOrEqual(4.5);
    await page.keyboard.press("Escape");
    await openPane(page, "Survivor", "Survivor");
    const table = page.getByRole("dialog", { name: "Survivor" });
    const names = table.locator("tr.is-out .club-survivor-name");
    await expect(names.first()).toBeVisible();
    for (const name of await names.all()) expect(await contrast(name), await name.innerText()).toBeGreaterThanOrEqual(4.5);
    for (const out of await table.locator(".club-tote-out").all()) expect(await contrast(out)).toBeGreaterThanOrEqual(4.5);
  });
}
