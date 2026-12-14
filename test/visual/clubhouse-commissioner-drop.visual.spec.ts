import { expect, test } from "@playwright/test";
import { openClubhouse } from "./clubhouse-helpers";
import { commissionerApi } from "./commissioner-fixtures.mjs";

// The Commissioner's wheel and the Treasurer drop down from the top of the clubhouse (owner, 2026-12-13), never a page of their own.
test("Commissioner and Treasurer in the name menu drop down from the top of the clubhouse, and go back up", async ({ page }) => {
  await openClubhouse(page, { homeExtra: { isCommissioner: true } });
  await page.route("**/api/admin/operations-map**", (route) => route.fulfill({ json: (commissionerApi("healthy") as Record<string, unknown>)["admin/operations-map"] }));
  for (const [item, inside] of [["Commissioner", /running smoothly|Game day/], ["Treasurer", /players owe|Everyone has paid/]] as const) {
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

test("a player who is not the Commissioner gets no Treasurer in the menu and nothing at #treasurer", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#treasurer", commissioner: false });
  await page.getByRole("button", { name: "Tyler", exact: true }).first().click({ timeout: 30_000 });
  await expect(page.getByRole("menuitem", { name: "Treasurer" })).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "Treasurer" })).toHaveCount(0);
});
