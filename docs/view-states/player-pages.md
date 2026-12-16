# View states: Player pages: Slate, Standings, pool chat, Bowl picks, account

Part of [View states and their screenshots](../VIEW_STATES.md): the rules for widths, themes and refreshing
baselines are there. Every state here has its fixture scenario, its screenshots and a row in this file.

## Slate (`/board`) — `test/visual/slate.visual.spec.ts`, fixtures `slate-fixtures.mjs`

| State | Scenario |
| --- | --- |
| Week not started, nothing picked, Survivor open | `upcoming-unpicked` |
| Picks saved, Survivor chosen | `upcoming-picked` |
| The Commissioner gave you an extra pick: a line under the instructions ("The Commissioner gave you 1 extra pick this week; use it if you like."), the receipt reads 2/2 until a third pick is made (3/3), and the third pick saves with no warning (`extra-pick-upcoming-picked-<size>`; behavior test) | `upcoming-picked` + `extraPicks: 1`, phone and desktop |
| Pick'em only (no Survivor) | `upcoming-no-survivor` |
| Games live, Survivor | `live-survivor` |
| Games live, no Survivor | `live-no-survivor` |
| Games live, one pick sealed and one still open (the open chip keeps its ×; the line reads "2/2 · SUBMITTED · 1 SEALED"); behavior test: every chip and the status line stay inside the ticket at 360, 390 and 700 in this and the other long states | `live-mixed-locks`; night `night-live-mixed-locks-*` |
| The same with Survivor on the ticket (on the smallest phones, under 380 wide, the Pick'em column takes a little of the Survivor column's room) | `live-mixed-locks-survivor` |
| Playoff round with picks sealed, open and still to make ("4/6 · 2 SEALED · 2 DUE") | `playoff-mixed-locks` |
| An unsaved change beside a sealed pick ("2/2 · CHANGED", the draft chip next to the locked one) | `receipt-changed-beside-sealed-{phone-390,desktop-1280}` |
| The receipt (every Slate state above): printed on the ticket's paper and ink, double rules along its long edges, punched-hole perforations; the Bowl Pool's receipt is its own slip (a navy stub with gold lettering, cream paper, gold double rules and gold-rimmed holes, three stars after BOWL POOL; pictured in every Bowl picks state). After a save goes through its status lines print out (behavior test in `slate-flow.visual.spec.ts`; never on load) | the Slate states |
| Receipt sweep (behavior test, no screenshot): eleven mixes (sealed, open, unsaved, due; Survivor or not; regular or playoff; the widest chips "ten +11.5" and "mia +10.5"; mid-save) at 360, 390 and 700: every chip and status line inside the ticket and its section, one line, and no chip text cut short | `SWEEP` in `slate.visual.spec.ts` |
| Week complete, Survivor | `complete-survivor` |
| Week complete, no Survivor | `complete-no-survivor` |
| Playoff round open | `playoff-upcoming` |
| Playoff round, six picks | `playoff-six-picks` |
| Playoff games live | `playoff-live` |
| Later playoff rounds (dress rehearsal): Divisional with two of four picked, Conference Championships with one of two, the Super Bowl before and during its one game; the week list holds the finished rounds ("Conference Championships — Final") and still fits a 360 phone beside the All games / Pool action switch (behaviour test in `playoff-rehearsal.visual.spec.ts`) | `playoff-divisional-upcoming`, `playoff-conference-upcoming`, `playoff-superbowl-upcoming`, `playoff-superbowl-live` |
| Off-season: no receipt and no banner, read-only, no how-to copy | `off-season` |
| Eliminated from the playoff race mid-playoffs: no banner and no receipt (a read-only Slate) | `playoff-eliminated` |
| Season list (more than one season): a past season shows that season's Pick'em, Survivor and Bowl Card; a reload is this season; one season shows no list (behavior tests) | `standings.visual.spec.ts` |
| Forfeited the playoffs: no banner and no receipt (the FORFEITED stamp on the row says it) | `playoff-forfeited` |
| Night mode Slate: official (teal) lines and chips are readable on the dark rows; every one is checked to 4.5:1 contrast (behavior test) | `night-upcoming-picked`, `night-live-survivor`, phone 390 and desktop 1280 |
| "How it works" (every player): a familiar player sees the short rules (PICK'EM 2 picks each week; SURVIVOR one team a week, each once, a loss, tie or missed week ends the run) with the notes folded; the early-game note stays in view | `how-folded-phone-390`, `how-folded-desktop-1280`, night `night-how-folded-*` (`upcoming-unpicked`, `howItWorks: "folded"`) |
| "How it works" opened by a tap: two groups of three, THE LINES and YOUR PICKS (a push is a loss) | the same picture as open: `upcoming-unpicked-*`; playoffs (every playoff game, stay in while you can tie the leader) `playoff-upcoming-phone-390`; behavior test: a tap opens it |
| "How it works" for a player new to this kind of week (week 1, first playoff round): everything open | `upcoming-unpicked-phone-390`, `upcoming-unpicked-desktop-1280` (the Slate starts open); behavior tests: the button folds and opens, the early-game note is always shown, the instructions start open before the Slate says how |
| The Forfeit link at the foot of every playoff Slate (`playoff-upcoming`, `playoff-six-picks`, `playoff-live`), and its three questions, one at a time | `forfeit-step-1/2/3-phone-390` (behavior test in `slate-flow.visual.spec.ts`; the link is absent from regular weeks, forfeited, eliminated and off-season Slates) |

## Standings (`/`) — `standings.visual.spec.ts`, fixtures `standings-fixtures.mjs`

| State | Scenario |
| --- | --- |
| Viewer still in Survivor (two-column ticket); the section headings are plain headings, not links; behavior test: the ticket is exactly as tall graded as before its results (regular season and Wild Card) | `regular-in` |
| Viewer eliminated (one-column ticket) | `regular-out` |
| An extra pick this week: the Pad grows a third Pick column (only the player with an extra has anything in it), and My Ticket shows a third line once it is made | `regular-extra-pick` |
| Eliminated rows hidden, Bowl Card open | `regular-hidden-rows` |
| Survivor has a champion (the champion's row reads WON in the Survivor table) | `regular-complete` |
| Survivor has a champion and the viewer is that champion (entry still active): Pick'em-only ticket owing two selections, not three (behavior test and screenshot) | `regular-complete-champion` |
| Wild Card, six picks | `playoff-wildcard` |
| Divisional, four picks | `playoff-divisional` |
| Conference Championships, two picks; Super Bowl, one pick | `playoff-conference`, `playoff-superbowl` |
| Off-season: no ticket and no banner (the Pick'em Pad as it is), every table whole (hidden choices suspended), no hide or "− OUT" buttons | `off-season` |
| Viewer eliminated from the playoff race mid-playoffs: no ticket and no banner (OUT on their row says it) | `playoff-viewer-out` |
| Viewer forfeited the playoffs: banner instead of the ticket, FORFEITED stamp on their row (every playoff state also shows one other player's stamp) | `playoff-viewer-forfeited` |
| Season Snapshot in the playoffs: a Season / Playoffs switch beside the title (opens on Playoffs); Season shows the 6 Wk / All range | `commissioner-playoff` (flipped, both halves) |
| Season Snapshot on Wild Card weekend before Saturday's games end, no playoff game day final yet: opens on Playoffs and shows every player as a dot at their final regular-season total with the first game day (SAT, WILD CARD) waiting on the bottom axis, no lines and no note, the key unchanged (behavior test checks which half opens, one dot per shown player, the axis words, and that the lines and any "fills in" note are gone) | `commissioner-playoff` with no round charted (`flipped-wild-card-weekend`, phone-390 and desktop-1280) |
| Season Snapshot playoffs by game day, the whole postseason (seven days: Wild Card Sat, Sun, Mon; Divisional Sat, Sun; Conference Championships Sun; Super Bowl Sun): a weekday under each day of a round that has more than one (none for the one-day rounds) and each round name once under its days (WILD CARD, DIVISIONAL, CONF CHAMP or CONF / CHAMP, SUPER / BOWL), the axis titled Game day; behavior test checks the weekdays and round names, that no two words overlap or leave the chart, and that one-line names sit centered between the lines of the others, at 360, 390 and 1280 px | `commissioner-playoff` with seven days (`flipped-all-seven-days`, phone-360, phone-390 and desktop-1280); the usual `commissioner-playoff` flipped states show the first day (Wild Card Sat) |
| Season Snapshot, Season half, 6 Wk range (fourteen weeks, so the chart scrolls and the axis fits the latest six, starting above zero): the axis from the lowest score in view to a numbered top line one or two wins over the leader; the position rail (8 px bar, a taller invisible grab area below it, an ordinary arrow pointer) in the strip above that line, as wide as the grid lines, in the pad's own colors, with the browser's scroll bar hidden; the browser is launched with scroll bars drawn so one returning would show; behavior tests drag the rail, press its track and the grab area below it, step it with the keyboard, check that a wheel, a drag across the graph and the arrow keys on it move nothing, that the bar is centered between the masthead's rule and the top line at 390, 700 and 1280 px, that the thumb swells under a mouse but a tap on a touch screen leaves it at rest, and drag back to watch the axis glide to zero and the lines stop exactly at week 6; at the window's first week every line starts from a point (`season-snapshot-flow.visual.spec.ts`) | `commissioner-playoff` (`flipped-sixweek`, the chart only, day and night, phone-390 and desktop-1280) |
| Season Snapshot key with the whole pool, eleven players, Season half: the rows come out even (six and five across on a wide screen, four, four and three on a phone), never a full line with a couple left over; a behavior test checks the rows at 800, 1000, 1280, 1700 and 390 px | `commissioner-playoff` with three added players (`withElevenPlayers`; `flipped-eleven-players`, the chart and key, day, phone-390 and desktop-1280) |
| Commissioner: pad flips to Season Snapshot | `commissioner` (+ flipped shots) |
| Holiday skins on the Pick'em Pad (the pool week, Wednesday through Tuesday, on screen on Halloween, Thanksgiving Day, or Christmas Day): the holiday's own colours, artwork over the week's name and under the last row, its own mark for a hidden pick (ghost, covered dish, gift); the same rows and picks, the same by day and night | `skin-halloween`, `skin-thanksgiving`, `skin-christmas` (day and night) |
| Bowl Card with graded results: each graded pick keeps its team, green for a win and red for a loss, the viewer's row too | `bowl-results` |
| Bowl Card tile tapped: flips once round the drum and lands on the same number, built exactly as before; a tile still flipping ignores taps; with reduced motion the tiles are still and not buttons (behaviour, `standings.visual.spec.ts`) | `bowl-results` |
| Bowl Card with a champion crowned | `bowl-champion` |
| Viewer not joined, entry open ("Claim your seat") | `bowl-claim-open` |
| Not joined, entry closed | `bowl-closed-not-joined` |
| Bowl Card the morning the pool opens: the viewer alone in it with a zero score tile and no picks yet | `bowl-just-joined` |
| Bowl Card with a postponed and a cancelled game: the word stands where the line would be (black, not teal), the cancelled game counts as played, and the viewer's kept pick still shows | `bowl-disrupted` |
| Bowl Card with a game that kicked off seven hours ago and has no final yet: "Final score pending" stands where the line would be (black, not teal), every player's pick on it shows its team (picks show from kickoff, then green or red once graded), and the other games are as usual | `bowl-final-pending` |
| Bowl Card minimized | `bowl-minimized` |
| Display choices (hide the Survivor Table): shown at once, not undone by a refresh that lands while the save is out, a second tap ignored while saving, a failed save puts the old choice back (behavior tests, `display-preference.visual.spec.ts`) | `regular-in` |
| The page waits behind the loading shell for the Bowl Card's first load, shown anyway after 2.5 seconds, and at once when the card answers (behavior tests, `display-preference.visual.spec.ts`, frozen clock) | `regular-in` |
| The Survivor Table and Bowl Card are the page colour behind their rows, so pulling them sideways past their edge on a phone shows the page, not a paler panel (behavior test, `table-edges.visual.spec.ts`, day and night at phone width); on a touch screen both tables also leave a clear strip under the last row for the scroll indicator (same test, touch emulation); a long game name ("National Championship") stays inside its Bowl Card column at 360, 390 and 700px (same file) | `bowl-results` |

Night mode: `regular-in`, `playoff-wildcard`, `commissioner`, `bowl-results`, `bowl-claim-open`, `off-season`.

## Pool chat (the box at the foot of every player page) — `chat.visual.spec.ts`

Shot as the chat element alone, at phone 390 and desktop 1280, day and night. Four messages: an ordinary one, the Commissioner's (moderator bar), a removed one, and one you can delete. At night the player names are light blue and the moderator bar and MOD tag gold.

| State | Screenshot |
| --- | --- |
| Open, message field empty | `chat-{day,night}-{phone-390,desktop-1280}` |
| Emoji picker open (the emoji pictures are masked; their places are checked) | `chat-emoji-…` |
| Message field focused with a draft typed | `chat-typing-…` |
| The playoff race note (moderator, the morning after a playoff game day): games left, the leader, everyone alive grouped by games back, knocked out and forfeited yesterday | `chat-race-note-…` |

## Bowl picks (`/bowl-pool`) — `bowl.visual.spec.ts`

| State | Scenario |
| --- | --- |
| Loading (the Bowl Pool still arriving: spinning football alone) | phone |
| Entry open, not joined | `not-joined` |
| Some picks made (one one-line school, Troy, and two two-line schools, Georgia Southern and Ohio State, a picked box is solid navy by day and gold at night, the name in plain lettering) | `picked` |
| Two games kicked off (locked buttons) | `games-started` |
| Everything picked, tiebreaker saved | `complete-saved` |
| A team chosen, not yet submitted | `unsaved-change` |
| A postponed and a cancelled game with the picks kept (the word replaces the venue and the buttons are locked), a game with no announced time ("Time TBD") and a preliminary line (black, not teal) | `disrupted` |
| A game that kicked off the day before and has no final yet ("Final score pending" replaces the venue, the picks stay locked), beside a final game | `final-pending` |
| Not a participant, first kickoff passed | `entry-closed` |
| Opening with a bowl already played: the page scrolls once to the next bowl to kick off (past any on now), just under the pinned tabs and receipt (none when it is the first bowl or every bowl has kicked off; a player's own scroll lets go of it) | behavior test in `bowl-flow.visual.spec.ts` at 390, 820 and 1280, and with a bowl on now |
| "How it works" (every player): with Bowl picks saved, every rule is folded away; How it works and Opt out stay in view | `bowl-how-folded-day-390`, `bowl-how-folded-day-1280`, `bowl-how-folded-night-390` |
| "How it works" opened by a tap: all six rules, the tiebreaker last | `bowl-how-opened-day-390`, `bowl-how-opened-day-1280` |
| "How it works" with no Bowl picks saved yet: everything open | `bowl-how-new-player-day-390` |

## Account pages — `account.visual.spec.ts`

| View | States |
| --- | --- |
| Loading screen before sign-in is known (site heading with the tabs already in place and usable, centered; football) | phone and desktop |
| Login | signed out |
| Notifications (`/profile`) | `profile-default`, `profile-custom` (fine-tune open) |
| Email plans on Notifications: Essentials, Regular and Full Card set the playoff toggles (behavior test, `email-plans.visual.spec.ts`; no screenshots) | `/profile` |
| "Notifications on this phone" on Notifications (every player): `off`, `on`, `blocked`, `iphone-tab` (an iPhone browser tab, told to add the app to the Home Screen) and `no-support`, day at phone and desktop width, plus `on` at night; behavior tests follow the taps (turn on: permission, key, save; test; turn off) and show the section to a player who is not the Commissioner too (`phone-notifications.visual.spec.ts`) | `/profile` |
| In-app "Turn on notifications" banner (Home Screen app, signed in, notifications not on yet): `offer` day at phone and desktop, night at phone, and `on` after one tap; behavior tests: one tap asks the phone and saves it, a "no" says where to turn them on later, Not now keeps it away after reopening, and no banner in a browser tab, when already on, when blocked, on Notifications, or before sign-in (`notifications-banner.visual.spec.ts`) | any page in the app |
| `/survivor` | redirects to `/board#slate-matchups`; no screen of its own |
