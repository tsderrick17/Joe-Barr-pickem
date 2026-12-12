// Your ticket: picking, sending, the line key, Survivor chips, forfeits and the pinned Submit.
import { expect, test } from "@playwright/test";
import { imagesLoaded } from "./images-loaded";
import { homeResponse } from "./standings-fixtures.mjs";
import { SIZES, WEEK_TOTALS, bowlRead, sent, type BoardRead, openClubhouse, openPastSeason } from "./clubhouse-helpers";


test("a pick sent from the ticket is the real pick: the same POST the Slate makes, and the room's ticket shows it at once", async ({ page }) => {
  await openClubhouse(page, { scenarios: ["upcoming-unpicked", "upcoming-picked"] });
  const ticket = page.getByRole("button", { name: /YOUR TICKET/ });
  await expect(ticket).toContainText("3 LEFT", { timeout: 30_000 });   // nothing picked: three places open
  await ticket.click();
  const form = page.getByRole("dialog", { name: "Your ticket" });
  await expect(form).toBeVisible();
  await expect(form.getByRole("button", { name: /Submit picks/ })).toBeDisabled();   // nothing picked yet
  const cells = form.locator(".club-window-part .club-board-cell:not([disabled])");
  // The two picks the next read has (LAR and TEN), so the ticket shows them as sent.
  await cells.filter({ has: page.locator(".club-board-team", { hasText: /^LAR$/ }) }).click();
  await cells.filter({ has: page.locator(".club-board-team", { hasText: /^TEN$/ }) }).click();
  await form.getByRole("button", { name: /Submit picks/ }).click();
  // The ticket stays open (owner, 2026-11-27): the two picks fill with gold where they are.
  await form.getByRole("group", { name: "What to pick" }).getByRole("button", { name: /Pick’em/ }).click();   // the second pick moved the ticket on to Survivor
  await expect(form.locator(".club-board-cell.is-sent")).toHaveCount(2);
  await expect(form.locator(".club-window.is-just-sent")).toHaveCount(1);
  expect(sent).toHaveLength(1);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("clubhouse-ticket-sent-gold-phone-390.png", { maxDiffPixels: 60 });
  await page.getByRole("navigation", { name: "Board" }).getByRole("button", { name: "Big Board" }).click();
  await expect(page.getByRole("dialog", { name: "The Big Board" }).getByRole("button", { name: /Pick 1: .* Open your ticket/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const body = sent[0] as { scoringPeriodId: string; selections: Array<{ gameId: string; teamId: string }> };
  expect(body.scoringPeriodId).toBe("week-5");
  expect(body.selections).toHaveLength(2);
  expect(body.selections.every((pick) => pick.gameId && pick.teamId)).toBe(true);
  await expect(page.getByRole("button", { name: /YOUR TICKET/ })).toContainText("LAR −3");   // the picks show on the ticket at once
});

test("a pick the server refuses says so on the ticket and stays open", async ({ page }) => {
  await openClubhouse(page, { scenarios: ["upcoming-unpicked"] });
  await page.route("**/api/picks", (route) => route.fulfill({ status: 409, json: { error: "That game has already kicked off." } }));
  await page.getByRole("button", { name: /YOUR TICKET/ }).click();
  const form = page.getByRole("dialog", { name: "Your ticket" });
  await form.locator(".club-window-part .club-board-cell:not([disabled])").nth(0).click();
  await form.getByRole("button", { name: /Submit picks/ }).click();
  await expect(form.getByRole("alert")).toContainText("already kicked off");
  await expect(form).toBeVisible();
});

test("putting the ticket away with picks not sent asks first: go back keeps them, leave drops them, send sends them", async ({ page }) => {
  await openClubhouse(page, { scenarios: ["upcoming-unpicked", "upcoming-picked"] });
  await page.getByRole("button", { name: /YOUR TICKET/ }).click({ timeout: 30_000 });
  const form = page.getByRole("dialog", { name: "Your ticket" });
  await form.locator(".club-window-part .club-board-cell:not([disabled])").nth(0).click();
  const ask = page.getByRole("dialog", { name: "Your picks aren’t sent yet" });
  // Closing asks, and going back leaves the ticket as it was, the pick still on it.
  await page.keyboard.press("Escape");
  await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: "Go back to my ticket" }).click();
  await expect(ask).toHaveCount(0);
  await expect(form).toBeVisible();
  await expect(form.getByRole("button", { name: /Submit picks/ })).toBeEnabled();
  // Another tab asks too; leaving without sending sends nothing.
  await page.getByRole("navigation", { name: "Board" }).getByRole("button", { name: "Big Board" }).click();
  await ask.getByRole("button", { name: "Leave without sending" }).click();
  await expect(page.getByRole("dialog", { name: "The Big Board" })).toBeVisible();
  expect(sent).toHaveLength(0);
  // The phone's back gesture asks too; Send my picks sends them and carries on, and the Big Board says when they were saved.
  await page.getByRole("navigation", { name: "Board" }).getByRole("button", { name: "Ticket" }).click();
  const again = page.getByRole("dialog", { name: "Your ticket" });
  const cells = again.locator(".club-window-part .club-board-cell:not([disabled])");
  await cells.nth(0).click();
  await cells.nth(2).click();
  await page.goBack();
  await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: "Send my picks" }).click();
  await expect.poll(() => sent.length).toBe(1);
  await expect(ask).toHaveCount(0);
});

test("a ticket sent says so on the Big Board's bar, with the time it was saved", async ({ page }) => {
  await openClubhouse(page, { scenarios: ["upcoming-unpicked", "upcoming-picked"] });
  await page.getByRole("button", { name: /YOUR TICKET/ }).click({ timeout: 30_000 });
  const form = page.getByRole("dialog", { name: "Your ticket" });
  const cells = form.locator(".club-window-part .club-board-cell:not([disabled])");
  // The two picks the next read has (LAR and TEN), so the ticket shows them as sent.
  await cells.filter({ has: page.locator(".club-board-team", { hasText: /^LAR$/ }) }).click();
  await cells.filter({ has: page.locator(".club-board-team", { hasText: /^TEN$/ }) }).click();
  await form.getByRole("button", { name: /Submit picks/ }).click();
  await form.getByRole("group", { name: "What to pick" }).getByRole("button", { name: /Pick’em/ }).click();   // the second pick moved the ticket on to Survivor
  await expect(form.locator(".club-board-cell.is-sent")).toHaveCount(2);
  await page.getByRole("navigation", { name: "Board" }).getByRole("button", { name: "Big Board" }).click();
  await expect(page.getByRole("dialog", { name: "The Big Board" }).locator(".club-tote-ticket")).toContainText(/PICKS SAVED.*Saved\s*\d{1,2}:\d{2} [AP]M/);
});

test("the ticket says what the line colours mean while a line can still move", async ({ page }) => {
  await openClubhouse(page, { scenarios: ["upcoming-unpicked"], at: "/clubhouse#slate" });
  const key = page.getByRole("dialog", { name: "Your ticket" }).locator(".club-line-key");
  await expect(key).toContainText("8 AM on game day", { timeout: 30_000 });
  // two lines at most on a phone (owner, 2026-11-25)
  const lines = await key.evaluate((node) => { const range = document.createRange(); range.selectNodeContents(node); return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size; });
  expect(lines).toBeLessThanOrEqual(2);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("clubhouse-ticket-form-top-phone-390.png", { maxDiffPixels: 40 });
});

test("a game abroad shows a red pin with its city and country on the ticket's time line", async ({ page }) => {
  // The Sunday 9:30 AM game, played in London.
  const abroad = (response: BoardRead) => ({ ...response, games: response.games.map((game) => (game.awayTeamAbbreviation === "IND" ? { ...game, venueCity: "London", venueCountry: "England" } : game)) });
  await openClubhouse(page, { scenarios: ["upcoming-unpicked"], at: "/clubhouse#slate", shapeBoard: abroad });
  const games = page.getByRole("dialog", { name: "Your ticket" }).locator(".club-window-part li");
  const london = games.filter({ hasText: "IND" });
  await expect(london.locator(".club-board-time")).toContainText("📍 London, England", { timeout: 30_000 });
  await expect(games.filter({ hasText: "PIT" }).locator(".club-board-venue")).toHaveCount(0);   // a game at home: no pin
  // On the time line itself, not a line of its own.
  const level = await london.locator(".club-board-time").evaluate((line) => Math.abs(line.querySelector(".club-board-venue")!.getBoundingClientRect().top - line.getBoundingClientRect().top) < 3);
  expect(level).toBe(true);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
  await page.evaluate(() => document.fonts.ready);
  await expect(london).toHaveScreenshot("clubhouse-ticket-game-abroad-phone-390.png", { maxDiffPixels: 20 });
});

test("a finished game on the ticket shows each side's final score and who covered, a game being played shows who took each side, and there is no lock over the line", async ({ page }) => {
  await openClubhouse(page, { scenarios: ["live-mixed-locks-survivor"], at: "/clubhouse#slate" });
  const form = page.getByRole("dialog", { name: "Your ticket" });
  await expect(form).toBeVisible({ timeout: 30_000 });
  const first = form.locator("ol > li").first();
  await expect(first.locator(".club-board-final").first()).toContainText("17");
  // Under each side's score are the players who took that team, not the margin; the gold still says which side covered.
  await expect(first.locator(".club-board-final.is-covered")).toContainText("TYLER · CHRIS");
  await expect(first.locator(".club-board-final:not(.is-covered)")).toContainText("MIKE · PAT");
  await expect(first).not.toContainText("COVERED BY");
  await expect(form.locator(".lab-board-lock")).toHaveCount(0);
  // A game that has kicked off but is not final shows no score, only who took each side.
  const live = form.locator("ol > li").nth(2);
  await expect(live.locator(".club-board-final b")).toHaveCount(0);
  // The time line says how each game stands: a red LIVE badge while it is played, FINAL once decided (no "Kicked off").
  await expect(live.locator(".club-board-time .club-board-status.is-live")).toHaveText("Live");
  await expect(first.locator(".club-board-time .club-board-status.is-final")).toHaveText("Final");
  await expect(form).not.toContainText("KICKED OFF");
  await expect(live.locator(".club-board-final.is-live")).toHaveText(["MIKE · PAT", "DANA · SAM"]);
  await live.scrollIntoViewIfNeeded();
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("clubhouse-ticket-live-pickers-phone-390.png", { maxDiffPixels: 40 });
});

// The ticket and its arrow tab are one piece (owner, 2026-12-03: pulled down, they "act disconnected"): pressed, both sink together;
// pulled, both follow the finger; pulled down far enough the ticket tucks away, pulled up it opens again, and a pull never opens your ticket.
test("pulling the ticket moves it and its arrow tab as one: down tucks it away, up opens it, a short pull settles back", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openClubhouse(page);
  const ticket = page.locator(".clubhouse-page .club-room-ticket");
  const tab = page.locator(".club-ticket-tab");
  await expect(ticket).toBeVisible({ timeout: 30_000 });
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
  const seam = async () => { const [a, b] = await Promise.all([tab.boundingBox(), ticket.boundingBox()]); return Math.round((b!.y - (a!.y + a!.height)) * 10) / 10; };
  expect(await seam(), "the tab sits on the ticket").toBeLessThanOrEqual(0);
  const start = (await ticket.boundingBox())!;
  const x = start.x + start.width * 0.4;
  const y = start.y + start.height * 0.5;
  // Pressed: both sink together, no seam opens.
  await page.mouse.move(x, y);
  await page.mouse.down();
  expect(await seam(), "pressed, no seam under the tab").toBeLessThanOrEqual(0);
  // Pulled down part way: both follow the finger.
  await page.mouse.move(x, y + 20, { steps: 4 });
  const mid = (await ticket.boundingBox())!;
  expect(mid.y - start.y).toBeGreaterThan(15);
  expect(await seam(), "pulled, still one piece").toBeLessThanOrEqual(0);
  // Let go short of the mark: it settles back, open, and the pull did not open your ticket.
  await page.mouse.up();
  await expect(ticket.locator(".slip")).not.toHaveClass(/is-tucked/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(Math.abs((await ticket.boundingBox())!.y - start.y)).toBeLessThanOrEqual(1);
  // Pulled far down (owner, 2026-12-03: it could be dragged clear off the bottom): it follows only so far and stays on the screen.
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 600, { steps: 12 });
  const far = (await ticket.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(far.y - start.y, "held back past its reach").toBeLessThanOrEqual(92 + 1);
  expect((await tab.boundingBox())!.y, "the tab is still on the screen").toBeLessThan(viewport.height - 20);
  await page.mouse.move(x, y, { steps: 6 });
  await page.mouse.up();
  await expect(ticket.locator(".slip")).not.toHaveClass(/is-tucked/);
  // Pulled down past the mark: tucked away.
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 70, { steps: 6 });
  await page.mouse.up();
  await expect(ticket.locator(".slip")).toHaveClass(/is-tucked/);
  await expect(tab).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Pulled up: open again.
  const low = (await ticket.boundingBox())!;
  await page.mouse.move(x, low.y + low.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, low.y + low.height / 2 - 300, { steps: 12 });
  expect(low.y - (await ticket.boundingBox())!.y, "pulled far up, held back too").toBeLessThanOrEqual(92 + 1);
  // Pulled up, it rises like a drawer (owner, 2026-12-05: it floated with the floor showing under it): the ticket's own paper and stub
  // fill the screen below it, right down to the bottom edge, and no floor shows.
  const raised = (await ticket.boundingBox())!;
  const skirt = await ticket.evaluate((node) => { const style = getComputedStyle(node, "::after"); return { height: parseFloat(style.height), content: style.content }; });
  expect(skirt.content).not.toBe("none");
  expect(raised.y + raised.height + skirt.height, "the paper reaches the bottom of the screen").toBeGreaterThanOrEqual(page.viewportSize()!.height);
  await expect(page).toHaveScreenshot("clubhouse-ticket-pulled-up-phone-390.png", { clip: { x: 0, y: page.viewportSize()!.height - 220, width: page.viewportSize()!.width, height: 220 }, maxDiffPixels: 40 });
  await page.mouse.up();
  await expect(ticket.locator(".slip")).not.toHaveClass(/is-tucked/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await seam()).toBeLessThanOrEqual(0);
  // A plain tap still opens your ticket.
  await ticket.click();
  await expect(page.getByRole("dialog")).toHaveCount(1);
});

for (const [label, size] of [["phone-390", SIZES["phone-390"]], ["desktop-1280", SIZES["desktop-1280"]]] as const) {
  test(`the arrow above the ticket tucks it to about half its height and opens it again, and the ticket itself still opens your ticket, at ${label}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });   // the fold plays instantly, so the sizes below are the settled ones
    await openClubhouse(page, { size });
    const ticket = page.locator(".clubhouse-page .club-room-ticket");
    const arrow = page.getByRole("button", { name: /Tuck your ticket away|Open up your ticket/ });
    await expect(ticket).toBeVisible({ timeout: 30_000 });
    await expect(arrow).toHaveAttribute("aria-expanded", "true");
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
    const whole = (await ticket.boundingBox())!;
    const tabBox = (await arrow.boundingBox())!;
    expect(tabBox.y + tabBox.height, "the arrow sits just above the ticket").toBeLessThanOrEqual(whole.y + 1);
    await arrow.click();
    await expect(ticket.locator(".slip")).toHaveClass(/is-tucked/);
    await expect(arrow).toHaveAttribute("aria-expanded", "false");
    await expect(arrow).toHaveAccessibleName("Open up your ticket");
    await expect(page.getByRole("dialog")).toHaveCount(0);   // the arrow did not open the ticket
    const tucked = (await ticket.boundingBox())!;
    expect(tucked.height, "about half as tall").toBeLessThan(whole.height * 0.7);
    await expect(ticket.locator(".slip-place")).toHaveCount(3);   // every pick still on it
    await expect(page).toHaveScreenshot(`clubhouse-ticket-tucked-${label}.png`, { maxDiffPixels: 40 });
    // It stays tucked after a reload; the arrow opens it again, and a tap on the ticket opens your ticket.
    await page.reload();
    await expect(page.locator(".clubhouse-page .club-room-ticket .slip")).toHaveClass(/is-tucked/, { timeout: 30_000 });
    await page.addStyleTag({ content: "*, *::before, *::after { animation: none !important; transition: none !important; }" });
    await arrow.click();
    await expect(ticket.locator(".slip")).not.toHaveClass(/is-tucked/);
    await expect(arrow).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await ticket.click();
    await expect(page.getByRole("dialog")).toHaveCount(1);
  });
}

test("the Survivor table's Make pick opens your ticket on Survivor", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#survivor" });
  const sheet = page.getByRole("dialog", { name: "Survivor" });
  await sheet.getByRole("button", { name: /Make pick/ }).click({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/clubhouse#slate$/);
  await expect(page.getByRole("dialog", { name: "Your ticket" }).getByRole("group", { name: "What to pick" }).getByRole("button", { name: /^Survivor/ })).toHaveAttribute("aria-pressed", "true", { timeout: 30_000 });
});

test("the Big Board's week is a button: choosing another week shows that week's picks, with no ticket to change", async ({ page }) => {
  await openClubhouse(page, { scenarios: ["upcoming-picked", "complete-survivor"] });
  const room = page.getByRole("navigation", { name: "Clubhouse rooms" });
  await expect(room).toBeVisible({ timeout: 30_000 });
  await room.getByRole("button", { name: "The Big Board", exact: true }).click();
  const board = page.getByRole("dialog", { name: "The Big Board" });
  const week = board.getByLabel("Change week");
  await expect(week).toBeVisible({ timeout: 30_000 });
  await expect(board.getByRole("button", { name: /Your ticket.*(PICKS? TO MAKE|ALL PICKS IN|PICKS SAVED|SUBMITTED)/ })).toBeVisible();
  // The switch's three tabs (Big Board, Ticket, Survivor) are exact mirrors: the same width and height.
  const tabs = await board.locator(".club-deck-tabs > *").evaluateAll((nodes) => nodes.map((node) => { const box = node.getBoundingClientRect(); return [Math.round(box.width), Math.round(box.height)]; }));
  expect(tabs).toHaveLength(4); for (const tab of tabs) expect(tab).toEqual(tabs[0]);
  await week.selectOption({ label: "Week 3 — Final" });
  await expect(board.locator("header")).toContainText("WEEK 3 · FINAL");
  await expect(board.locator(".club-tote-ticket")).toHaveCount(0);   // a week looked back on cannot be picked in
  await expect(board.getByRole("button", { name: /Survivor/ })).toBeVisible();   // the link to the Survivor table stays
  await expect(board.locator("thead th")).toHaveCount(4);   // W, player and two picks: no Survivor column for another week
  // The board is the pool as it stood at the end of that week: every player's wins added up through it, in that order, not that week's own wins.
  expect(await board.locator("tbody .club-tote-wins").allTextContents()).toEqual(Object.values(WEEK_TOTALS).map(String));
  await expect(board.locator("tbody .club-tote-name").first()).toHaveText(/^GARY/);
  // Back to this week: its own board, with the ticket bar again.
  await week.selectOption({ label: "Week 5" });
  await expect(board.locator("header")).not.toContainText("WEEK 3");
  await expect(board.locator(".club-tote-ticket")).toBeVisible();
});

// The year in exactly the same spot on the Big Board, the ticket and Survivor; a chosen year and week stay while moving between the tabs, and
// putting the sheet away and opening it again starts on this season's week (owner, 2026-11-29).
for (const [label, size] of [["phone-390", SIZES["phone-390"]], ["desktop-1280", SIZES["desktop-1280"]]] as const) {
  test(`the year sits in exactly the same spot on the Big Board, the ticket and Survivor, and a chosen year and week last until the sheet is put away, at ${label}`, async ({ page }) => {
    const { board } = await openPastSeason(page, size);
    const deck = page.getByRole("navigation", { name: "Board" });
    const spot = async (dialog: string) => {
      const year = page.getByRole("dialog", { name: dialog }).getByLabel("Change season").locator("..");
      await expect(year).toBeVisible({ timeout: 30_000 });
      const box = (await year.boundingBox())!;
      return [box.x, box.y, box.width, box.height].map((value) => Math.round(value));
    };
    const onBoard = await spot("The Big Board");
    // Right against the week (owner, 2026-11-29): the year and the bubble beside it a bubble's gap apart, no more.
    const gap = await page.getByRole("dialog", { name: "The Big Board" }).locator(".club-tote-when").evaluate((group) => { const [year, slot] = [...group.children].map((node) => node.getBoundingClientRect()); const pill = group.querySelector(".club-tote-slot > *")!.getBoundingClientRect(); return { slot: Math.round(slot.left - year.right), pill: Math.round(pill.left - year.right) }; });
    expect(gap.pill).toBeLessThanOrEqual(6);
    expect(gap.pill).toBe(gap.slot);
    await deck.getByRole("button", { name: "Ticket" }).click();
    expect(await spot("Your ticket")).toEqual(onBoard);
    await deck.getByRole("button", { name: "Survivor" }).click();
    expect(await spot("Survivor")).toEqual(onBoard);
    // Make pick takes the week's place beside the year, as wide as it.
    const pick = (await page.getByRole("dialog", { name: "Survivor" }).getByRole("button", { name: /Make pick/ }).boundingBox())!;
    const slot = (await page.getByRole("dialog", { name: "Survivor" }).locator(".club-tote-slot").boundingBox())!;
    expect(Math.round(pick.x)).toBe(Math.round(slot.x));
    expect(Math.round(pick.width)).toBe(Math.round(slot.width));
    // Another year and week, then round the tabs: they stay.
    await deck.getByRole("button", { name: "Big Board" }).click();
    await board.getByLabel("Change season").selectOption("2025");
    await expect(board.locator(".lab-tote-year > span")).toHaveText(/^2025/);
    await board.getByLabel("Change week").selectOption({ label: "Week 3 — Final" });
    await expect(board.locator("header")).toContainText("WEEK 3");
    expect(await spot("The Big Board")).toEqual(onBoard);   // a past season's year in the same place too
    await deck.getByRole("button", { name: "Survivor" }).click();
    await expect(page.getByRole("dialog", { name: "Survivor" }).getByLabel("Change season")).toHaveValue("2025");
    await deck.getByRole("button", { name: "Ticket" }).click();
    await expect(page.getByRole("dialog", { name: "Your ticket" }).getByLabel("Change season")).toHaveValue("2025");
    await expect(page.getByRole("dialog", { name: "Your ticket" }).locator("header")).toContainText("WEEK 3");
    await deck.getByRole("button", { name: "Big Board" }).click();
    await expect(board.getByLabel("Change season")).toHaveValue("2025");
    await expect(board.locator("header")).toContainText("WEEK 3");
    // Put away, opened again: this season, this week.
    await page.keyboard.press("Escape");
    await expect(board).toHaveCount(0);
    await page.getByRole("navigation", { name: "Clubhouse rooms" }).getByRole("button", { name: "The Big Board", exact: true }).click();
    await expect(board.getByLabel("Change season")).toHaveValue("2026", { timeout: 30_000 });
    await expect(board.locator("header")).toContainText("WEEK 5");
  });
}

test("on a small phone the year and the longest week still fit, on the Big Board and the ticket, nothing touching or spilling", async ({ page }) => {
  await openClubhouse(page, { size: { width: 360, height: 780 }, at: "/clubhouse#standings", homeExtra: { seasonYear: 2026, seasons: [2026, 2025], week: "Week 18", weekStatus: "upcoming" } });
  const fits = async (dialog: string) => {
    const sheet = page.getByRole("dialog", { name: dialog });
    await expect(sheet.getByLabel("Change season")).toBeVisible({ timeout: 30_000 });
    return sheet.locator("header").first().evaluate((header) => {
      const frame = header.parentElement!.getBoundingClientRect();
      const parts = [...header.children].flatMap((child) => (child.classList.contains("club-tote-when") ? [...child.children] : [child])).map((child) => child.getBoundingClientRect());
      const inside = parts.every((box) => box.left >= frame.left - 0.5 && box.right <= frame.right + 0.5);
      const apart = parts.every((box, index) => index === 0 || box.left >= parts[index - 1].right - 0.5);
      const oneLine = [...header.querySelectorAll(".club-tote-week")].every((pill) => pill.getBoundingClientRect().height <= 34);
      return { inside, apart, oneLine };
    });
  };
  expect(await fits("The Big Board")).toMatchObject({ inside: true, apart: true, oneLine: true });
  await page.getByRole("navigation", { name: "Board" }).getByRole("button", { name: "Ticket" }).click();
  expect(await fits("Your ticket")).toMatchObject({ inside: true, apart: true, oneLine: true });
});

test("Survivor on the ticket is the green felt with every team as its poker chip: a used team greyed, and a tap tosses the chip and picks it", async ({ page }) => {
  await openClubhouse(page, { scenarios: ["upcoming-unpicked"], at: "/clubhouse#slate" });
  const ticket = page.getByRole("dialog", { name: "Your ticket" });
  await expect(ticket.getByRole("group", { name: "What to pick" })).toBeVisible({ timeout: 30_000 });
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });   // still before the taps: the switch's knob and the chip toss land at once
  await ticket.getByRole("group", { name: "What to pick" }).getByRole("button", { name: /^Survivor/ }).click({ timeout: 30_000 });
  const felt = ticket.locator(".club-window-part.is-felt");
  await expect(felt).toBeVisible();
  const chips = felt.locator(".club-board-cell.is-survivor .survivor-poker-chip");
  await expect(chips.first()).toBeVisible();
  expect(await chips.count()).toBe(await felt.locator(".club-board-cell.is-survivor").count());
  const open = felt.locator(".club-board-cell.is-survivor:not([disabled])").first();
  await open.click();
  await expect(open).toHaveAttribute("aria-pressed", "true");
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("clubhouse-ticket-survivor-felt-phone-390.png", { maxDiffPixels: 60 });
});

test("the ticket's Pool action toggle hides the games with no pool pick, kept on the player's profile", async ({ page }) => {
  // The first two games are over with nobody's pick in them: Pool action leaves them out.
  const emptied = (response: BoardRead) => ({ ...response, games: response.games.map((game, index) => (index < 2 ? { ...game, awayPickers: [], homePickers: [] } : game)) });
  await openClubhouse(page, { scenarios: ["live-mixed-locks-survivor"], shapeBoard: emptied });
  const saved: unknown[] = [];
  await page.route("**/api/profile", async (route) => { if (route.request().method() === "PUT") saved.push(route.request().postDataJSON()); await route.fulfill({ json: { firstName: "Tyler", isCommissioner: true, showPoolChat: false } }); });
  const room = page.getByRole("navigation", { name: "Clubhouse rooms" });
  await expect(room).toBeVisible({ timeout: 30_000 });
  await room.getByRole("button", { name: "Make your picks", exact: true }).click();
  const ticket = page.getByRole("dialog", { name: "Your ticket" });
  const games = ticket.locator(".club-window-part li");
  const toggle = ticket.getByRole("group", { name: "Games shown" }).getByRole("button", { name: "Pool action" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false", { timeout: 30_000 });
  const all = await games.count();
  expect(all).toBeGreaterThan(2);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(games).toHaveCount(all - 2);
  expect(saved).toEqual([{ showPoolAction: true }]);
  await toggle.click();   // one toggle: the same tap turns it back off
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(games).toHaveCount(all);
  expect(saved.at(-1)).toEqual({ showPoolAction: false });
});

test("no focus ring is left on a pop-up: not on its handle when it opens, and not round the board when the ticket is put away", async ({ page }) => {
  await openClubhouse(page, { scenarios: ["upcoming-picked"] });
  const room = page.getByRole("navigation", { name: "Clubhouse rooms" });
  await expect(room).toBeVisible({ timeout: 30_000 });
  const ring = () => page.evaluate(() => { const active = document.activeElement as HTMLElement; const style = getComputedStyle(active); return { handle: active.classList.contains("cw-handle"), outline: style.outlineStyle }; });
  await room.getByRole("button", { name: "Make your picks", exact: true }).click();
  const ticket = page.getByRole("dialog", { name: "Your ticket" });
  await expect(ticket).toBeVisible({ timeout: 30_000 });
  expect(await ring()).toEqual({ handle: false, outline: "none" });   // a ticket opens with focus on the sheet, not its handle
  await ticket.getByRole("button", { name: "Close" }).click();
  await expect(ticket).toHaveCount(0);
  expect(await ring()).toEqual({ handle: false, outline: "none" });   // and the board under it shows no ring when the ticket is gone
});

test("a playoff round opens on the Big Board: a column a game, the race in a line, and a ticket that sends a pick for every game", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#standings", homeExtra: homeResponse("playoff-wildcard"), scenarios: ["playoff-upcoming"] });
  const board = page.getByRole("dialog", { name: "The Big Board" });
  await expect(board.locator(".club-tote table.is-playoff")).toBeVisible({ timeout: 30_000 });
  await expect(board.locator(".club-tote-race")).toContainText(/leads with \d+ · You: \d+ back|You lead/);
  await expect(board.locator("th.club-tote-game")).toHaveCount(6);
  // Out and forfeited players are marked under their names; nobody else's pick shows before kickoff.
  await expect(board.locator("tr.is-out")).toHaveCount(3);
  await expect(board.locator("tr.is-out small").filter({ hasText: "FORFEITED" })).toHaveCount(1);
  await expect(board.locator("tr.is-you .club-tote-owed-ring")).toHaveCount(4);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
  await page.evaluate(() => document.fonts.ready);
  await expect(board).toHaveScreenshot("clubhouse-bigboard-wildcard-phone-390.png", { maxDiffPixels: 80 });   // six games: lamps centred, a plus inside the owed ring, the spread under each favourite
  await board.getByRole("button", { name: /4 PICKS TO MAKE/ }).click();
  const ticket = page.getByRole("dialog", { name: "Your ticket" });
  await expect(ticket.getByRole("img", { name: /P6/ })).toHaveCount(0);
  await expect(ticket.getByRole("region", { name: "Forfeit the Pick’em season" })).toBeVisible();
  // Pick the four open games and send the whole round at once.
  const rows = ticket.locator(".club-window-part ol > li");
  for (const index of [1, 2, 4, 5]) await rows.nth(index).locator("button").first().click();
  await ticket.getByRole("button", { name: /Submit/ }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect((sent[0] as { selections: unknown[] }).selections).toHaveLength(6);
});

test("Forfeit sits inside the ticket, and forfeiting reads the clubhouse again in place (no reload) and lands on the Big Board", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#slate", homeExtra: homeResponse("playoff-wildcard"), scenarios: ["playoff-upcoming", "playoff-forfeited"] });
  const forfeits: unknown[] = [];
  await page.route("**/api/pickem/forfeit", async (route) => { forfeits.push(route.request().postDataJSON()); await route.fulfill({ json: { forfeited: true } }); });
  const ticket = page.getByRole("dialog", { name: "Your ticket" });
  const panel = ticket.locator(".club-window .forfeit-panel");
  await expect(panel).toBeVisible({ timeout: 30_000 });   // inside the ticket's own housing, not below it
  await page.evaluate(() => { (window as unknown as { stayed: boolean }).stayed = true; });
  await panel.getByRole("button", { name: /^Forfeit\?$/ }).click();
  const thumb = panel.getByRole("slider", { name: "Slide to forfeit" });
  await thumb.scrollIntoViewIfNeeded();
  await expect(panel).toHaveScreenshot("clubhouse-forfeit-slide.png");
  const track = await panel.locator(".forfeit-slide").boundingBox();
  const box = await thumb.boundingBox();
  if (!track || !box) throw new Error("the slide is not on screen");
  const y = box.y + box.height / 2;
  // Let go halfway: it springs back and nothing is sent.
  await page.mouse.move(box.x + box.width / 2, y); await page.mouse.down();
  await page.mouse.move(track.x + track.width / 2, y, { steps: 8 }); await page.mouse.up();
  await expect(thumb).toHaveAttribute("aria-valuenow", "0");
  expect(forfeits.length).toBe(0);
  // The whole way across: forfeited.
  await page.mouse.move(box.x + box.width / 2, y); await page.mouse.down();
  await page.mouse.move(track.x + track.width - 4, y, { steps: 12 }); await page.mouse.up();
  await expect.poll(() => forfeits.length).toBe(1);
  await expect(page).toHaveURL(/\/clubhouse#standings$/);
  expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true);   // the same page: no reload
});

test("forfeited, the room's ticket strip and the ticket say so: your score stands, nothing left to pick", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#slate", homeExtra: homeResponse("playoff-viewer-forfeited"), scenarios: ["playoff-forfeited"] });
  const ticket = page.getByRole("dialog", { name: "Your ticket" });
  await expect(ticket.locator(".club-ticket-raceover")).toHaveText("You forfeited · your score stands", { timeout: 30_000 });
  await expect(ticket.locator(".forfeit-panel")).toHaveCount(0);
  await ticket.getByRole("button", { name: "Close" }).click();
  await expect(page.locator(".clubhouse-page .club-room-ticket")).toContainText("ForfeitedScore stands");
});

// The Wild Card's six game columns on a narrow phone (owner, 2026-12-06): every name and the race word under it still fit.
test("the Wild Card Big Board fits a 360 phone", async ({ page }) => {
  await openClubhouse(page, { size: { width: 360, height: 800 }, at: "/clubhouse#standings", homeExtra: homeResponse("playoff-wildcard"), scenarios: ["playoff-mixed-locks"] });
  const board = page.getByRole("dialog", { name: "The Big Board" });
  await expect(board.locator("th.club-tote-game")).toHaveCount(6, { timeout: 30_000 });
  const clipped = await board.locator(".club-tote-name").evaluateAll((cells) => cells.filter((cell) => cell.scrollWidth > cell.clientWidth + 1).map((cell) => `${cell.textContent} ${cell.scrollWidth}/${cell.clientWidth}`));
  expect(clipped).toEqual([]);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
  await page.evaluate(() => document.fonts.ready);
  await expect(board).toHaveScreenshot("clubhouse-bigboard-wildcard-phone-360.png", { maxDiffPixels: 80 });
});

test("out of the playoff race, the Big Board says so and there is no ticket", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#standings", homeExtra: homeResponse("playoff-viewer-out"), scenarios: ["playoff-eliminated"] });
  const board = page.getByRole("dialog", { name: "The Big Board" });
  await expect(board.locator(".club-tote-race")).toContainText("You can no longer catch the leader; your score stands", { timeout: 30_000 });
  await expect(board.locator(".club-tote-ticket")).toHaveCount(0);
  await expect(board.locator("tr.is-you")).toHaveClass(/is-out/);
});

test("on a desktop the pop-ups sit under the site's bar, the Big Board reads large, and your ticket's games stand two across", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#standings", size: SIZES["desktop-1280"] });
  const board = page.getByRole("dialog", { name: "The Big Board" });
  await expect(board.locator(".club-tote")).toBeVisible({ timeout: 30_000 });
  const bar = await page.locator("main.clubhouse-page").evaluate((main) => main.getBoundingClientRect().top);   // the room starts under the site's bar
  const sheet = (await board.boundingBox())!;
  expect(sheet.y).toBeGreaterThanOrEqual(bar);
  expect(sheet.width).toBeLessThanOrEqual(760);
  expect(sheet.width).toBeGreaterThan(640);
  // The ticket centred at the foot of the screen.
  const ticket = (await page.locator(".clubhouse-page .club-room-ticket").boundingBox())!;
  expect(Math.abs(ticket.x + ticket.width / 2 - 640)).toBeLessThanOrEqual(2);
  await page.goto("/clubhouse#slate"); await page.reload();
  const games = page.getByRole("dialog", { name: "Your ticket" }).locator(".club-window-part > ol > li");
  await expect(games.first()).toBeVisible({ timeout: 30_000 });
  const [first, second] = await Promise.all([games.nth(0).boundingBox(), games.nth(1).boundingBox()]);
  expect(Math.abs(first!.y - second!.y)).toBeLessThanOrEqual(1);   // side by side
  expect(second!.x).toBeGreaterThan(first!.x + first!.width);
  // Only the games and the ticket scroll, so the scroll bar starts at the top of the games, never up beside the switch or the board's header.
  const scroller = await page.getByRole("dialog", { name: "Your ticket" }).evaluate((dialog) => {
    const scrolling = [...dialog.querySelectorAll<HTMLElement>("*")].filter((node) => node.scrollHeight > node.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(node).overflowY));
    return scrolling.map((node) => node.className);
  });
  expect(scroller).toEqual(["club-window-scroll"]);
});

test("the board's switch: your ticket is always there to look at, even for a week looked back on, and sending it lands back on the Big Board", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#standings", scenarios: ["upcoming-picked", "complete-survivor"] });
  const sheet = page.getByRole("dialog", { name: "The Big Board" });
  const tabs = sheet.getByRole("navigation", { name: "Board" });
  await expect(tabs).toBeVisible({ timeout: 30_000 });
  await tabs.getByRole("button", { name: "Ticket" }).click();
  await expect(page).toHaveURL(/\/clubhouse#slate$/);
  const ticket = page.getByRole("dialog", { name: "Your ticket" });
  await expect(ticket.locator(".club-window")).toBeVisible();
  // One step back from any tab closes the board.
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // A week looked back on: its ticket is there too, nothing left to change.
  await page.goto("/clubhouse#standings"); await page.reload();
  await sheet.getByLabel("Change week").selectOption({ label: "Week 3 — Final" }, { timeout: 30_000 });
  await tabs.getByRole("button", { name: "Ticket" }).click();
  await expect(ticket.locator(".club-window header .club-tote-week:not(.lab-tote-year) > span")).toHaveText(/^WEEK 3/);   // the week, which opens the week list (arrows either side flip a week)
  await expect(ticket.locator(".club-board-cell:not([disabled])")).toHaveCount(0);
});

// The ticket at the foot of the room, through a regular week, playoff rounds and a player out of the race: a place a pick (a place a game in the playoffs,
// always one row), each with its logo and lamp, and the dark stub to press.
for (const [label, home, scenario, keep] of [
  ["week", null, "upcoming-unpicked", 0],
  ["all-in", null, "upcoming-picked", 0],
  ["wild-card", "playoff-wildcard", "playoff-mixed-locks", 0],
  ["divisional", "playoff-divisional", "playoff-upcoming", 4],
  ["race-over", "playoff-viewer-out", "playoff-eliminated", 4],
] as const) {
  test(`your ticket at the foot of the room, ${label}`, async ({ page }) => {
    await openClubhouse(page, { ...(home ? { homeExtra: homeResponse(home) } : {}), scenarios: [scenario], ...(keep ? { shapeBoard: (response: BoardRead) => ({ ...response, games: response.games.slice(0, keep) }) } : {}) });
    const ticket = page.locator(".clubhouse-page .club-room-ticket");
    await expect(ticket).toBeVisible({ timeout: 30_000 });
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
    await imagesLoaded(page);
    if (label === "race-over") await expect(ticket.locator(".slip-status")).toContainText("Race over");
    // The corner's words stay inside the ticket's body, never under the stub (owner, 2026-12-06: "ALL IN / Change until kickoff" ran off it).
    const corner = ticket.locator(".slip-status");
    if (await corner.count()) {
      const [status, body] = await Promise.all([corner.boundingBox(), ticket.locator(".slip-body").boundingBox()]);
      const overflow = await corner.evaluate((node) => [...node.children].some((child) => child.scrollWidth > child.clientWidth + 1));
      expect(status!.x + status!.width).toBeLessThanOrEqual(body!.x + body!.width);
      expect(overflow).toBe(false);
    }
    // Every note shows whole: a result such as "LOST 17–24" is never cut short (owner, 2026-12-06).
    const cut = await ticket.locator(".slip-place small").evaluateAll((notes) => notes.filter((note) => note.clientWidth > 1 && note.scrollWidth > note.clientWidth + 1).map((note) => note.textContent));
    expect(cut).toEqual([]);
    const box = (await ticket.boundingBox())!;
    expect(Math.abs(box.y + box.height - 844)).toBeLessThanOrEqual(1);   // flush with the foot of the screen, however tall
    await expect(ticket).toHaveScreenshot(`clubhouse-ticket-${label}-phone-390.png`, { maxDiffPixels: 40 });
  });
}

// The ticket never covers a thing in the room: every name plate stays clear of it, through a regular week and the biggest playoff
// round, on a small phone, a big phone, a laptop and a desktop.
for (const [label, size] of [["phone-375x667", { width: 375, height: 667 }], ["phone-390", SIZES["phone-390"]], ["laptop-1366x768", { width: 1366, height: 768 }], ["desktop-1280", SIZES["desktop-1280"]]] as const) {
  for (const [when, home, scenario] of [["week", null, "upcoming-unpicked"], ["wild-card", "playoff-wildcard", "playoff-upcoming"]] as const) {
    test(`the ticket covers no name plate in the room, ${when} at ${label}`, async ({ page }) => {
      await openClubhouse(page, { size, ...(home ? { homeExtra: homeResponse(home) } : {}), scenarios: [scenario] });
      await expect(page.getByRole("navigation", { name: "Clubhouse rooms" })).toBeVisible({ timeout: 30_000 });
      await imagesLoaded(page);
      const ticket = (await page.locator(".clubhouse-page .club-room-ticket").boundingBox())!;
      const plates = await page.locator(".club-room-tag").evaluateAll((tags) => tags.map((tag) => { const box = tag.getBoundingClientRect(); return { name: tag.textContent, left: box.left, right: box.right, top: box.top, bottom: box.bottom }; }));
      for (const plate of plates) {
        const clear = plate.bottom <= ticket.y || plate.right <= ticket.x || plate.left >= ticket.x + ticket.width;
        expect(clear, `${plate.name} is clear of the ticket`).toBe(true);
      }
    });
  }
}

test("the clubhouse ticket gives the Slate's feels on an Android phone: a pick ticks, taking it back is lighter, a third pick ticks and asks which pick it replaces", async ({ page }) => {
  await page.addInitScript(() => {
    const vibrations: number[][] = [];
    (window as unknown as { vibrations: number[][] }).vibrations = vibrations;
    Object.defineProperty(navigator, "vibrate", { value: (pattern: number[]) => { vibrations.push([...pattern]); return true; }, configurable: true });
    Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36", configurable: true });
  });
  await openClubhouse(page, { scenarios: ["upcoming-unpicked"] });
  const ticket = page.getByRole("button", { name: /YOUR TICKET/ });
  await expect(ticket).toContainText("3 LEFT", { timeout: 30_000 });
  await ticket.click();
  const form = page.getByRole("dialog", { name: "Your ticket" });
  const felt = () => page.evaluate(() => (window as unknown as { vibrations: number[][] }).vibrations.splice(0));
  await felt();   // the tap that opened the ticket
  const cells = form.locator(".club-window-part .club-board-cell:not([disabled])");
  await cells.nth(0).click();
  expect(await felt()).toEqual([[10]]);   // tick: chosen
  await cells.nth(0).click();
  expect(await felt()).toEqual([[6]]);    // light tick: taken back
  await cells.nth(0).click(); await cells.nth(2).click(); await felt();
  await form.getByRole("button", { name: /Pick’em/ }).click(); await felt();
  await cells.nth(4).click();
  expect(await felt()).toEqual([[10]]);   // tick: the ticket is full, so it asks which pick to replace (as the Slate does)
  await expect(form.locator(".club-ticket-swap")).toBeVisible();
});

test("Pick'em's ticket pins Submit the same way once a pick is made", async ({ page }) => {
  await openClubhouse(page, { scenarios: ["upcoming-unpicked"], at: "/clubhouse#slate" });
  const form = page.getByRole("dialog", { name: "Your ticket" });
  await expect(form).toBeVisible({ timeout: 30_000 });
  await form.locator(".club-window-part .club-board-cell:not([disabled])").first().click();
  await expect(form.locator(".club-savebar.is-pinned")).toContainText("1 change");
  await expect(form.getByRole("button", { name: /Submit/ })).toBeInViewport();
});

test("on a full ticket, tapping another team asks which pick it replaces, as the Slate does", async ({ page }) => {
  await openClubhouse(page, { scenarios: ["upcoming-unpicked"], at: "/clubhouse#slate" });
  const form = page.getByRole("dialog", { name: "Your ticket" });
  const games = form.locator("ol > li");
  await expect(games.first()).toBeVisible({ timeout: 30_000 });
  const team = (game: number) => games.nth(game).locator(".club-board-cell").first();
  await team(0).click();
  await team(1).click();
  const first = (await team(0).locator(".club-board-team").innerText()).trim(), second = (await team(1).locator(".club-board-team").innerText()).trim();
  // The last pick moves the ticket on to Survivor when it is still to do: back to Pick’em.
  const back = form.getByRole("group", { name: "What to pick" }).getByRole("button", { name: /Pick’em/ });
  if (await back.count()) await back.click();
  const third = (await team(2).locator(".club-board-team").innerText()).trim();
  await team(2).click();
  const prompt = form.locator(".club-ticket-swap");
  await expect(prompt).toContainText(`Replace which one with ${third}`);
  await expect(prompt.locator(".club-ticket-swap-choices button")).toHaveCount(2);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("clubhouse-ticket-swap-phone-390.png", { maxDiffPixels: 60 });
  // Choosing the first pick puts the new team in its place; the prompt goes.
  await prompt.locator(".club-ticket-swap-choices button").filter({ hasText: first }).click();
  await expect(prompt).toHaveCount(0);
  await expect(team(2)).toHaveAttribute("aria-pressed", "true");
  await expect(team(0)).toHaveAttribute("aria-pressed", "false");
  await expect(team(1)).toHaveAttribute("aria-pressed", "true");
  expect(second).not.toBe("");
  // Cancel leaves the ticket as it was.
  await team(0).click();
  await form.locator(".club-ticket-swap-cancel").click();
  await expect(prompt).toHaveCount(0);
  await expect(team(0)).toHaveAttribute("aria-pressed", "false");
});

// On a phone, where the ticket and the board are the same width (a computer's wider ticket keeps the bubble at its own right edge).
test("the ticket's week bubble sits exactly where the Big Board's does, the same size, with your lamps on the left", async ({ page }) => {
  await openClubhouse(page, { scenarios: ["upcoming-picked"], at: "/clubhouse#slate" });
  const deck = page.getByRole("navigation", { name: "Board" });
  const ticketWeek = page.getByRole("dialog", { name: "Your ticket" }).locator(".club-tote-week:not(.lab-tote-year)");
  await expect(ticketWeek).toBeVisible({ timeout: 30_000 });
  const look = (node: Element) => { const box = node.getBoundingClientRect(), text = getComputedStyle(node.querySelector("span")!); return { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height), font: `${text.fontFamily} ${text.fontSize} ${text.fontWeight} ${text.letterSpacing}` }; };
  const onTicket = await ticketWeek.evaluate(look);
  const lamps = await page.getByRole("dialog", { name: "Your ticket" }).getByRole("list", { name: "Your picks" }).boundingBox();
  expect(lamps!.x).toBeLessThan(onTicket.x);
  // The bigger logos (32px) fit the row the game already had: no row grows (owner, 2026-11-28).
  const cells = page.getByRole("dialog", { name: "Your ticket" }).locator(".club-window-part .club-board-cell");
  const sizes = await cells.evaluateAll((nodes) => nodes.map((node) => ({ cell: Math.round(node.getBoundingClientRect().height), logo: (node.querySelector(".club-room-logo") as HTMLElement).offsetHeight })));
  for (const size of sizes) expect(size).toEqual({ cell: 50, logo: 32 });
  await deck.getByRole("button", { name: "Big Board" }).click();
  const onBoard = await page.getByRole("dialog", { name: "The Big Board" }).locator(".club-tote-week:not(.lab-tote-year)").evaluate(look);
  expect(onTicket).toEqual(onBoard);
});

test("an extra pick gives the ticket a third place: it is never owed, three picks send, and a fourth asks which to replace", async ({ page }) => {
  await openClubhouse(page, { scenarios: ["upcoming-unpicked"], at: "/clubhouse#slate", homeExtra: { extraPicks: { p2: 1 } } });
  const form = page.getByRole("dialog", { name: "Your ticket" });
  await expect(form).toBeVisible({ timeout: 30_000 });
  await expect(form.getByRole("list", { name: "Your picks" })).toContainText("P3");
  await expect(form.getByRole("button", { name: /Pick’em: pick up to 3 vs. the spread/ })).toBeVisible();
  const games = form.locator("ol > li");
  const team = (game: number) => games.nth(game).locator(".club-board-cell").first();
  await team(0).click();
  await team(1).click();
  // The second pick (the week's own two) moves the ticket on to Survivor; the third pick is the extra, made back on Pick’em.
  const back = form.getByRole("group", { name: "What to pick" }).getByRole("button", { name: /Pick’em/ });
  if (await back.count()) await back.click();
  await team(2).click();
  await expect(form.locator(".club-ticket-swap")).toHaveCount(0);   // room for the third
  await expect(form.locator(".club-savebar")).toContainText("3 changes");
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("clubhouse-ticket-extra-pick-phone-390.png", { maxDiffPixels: 60 });
  await team(3).click();
  await expect(form.locator(".club-ticket-swap")).toContainText("Replace which one");   // full at three
  await form.locator(".club-ticket-swap-choices button").first().click();
  await form.getByRole("button", { name: /Submit picks/ }).click();
  await expect.poll(() => sent.length).toBe(1);
  const body = sent[0] as { selections: Array<{ gameId: string; teamId: string }> };
  expect(body.selections).toHaveLength(3);
});

test("without an extra pick the ticket stops at two", async ({ page }) => {
  await openClubhouse(page, { scenarios: ["upcoming-unpicked"], at: "/clubhouse#slate" });
  const form = page.getByRole("dialog", { name: "Your ticket" });
  await expect(form).toBeVisible({ timeout: 30_000 });
  await expect(form.getByRole("list", { name: "Your picks" })).not.toContainText("P3");
  await expect(form.getByRole("button", { name: /Pick’em: pick 2 vs. the spread/ })).toBeVisible();
});

// Sent but not all in (owner, 2026-12-03): the send button counts what is still owed instead of saying "Submitted ✓".
for (const [scenario, says] of [
  ["upcoming-no-survivor", "1 of 2 in · 1 to pick"],
  ["playoff-divisional-upcoming", "2 of 4 in · 2 to pick"],
  ["upcoming-picked", "Submitted ✓"],
] as const) {
  test(`the ticket's send button says "${says}" (${scenario})`, async ({ page }) => {
    await openClubhouse(page, { scenarios: [scenario], at: "/clubhouse#slate", homeExtra: scenario.startsWith("playoff") ? homeResponse("playoff-divisional") : {} });
    const ticket = page.getByRole("dialog", { name: "Your ticket" });
    const button = ticket.locator(".club-window-submit");
    await expect(button).toHaveText(says, { timeout: 30_000 });
    await expect(button).toBeDisabled();   // nothing changed, so nothing to send
    if (scenario === "playoff-divisional-upcoming") {
      await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
      await button.scrollIntoViewIfNeeded();
      await page.evaluate(() => document.fonts.ready);
      await expect(ticket.locator(".club-savebar")).toHaveScreenshot("clubhouse-ticket-owed-phone-390.png", { maxDiffPixels: 20 });
    }
  });
}

// The arrow points the way the ticket will go (owner, 2026-12-11, flipping 2026-12-09's): down when it is whole, up when tucked, and it
// turns with a pull, all the way over at the point where letting go will fold it.
test("the ticket's arrow points down when whole, up when tucked, and turns with the pull", async ({ page }) => {
  await openClubhouse(page);
  const ticket = page.locator(".clubhouse-page .club-room-ticket");
  await expect(ticket).toBeVisible({ timeout: 30_000 });
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
  const turn = () => page.locator(".club-ticket-arrow").evaluate((node) => parseFloat(getComputedStyle(node).rotate) || 0);
  expect(await turn(), "whole: straight down").toBe(0);
  const start = (await ticket.boundingBox())!;
  const x = start.x + start.width * 0.4;
  const y = start.y + start.height * 0.5;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 18, { steps: 3 });
  const half = await turn();
  expect(half, "half way to the mark: on its side").toBeGreaterThan(60);
  expect(half).toBeLessThan(120);
  await page.mouse.move(x, y + 60, { steps: 4 });
  expect(await turn(), "past the mark: all the way up").toBe(180);
  await page.mouse.up();
  await expect(ticket.locator(".slip")).toHaveClass(/is-tucked/);
  expect(await turn(), "tucked: straight up").toBe(180);
  const low = (await ticket.boundingBox())!;
  await page.mouse.move(x, low.y + low.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, low.y + low.height / 2 - 18, { steps: 3 });
  const rising = await turn();
  expect(rising, "pulled up half way: on its side").toBeGreaterThan(60);
  expect(rising).toBeLessThan(120);
  await page.mouse.up();
  expect(await turn(), "let go short: back up").toBe(180);
});

// On a desktop the whole ticket covered the Bowl Pool plate on the poker table (owner, 2026-12-09): a label the ticket would cover steps
// up clear of it. The ticket's top-left corner is square where the arrow tab stands on it, so no gap opens between them.
test("on a desktop the room's labels stay clear of the whole ticket, and the tab stands square on its corner", async ({ page }) => {
  await openClubhouse(page, { bowl: bowlRead(), homeExtra: { survivorComplete: true, survivorChampionName: "Walt", survivorCrownedAt: "2026-09-20T12:00:00Z", serverTime: "2026-12-10T18:00:00Z" } });
  await page.setViewportSize({ width: 1280, height: 720 });
  const dock = page.locator(".club-ticket-dock");
  await expect(dock).toBeVisible({ timeout: 30_000 });
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await imagesLoaded(page);
  const plate = page.locator(".club-room-tag", { hasText: "Bowl Pool" }).first();
  await expect.poll(async () => (await plate.boundingBox())!.y + (await plate.boundingBox())!.height, { message: "the plate's foot is above the tab" })
    .toBeLessThan((await page.locator(".club-ticket-tab").boundingBox())!.y);
  const box = (await dock.boundingBox())!;
  await expect(page).toHaveScreenshot("clubhouse-ticket-clear-of-labels-desktop-1280.png", { clip: { x: box.x - 40, y: box.y - 120, width: box.width + 80, height: box.height + 120 }, maxDiffPixels: 60 });
});
