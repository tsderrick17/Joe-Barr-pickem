# View states: The clubhouse and the playoff dress rehearsal

Part of [View states and their screenshots](../VIEW_STATES.md): the rules for widths, themes and refreshing
baselines are there. Every state here has its fixture scenario, its screenshots and a row in this file.

## The clubhouse (`/clubhouse`) — `test/visual/clubhouse-*.visual.spec.ts`

For the Commissioner and the players let into the clubhouse beta. Pictured on a phone by day and night and on a desktop by day, with behaviour tests for its links and for sending a player not let in to the Standings. What the clubhouse tests pin:

- The room fills the screen with the real standings and week's games on its boards (the standings board the leader and five rows; the lines board two rows of two games, shifting a row every 7 seconds), your ticket at the foot.
- Every thing in it opens a pop-up over it: the new Big Board and your ticket (a pick is the real `POST /api/picks`; a refused pick says so on the ticket), the real Survivor table, the Trophy Room with plaques and records, the constitution, and the Bowl Pool as the Bowl ticket (Picks and Sheet tabs; a playoff bowl is tagged CFP QUARTERFINAL or CFP SEMIFINAL, from the schedule's own order (the last two playoff games before the title game are the semifinals, the four before them the quarterfinals; unit test); the Sheet is the classic Bowl Card in navy and is the standings: a row per player with their wins on the Bowl Card's flip tiles, a column per bowl, every bowl column the same width under the Bowl Card's own bowl names, each school once its bowl kicks off in the result's colour, a lit lamp for a hidden pick and an unlit one for none, a dash for a miss, opening on today's bowls; behavior and unit tests; the season gauge, each bowl's own logo pennant waving while its pick is owed, grey once missed, a name pennant for a bowl with no logo; Save sends the classic page's POST with only open bowls; Claim your seat before a seat is claimed; behavior tests).
- A playoff round opens the Big Board with a column a game (each pick its team's logo under its game, hidden picks as dots, your owed picks as dashed PICK rings), LEADS / N BACK / OUT / FORFEITED under each name, the race in a line over the board, and a ticket with a pick for every game and Forfeit at its foot, inside the ticket in its own colours.
- Forfeiting reads the clubhouse again in place (no reload) and lands on the Big Board.
- Forfeited or out of the race, the ticket and the room's ticket strip say "your score stands" and nothing is owed (behavior tests).
- Out of the race or forfeited there is no ticket (behavior tests).
- A decided game shows each side's final score and who covered (ticket and ticker; the ticket names the players who took each team under its score).
- The poker table shows the pool being played: Survivor while it runs, the Bowl Pool (in navy and gold) in bowl season, never both, and nothing between the two.
- The board's switch always reads Bowl Pool / Survivor / Ticket / Big Board (behavior tests).
- In bowl season the room's ticker carries the bowls (today's NFL games, today's bowls, then two NFL games to a bowl; behavior and unit tests).
- The ceiling light (and on a desktop the bar lamp) switches day and night (behavior test).
- On a desktop a game beside a taller final starts level with it.
- Notifications is a plate up in the thatch at the right that opens the player's notification settings in place, and in the clubhouse the name menu leaves Notifications out (behavior test).
- Get the app (`clubhouse-get-the-app.visual.spec.ts`): an iPhone in Safari has a gold dot before the name, "Get the app" first in the name menu (pictured open, phone-390) and no navy Home Screen bar; the pop-up's picture steps for an iPhone (phone-390 by day and night, top and end) and for Chrome on Android (phone-390); a computer gets no dot, no menu item, and a pop-up that says the app is for phones (desktop-1280).
- The Survivor table's Make pick opens your ticket on Survivor (behavior test).
- The Bowl ticket's game days are cards with a gold weekday tab and its gauge is the moon waxing new to full.
- Every bowl logo is the same size on a clear canvas (unit test).
- On a desktop only the board scrolls, never the switch above it (behavior test).
- The Big Board's tabs read Big Board / Survivor, its week is a button that shows the pool as it stood at the end of another week (that week's picks, and every player's wins added up through it; no Survivor column, no ticket bar; behavior test), the ticket has the Slate's All games / Pool action switch (behavior test), and with every pick in and locked there is no ticket bar (unit test).
- Sliding a pop-up down never pulls the refresh chain (behavior test).
- No pop-up has an X: sliding it down, tapping its handle or the space above it, or Escape puts it away, and each slides it closed instead of blinking out (two behavior tests).
- The poker table's plate sits in the table's near rail between the chairs.
- The Survivor pop-up is the Big Board's skin (housing, tabs, lit rings, out players struck through, sticky status and name; behavior test).
- The room's ticker keeps each finished game's spread beside its score (behavior tests).
- The two tabs and the two halves of the ticket's switch are the same size (behavior test).
- The constitution's clauses are lettered (a) (b) (c) (behavior test).
- The Big Board, your Ticket and Survivor (or the Bowl Pool) are one sheet with a three-way switch pinned on top, each tab its own address.
- Your ticket can be looked at every week, a week looked back on included, nothing left to change (behavior tests).
- The room's Big Board shows ▲▼ since last week and its plate says where you stand (unit tests).
- On a desktop (1024 px and wider) the pop-ups sit under the site's bar, the Big Board's sheet is at most 760 px wide with bigger type, your ticket's games stand two across and the pinned ticket is centred (behavior test).
- A player not let in is sent to the Standings and has no switch, a player let into the beta gets the room and the switch (behavior tests).
- The Commissioner's player cards carry a Clubhouse On/Off switch for each active player (behavior test in `commissioner.visual.spec.ts`).
- Your ticket at the foot of the room is an admission ticket with a dark stub, always one row (a place a pick with its logo and lamp; in the playoffs a place a game; the corner a small word over a short value: ALL IN, FINAL, RACE OVER, FORFEITED, Saved; empty while picks are owed), pictured for a regular week, the Wild Card, the Divisional round and a player out of the race.
- It covers no name plate in the room at 375×667, 390×844, 1366×768 or 1280×800, regular week or Wild Card (behavior test).
- Every state in `test/clubhouse-ticket.test.mjs`.
- The chalkboard in front of the poker table is a still chalk drawing ( "Opens after Week 6" before a player can see it) and opens the full chart (#snapshot, pictured on a phone).
- Once 10 bowls are final it turns between Pick'em and the Bowl Pool (a point a bowl day once every bowl that day is decided) and the chart has a Pick'em | Bowl switch, remembered (behavior test, pictured; unit tests in `test/chalkboard.test.mjs`).

| View | States |
| --- | --- |
| Clubhouse Bowl Pool Sheet with a long list of players: the heading (each day over its bowls, as the classic Bowl Card clumps them, its date centred over the first of the day's bowls in view as the sheet slides; a last Tiebreaker column, shown slid to the end in `clubhouse-bowl-sheet-tiebreaker-phone-390.png`; the bowl names centred on one line with each other; both schools with their spreads) holds at the top while the players scroll under it; the ticket's heading is one compact block, the title over one row of figures (to pick, picked, games left) with the dial beside both, the Wins and Player columns held at the left (`clubhouse-bowl-sheet-scrolled-phone-390`); in bowl season, with the poker table the Bowl Pool's, its plate reads "Claim your seat" for a player without one (behavior test; the claim sends the seat) or "N to pick" | `test/visual/clubhouse-*.visual.spec.ts` (phone by day) |
| Clubhouse history: a year list (every season the pool has run, newest first) just left of the week on the Big Board and the ticket, in place of the week on the Survivor table, and centred over Wins and Player on the Bowl Pool's Sheet (alone over the note when there is no Sheet). An earlier year turns all four tabs to that season: the Big Board opens on its last regular week and any week of it can be chosen, with no ticket bar and no Survivor to play; Survivor is that season's table; the Bowl Pool opens on that season's Sheet (`clubhouse-history-big-board-phone-390.png`, `clubhouse-history-big-board-desktop-1280.png`, `clubhouse-history-bowl-sheet-phone-390.png`; behavior test). The year is in exactly the same spot on the Big Board, the ticket and Survivor, phone and computer, this season or an earlier one; a chosen year and week stay across the tabs and putting the sheet away starts it again on this season's week (behavior test at both sizes). The week bubble shows the week alone (its status is in the week list); at 360 the year and the longest week fit beside PICK'EM and the ticket's lamps, nothing touching or spilling (behavior test); unit test in `test/board-view.test.mjs` | `test/visual/clubhouse-*.visual.spec.ts` (phone and desktop by day; 360 fit) |
| Clubhouse extra picks: the Big Board grows a Pick 3 column for the whole week while anyone has an extra (a place only for those who have one, yours reading PICK, an ordinary week keeping its two columns), the bar reads "1 EXTRA PICK" and never counts it as owed (`clubhouse-bigboard-extra-pick-phone-390` / `-desktop-1280`); the ticket has a third lamp and place, "Pick up to 3", sends three picks and asks which to replace at a fourth (`clubhouse-ticket-extra-pick-phone-390`) | `homeExtra: { extraPicks }` in `clubhouse-board` and `clubhouse-ticket` specs |
| Clubhouse ticket, Pick'em full and another team tapped: "Picks are full · Replace which one with …?" pinned with the send button, a button per pick still open, and Cancel (`clubhouse-ticket-swap-phone-390.png`) | `test/visual/clubhouse-*.visual.spec.ts` (phone by day) |
| Clubhouse Big Board on a touch phone: no scrollbar gutter, the rows as far from the board's right edge as from its left (`clubhouse-bigboard-touch-phone-390.png`) | `test/visual/clubhouse-*.visual.spec.ts` (phone, touch) |
| Bowl Pool "Your bowl picks aren't saved yet" ask: navy, gold rule, Bowl lettering, gold Save (`clubhouse-bowl-unsaved-ask-phone-390.png`) | `test/visual/clubhouse-*.visual.spec.ts` (phone) |
| Clubhouse ticket on a touch phone: no scrollbar gutter, the games as far from the sheet's right edge as from its left (`clubhouse-ticket-touch-phone-390.png`) | `test/visual/clubhouse-*.visual.spec.ts` (phone, touch) |
| Clubhouse ticket just after Submit: it stays open, the sent picks filled gold with dark text (`clubhouse-ticket-sent-gold-phone-390.png`) | `test/visual/clubhouse-*.visual.spec.ts` (phone) |
| Clubhouse ticket, a final with five players on one side: their names side by side, as many to a line as fit, never one per line (`clubhouse-ticket-many-pickers-phone-390.png`) | `test/visual/clubhouse-*.visual.spec.ts` (phone) |
| Clubhouse Season Snapshot, the Players drop-down open over the chart: every name to tick, the quick choices and the count; the legend in the chart's top left names who is drawn (`clubhouse-snapshot-picker-phone-390.png`) | `test/visual/clubhouse-*.visual.spec.ts` (phone) |
| Clubhouse, three players level for the lead: the room's board says 3-WAY TIE and lists the three as T1; the Big Board shows them level (`clubhouse-board-tie-phone-390.png`, `clubhouse-bigboard-tie-phone-390.png`) | `test/visual/clubhouse-*.visual.spec.ts` (phone) |
| Clubhouse ticket on Survivor: the green felt, every team as its poker chip (a used team greyed), the picked chip stamped (`clubhouse-ticket-survivor-felt-phone-390.png`) | `test/visual/clubhouse-*.visual.spec.ts` (phone) |
| Clubhouse ticket sent but not all in: the send button counts what is still owed ("2 of 4 in · 2 to pick", a playoff round) (`clubhouse-ticket-owed-phone-390.png`) | `test/visual/clubhouse-ticket.visual.spec.ts` (phone) |
| Clubhouse Bowl Pool, a player who sat it out, after the first kickoff: the Sheet alone, with a line that they sat this one out (`clubhouse-bowl-outsider-phone-390.png`) | `test/visual/clubhouse-*.visual.spec.ts` (phone) |
| The top bar's way into the clubhouse: a neon OPEN sign, lit in the clubhouse and dark on the classic site (`site-nav-neon-open-lit.png`, `site-nav-neon-open-dark.png`) | `test/visual/clubhouse-*.visual.spec.ts` |
| Clubhouse Survivor table with players out: your row tinted with a gold edge, a loss a thin red slash over its logo in full colour, the weeks after a player is out blank (`clubhouse-survivor-table-out-phone-390.png`) | `test/visual/clubhouse-*.visual.spec.ts` (phone) |
| Clubhouse ticket header on a phone: your lamps on the left, the week bubble exactly where and as big as the Big Board's, no arrows (`clubhouse-ticket-swap-phone-390.png` and the bubble test) | `test/visual/clubhouse-*.visual.spec.ts` (phone) |
| Your ticket's line key with a line locked: "Gold line: locked." over "White line: moves until 8 AM on game day.", each label on the line with its words (`clubhouse-ticket-line-key-locked-phone-390`) | `test/visual/clubhouse-*.visual.spec.ts` (phone by day) |
| Your ticket, a game played abroad: a red pin with its city and country ("📍 London, England") at the right end of its time line, clubhouse only (`clubhouse-ticket-game-abroad-phone-390`) | `test/visual/clubhouse-*.visual.spec.ts` (phone by day) |
| The clubhouse room in bowl season while Survivor still runs: Survivor's plate on the poker table with the Bowl Pool's right below it ("Claim your seat"), each opening its own pop-up (`clubhouse-room-survivor-and-bowl-phone-390`) | `test/visual/clubhouse-*.visual.spec.ts` (phone by day) |
| The clubhouse Chat sign with its new-message envelope, which comes off once the chat is opened (`clubhouse-chat-envelope-phone-390`, `-desktop-1280`) | `test/visual/clubhouse-room.visual.spec.ts` (phone and desktop by day) |

## Playoff dress rehearsal (the clubhouse through every round) — `playoff-rehearsal.visual.spec.ts`

| State | Screenshot |
| --- | --- |
| Divisional, Conference Championships and Super Bowl before kickoff: the Big Board (a column a game, everyone else's picks a lamp, out and forfeited rows empty), the ticket (a row a game, no Survivor, Forfeit at its foot) and the ticket strip at the foot of the room. Behaviour tests for all four rounds, Wild Card included: the counts, no Survivor on the ticket, and nothing wider than a 360 phone in the room, the Big Board, the ticket, the classic Slate and Standings | `playoff-rehearsal-{bigboard,ticket,strip}-{divisional,conference,super-bowl}-phone-390` |
