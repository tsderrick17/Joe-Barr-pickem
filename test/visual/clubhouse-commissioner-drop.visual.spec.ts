import { expect, test } from "@playwright/test";
import { openClubhouse } from "./clubhouse-helpers";
import { commissionerApi } from "./commissioner-fixtures.mjs";

// The Commissioner's wheel and the Treasurer drop down from the top of the clubhouse (owner, 2026-12-13), never a page of their own.
test("Commissioner and Treasurer in the name menu drop down from the top of the clubhouse, and go back up", async ({ page }) => {
  await openClubhouse(page, { homeExtra: { isCommissioner: true } });
  await page.route("**/api/admin/operations-map**", (route) => route.fulfill({ json: (commissionerApi("healthy") as Record<string, unknown>)["admin/operations-map"] }));
  await page.route("**/api/treasurer", (route) => route.fulfill({ json: { book: [{ id: "p1", name: "Earl", paid: { pickem: false, survivor: true, bowl: null } }], paidOut: { pickem: false, survivor: false, bowl: false } } }));
  for (const [item, inside] of [["Commissioner", /running smoothly|Game day/], ["Treasurer", /player owes|Everyone has paid/]] as const) {
    await page.getByRole("button", { name: "Tyler", exact: true }).first().click({ timeout: 30_000 });
    await page.getByRole("menuitem", { name: item }).click();
    const sheet = page.getByRole("dialog", { name: item });
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText(inside, { timeout: 30_000 });
    await expect(page).toHaveURL(new RegExp(`/clubhouse#${item.toLowerCase()}$`));   // still the clubhouse
    // pinned to the top edge, its handle at the bottom
    const box = (await sheet.locator(":scope > .cw-sheet-body").boundingBox())!;
    expect(box.y).toBeLessThanOrEqual(1);
    const handle = (await sheet.locator(":scope > .cw-sheet-body > .cw-handle").boundingBox())!;
    expect(handle.y).toBeGreaterThan(box.y + box.height - 40);
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(page).toHaveURL(/\/clubhouse$/);
  }
});

// Owner, 2026-12-13: the Commissioner's pages come down in the clubhouse too, never a page of their own.
test("a spoke on the dropped-down wheel opens its page in the same drop-down, and Wheel goes back", async ({ page }) => {
  await openClubhouse(page, { homeExtra: { isCommissioner: true } });
  const api = commissionerApi("healthy") as Record<string, unknown>;
  await page.route("**/api/admin/**", (route) => { const path = new URL(route.request().url()).pathname.replace(/^\/api\//, ""); return path in api ? route.fulfill({ json: api[path] }) : route.fulfill({ status: 204, body: "" }); });
  await page.getByRole("button", { name: "Tyler", exact: true }).first().click({ timeout: 30_000 });
  await page.getByRole("menuitem", { name: "Commissioner" }).click();
  const sheet = page.getByRole("dialog", { name: "Commissioner" });
  await expect(sheet).toContainText("running smoothly", { timeout: 30_000 });
  await sheet.getByRole("link", { name: /^Health/ }).or(sheet.getByRole("button", { name: /^Health/ })).first().click();
  await expect(sheet.getByRole("heading", { name: "Health", level: 1 })).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/clubhouse#commissioner$/);   // never left the clubhouse
  await sheet.getByRole("button", { name: /Wheel/ }).click();
  await expect(sheet).toContainText("running smoothly");
});

test("a player who is not the Commissioner gets no Treasurer in the menu and nothing at #treasurer", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#treasurer", commissioner: false });
  await page.getByRole("button", { name: "Tyler", exact: true }).first().click({ timeout: 30_000 });
  await expect(page.getByRole("menuitem", { name: "Treasurer" })).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "Treasurer" })).toHaveCount(0);
});
