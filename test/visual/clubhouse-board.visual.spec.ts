// The board's sheet: the Big Board, Survivor, the year and week lists, playoffs, chat and how every pop-up behaves.
import { expect, test } from "@playwright/test";
import { holdStill } from "./images-loaded";
import { homeResponse } from "./standings-fixtures.mjs";
import { SIZES, openClubhouse, openPastSeason } from "./clubhouse-helpers";


test("every thing in the room opens its pop-up over it, on the real week, and the way back is always there", async ({ page }) => {
  await openClubhouse(page);
  const room = page.getByRole("navigation", { name: "Clubhouse rooms" });
  await expect(room).toBeVisible({ timeout: 30_000 });
  // The room is one screen: the page does not scroll, and no chat sits under it.
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe("hidden");
  await expect(page.locator(".pool-chat-dock")).toHaveCount(0);
  // No sample players: the boards show the fixture's league and week.
  await expect(page.locator(".club-room-screen.is-board header")).not.toContainText("WEEK 10");
  await expect(page.locator(".club-ticker p").first()).toBeVisible();
  await expect(page.getByText("You must choose a week")).toHaveCount(0);
  const opens = async (button: string, pane: string, inside: RegExp | string) => {
    await room.getByRole("button", { name: button, exact: true }).click();
    const popup = page.getByRole("dialog", { name: pane });
    await expect(popup).toBeVisible();
    await expect(popup).toContainText(inside, { timeout: 30_000 });
    await popup.getByRole("button", { name: "Close", exact: true }).click();
    await expect(popup).toHaveCount(0);
    await expect(page).toHaveURL(/\/clubhouse$/);
  };
  await opens("The Big Board", "The Big Board", /GARY/);
  await opens("Survivor", "Survivor", /GARY/);
  await opens("Trophy Room", "Trophy Room", /Pennants|No champions yet|20\d\d/);
  await opens("Rulebook", "Rulebook", /Rulebook/);
  // The games board in the room opens the same board with your ticket ready.
  await room.getByRole("button", { name: "Make your picks", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Your ticket" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: /YOUR TICKET/ }).click();
  await expect(page.getByRole("dialog", { name: "Your ticket" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await room.getByRole("button", { name: "Pool chat", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Pool chat" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Pool chat" })).toBeHidden();
});

test("the open pop-up has its own address: back closes it, a reload reopens it, a link to another page opens that pop-up in place", async ({ page }) => {
  await openClubhouse(page);
  const room = page.getByRole("navigation", { name: "Clubhouse rooms" });
  await expect(room).toBeVisible({ timeout: 30_000 });
  await room.getByRole("button", { name: "The Big Board", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "The Big Board" })).toBeVisible();
  await expect(page).toHaveURL(/\/clubhouse#standings$/);
  await page.goBack();   // the phone's back gesture
  await expect(page).toHaveURL(/\/clubhouse$/);
  await expect(page.getByRole("dialog", { name: "The Big Board" })).toHaveCount(0);
  await expect(room).toBeVisible();
  // The second bar of tabs under the header has no place in the clubhouse. The games board opens the board with your ticket ready, in place;
  // the Survivor table opens from the board and goes back to the room in one step.
  await expect(page.locator(".mobile-primary-nav")).toBeHidden();
  await room.getByRole("button", { name: "Make your picks", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Your ticket" })).toBeVisible();
  await expect(page).toHaveURL(/\/clubhouse#slate$/);
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await room.getByRole("button", { name: "The Big Board", exact: true }).click();
  const tabs = page.getByRole("dialog", { name: "The Big Board" }).getByRole("navigation", { name: "Board" });
  await expect(tabs.locator("[aria-current=page]")).toHaveText("Big Board");
  await tabs.getByRole("button", { name: "Survivor" }).click();
  await expect(page.getByRole("dialog", { name: "Survivor" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "The Big Board" })).toHaveCount(0);
  await expect(page).toHaveURL(/\/clubhouse#survivor$/);
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // A pop-up can be linked to and reloaded.
  await page.goto("/clubhouse#slate");
  await expect(page.getByRole("dialog", { name: "Your ticket" })).toBeVisible({ timeout: 30_000 });
});

for (const [label, size, theme] of [["phone-390", SIZES["phone-390"], "day"], ["phone-390", SIZES["phone-390"], "night"], ["desktop-1280", SIZES["desktop-1280"], "day"]] as const) {
  test(`the Notifications pop-up looks like the clubhouse, at ${label} by ${theme}`, async ({ page }) => {
    await openClubhouse(page, { at: "/clubhouse#notifications", theme, size });
    const sheet = page.getByRole("dialog", { name: "Notifications" });
    await expect(sheet.getByText("Send me pool emails")).toBeVisible({ timeout: 30_000 });
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
    await holdStill(page);
    await expect(page).toHaveScreenshot(`clubhouse-notifications-${theme}-${label}.png`, { maxDiffPixels: 40 });
  });
}

test("on a computer the year sits just left of the week on the Big Board, an earlier season included", async ({ page }) => {
  const { board } = await openPastSeason(page, SIZES["desktop-1280"]);
  await board.getByLabel("Change season").selectOption("2025");
  await expect(board.locator(".lab-tote-year span")).toHaveText(/^2025/);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("clubhouse-history-big-board-desktop-1280.png", { maxDiffPixels: 60 });
});

test("the Survivor pop-up shows the whole table", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#survivor", homeExtra: { showSurvivorStandings: false, hideSurvivorEliminatedRows: true } });
  const popup = page.getByRole("dialog", { name: "Survivor" });
  await expect(popup).toBeVisible({ timeout: 30_000 });
  const table = popup.getByRole("region", { name: /Survivor Table/ });
  await expect(table).toBeVisible();
  await expect(table).toContainText("GARY");   // a player's own "hide" choices never blank or thin this view (and the board writes names in capitals)
});

test("the Survivor pop-up wears the Big Board's housing, under the board's switch, a ring round each week's team and the out players dimmed, not crossed off", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#survivor" });
  const popup = page.getByRole("dialog", { name: "Survivor" });
  await expect(popup.locator(".club-tote.club-survivor-tote")).toBeVisible({ timeout: 30_000 });
  await expect(popup.locator(".survivor-ledger")).toHaveCount(0);   // not the classic ledger
  // The board's switch: Survivor is the lit one here, and Big Board and Ticket are the ways across.
  await expect(popup.locator(".club-deck-tabs [aria-current=page]")).toHaveText("Survivor");
  await expect(popup.locator(".club-deck-tabs > *")).toHaveText(["Bowl Pool", "Survivor", "Big Board", "Ticket"]);
  // A player who is out is dimmed (never crossed off), their lost week is the red ring, and the players still in say IN.
  await expect(popup.locator("tbody tr.is-out").first()).toBeVisible();
  expect(await popup.locator("tbody tr.is-out").first().locator("th").evaluate((cell) => getComputedStyle(cell).textDecorationLine)).toBe("none");
  await expect(popup.locator(".club-tote-logo.is-l").first()).toBeVisible();
  await expect(popup.locator("tbody tr:not(.is-out) .club-tote-in").first()).toHaveText("IN");
  // Your own row is marked, and the names and status stay put while the weeks scroll sideways.
  await expect(popup.locator("tbody tr.is-you")).toHaveCount(1);
  const scroll = popup.getByRole("region", { name: /Survivor Table/ });
  const place = () => scroll.locator("tbody tr").first().locator("th").evaluate((cell) => Math.round(cell.getBoundingClientRect().left));
  const before = await place();
  await scroll.evaluate((node) => { node.scrollLeft = 300; });
  expect(await place()).toBe(before);
  // The Big Board tab goes across to the board, in the same place.
  await popup.locator(".club-deck-tabs").getByRole("button", { name: "Big Board" }).click();
  await expect(page.getByRole("dialog", { name: "The Big Board" })).toBeVisible();
  await expect(page).toHaveURL(/\/clubhouse#standings$/);
});

test("on a phone the Survivor table shows five weeks without scrolling", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#survivor", size: SIZES["phone-390"] });
  const scroll = page.getByRole("dialog", { name: "Survivor" }).getByRole("region", { name: /Survivor Table/ });
  await expect(scroll).toBeVisible({ timeout: 30_000 });
  const weeks = await scroll.locator("thead th").count() - 2;
  expect(weeks).toBeGreaterThanOrEqual(5);
  const fits = await scroll.evaluate((node, shown) => {
    const cells = [...node.querySelectorAll("thead th")];
    const last = cells[Math.min(cells.length - 1, 1 + shown)].getBoundingClientRect(), box = node.getBoundingClientRect();
    node.scrollLeft = 0;
    return cells[Math.min(cells.length - 1, 1 + shown)].getBoundingClientRect().right <= box.right + 1 && last.width > 0;
  }, 5);
  expect(fits).toBe(true);
});

test("once Survivor is decided its table has no week after the last one played", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#survivor", homeExtra: { survivorComplete: true, survivorChampionName: "Walt", survivorCrownedAt: "2026-10-01T12:00:00Z" } });
  const scroll = page.getByRole("dialog", { name: "Survivor" }).getByRole("region", { name: /Survivor Table/ });
  await expect(scroll).toBeVisible({ timeout: 30_000 });
  const weeks = await scroll.locator("thead th").evaluateAll((cells) => cells.slice(2).map((cell) => Number(cell.textContent)));
  const picked = await scroll.locator("tbody tr").evaluateAll((rows) => Math.max(0, ...rows.map((row) => [...row.querySelectorAll("td")].slice(1).reduce((last, cell, index) => (cell.children.length ? index + 1 : last), 0))));
  expect(weeks.at(-1)).toBe(picked);
});

test("Survivor shows only the weeks played so far and the next one, and opens on the latest week, not week 1", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#survivor", size: SIZES["phone-390"] });
  const popup = page.getByRole("dialog", { name: "Survivor" });
  const scroll = popup.getByRole("region", { name: /Survivor Table/ });
  await expect(scroll).toBeVisible({ timeout: 30_000 });
  const weeks = await scroll.locator("thead th").evaluateAll((cells) => cells.slice(2).map((cell) => Number(cell.textContent)));
  const picked = await scroll.locator("tbody tr").evaluateAll((rows) => Math.max(0, ...rows.map((row) => [...row.querySelectorAll("td")].slice(1).reduce((last, cell, index) => (cell.children.length ? index + 1 : last), 0))));
  expect(weeks.at(-1)).toBeLessThan(18);
  expect(weeks.at(-1)).toBe(picked + 1);
  // Scrolled all the way along, so the latest week is in view.
  await expect.poll(() => scroll.evaluate((node) => node.scrollWidth - node.clientWidth - node.scrollLeft)).toBeLessThanOrEqual(1);
});

test("the ticker keeps each game's spread on its card once the game is over, beside the final score; a game still to play shows just its line", async ({ page }) => {
  await openClubhouse(page, { scenarios: ["complete-survivor"], size: SIZES["desktop-1280"] });
  const cards = page.locator(".club-room-screen.is-spreads p");
  await expect(cards.first()).toBeVisible({ timeout: 30_000 });
  const done = cards.first().locator("span.is-final").first();
  expect(await done.locator("i").innerText()).toMatch(/^([+-]\d+(\.\d)?|PK)$/);   // its line
  expect(await done.locator("em").innerText()).toMatch(/^\d+$/);                   // and its final score
  await expect(page.locator(".club-room-screen.is-spreads p > span:not(.is-final) i")).toHaveCount(0);
});

test("a pop-up has no X: sliding it down, tapping its handle or the space above it puts it away, and each one slides closed", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#rules" });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const sheet = page.getByRole("dialog", { name: "Rulebook" });
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  const handle = sheet.getByRole("button", { name: "Close" });
  await expect(sheet.locator(".cw-close")).toHaveCount(0);
  await expect(handle.locator("svg")).toHaveCount(0);   // the handle is a small bar, not an X
  // What the sheet did once told to go: stayed open while it was marked leaving and its paper was moved down. Watched as it happens (a
  // slow machine can finish the quarter-second slide before a test could look), then read back once the sheet is gone.
  const watch = () => sheet.evaluate((dialog) => {
    const seen = { open: false, leaving: false, moved: false };
    (window as unknown as { slid: typeof seen }).slid = seen;
    const body = dialog.querySelector(".cw-sheet-body") as HTMLElement;
    const look = () => { if ((dialog as HTMLDialogElement).open && dialog.classList.contains("is-leaving") && body.style.transform.startsWith("translateY(")) Object.assign(seen, { open: true, leaving: true, moved: true }); };
    new MutationObserver(look).observe(dialog, { attributes: true, subtree: true, attributeFilter: ["class", "style"] });
  });
  const sliding = async () => { await expect(sheet).toHaveCount(0); return page.evaluate(() => (window as unknown as { slid: unknown }).slid); };
  // A fresh load each time: going to the same page with only a new #hash is not a real load, and could race the sheet just put away.
  // The closed sheet first takes #rules off the address (after its slide), so that is waited for; then the page is left and loaded fresh,
  // since a same-page #hash change, or a reload racing the sheet's own address change, could land on /clubhouse with no sheet.
  const reopen = async () => {
    await expect(page).toHaveURL(/\/clubhouse$/);
    await page.goto("about:blank");
    await page.goto("/clubhouse#rules");
    await expect(sheet).toBeVisible({ timeout: 30_000 });
  };
  // The handle.
  await watch();
  await handle.evaluate((button) => (button as HTMLButtonElement).click());
  expect(await sliding()).toEqual({ open: true, leaving: true, moved: true });
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(/\/clubhouse$/);
  // The small empty space above the sheet.
  await reopen();
  await watch();
  await page.mouse.click(195, 6);
  expect(await sliding()).toEqual({ open: true, leaving: true, moved: true });
  await expect(sheet).toHaveCount(0);
  // Escape.
  await reopen();
  await watch();
  await page.keyboard.press("Escape");
  expect(await sliding()).toEqual({ open: true, leaving: true, moved: true });
  await expect(sheet).toHaveCount(0);
});

test("sliding a pop-up down with a finger follows the finger, springs back when it is short or sideways, and slides closed when it goes far enough", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#rules" });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const sheet = page.getByRole("dialog", { name: "Rulebook" });
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  // A finger from (x0, y0) to (x1, y1) on the sheet; reports what the sheet looks like before the finger lifts, and just after.
  const swipe = (x0: number, y0: number, x1: number, y1: number) => sheet.evaluate((dialog, [fx0, fy0, fx1, fy1]) => {
    const body = dialog.querySelector(".cw-sheet-body") as HTMLElement;
    const touch = (x: number, y: number) => new Touch({ identifier: 1, target: body, clientX: x, clientY: y });
    const send = (type: string, x: number | null, y: number) => body.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: x === null ? [] : [touch(x, y)], changedTouches: [touch(x ?? 0, y)] }));
    send("touchstart", fx0, fy0);
    for (let step = 1; step <= 10; step += 1) send("touchmove", fx0 + ((fx1 - fx0) * step) / 10, fy0 + ((fy1 - fy0) * step) / 10);
    const held = body.style.transform;
    send("touchend", null, fy1);
    return { held, leaving: dialog.classList.contains("is-leaving"), after: body.style.transform };
  }, [x0, y0, x1, y1] as const);
  // Across, and across and a little down: the sheet does not move (a swipe along something in it is that thing's).
  expect(await swipe(300, 400, 100, 420)).toEqual({ held: "", leaving: false, after: "" });
  // Down, but short: it follows the finger, then springs back.
  expect(await swipe(200, 300, 200, 360)).toEqual({ held: "translateY(60px)", leaving: false, after: "" });
  await expect(sheet).toBeVisible();
  // Down far enough: it follows the finger, then slides the rest of the way and closes.
  const far = await swipe(200, 300, 200, 480);
  expect(far.held).toBe("translateY(180px)");
  expect(far.leaving).toBe(true);
  await expect(sheet).toHaveCount(0);
});

test("tapping the chalkboard opens the Season Snapshot and tapping the bottles behind the bar opens Pool chat, on a desktop and a phone", async ({ page }) => {
  for (const size of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    await openClubhouse(page);
    const room = page.getByRole("navigation", { name: "Clubhouse rooms" });
    for (const [spot, dialog] of [["Chalkboard: open Season Snapshot", "Season Snapshot"], ["Bottles on the back bar: open Pool chat", "Pool chat"]] as const) {
      const target = room.getByRole("button", { name: spot });
      await expect(target).toBeVisible({ timeout: 30_000 });
      const box = (await target.boundingBox())!;
      // A tap in the middle of the picture's thing (not on a plate) reaches it: nothing else is on top there.
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(page.getByRole("dialog", { name: dialog })).toBeVisible({ timeout: 30_000 });
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog", { name: dialog })).toBeHidden();
    }
  }
});

test("the pool chat wears the Big Board's housing and opens already full, read ahead while the room was up", async ({ page }) => {
  await openClubhouse(page);
  let reads = 0;
  await page.route("**/api/pool-chat**", (route) => { reads += 1; return route.fulfill({ json: { messages: [{ id: "m1", playerName: "Connor", body: "Bills by a million", createdAt: "2026-11-15T18:00:00Z", isDeleted: false, isModerator: false, canDelete: false }] } }); });
  await page.reload();
  await expect.poll(() => reads).toBeGreaterThan(0);   // read ahead, before the chat is opened
  await page.goto("/clubhouse#chat");
  const chat = page.getByRole("dialog", { name: "Pool chat" });
  await expect(chat.locator(".club-tote.club-chat")).toBeVisible({ timeout: 30_000 });
  await expect(chat.locator(".pool-chat-message")).toContainText("Bills by a million");
  await expect(chat.getByText("Opening chat...")).toHaveCount(0);
});

test("the room's Big Board keeps the leader on its top line and turns a page of standings every 8 seconds", async ({ page }) => {
  await openClubhouse(page);
  const board = page.locator(".club-room-screen.is-board");
  await expect(board.locator("header")).toContainText("1/2", { timeout: 30_000 });
  const leader = await board.locator(".club-room-leader").textContent();
  await page.clock.runFor(7_000);
  await expect(board.locator("header")).toContainText("1/2");   // not yet: a page stays up the full 8 seconds
  await page.clock.runFor(1_000);
  await expect(board.locator("header")).toContainText("2/2");
  await expect(board.locator(".club-room-leader")).toHaveText(leader!);
  // The leader's name starts where every other name on the board does.
  const starts = await board.evaluate((node) => [node.querySelector(".club-room-leader span")!, ...node.querySelectorAll("li > span")].map((name) => Math.round(name.getBoundingClientRect().left)));
  expect(new Set(starts).size, "one left edge for every name").toBe(1);
  await page.clock.runFor(8_000);
  await expect(board.locator("header")).toContainText("1/2");
});

test("three players level at the top: the room's board says a 3-way tie on its top line and lists all three as T1, and the Big Board shows them level", async ({ page }) => {
  const home = homeResponse("regular-in");
  const top = Math.max(...home.rows.map((row: { wins: number }) => row.wins));
  const rows = home.rows.map((row: { wins: number }, index: number) => (index < 3 ? { ...row, wins: top } : row));
  await openClubhouse(page, { homeExtra: { rows } });
  const board = page.locator(".club-room-screen.is-board");
  await expect(board.locator(".club-room-leader")).toContainText("3-WAY TIE", { timeout: 30_000 });
  await expect(board.locator("li i").filter({ hasText: /^T1$/ })).toHaveCount(3);
  await page.addStyleTag({ content: "*, *::before, *::after { animation: none !important; transition: none !important; }" });
  await expect(board).toHaveScreenshot("clubhouse-board-tie-phone-390.png", { maxDiffPixels: 80 });
  await page.goto("/clubhouse#standings");
  const sheet = page.locator(".club-tote:not(.club-survivor-tote)").first();
  await expect(sheet.locator("tbody tr").first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect(sheet).toHaveScreenshot("clubhouse-bigboard-tie-phone-390.png", { maxDiffPixels: 60 });
});

for (const [label, size] of [["phone-390", SIZES["phone-390"]], ["desktop-1280", SIZES["desktop-1280"]]] as const) {
  test(`Pick'em / Survivor and Pool action share one row at the right edge of the games, and the knob slides to the half tapped, ${label}`, async ({ page }) => {
    await openClubhouse(page, { size, scenarios: ["upcoming-unpicked"], at: "/clubhouse#slate" });
    const form = page.getByRole("dialog", { name: "Your ticket" });
    const seg = form.getByRole("group", { name: "What to pick" });
    await expect(seg).toBeVisible({ timeout: 30_000 });
    const edges = await form.evaluate((node) => {
      const box = (el: Element | null) => { const rect = el!.getBoundingClientRect(); return { left: rect.left, right: rect.right, mid: (rect.top + rect.bottom) / 2 }; };
      return { seg: box(node.querySelector(".club-seg")), filter: box(node.querySelector(".club-pool-filter")), games: box(node.querySelector(".club-window-part > ol")) };
    });
    expect(Math.abs(edges.seg.mid - edges.filter.mid)).toBeLessThan(1);   // one row, centred on each other
    expect(edges.seg.right).toBeLessThan(edges.filter.left);             // side by side, never overlapping
    expect(edges.seg.left).toBeGreaterThanOrEqual(edges.games.left - 1);   // inside the games' width
    expect(Math.abs(edges.filter.right - edges.games.right)).toBeLessThan(1);   // ending where the games end
    // Both halves of the slider are the same width, and tapping Survivor moves the knob under it.
    const halves = await seg.getByRole("button").evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().width)));
    expect(halves[0]).toBe(halves[1]);
    const cramped = await form.locator(".club-ticket-switches button").evaluateAll((nodes) => nodes.filter((node) => { const outer = node.getBoundingClientRect(), range = document.createRange(); range.selectNodeContents(node); const inner = range.getBoundingClientRect(); return inner.left < outer.left + 2 || inner.right > outer.right - 2; }).map((node) => node.textContent));
    expect(cramped).toEqual([]);   // every name and count fits inside its half
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
    await seg.getByRole("button", { name: /^Survivor/ }).click();
    await expect(seg.getByRole("button", { name: /^Survivor/ })).toHaveAttribute("aria-pressed", "true");
    const knob = await form.evaluate((node) => { const k = node.querySelector(".club-seg-knob")!.getBoundingClientRect(); const s = node.querySelector(".club-seg button:last-of-type")!.getBoundingClientRect(); return [k.left - s.left, k.right - s.right]; });
    for (const gap of knob) expect(Math.abs(gap)).toBeLessThan(3);
    if (label === "phone-390") {
      await page.evaluate(() => document.fonts.ready);
      await expect(form.locator(".club-ticket-switches")).toHaveScreenshot("clubhouse-ticket-switches-phone-390.png", { maxDiffPixels: 20 });
    }
  });

}

test("on a desktop the Survivor table shows at least six weeks, and a week nobody played is plain felt", async ({ page }) => {
  // Survivor decided in week 5: a phone shows the five weeks played, a desktop a sixth, empty column beside them.
  await openClubhouse(page, { size: SIZES["desktop-1280"], at: "/clubhouse#survivor", homeExtra: { survivorComplete: true, survivorChampionPlayerId: "p0", survivorChampionName: "Gary", survivorRows: homeResponse("regular-out").survivorRows } });
  const table = page.locator(".club-survivor-scroll");
  await expect(table.locator("thead th")).toHaveCount(2 + 6, { timeout: 30_000 });
  await expect(table.locator("tbody tr").first().locator("td.is-blank")).toHaveCount(1);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("clubhouse-survivor-six-weeks-desktop-1280.png", { maxDiffPixels: 60 });
});

test("the Survivor table: your row tinted with a gold edge, a loss a thin slash over the logo, the weeks after a player is out left blank", async ({ page }) => {
  await openClubhouse(page, { homeExtra: { survivorRows: homeResponse("regular-out").survivorRows } });
  const room = page.getByRole("navigation", { name: "Clubhouse rooms" });
  await room.getByRole("button", { name: "Survivor", exact: true }).click({ timeout: 30_000 });
  const table = page.locator(".club-survivor-scroll");
  await expect(table.locator("tr.is-you")).toHaveCount(1);
  await expect(table.locator("tr.is-you td.is-blank").first()).toBeVisible();
  await expect(table.locator("tr.is-out td.is-blank")).not.toHaveCount(0);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("clubhouse-survivor-table-out-phone-390.png", { maxDiffPixels: 60 });
});

// Extra picks (owner, 2026-11-29): the Commissioner's way to make something right. The Big Board grows a Pick 3 column in a week when anyone
// has one, and only those players have a place in it; the bar says an extra is there, never that one is owed.
for (const [label, size] of Object.entries(SIZES)) {
  test(`an extra pick gives the Big Board a Pick 3 column for those who have one (${label})`, async ({ page }) => {
    await openClubhouse(page, { size, at: "/clubhouse#standings", homeExtra: { extraPicks: { p2: 1, p0: 1 } } });   // you (Tyler) and Gary
    const sheet = page.getByRole("dialog", { name: "The Big Board" });
    await expect(sheet).toBeVisible({ timeout: 30_000 });
    await expect(sheet.locator("thead th")).toContainText(["W", "PLAYER", "PICK 1", "PICK 2", "PICK 3"]);
    const row = (name: string) => sheet.locator("tbody tr").filter({ hasText: name.toUpperCase() });
    await expect(row("Tyler").locator("td.lab-tote-pick")).toHaveCount(3);
    await expect(row("Tyler").locator("td.lab-tote-pick").nth(2).getByRole("button", { name: /Pick 3: extra pick, if you want it/ })).toBeVisible();   // yours, open
    await expect(row("Gary").locator("td.lab-tote-pick").nth(2).locator(".club-tote-cover")).toHaveCount(1);   // Gary's, empty
    await expect(row("Rick").locator("td.lab-tote-pick").nth(2)).toBeEmpty();   // Rick has no third place
    // Two picks are in, so nothing is owed: the bar names the extra instead.
    await expect(sheet.locator(".club-tote-ticket")).toContainText("1 EXTRA PICK");
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
    await page.evaluate(() => document.fonts.ready);
    await expect(sheet).toHaveScreenshot(`clubhouse-bigboard-extra-pick-${label}.png`, { maxDiffPixels: 80 });
  });
}

test("in an ordinary week the Big Board keeps its two Pick columns", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#standings" });
  const sheet = page.getByRole("dialog", { name: "The Big Board" });
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  await expect(sheet.locator("thead th")).toContainText(["W", "PLAYER", "PICK 1", "PICK 2"]);
  await expect(sheet.getByRole("columnheader", { name: "PICK 3" })).toHaveCount(0);
  await expect(sheet.locator(".club-tote-ticket")).not.toContainText("EXTRA");
});

// Owner, 2026-12-14: a finished pick says W or L in a small tag in its box's corner (not a ✓ / ✗ beside the team); with no Survivor column the
// picks take its room; the season and week words sit in the middle of their pills.
test("Big Board: a W or L tag in each finished pick's corner, clear of its words; wider picks with no Survivor column; centred pills", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#standings", homeExtra: { survivorAvailable: false } });
  const board = page.getByRole("dialog", { name: "The Big Board" });
  await expect(board.locator(".club-tote-name").first()).toBeVisible({ timeout: 30_000 });
  await expect(board.locator(".club-tote-col-surv")).toHaveCount(0);
  const report = await board.evaluate((root) => {
    const ink = (node: Node) => { const range = document.createRange(); range.selectNodeContents(node); return range.getBoundingClientRect(); };
    const tags = [...root.querySelectorAll(".club-tote-slip:is(.is-w, .is-l)")].map((slip) => {
      const tag = slip.querySelector(".club-tote-tag"), words = [...slip.querySelectorAll("b, small")].map((node) => ink(node));
      if (!tag) return "missing";
      const box = tag.getBoundingClientRect();
      const want = slip.classList.contains("is-w") ? "W" : "L";
      const clear = words.every((word) => word.right <= box.left || word.top >= box.bottom);
      return tag.textContent === want && clear ? "ok" : `${tag.textContent} for ${want}${clear ? "" : ", over the words"}`;
    });
    const pick = root.querySelector("td.lab-tote-pick")!.getBoundingClientRect().width, name = root.querySelector(".club-tote-name")!.getBoundingClientRect().width;
    const names = [...root.querySelectorAll(".club-tote-name")].map((cell) => ink(cell).width <= cell.getBoundingClientRect().width);
    const sizes = new Set([...root.querySelectorAll(".club-tote-tag")].map((tag) => { const box = tag.getBoundingClientRect(); return `${box.width}x${box.height}`; }));
    return { tags, pick, name, namesWhole: names.every(Boolean), oldMarks: root.querySelectorAll(".club-tote-mark").length, sizes: [...sizes] };
  });
  expect(report.tags.length).toBeGreaterThan(0);
  expect(report.tags.every((tag) => tag === "ok"), report.tags.join(" | ")).toBe(true);
  expect(report.oldMarks).toBe(0);
  expect(report.sizes, "every W and L tag the exact same size (owner, 2026-12-14)").toHaveLength(1);
  expect(report.pick, "each pick is wider than the name column").toBeGreaterThan(report.name);
  expect(report.namesWhole).toBe(true);
  // The tag stays clear of the words in the tight boxes too: with a Survivor column, and with Larger Text (320 wide, the line under the team).
  for (const [size, homeExtra] of [[{ width: 390, height: 844 }, {}], [{ width: 360, height: 780 }, {}], [{ width: 320, height: 700 }, { survivorAvailable: false }], [{ width: 320, height: 700 }, {}]] as const) {
    const other = await page.context().newPage();
    await openClubhouse(other, { at: "/clubhouse#standings", size, homeExtra });
    const tight = other.getByRole("dialog", { name: "The Big Board" });
    await expect(tight.locator(".club-tote-tag").first()).toBeVisible({ timeout: 30_000 });
    const clashes = await tight.evaluate((root) => [...root.querySelectorAll(".club-tote-slip:is(.is-w, .is-l)")].flatMap((slip) => {
      const tag = slip.querySelector(".club-tote-tag")!.getBoundingClientRect();
      return [...slip.querySelectorAll("b, small")].filter((node) => { const range = document.createRange(); range.selectNodeContents(node); const box = range.getBoundingClientRect();
        // The letters' ink, not the line box: a font's box runs well above its capitals and below its baseline.
        const word = { left: box.left, right: box.right, top: box.top + box.height * 0.25, bottom: box.bottom - box.height * 0.2 };
        return word.right > tag.left + 0.5 && word.left < tag.right && word.bottom > tag.top + 0.5 && word.top < tag.bottom - 0.5; }).map((node) => node.textContent);
    }));
    expect(clashes, `at ${size.width} wide${"survivorAvailable" in homeExtra ? " without Survivor" : ""}`).toEqual([]);
    await other.close();
  }
  // The pills: the words and ▾ (their ink, read off the screen) sit with even room either side.
  for (const pill of await board.locator("header .club-tote-week").all()) {
    const shot = await pill.screenshot();
    const sides = await page.evaluate(async (data) => {
      const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height;
      const context = canvas.getContext("2d")!; context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, image.width, image.height).data, row = Math.floor(image.height / 2) - 6;
      let left = image.width, right = 0;
      for (let y = row; y < row + 12; y++) for (let x = 6; x < image.width - 6; x++) { const at = (y * image.width + x) * 4; if (pixels[at] + pixels[at + 1] + pixels[at + 2] > 420) { left = Math.min(left, x); right = Math.max(right, x); } }
      return { left, right: image.width - 1 - right };
    }, shot.toString("base64"));
    expect(Math.abs(sides.left - sides.right), `${await pill.textContent()}: ${JSON.stringify(sides)}`).toBeLessThanOrEqual(2);
  }
});
