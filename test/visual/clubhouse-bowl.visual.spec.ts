// The Bowl Pool in the clubhouse: the Bowl ticket, its Sheet, the dial, claiming a seat and the bowls on the ticker.
import { expect, test } from "@playwright/test";

import { boardResponse } from "./slate-fixtures.mjs";
import { SIZES, sent, openClubhouse, openPastSeason, heldColumnsFlush, bowlRead, bowlReadPlayed } from "./clubhouse-helpers";
import { holdStill, imagesLoaded } from "./images-loaded";


for (const [phase, homeExtra, table] of [
  ["while Survivor runs", {}, "Survivor"],
  ["with Survivor decided and the Bowl Pool not yet open", { survivorComplete: true, survivorChampionName: "Walt", survivorCrownedAt: "2026-09-20T12:00:00Z" }, null],
  ["in bowl season with Survivor decided", { survivorComplete: true, survivorChampionName: "Walt", survivorCrownedAt: "2026-09-20T12:00:00Z", serverTime: "2026-12-10T18:00:00Z" }, "Bowl Pool"],
] as const) {
  test(`the poker table shows only the pool being played, and the board's tabs are always all four, ${phase}`, async ({ page }) => {
    await openClubhouse(page, { homeExtra, bowl: bowlRead() });
    const room = page.getByRole("navigation", { name: "Clubhouse rooms" });
    await expect(room).toBeVisible({ timeout: 30_000 });
    await expect(room.getByRole("button", { name: "Survivor", exact: true })).toHaveCount(table === "Survivor" ? 1 : 0);
    await expect(room.getByRole("button", { name: "Bowl Pool", exact: true })).toHaveCount(table === "Bowl Pool" ? 1 : 0);
    if (table === "Bowl Pool") {
      await expect(room.locator(".club-room-tag.is-bowl-pool")).toHaveCount(1);
      await room.getByRole("button", { name: "Bowl Pool", exact: true }).click();
      await expect(page).toHaveURL(/\/clubhouse#bowl$/);
      await page.getByRole("dialog", { name: "Bowl Pool" }).getByRole("button", { name: "Close" }).click();
    }
    await room.getByRole("button", { name: "The Big Board", exact: true }).click();
    const tabs = page.getByRole("dialog", { name: "The Big Board" }).getByRole("navigation", { name: "Board" });
    await expect(tabs.getByRole("button")).toHaveText(["Bowl Pool", "Survivor", "Big Board", "Ticket"], { timeout: 30_000 });
  });
}

test("in bowl season while Survivor still runs, the Bowl Pool's plate hangs right below Survivor's and opens the Bowl Pool", async ({ page }) => {
  await openClubhouse(page, { bowl: bowlRead(false), homeExtra: { serverTime: "2026-12-10T18:00:00Z" } });
  const room = page.getByRole("navigation", { name: "Clubhouse rooms" });
  const survivor = room.getByRole("button", { name: "Survivor", exact: true });
  const bowl = room.getByRole("button", { name: "Bowl Pool", exact: true });
  await expect(bowl).toBeVisible({ timeout: 30_000 });
  await expect(survivor).toHaveCount(1);
  await expect(bowl.locator("small")).toHaveText("Claim your seat");
  // One column: the Bowl Pool's plate right below Survivor's, centred on it.
  const [top, below] = await Promise.all([survivor.boundingBox(), bowl.boundingBox()]);
  expect(below!.y).toBeGreaterThan(top!.y + top!.height - 1);
  expect(below!.y - (top!.y + top!.height)).toBeLessThan(10);
  expect(Math.abs((below!.x + below!.width / 2) - (top!.x + top!.width / 2))).toBeLessThan(2);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("clubhouse-room-survivor-and-bowl-phone-390.png", { maxDiffPixels: 300 });
  await bowl.click();
  await expect(page).toHaveURL(/\/clubhouse#bowl$/);
  await expect(page.getByRole("dialog", { name: "Bowl Pool" })).toBeVisible();
});

test("the year list turns the whole sheet to an earlier season: its Big Board week by week, its Survivor table and its Bowl sheet, nothing to pick", async ({ page }) => {
  const { board, asked } = await openPastSeason(page);
  // This season first, the year just left of the week.
  const year = board.getByLabel("Change season");
  const week = board.getByLabel("Change week");
  await expect(year).toHaveValue("2026");
  expect((await year.locator("..").boundingBox())!.x).toBeLessThan((await week.locator("..").boundingBox())!.x);
  await year.selectOption("2025");
  await expect(board.locator(".lab-tote-year span")).toHaveText(/^2025/);
  expect(asked).toEqual(expect.arrayContaining(["home", "opening week"]));
  await expect(board.locator(".club-tote-ticket")).toHaveCount(0);   // an earlier season is only looked back on
  await expect(board.locator("header")).toContainText("FINAL");
  // Any week of it, from the same week list.
  await board.getByLabel("Change week").selectOption({ label: "Week 3 — Final" });
  await expect(board.locator("header")).toContainText("WEEK 3 · FINAL");
  expect(asked.filter((entry) => entry !== "home" && entry !== "opening week" && entry !== "bowl")).toHaveLength(1);
  await expect(board.getByLabel("Change season")).toHaveValue("2025");
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("clubhouse-history-big-board-phone-390.png", { maxDiffPixels: 60 });
  // Survivor names the season, not a week, and has no pick to make.
  const deck = page.getByRole("navigation", { name: "Board" });
  await deck.getByRole("button", { name: "Survivor" }).click();
  const survivor = page.getByRole("dialog", { name: "Survivor" });
  await expect(survivor.getByLabel("Change season")).toHaveValue("2025");
  await expect(survivor.getByRole("button", { name: /^Pick/ })).toHaveCount(0);
  // The Bowl Pool: that season's, opened on its Sheet, the year centred over Wins and Player.
  await deck.getByRole("button", { name: "Bowl Pool" }).click();
  const sheet = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-sheet");
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  expect(asked).toContain("bowl");
  const corner = (await sheet.locator(".club-bowl-sheet-year").boundingBox())!;
  const pill = (await sheet.getByLabel("Change season").locator("..").boundingBox())!;
  const columns = [(await sheet.locator("thead th.club-bowl-sheet-rec").boundingBox())!, (await sheet.locator("thead th.club-bowl-sheet-name").boundingBox())!];
  expect(corner.x).toBeCloseTo(columns[0].x, 0);
  expect(corner.y + corner.height).toBeLessThanOrEqual(columns[0].y + 1);   // above Wins and Player
  expect(Math.abs(pill.x + pill.width / 2 - (corner.x + corner.width / 2))).toBeLessThanOrEqual(1);   // centred across both
  await expect(sheet).toHaveScreenshot("clubhouse-history-bowl-sheet-phone-390.png", { maxDiffPixels: 60 });
  // Back to this season: the whole sheet follows.
  await sheet.getByLabel("Change season").selectOption("2026");
  await deck.getByRole("button", { name: "Big Board" }).click();
  await expect(board.getByLabel("Change season")).toHaveValue("2026");
});

test("the Survivor table and the Bowl sheet hold their left columns flush with the edge while they scroll", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#survivor", bowl: bowlRead() });
  const survivor = page.getByRole("dialog", { name: "Survivor" }).getByRole("region", { name: /Survivor Table/ });
  await expect(survivor).toBeVisible({ timeout: 30_000 });
  expect(await heldColumnsFlush(survivor)).toBe(true);
  await page.getByRole("navigation", { name: "Board" }).getByRole("button", { name: "Bowl Pool" }).click();
  await page.getByRole("button", { name: "Sheet", exact: true }).click({ timeout: 30_000 });
  expect(await heldColumnsFlush(page.getByRole("region", { name: "Bowl sheet, scrolls sideways" }))).toBe(true);
});

// The season dial is solid (owner, 2026-11-29: "the arc shouldn't be see through at all"): a navy face under the whole arc, and the track and
// the moons in solid colours, so the cloth never shows through.
test("the Bowl ticket's season dial is solid: nothing in its arc lets the cloth show through", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl: bowlRead() });
  const gauge = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-gauge").first();
  await expect(gauge).toBeVisible({ timeout: 30_000 });
  const paints = await gauge.evaluate((figure) => [".club-bowl-gauge-face", ".club-bowl-gauge-track", ".club-bowl-moon-dark", ".club-bowl-moon-lit"].map((selector) => {
    const node = figure.querySelector(selector);
    if (!node) return `${selector}: missing`;
    const style = getComputedStyle(node);
    const paint = selector.endsWith("track") ? style.stroke : style.fill;
    const alpha = /rgba?\(([^)]+)\)/.exec(paint)?.[1].split(/[ ,/]+/).filter(Boolean)[3];
    return `${selector}: ${alpha === undefined || Number(alpha) === 1 ? "solid" : paint}`;
  }));
  expect(paints).toEqual([".club-bowl-gauge-face: solid", ".club-bowl-gauge-track: solid", ".club-bowl-moon-dark: solid", ".club-bowl-moon-lit: solid"]);
  await page.addStyleTag({ content: "*, *::before, *::after { animation: none !important; transition: none !important; }" });
  await expect(gauge).toHaveScreenshot("clubhouse-bowl-dial-solid-phone-390.png", { maxDiffPixels: 30 });
});

test("the Bowl Pool's spot opens the Bowl ticket: pennants for picks owed, the season gauge, standings, and a save that sends the open picks", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl: bowlRead() });
  const sheet = page.getByRole("dialog", { name: "Bowl Pool" });
  const ticket = sheet.locator(".club-bowl-ticket");
  await expect(ticket).toBeVisible({ timeout: 30_000 });
  await expect(ticket.getByRole("img", { name: "3 of 4 games left" })).toBeVisible();
  // The Picks open at the next bowl to kick off (owner, 2026-12-16): the Rose Bowl is final and the playoff game is on, so the list starts at
  // the next one's day.
  const nextDayOffset = () => ticket.locator(".club-window-scroll").evaluate((node) => Math.abs(Math.round(node.querySelectorAll(".club-bowl-day")[2].getBoundingClientRect().top - node.getBoundingClientRect().top)));
  await expect.poll(nextDayOffset).toBeLessThanOrEqual(1);
  await expect(ticket.locator(".club-bowl-counts .is-owed dd")).toHaveText("1");   // to pick
  await expect(ticket.locator(".club-bowl-game")).toHaveClass([/is-done/, /is-missed/, /is-owed/, /is-picked/]);
  // A known bowl flies its own logo; one with no logo file its short name.
  await expect(ticket.locator(".club-bowl-game").nth(1).locator(".club-bowl-flag.is-logo image")).toHaveAttribute("href", "/bowl-logos/cfp.webp");   // a first-round game on campus flies the playoff's logo
  await expect(ticket.locator(".club-bowl-game").nth(0).locator(".club-bowl-flag.is-logo image")).toHaveAttribute("href", "/bowl-logos/rose.webp");
  await expect(ticket.locator(".club-bowl-game").nth(2).locator(".club-bowl-flag-name")).toHaveText("SNOOZEVILLE MATTRESS");
  await expect(ticket.getByRole("button", { name: /^Ohio State -3.5, final 27, covered/ })).toBeDisabled();
  // The side that covered shows a green check beside its score, not a word (owner, 2026-12-15); the side that missed shows nothing there.
  await expect(ticket.getByRole("button", { name: /^Ohio State -3.5, final 27, covered/ }).locator(".club-bowl-covered")).toBeVisible();
  await expect(ticket.getByRole("button", { name: /^Indiana \+3.5, final 20/ }).locator(".club-bowl-covered")).toHaveCount(0);
  await expect(ticket.locator(".club-bowl-game").first()).not.toContainText("COVERED");
  // Pick the open bowl, set the tiebreaker, save: only open bowls are sent, as the classic page sends them.
  await ticket.getByRole("button", { name: "Arizona -2.5" }).click();
  await ticket.getByRole("textbox", { name: /Tiebreaker/ }).fill("47");
  // Saving leaves you where you are on the ticket, never back at the top.
  const scroller = ticket.locator(".club-window-scroll");
  const before = await scroller.evaluate((node) => node.scrollTop);
  expect(before, "scrolled down to the tiebreaker").toBeGreaterThan(0);
  await ticket.getByRole("button", { name: "Save picks" }).click();
  await expect.poll(() => sent.length).toBe(1);
  await expect.poll(() => page.locator(".club-bowl-ticket .club-window-scroll").evaluate((node) => node.scrollTop)).toBeGreaterThan(before - 4);
  expect(sent[0]).toEqual({ optedIn: true, championshipTotalGuess: 47, selections: [{ gameId: "g3", teamId: "h3", side: "favorite" }, { gameId: "g4", teamId: "a4", side: "underdog" }] });
  // The standings are the Sheet's first column, so there is no separate Standings tab.
  await expect(ticket.getByRole("button", { name: "Standings", exact: true })).toHaveCount(0);
  await ticket.getByRole("button", { name: "Sheet", exact: true }).click();
  await expect(ticket.locator(".club-bowl-sheet tbody tr.is-you")).toContainText("Tyler");
  // The Sheet opens with the last bowl that has ended as its first column (owner, 2026-12-16): the Rose Bowl, the only final, so at its left edge.
  await expect.poll(() => ticket.locator(".club-bowl-sheet-scroll").evaluate((node) => Math.round(node.scrollLeft))).toBe(0);
  // Back on the Picks, they open at the next bowl to kick off again.
  await ticket.getByRole("button", { name: "Picks", exact: true }).click();
  await expect.poll(nextDayOffset).toBeLessThanOrEqual(1);
});

// A semifinal waits on the round before it: until both teams are set there is nothing to press, nothing owed, and the Sheet says the same
// (owner, 2027-01-02: a lit lamp on the Sheet over an open game on the Picks).
test("a playoff game whose teams are not set cannot be picked, is not owed, and never costs the rest of a save", async ({ page }) => {
  const read = bowlRead();
  const waiting = { ...read.games[2], id: "g5", bowl_name: "Capital One Orange Bowl", is_cfp: true, kickoff_at: "2026-10-04T00:30:00Z", away_team_id: null, home_team_id: null, awayTeam: null, homeTeam: null, line: null };
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl: { ...read, games: [...read.games.slice(0, 3), waiting, read.games[3]] } });
  const ticket = page.locator(".club-bowl-ticket");
  await expect(ticket).toBeVisible({ timeout: 30_000 });
  await expect(ticket.locator(".club-bowl-counts .is-owed dd")).toHaveText("1");
  const boxes = ticket.getByRole("button", { name: "TBD —" });
  await expect(boxes).toHaveCount(2);
  for (const box of await boxes.all()) await expect(box).toBeDisabled();
  await ticket.getByRole("button", { name: "Arizona -2.5" }).click();
  await ticket.getByRole("button", { name: "Save picks" }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect((sent[0] as { selections: Array<{ gameId: string }> }).selections.map((pick) => pick.gameId)).toEqual(["g3", "g4"]);
  await ticket.getByRole("button", { name: "Sheet", exact: true }).click();
  await expect(ticket.getByText("Teams TBD")).toBeVisible();
  await expect(ticket.locator(".club-bowl-sheet tbody tr.is-you td").nth(3).locator(".is-lit, .is-hidden")).toHaveCount(0);
});

// Each bowl day's heading says the weekday once (owner, 2026-12-03: it showed twice) and fits on one short line: the calendar leaf (month and
// date), the day spelled out, and the game count at the right.
test("a bowl day's heading names its weekday once, on one line with its game count", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl: bowlRead() });
  const ticket = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-ticket");
  const heading = ticket.locator(".club-bowl-day h4").first();
  await expect(heading).toBeVisible({ timeout: 30_000 });
  const text = await heading.evaluate((node) => (node as HTMLElement).innerText.replace(/\s+/g, " ").trim());
  expect(text.match(/Tuesday/g)).toHaveLength(1);
  expect(text).not.toMatch(/\bTUE\b/);
  await expect(heading.locator(".club-bowl-leaf")).toHaveText("SEP29");
  const day = (await heading.locator(".club-bowl-dayname").boundingBox())!;
  const count = (await heading.locator("small").boundingBox())!;
  const box = (await heading.boundingBox())!;
  expect(Math.abs((count.y + count.height / 2) - (day.y + day.height / 2))).toBeLessThanOrEqual(4);
  expect(count.x + count.width).toBeGreaterThan(box.x + box.width - 24);
  expect(box.height).toBeLessThanOrEqual(52);
});

test("a player who sat the Bowl Pool out sees the Sheet alone once the first bowl has kicked off: no picks, no counts, no seat to claim", async ({ page }) => {
  const read = { ...bowlRead(false), entryOpen: false };
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl: read });
  const ticket = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-ticket");
  await expect(ticket).toBeVisible({ timeout: 30_000 });
  await expect(ticket.locator(".club-bowl-sheet")).toBeVisible();
  await expect(ticket.getByText(/You sat this one out/)).toBeVisible();
  await expect(ticket.getByRole("group", { name: "Bowl Pool view" })).toHaveCount(0);
  await expect(ticket.locator(".club-bowl-counts")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Claim your seat/ })).toHaveCount(0);
  // Opened straight on the Sheet, it starts at the last bowl that has ended too (the first here, so its left edge).
  await expect.poll(() => ticket.locator(".club-bowl-sheet-scroll").evaluate((node) => Math.round(node.scrollLeft))).toBe(0);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("clubhouse-bowl-outsider-phone-390.png", { maxDiffPixels: 60 });
});

test("on the Bowl Sheet an up-and-down scroll comes to rest on a whole row, as a sideways swipe rests on a whole bowl", async ({ page }) => {
  const read = bowlRead();
  read.standings = [...read.standings, ...Array.from({ length: 16 }, (_, index) => ({ playerId: `x${index}`, playerName: `Player ${index + 1}`, wins: 0, losses: 1 }))];
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl: read });
  const ticket = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-ticket");
  await ticket.getByRole("button", { name: "Sheet", exact: true }).click({ timeout: 30_000 });
  const scroller = ticket.locator(".club-bowl-sheet-scroll");
  await expect(ticket.locator(".club-bowl-sheet tbody tr")).toHaveCount(18);
  // How far the nearest row's top is from the foot of the header that stays at the top.
  const offset = () => scroller.evaluate((node) => {
    const headFoot = node.querySelector("thead")!.getBoundingClientRect().bottom;
    return Math.min(...[...node.querySelectorAll(".club-bowl-sheet tbody tr")].map((row) => Math.abs(row.getBoundingClientRect().top - headFoot)));
  });
  const rowHeight = await ticket.locator(".club-bowl-sheet tbody tr").first().evaluate((row) => row.getBoundingClientRect().height);
  // A wheel turn that stops part-way into a row: the sheet settles with a whole row just under the header.
  const box = (await scroller.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, rowHeight * 3.3);
  // Once the scroll has come to rest (the same place twice running), a whole row sits just under the header.
  let last = -1;
  await expect.poll(async () => { const now = await scroller.evaluate((node) => node.scrollTop); const still = now === last; last = now; return still; }, { intervals: [250] }).toBe(true);
  expect(await offset(), "a row rests just under the header").toBeLessThan(1.5);
  expect(await scroller.evaluate((node) => node.scrollTop), "and it did scroll").toBeGreaterThan(rowHeight * 2);
});

test("the Bowl Sheet always ends on a whole row: no name is ever cut in half at its foot, at any screen height", async ({ page }) => {
  const read = bowlRead();
  read.standings = [...read.standings, ...Array.from({ length: 16 }, (_, index) => ({ playerId: `x${index}`, playerName: `Player ${index + 1}`, wins: 0, losses: 1 }))];
  for (const size of [{ width: 390, height: 844 }, { width: 390, height: 700 }, { width: 375, height: 667 }, { width: 1280, height: 800 }]) {
    await page.setViewportSize(size);
    await openClubhouse(page, { at: "/clubhouse#bowl", bowl: read, size });
    const ticket = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-ticket");
    await ticket.getByRole("button", { name: "Sheet", exact: true }).click({ timeout: 30_000 });
    const scroller = ticket.locator(".club-bowl-sheet-scroll");
    await expect(ticket.locator(".club-bowl-sheet tbody tr")).toHaveCount(18);
    // The rows' share of the Sheet's height, in rows: a whole number.
    await expect.poll(() => scroller.evaluate((node) => {
      const head = node.querySelector("thead")!.getBoundingClientRect().height, row = node.querySelector("tbody tr")!.getBoundingClientRect().height;
      const inside = node.clientHeight - parseFloat(getComputedStyle(node).paddingBottom) - head;
      return Math.abs(inside / row - Math.round(inside / row));
    }), { message: `whole rows at ${size.width}x${size.height}` }).toBeLessThan(0.03);
  }
});

test("the Bowl tiebreaker sits in the title game's own box, and saving without it reminds you", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl: bowlRead() });
  const ticket = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-ticket");
  const box = ticket.locator(".club-window-ticket");
  const titleGame = ticket.locator(".club-bowl-game").nth(3);
  await expect(titleGame.getByRole("textbox", { name: /Tiebreaker/ })).toBeVisible({ timeout: 30_000 });
  await expect(titleGame).toContainText("Closest wins.");
  // The tiebreaker spans the game's whole width, edge to edge with its two teams.
  const [guess, teams] = await Promise.all([titleGame.locator(".club-bowl-guess").boundingBox(), titleGame.locator(".club-board-cell").evaluateAll((cells) => { const boxes = cells.map((cell) => cell.getBoundingClientRect()); return { left: Math.min(...boxes.map((box) => box.left)), right: Math.max(...boxes.map((box) => box.right)) }; })]);
  expect(Math.abs(guess!.x - teams.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(guess!.x + guess!.width - teams.right)).toBeLessThanOrEqual(1);
  await expect(box.getByRole("textbox", { name: /Tiebreaker/ })).toHaveCount(0);
  await ticket.getByRole("button", { name: "Arizona -2.5" }).click();
  await ticket.getByRole("button", { name: "Save picks" }).click();
  await expect.poll(() => sent.length).toBe(1);
  await expect(box.getByRole("status")).toContainText("Don’t forget your tiebreaker");
  await expect(ticket.getByRole("button", { name: /Saved at/ })).toBeVisible();
});

test("closing the Bowl ticket with picks not saved asks first", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl: bowlRead() });
  const ticket = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-ticket");
  await ticket.getByRole("button", { name: "Arizona -2.5" }).click({ timeout: 30_000 });
  await page.keyboard.press("Escape");
  const ask = page.getByRole("dialog", { name: "Your bowl picks aren’t saved yet" });
  // It wears the Bowl Pool's navy and gold, not the clubhouse green.
  await expect(ask).toHaveClass(/is-bowl/);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("clubhouse-bowl-unsaved-ask-phone-390.png", { maxDiffPixels: 60 });
  await ask.getByRole("button", { name: "Save my picks" }).click();
  await expect.poll(() => sent.length).toBe(1);
  await expect(page.getByRole("dialog", { name: "Bowl Pool" })).toHaveCount(0);
});

test("in bowl season the room's ticker carries the bowls too, by the schools' short names under the bowl's name", async ({ page }) => {
  await openClubhouse(page, { bowl: bowlRead(), homeExtra: { serverTime: "2026-12-10T18:00:00Z" } });
  const ticker = page.locator(".club-room-screen.is-spreads");
  await expect(ticker.locator("p.is-bowl").first()).toBeAttached({ timeout: 30_000 });
  await expect(ticker.locator("p.is-bowl").first().locator("small")).toContainText("·");
  await expect(ticker.locator("p:not(.is-bowl)").first()).toBeAttached();   // the NFL games are still there
});

test("the Bowl ticket's Sheet is everyone's picks on every bowl: a school once a bowl kicks off, a lit lamp for a hidden pick, an unlit one for none", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl: bowlRead() });
  const ticket = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-ticket");
  await ticket.getByRole("button", { name: "Sheet", exact: true }).click({ timeout: 30_000 });
  const sheet = ticket.getByRole("region", { name: /Bowl sheet/ });
  await expect(sheet.locator("tbody tr")).toHaveCount(2);
  await expect(sheet.getByLabel(/^Earl, Rose Bowl Game[^:]*: \w+, lost$/)).toBeAttached();   // the Bowl Card's own names for the bowl and the school
  await expect(sheet.getByRole("img", { name: /Earl, .*: pick in, hidden until kickoff/ })).toHaveCount(1);
  await expect(sheet.getByRole("img", { name: /Earl, .*: no pick$/ })).toHaveCount(1);
  await expect(sheet.getByLabel(/^Tyler, Rose Bowl Game[^:]*: [\w ]+, won$/)).toBeAttached();
  await expect(sheet.getByLabel("Tyler, CFP First Round: no pick, a loss")).toBeAttached();
  // Wins only, on the Bowl Card's flip tiles; every bowl column the same width.
  await expect(sheet.locator("thead th.club-bowl-sheet-rec")).toHaveText("Wins");
  const widths = await sheet.locator("col.club-bowl-sheet-col-game").evaluateAll((cols) => cols.map((col) => Math.round(col.getBoundingClientRect().width)));
  expect(new Set(widths).size).toBe(1);   // a bowl that kicked off without a pick
});

test("the Bowl sheet glides as far as a flick takes it, then rests with a game column framed beside the player columns, never part way", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl: bowlRead() });
  const ticket = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-ticket");
  await ticket.getByRole("button", { name: "Sheet", exact: true }).click({ timeout: 30_000 });
  const scroller = ticket.locator(".club-bowl-sheet-scroll");
  await expect(scroller).toBeVisible();
  // No browser snapping, which stopped a flick at the very next bowl (owner, 2026-12-05: "one game at a time", "super sticky").
  expect(await scroller.evaluate((node) => getComputedStyle(node).scrollSnapType)).toBe("none");
  // Where bowl number `at` sits flush beside the held columns.
  const column = (at: number) => scroller.evaluate((node, index) => {
    const heads = [...node.querySelectorAll("thead th.club-bowl-sheet-game")] as HTMLElement[];
    return heads[index].offsetLeft - heads[0].offsetLeft;
  }, at);
  // Where the sheet comes to rest: the same place twice running.
  const resting = async () => {
    let last = -1;
    await expect.poll(async () => { const now = await scroller.evaluate((node) => node.scrollLeft); const still = now === last; last = now; return still; }, { intervals: [250] }).toBe(true);
    return last;
  };
  // Let go a little way into the second bowl and it eases back onto the first one's left edge, just past the held columns, and promptly
  // (owner, 2026-12-06: "too much air" before it settled): there within half a second of the scroll ending.
  await page.emulateMedia({ reducedMotion: "no-preference" });   // the glide is motion: with reduced motion asked for it goes straight there
  // It glides there, seen on the way (owner, 2026-12-13: it "just instantly pops there"): part way for a good part of its glide. Measured
  // in time, not frames: a busy CI machine drew 5 frames of the same glide where a free one draws 14 (2026-12-15); a pop is part way for none.
  const { settled, between, partWayFor } = await scroller.evaluate((node) => new Promise<{ settled: number; between: number; partWayFor: number }>((resolve) => {
    const began = performance.now();
    let between = 0, first = 0, last = 0;
    node.scrollTo({ left: 20, behavior: "instant" });
    const look = (now: number) => {
      if (node.scrollLeft > 1 && node.scrollLeft < 19) { between += 1; first ||= now; last = now; }
      const done = { between, partWayFor: last - first };
      if (node.scrollLeft < 1) resolve({ settled: performance.now() - began, ...done });
      else if (performance.now() - began > 2000) resolve({ settled: Infinity, ...done });
      else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }));
  expect(settled, "settled within half a second").toBeLessThan(500);
  expect(between, "frames seen on the way").toBeGreaterThanOrEqual(3);
  expect(partWayFor, "part way for at least 120 ms of the glide").toBeGreaterThanOrEqual(120);
  expect(Math.abs(await resting() - await column(0))).toBeLessThan(2);
  // A flick past more than one bowl rests on the bowl it reached (the third), not the next one along.
  await scroller.evaluate((node) => {
    const heads = [...node.querySelectorAll("thead th.club-bowl-sheet-game")] as HTMLElement[];
    node.scrollTo({ left: heads[2].offsetLeft - heads[0].offsetLeft + 20, behavior: "instant" });
  });
  expect(Math.abs(await resting() - await column(2))).toBeLessThan(2);
  // Flicked all the way, it stays at the far end.
  await scroller.evaluate((node) => node.scrollTo({ left: node.scrollWidth, behavior: "instant" }));
  expect(await resting()).toBe(await scroller.evaluate((node) => node.scrollWidth - node.clientWidth));
});

test("on the Bowl ticket only the team you picked is outlined in gold, and you can switch teams or take the pick back", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl: bowlRead() });
  const row = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-game").nth(3);   // open, its pick already saved (Miami, the underdog: listed second)
  const cells = row.locator("button.club-board-cell");
  const outlined = () => cells.evaluateAll((all) => all.map((cell) => parseFloat(getComputedStyle(cell.querySelector(".club-board-trace")!).borderTopWidth) > 0));
  await expect(cells.first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(outlined).toEqual([false, true]);
  await cells.nth(0).click();   // switch teams
  await expect.poll(outlined).toEqual([true, false]);
  await cells.nth(0).click();   // tapping the pick again takes it back
  await expect.poll(outlined).toEqual([false, false]);
});

test("before a player claims a seat the Bowl Pool's pop-up is the Claim your seat ticket", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl: bowlRead(false) });
  const sheet = page.getByRole("dialog", { name: "Bowl Pool" });
  const claim = sheet.getByRole("region", { name: "Join the Bowl Pool" });
  await expect(claim).toBeVisible({ timeout: 30_000 });
  // The claim ticket carries its own cream card and navy and gold (it once came through see-through over the room, 2026-11-25).
  expect(await claim.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("clubhouse-bowl-claim-phone-390.png", { maxDiffPixels: 40 });
  await page.setViewportSize(SIZES["desktop-1280"]);
  await expect(page).toHaveScreenshot("clubhouse-bowl-claim-desktop-1280.png", { maxDiffPixels: 40 });
  await sheet.getByRole("button", { name: "CLAIM YOUR SEAT" }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toEqual({ optedIn: true, selections: [], championshipTotalGuess: null });
});

test("the chalkboard is a still chalk drawing that opens the Season Snapshot (no title line: the chart has the room); the Bowl Pool joins only once 10 bowls are final", async ({ page }) => {
  await openClubhouse(page, { bowl: bowlRead(), homeExtra: { serverTime: "2026-12-10T18:00:00Z" } });
  const chalk = page.locator(".club-room-screen.is-chalk");
  await expect(chalk.locator(".chalk-line")).toHaveCount(7, { timeout: 30_000 });
  await expect(chalk).toHaveText("");   // no names, numbers or title on the board
  await page.getByRole("button", { name: "Season Snapshot", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Season Snapshot" });
  // Who is drawn is one running list in the chart's top left; tapping it opens the names to tick, closed until pressed (owner, 2026-11-29).
  await expect(sheet.getByRole("list", { name: "Players drawn" }).getByRole("listitem")).toHaveCount(8);
  await expect(sheet.locator(".season-snapshot-key-row")).toHaveCount(0);
  // The legend sits in the chart's top left, clear of the leaders' lines that end at the top right.
  const sides = await sheet.evaluate((node) => { const chart = node.querySelector(".season-snapshot-chart")!.getBoundingClientRect(), legend = node.querySelector(".season-snapshot-legend")!.getBoundingClientRect(); return { left: legend.left - chart.left, right: chart.right - legend.right }; });
  expect(sides.left, "the legend hugs the left").toBeLessThan(sides.right);
  await expect(sheet.getByRole("group", { name: "Pool shown" })).toHaveCount(0);   // no Bowl side before 10 bowls are final
  await expect(page).toHaveURL(/#snapshot$/);
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("clubhouse-snapshot-phone-390.png", { maxDiffPixels: 40 });
});

test("once 10 bowls are final the Season Snapshot switches to the Bowl Pool too, a point a bowl day", async ({ page }) => {
  await openClubhouse(page, { bowl: bowlReadPlayed(), homeExtra: { serverTime: "2026-12-10T18:00:00Z" } });
  await expect(page.locator(".club-room-screen.is-chalk .chalk-line")).toHaveCount(7, { timeout: 30_000 });
  await page.getByRole("button", { name: "Season Snapshot", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Season Snapshot" });
  await sheet.getByRole("button", { name: "Bowl", exact: true }).click();
  await expect(sheet.getByRole("list", { name: "Players drawn" }).getByRole("listitem")).toHaveText([/Earl\s*1/, /Tyler\s*1/]);
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("clubhouse-snapshot-bowl-phone-390.png", { maxDiffPixels: 40 });
  // The choice is remembered on this device.
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Season Snapshot", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Season Snapshot" }).getByRole("button", { name: "Bowl", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("every pop-up has the same pull notch, at the same spot, on a desktop", async ({ page }) => {
  for (const at of ["slate", "standings", "survivor", "bowl", "trophies", "rules", "notifications", "snapshot"]) {
    await openClubhouse(page, { at: `/clubhouse#${at}`, size: SIZES["desktop-1280"], bowl: bowlRead(), homeExtra: { serverTime: "2026-12-10T18:00:00Z" } });
    const handle = page.locator(".cw-sheet[open] .cw-handle");
    await expect(handle).toBeVisible({ timeout: 30_000 });
    // Once the pop-up has finished rising, its notch sits where every other one does, at the same size.
    await expect.poll(async () => {
      await page.clock.runFor(250);
      return handle.evaluate((node) => { const box = node.getBoundingClientRect(); return `${Math.round(box.x)},${Math.round(box.y)} ${Math.round(box.width)}x${Math.round(box.height)}`; });
    }, { message: at, timeout: 15_000 }).toBe("616,104 48x5");
  }
});

test("every pop-up scrolls only its data, under a heading that stands still, on a phone and a desktop", async ({ page }) => {
  const want: Record<string, string> = { slate: "club-window-scroll", bowl: "club-window-scroll", trophies: "club-wall-table", rules: "club-rules-body" };
  for (const size of [SIZES["phone-390"], SIZES["desktop-1280"]]) for (const [at, scroller] of Object.entries(want)) {
    await openClubhouse(page, { at: `/clubhouse#${at}`, size, bowl: bowlRead() });
    await expect(page.locator(".cw-sheet[open] .cw-handle")).toBeVisible({ timeout: 30_000 });
    // Once the pop-up has risen and its content is in, exactly one thing scrolls: its data.
    await expect.poll(async () => {
      await page.clock.runFor(250);
      const scrolling = await page.evaluate(() => [...document.querySelectorAll(".cw-sheet[open] *")].filter((node) => /(auto|scroll)/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight + 2).map((node) => node.className.toString()));
      // A pop-up whose whole content fits scrolls nothing at all (the clubhouse Trophy Room on a phone, since its banners went, 2026-12-13).
      return (scrolling.length === 1 && scrolling[0].includes(scroller)) || (scrolling.length === 0 && at === "trophies") ? "data only" : JSON.stringify(scrolling);
    }, { message: `${at} at ${size.width}px`, timeout: 20_000 }).toBe("data only");
  }
});

for (const [label, size] of [["phone-390", SIZES["phone-390"]], ["desktop-1280", SIZES["desktop-1280"]]] as const) {
  test(`the Bowl Pool pop-up keeps its top section short so the games get the room, at ${label}`, async ({ page }) => {
    await openClubhouse(page, { at: "/clubhouse#bowl", bowl: bowlRead(), size });
    const sheet = page.getByRole("dialog", { name: "Bowl Pool" });
    const ticket = sheet.locator(".club-bowl-ticket");
    await expect(ticket.locator(".club-bowl-game").first()).toBeVisible({ timeout: 30_000 });
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
    await holdStill(page);
    await expect(page).toHaveScreenshot(`clubhouse-bowl-top-${label}.png`, { maxDiffPixels: 60 });
    // Where the first game starts, measured from the top of the ticket: the heading, counts, dial and switch above it.
    const above = await ticket.evaluate((node) => Math.round(node.querySelector(".club-bowl-day")!.getBoundingClientRect().top - node.getBoundingClientRect().top));
    expect(above, "the first game day starts within this many px of the ticket's top").toBeLessThan(size.width < 600 ? 170 : 200);
  });
}


test("a Bowl game's small line says where it is played after the time, on one line that never makes the row taller", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl: bowlRead() });
  const ticket = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-ticket");
  const line = ticket.locator(".club-bowl-game", { hasText: "Snoozeville" }).locator(".club-bowl-name small");
  await expect(line).toContainText(/ · Boise, ID$/, { timeout: 30_000 });
  const withPlace = (await line.boundingBox())!.height;
  const bare = (await ticket.locator(".club-bowl-game", { hasText: "National Championship" }).locator(".club-bowl-name small").boundingBox())!.height;
  expect(withPlace).toBeLessThanOrEqual(bare + 1);
});

test("the trophy a champion holds stands beside their name on the Big Board and on the Bowl sheet, with every title on hover", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#standings" });
  const board = page.getByRole("dialog", { name: "The Big Board" });
  await expect(board.locator(".club-tote-name [aria-label^='Trophy:']").first()).toBeVisible({ timeout: 30_000 });
  await expect(board.locator(".club-tote-name [aria-label^='Trophy:'] [aria-hidden='true']")).toHaveCount(1);   // only the holder wears the mark
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl: bowlRead() });
  const ticket = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-ticket");
  await ticket.getByRole("button", { name: "Sheet", exact: true }).click({ timeout: 30_000 });
  const mark = ticket.locator(".club-bowl-sheet-name [aria-label='Trophy: Bowl Pool Champion 2025']");
  await expect(mark).toHaveCount(1);
  await expect(mark.locator("[aria-hidden='true']")).toHaveText("🏆");
});


test("by night the clubhouse's Claim your seat ticket takes the Bowl Pool's night colours (light words on the dark card)", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl: bowlRead(false), theme: "night" });
  const claim = page.getByRole("dialog", { name: "Bowl Pool" }).getByRole("region", { name: "Join the Bowl Pool" });
  await expect(claim).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("clubhouse-bowl-claim-night-phone-390.png", { maxDiffPixels: 40 });
});

test("a Bowl game's name never wraps onto a second line, even a long one beside a logo pennant on a phone", async ({ page }) => {
  const bowl = bowlRead() as { games: Array<Record<string, unknown>> };
  bowl.games = bowl.games.map((game, index) => ({ ...game, bowl_name: ["CFP First Round 1", "Duke's Mayo Bowl", "Radiance Technologies Independence", "CFP First Round 2"][index % 4] }));
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl });
  const names = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-name b");
  await expect(names.first()).toBeVisible({ timeout: 30_000 });
  const lines = await names.evaluateAll((nodes) => nodes.map((node) => { const range = document.createRange(); range.selectNodeContents(node); return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size; }));
  expect(lines.every((count) => count <= 1), `every name on one line (${lines.join(", ")})`).toBe(true);
});

test("the Bowl sheet's win counts are readable: cream figures on navy flaps, never cream on cream", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl: bowlRead() });
  const ticket = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-ticket");
  await expect(ticket).toBeVisible({ timeout: 30_000 });
  await ticket.getByRole("button", { name: "Sheet", exact: true }).click();
  const tile = ticket.locator(".club-bowl-sheet-rec .bowl-score-tile").first();
  await expect(tile).toBeVisible();
  // The figures stand out from their flaps: a contrast of at least 7 to 1 (cream on cream was about 1.1).
  const contrast = await tile.evaluate((node) => {
    const style = getComputedStyle(node);
    const rgb = (value: string) => { const v = value.trim(); if (v.startsWith("#")) { const h = v.length === 4 ? v.slice(1).split("").map((c) => c + c).join("") : v.slice(1, 7); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); } return (v.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number); };
    const lum = ([r, g, b]: number[]) => { const f = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const [a, b] = [lum(rgb(style.getPropertyValue("--flap-ink"))), lum(rgb(style.getPropertyValue("--flap-bg")))];
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
  expect(contrast).toBeGreaterThan(7);
  await page.addStyleTag({ content: "*, *::before, *::after { animation: none !important; transition: none !important; }" });
  await holdStill(page, ticket.locator(".club-bowl-sheet"));
  await expect(ticket.locator(".club-bowl-sheet")).toHaveScreenshot("clubhouse-bowl-sheet-phone-390.png", { maxDiffPixels: 60 });
});

test("closing or reloading the clubhouse with bowl picks not saved yet asks the browser's own leave-this-page question", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl: bowlRead() });
  const ticket = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-ticket");
  await expect(ticket).toBeVisible({ timeout: 30_000 });
  await ticket.getByRole("button", { name: "Arizona -2.5" }).click();
  const asked = new Promise<string>((resolve) => page.once("dialog", (dialog) => { resolve(dialog.type()); void dialog.dismiss(); }));
  await page.close({ runBeforeUnload: true });
  expect(await asked).toBe("beforeunload");
});

test("after a change, Save rides a bar pinned to the foot of the ticket, with the count of changes, in view without scrolling", async ({ page }) => {
  const bowl = bowlRead() as { games: Array<Record<string, unknown>> };
  // a long list: the open bowl repeated down the days, so the save button would be far below
  bowl.games = [...bowl.games, ...Array.from({ length: 10 }, (_, i) => ({ ...bowl.games[2], id: `x${i}`, bowl_name: `Extra Bowl ${i + 1}`, kickoff_at: `2026-10-${String(5 + i).padStart(2, "0")}T20:00:00Z` }))];
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl });
  const ticket = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-ticket");
  await expect(ticket).toBeVisible({ timeout: 30_000 });
  const save = ticket.getByRole("button", { name: "Save picks" });
  await expect(ticket.locator(".club-savebar.is-pinned")).toHaveCount(0);
  await ticket.getByRole("button", { name: "Arizona -2.5" }).first().click();
  await expect(ticket.locator(".club-savebar.is-pinned")).toContainText("1 change");
  await expect(save).toBeInViewport();
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("clubhouse-bowl-savebar-phone-390.png", { maxDiffPixels: 60 });
});

test("the Bowl sheet's heading row (bowls, schools and spreads) stays in sight while a long list of players scrolls under it", async ({ page }) => {
  const read = bowlRead();
  // A day with three bowls, names of one, two and three lines, so the day's band and the centred names are both in the picture.
  const team = (id: string, name: string) => ({ id, full_name: name, short_name: name });
  read.games.splice(3, 0,
    { id: "g5", bowl_name: "Gasparilla Bowl", kickoff_at: "2026-10-02T23:00:00Z", status: "scheduled", venue_city: "Tampa", venue_state: "FL", away_team_id: "a5", home_team_id: "h5", awayTeam: team("a5", "Memphis"), homeTeam: team("h5", "Florida"), line: { favorite_team_id: "h5", locked_spread: 6.5 } },
    { id: "g6", bowl_name: "Salute to Veterans Bowl", kickoff_at: "2026-10-03T01:00:00Z", status: "scheduled", venue_city: "Montgomery", venue_state: "AL", away_team_id: "a6", home_team_id: "h6", awayTeam: team("a6", "Toledo"), homeTeam: team("h6", "Rice"), line: { favorite_team_id: "a6", locked_spread: 3 } },
  );
  read.standings = ["Tyler", "Gary", "Rick", "Zac", "Al", "Connor", "John", "Shane O", "Ron", "Steve", "Mike", "Dave", "Bill", "Jim"].map((name, index) => ({ playerId: index === 0 ? "p2" : `x${index}`, playerName: name, wins: 0, losses: 0, tiebreakerTotal: index % 4 ? 38 + index : null }));
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl: read });
  const ticket = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-ticket");
  await ticket.getByRole("button", { name: "Sheet", exact: true }).click({ timeout: 30_000 });
  const scroller = ticket.locator(".club-bowl-sheet-scroll");
  await expect(scroller.locator("tbody tr")).toHaveCount(14);
  await scroller.evaluate((node) => node.scrollTo({ top: 400, left: (node.querySelectorAll("thead th.club-bowl-sheet-game")[2] as HTMLElement).offsetLeft - (node.querySelector("thead th.club-bowl-sheet-game") as HTMLElement).offsetLeft, behavior: "instant" }));
  await page.waitForTimeout(700);
  const held = await scroller.evaluate((node) => {
    const box = node.getBoundingClientRect(), head = node.querySelector("thead th")!.getBoundingClientRect();
    return { scrolled: node.scrollTop > 100, headAtTop: Math.abs(head.top - box.top) < 1 };
  });
  expect(held).toEqual({ scrolled: true, headAtTop: true });
  await expect(scroller.locator("thead")).toContainText("Arizona -2.5");
  // The day's date sits centred over the first bowl in view, part way through its day as well as at its start.
  const dateOverFirst = await scroller.evaluate((node) => {
    const column = node.querySelectorAll("thead th.club-bowl-sheet-game")[2].getBoundingClientRect();
    return [...node.querySelectorAll("thead th.club-bowl-sheet-day > span")].some((span) => { const box = span.getBoundingClientRect(); return Math.abs((box.left + box.right) / 2 - (column.left + column.right) / 2) < 2; });
  });
  expect(dateOverFirst).toBe(true);
  // Last of all, each player's tiebreaker guess (a dash for none yet), as on the classic Bowl Card.
  await expect(scroller.locator("thead th.club-bowl-sheet-tb")).toHaveText("Tiebreaker");
  await expect(scroller.locator("tbody td.club-bowl-sheet-tb")).toHaveText(["—", "39", "40", "41", "—", "43", "44", "45", "—", "47", "48", "49", "—", "51"]);
  await page.addStyleTag({ content: "*, *::before, *::after { animation: none !important; transition: none !important; }" });
  await holdStill(page);
  await expect(page).toHaveScreenshot("clubhouse-bowl-sheet-scrolled-phone-390.png", { maxDiffPixels: 60 });
  // Slid to the end: the tiebreaker column, last.
  await scroller.evaluate((node) => node.scrollTo({ left: node.scrollWidth, behavior: "instant" }));
  await holdStill(page);
  await expect(page).toHaveScreenshot("clubhouse-bowl-sheet-tiebreaker-phone-390.png", { maxDiffPixels: 60 });
});

test("in bowl season the Bowl Pool's plate tells a player without a seat to claim one, and the claim opens their ticket", async ({ page }) => {
  await openClubhouse(page, { bowl: bowlRead(false), homeExtra: { survivorComplete: true, survivorChampionName: "Walt", survivorCrownedAt: "2026-09-20T12:00:00Z", serverTime: "2026-12-10T18:00:00Z" } });
  const room = page.getByRole("navigation", { name: "Clubhouse rooms" });
  await expect(room.locator(".club-room-tag.is-bowl-pool small")).toHaveText("Claim your seat", { timeout: 30_000 });
  await room.getByRole("button", { name: "Bowl Pool", exact: true }).click();
  await page.getByRole("button", { name: /Claim your seat/i }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toEqual({ optedIn: true, selections: [], championshipTotalGuess: null });
});

test.describe("on a touch phone", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test("the Bowl Pool and the ticket only scroll up and down, never sideways, even with Save pinned", async ({ page }) => {
    await openClubhouse(page, { at: "/clubhouse#bowl", bowl: bowlRead() });
    const ticket = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-ticket");
    await ticket.locator(".club-bowl-game .club-board-cell:not([disabled])").first().click({ timeout: 30_000 });
    await expect(ticket.locator(".club-savebar.is-pinned")).toBeVisible();
    const scroll = page.locator(".cw-sheet-body .club-window-scroll").first();
    const slid = await scroll.evaluate((node) => { node.scrollLeft = 60; return { left: node.scrollLeft, wider: node.scrollWidth - node.clientWidth }; });
    expect(slid.wider, "nothing reaches past the sides").toBeLessThanOrEqual(0);
    expect(slid.left).toBe(0);
  });

  test("the Big Board's columns sit as far from the board's right edge as from its left (no scrollbar gutter on a phone)", async ({ page }) => {
    await openClubhouse(page, { scenarios: ["live-mixed-locks"] });
    const room = page.getByRole("navigation", { name: "Clubhouse rooms" });
    await room.getByRole("button", { name: "The Big Board", exact: true }).click({ timeout: 30_000 });
    const board = page.getByRole("dialog", { name: "The Big Board" }).locator(".club-tote").first();
    await expect(board.locator("tbody tr").first()).toBeVisible();
    const gaps = await board.evaluate((node) => {
      const outer = node.getBoundingClientRect(), row = node.querySelector("tbody tr")!, cells = row.children;
      const first = cells[0].getBoundingClientRect(), last = cells[cells.length - 1].getBoundingClientRect();
      return { left: Math.round(first.left - outer.left), right: Math.round(outer.right - last.right) };
    });
    expect(Math.abs(gaps.left - gaps.right)).toBeLessThanOrEqual(3);
    await page.addStyleTag({ content: "*, *::before, *::after { animation: none !important; transition: none !important; }" });
    await holdStill(page);
    await expect(page).toHaveScreenshot("clubhouse-bigboard-touch-phone-390.png", { maxDiffPixels: 60 });
  });

  test("the ticket's games sit as far from the sheet's right edge as from its left (no scrollbar gutter on a phone)", async ({ page }) => {
    await openClubhouse(page, { scenarios: ["upcoming-unpicked"], at: "/clubhouse#slate" });
    const form = page.getByRole("dialog", { name: "Your ticket" });
    const game = form.locator("ol > li").first();
    await expect(game).toBeVisible({ timeout: 30_000 });
    const gaps = await game.evaluate((node) => {
      const sheet = node.closest(".cw-sheet-body")!.getBoundingClientRect(), box = node.getBoundingClientRect();
      return { left: Math.round(box.left - sheet.left), right: Math.round(sheet.right - box.right) };
    });
    expect(Math.abs(gaps.left - gaps.right)).toBeLessThanOrEqual(3);
    // With no gutter, a floating scrollbar would lie over the picks' lines at the right: the scroll area shows none, and still scrolls.
    const scroller = form.locator(".club-window-scroll");
    expect(await scroller.evaluate((node) => getComputedStyle(node).scrollbarWidth)).toBe("none");
    expect(await scroller.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true);
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; } *, *::before, *::after { animation: none !important; transition: none !important; }" });
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot("clubhouse-ticket-touch-phone-390.png", { maxDiffPixels: 60 });
  });
});

// Owner, 2026-12-07: "Fresno State and South Alabama aren't lined up". A one-line school sits level with a two-line one beside it.
test("on the Bowl ticket, the two schools of a game sit level, even when one name takes two lines", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl: bowlRead() });
  const ticket = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-ticket");
  await expect(ticket.locator(".club-bowl-game").first()).toBeVisible({ timeout: 30_000 });
  // Every game gets one long school name, so a two-line name sits beside a one-line one whatever the fonts.
  await ticket.locator(".club-bowl-game").evaluateAll((nodes) => { for (const game of nodes) game.querySelector(".club-board-cell .club-board-team")!.textContent = "South Alabama Jaguars"; });
  const games = await ticket.locator(".club-bowl-game").evaluateAll((nodes) => nodes.map((game) => {
    const middles = [...game.querySelectorAll(".club-board-cell")].map((cell) => { const name = cell.querySelector(".club-board-team")!; const box = name.getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(name); return { lines: new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size, middle: box.top + box.height / 2 }; });
    const finals = [...game.querySelectorAll(".club-board-final")].map((row) => row.getBoundingClientRect().top);
    return { twoLines: middles.some((cell) => cell.lines > 1), gap: Math.abs(middles[0].middle - middles[1].middle), finalGap: finals.length === 2 ? Math.abs(finals[0] - finals[1]) : 0 };
  }));
  expect(games.some((game) => game.twoLines), "the sample has a two-line school").toBe(true);
  for (const game of games) { expect(game.gap).toBeLessThanOrEqual(2); expect(game.finalGap, "final scores level").toBeLessThanOrEqual(1); }
});

// Owner, 2026-12-09: the team colours were not all the same size, "Northwestern runs too long" and "the C on Central Michigan has a line of its own".
test("on the Bowl ticket, every school's colour bar is the same width and long or two-part names stay clear of the spread", async ({ page }) => {
  await page.setViewportSize(SIZES["phone-390"]);
  const read = bowlRead();
  const school = (id: string, name: string, primary_color: string, secondary_color: string | null) => ({ id, full_name: name, short_name: name, primary_color, secondary_color });
  Object.assign(read.games[2], { awayTeam: school("a3", "Northwestern", "#4e2a84", "#ffffff"), homeTeam: school("h3", "C Michigan", "#6a0032", "#ffc82e") });
  Object.assign(read.games[3], { awayTeam: school("a4", "Virginia", "#f84c1e", null), homeTeam: school("h4", "Pitt", "#003594", "#ffb81c") });
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl: read });
  const ticket = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-ticket");
  const game = ticket.locator(".club-bowl-game").nth(2);
  await expect(game).toBeVisible({ timeout: 30_000 });
  await game.scrollIntoViewIfNeeded();
  // No school name runs under its spread, and "C Michigan" stays on one line.
  const cells = await ticket.locator(".club-bowl-game").evaluateAll((nodes) => nodes.slice(2, 4).flatMap((node) => [...node.querySelectorAll(".club-board-cell")].map((cell) => {
    const name = cell.querySelector(".club-board-team")!; const line = cell.querySelector(".club-board-line")!.getBoundingClientRect();
    const range = document.createRange(); range.selectNodeContents(name);
    const rects = [...range.getClientRects()];
    return { name: name.textContent, right: Math.max(...rects.map((rect) => rect.right)), lineLeft: line.left, lines: new Set(rects.map((rect) => Math.round(rect.top))).size };
  })));
  for (const cell of cells) expect(cell.right, `${cell.name} clears its spread`).toBeLessThanOrEqual(cell.lineLeft);
  expect(cells.find((cell) => cell.name?.startsWith("C"))?.lines, "C Michigan on one line").toBe(1);
  await expect(ticket.locator(".club-bowl-game").nth(2)).toHaveScreenshot("clubhouse-bowl-long-names-phone-390.png");
  await expect(ticket.locator(".club-bowl-game").nth(3)).toHaveScreenshot("clubhouse-bowl-colour-bars-phone-390.png");
});

// The Las Vegas Bowl's logo looked low on its pennant (owner, 2026-12-09): its weight sits low (a thin starburst over a heavy plate), so it
// is lifted and drawn a touch smaller to look centred on the cloth.
test("the Las Vegas Bowl's pennant: its logo looks centred on the cloth", async ({ page }) => {
  const bowl = bowlRead() as { games: Array<Record<string, unknown>> };
  bowl.games = bowl.games.map((game, index) => (index === 0 ? { ...game, bowl_name: "Las Vegas Bowl" } : game));
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl });
  const flag = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-flag.is-logo").first();
  await expect(flag).toBeVisible({ timeout: 30_000 });
  await imagesLoaded(page);
  await page.addStyleTag({ content: "*, *::before, *::after { animation: none !important; transition: none !important; }" });
  await expect(flag).toHaveScreenshot("clubhouse-bowl-pennant-las-vegas-phone-390.png", { maxDiffPixels: 30 });
});

// The countdown to the first bowl (owner, 2026-12-11: the line under the title, in flip-clock tiles, the dial kept but simpler; first game
// only, then gone). Days, hours and minutes to the first kickoff; at kickoff it disappears.
test("before the first bowl, the Bowl ticket's header counts down to its kickoff, and the countdown is gone once it kicks off", async ({ page }) => {
  const read = bowlRead() as { games: Array<Record<string, unknown>>; ownPicks: unknown[] };
  // The page's clock is the Slate read's server time; the first bowl is 2 days, 14 hours and 6 minutes after it, the rest later.
  const now = Date.parse(boardResponse("upcoming-picked").serverTime);
  const first = now + ((2 * 24 + 14) * 60 + 6) * 60_000 + 45_000;   // and 45 seconds, for the time the page takes to open
  const starts = [first, first + 6 * 3_600_000, first + 7 * 86_400_000, first + 37 * 86_400_000].map((at) => new Date(at).toISOString());
  read.games = read.games.map((game, index) => ({ ...game, kickoff_at: starts[index], status: "scheduled", away_score: null, home_score: null }));
  read.ownPicks = [];
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl: read });
  const head = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-head");
  await expect(head.getByRole("timer")).toHaveAccessibleName("First kickoff in 2 days 14 hrs 6 min", { timeout: 30_000 });
  await page.addStyleTag({ content: "*, *::before, *::after { animation: none !important; transition: none !important; }" });
  await expect(head).toHaveScreenshot("clubhouse-bowl-countdown-phone-390.png", { maxDiffPixels: 40 });
  const dial = head.locator(".club-bowl-gauge");
  const before = { head: (await head.boundingBox())!.height, dial: (await dial.boundingBox())!.width };
  expect(Math.round(before.dial)).toBe(76);
  await page.clock.fastForward(((2 * 24 + 14) * 60 + 8) * 60_000);
  await expect(head.getByRole("timer")).toHaveCount(0);
  // With the countdown gone the dial takes the room it leaves (owner, 2026-12-15): down both rows, wider, and the heading no taller.
  await expect.poll(async () => Math.round((await dial.boundingBox())!.width)).toBeGreaterThan(120);
  expect((await head.boundingBox())!.height).toBeLessThanOrEqual(before.head);
});

// Owner, 2026-12-12: on the ticker a bowl's school ran over its line, and the bowl's kickoff wrapped onto a second line. Each bowl card
// keeps its school and line apart and its kickoff on one line (the bowl's name cut short first); and a player not in the Bowl Pool sees
// no bowls on the ticker at all.
test("the ticker's bowl cards keep each school clear of its line and the kickoff on one line", async ({ page }) => {
  await openClubhouse(page, { size: { width: 820, height: 1180 }, bowl: bowlRead(), homeExtra: { serverTime: "2026-12-10T18:00:00Z" } });
  const cards = page.locator(".club-room-screen.is-spreads p.is-bowl");
  await expect(cards.first()).toBeAttached({ timeout: 30_000 });
  const problems = await cards.evaluateAll((all) => all.flatMap((card) => {
    const small = card.querySelector("small")!;
    const wrapped = small.getBoundingClientRect().height > 16 ? [`kickoff on two lines: ${small.textContent}`] : [];
    const overlaps = [...card.querySelectorAll(":scope > span")].flatMap((side) => {
      const letters = (node: Element) => { const range = document.createRange(); range.selectNodeContents(node); return range.getBoundingClientRect(); };   // the letters, not the box they may spill out of
      const school = letters(side.querySelector("b")!), line = letters(side.querySelector("em")!);
      return school.right > line.left + 0.5 ? [`${side.textContent} runs over its line`] : [];
    });
    // The day and time always whole and inside the card, whatever the bowl is called.
    const time = card.querySelector(".club-ticker-bowl + span")!.getBoundingClientRect(), box = card.getBoundingClientRect();
    const cut = time.right > box.right + 0.5 ? [`kickoff cut off: ${small.textContent}`] : [];
    const lines = [...card.querySelectorAll(":scope > span em")].filter((line) => line.getBoundingClientRect().right > box.right + 0.5).map((line) => `line off the card: ${line.textContent}`);
    return [...wrapped, ...overlaps, ...cut, ...lines];
  }));
  expect(problems).toEqual([]);
});

test("a player not in the Bowl Pool sees no bowls on the ticker", async ({ page }) => {
  await openClubhouse(page, { bowl: bowlRead(false), homeExtra: { survivorComplete: true, survivorChampionName: "Walt", survivorCrownedAt: "2026-09-20T12:00:00Z", serverTime: "2026-12-10T18:00:00Z" } });
  await expect(page.locator(".club-room-screen.is-spreads p").first()).toBeAttached({ timeout: 30_000 });
  await expect(page.locator(".club-room-tag.is-bowl-pool small")).toHaveText("Claim your seat", { timeout: 30_000 });
  await expect(page.locator(".club-room-screen.is-spreads p.is-bowl")).toHaveCount(0);
});

test("each Bowl game has the same room either side of its teams, an owed game's gold bar included (owner, 2026-12-14)", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl: bowlRead() });
  const ticket = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-ticket");
  await expect(ticket.locator(".club-bowl-game").first()).toBeVisible({ timeout: 30_000 });
  const sides = await ticket.evaluate((root) => [...root.querySelectorAll(".club-bowl-game")].map((game) => {
    const day = game.closest(".club-bowl-day")!.getBoundingClientRect(), cells = [...game.querySelectorAll("button")].map((cell) => cell.getBoundingClientRect());
    return { left: Math.round(cells[0].left - day.left), right: Math.round(day.right - cells[cells.length - 1].right), owed: game.classList.contains("is-owed") };
  }));
  expect(sides.some((side) => side.owed)).toBe(true);
  for (const side of sides) expect(Math.abs(side.left - side.right), JSON.stringify(side)).toBeLessThanOrEqual(1);
});

test("on a computer the Bowl sheet holds still while the mouse is down on it (dragging its scroll bar), and settles on a bowl once let go", async ({ page }) => {
  // A window narrow enough for this test season's few bowls to scroll sideways (the real season's forty-odd do on any computer).
  await openClubhouse(page, { at: "/clubhouse#bowl", bowl: bowlRead(), size: { width: 700, height: 800 } });
  const ticket = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-ticket");
  await ticket.getByRole("button", { name: "Sheet", exact: true }).click({ timeout: 30_000 });
  const scroller = ticket.locator(".club-bowl-sheet-scroll");
  await expect(scroller).toBeVisible();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  expect(await scroller.evaluate((node) => node.scrollWidth - node.clientWidth), "the sheet scrolls sideways").toBeGreaterThan(30);
  // Pressed and dragged part way into a bowl, then held there: it stays exactly where the mouse put it (owner, 2026-12-14: it set itself on a
  // column mid-drag and the games showed twice).
  await scroller.dispatchEvent("pointerdown", { pointerType: "mouse", bubbles: true });
  await scroller.evaluate((node) => node.scrollTo({ left: 20, behavior: "instant" }));
  await page.waitForTimeout(700);
  expect(await scroller.evaluate((node) => node.scrollLeft)).toBe(20);
  // Let go: it eases onto the nearest bowl.
  await page.evaluate(() => window.dispatchEvent(new PointerEvent("pointerup", { pointerType: "mouse" })));
  await expect.poll(() => scroller.evaluate((node) => node.scrollLeft), { timeout: 2_000 }).toBe(0);
});

test("on a phone held sideways the Bowl sheet's pick rows can be scrolled into view", async ({ page }) => {
  await openClubhouse(page, { at: "/clubhouse#bowl", size: { width: 844, height: 390 }, bowl: bowlRead() });
  const ticket = page.getByRole("dialog", { name: "Bowl Pool" }).locator(".club-bowl-ticket");
  await expect(ticket).toBeVisible({ timeout: 30_000 });
  await ticket.getByRole("button", { name: "Sheet", exact: true }).click();
  const row = ticket.locator(".club-bowl-sheet tbody tr").first();
  await row.evaluate((node) => node.scrollIntoView({ block: "center" }));
  await expect(row).toBeInViewport({ ratio: 0.8 });
});
