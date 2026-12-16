# Player pages: the Pad, the Season Snapshot, the Trophy Room, the clubhouse

Read before changing how a player page looks or moves. Pool rules live in the other files; this one is presentation.

## How it works

- "How it works" (`src/lib/how-it-works.js`, every player): the Slate and the Bowl Pool start the instructions folded for a familiar player (Slate: a saved pick in an earlier week of the same kind this season, so week 1 and the first playoff round open in full; Bowl Pool: any saved Bowl pick) and open for a new one. Folded, the Slate keeps the PICK'EM / SURVIVOR card (each game's basic rules) and the early-game note in view; its notes open in two groups of three, THE LINES (lock time, teal lines, favorites left / home ALL CAPS) and YOUR PICKS (changes until kickoff, SUBMIT, a push is a loss). Folded, the Bowl Pool shows only the How it works button and Opt out; every Bowl rule, the tiebreaker's included, is in the fold. A tap opens or folds for that visit only.

## The Pick'em Pad and the Season Snapshot

- The Pick'em Pad wears a holiday skin for Halloween, Thanksgiving Day, and
  Christmas Day: the holiday's own colours, artwork, and mark for a hidden pick.
  It dresses the pool week on screen that day: the pool runs Wednesday through
  Tuesday, so a Tuesday holiday dresses the week before it and a Wednesday
  holiday dresses the week that opens that morning. Only the look changes; the
  rows, picks, lines, and results are the usual pad's. Playoff rounds never wear one. The rule is
  `src/lib/pad-skin.js`; the Standings read sends it as `padSkin`.
- The Season Snapshot is the back of the Pick'em Pad; a round button at the pad's
  top right turns it over. Everyone, the Commissioner included (owner, 2026-12-16), gets it once
  every Week 6 Pick'em pick has settled (every player has a full card or every
  game has kicked off, and no pick is pending), and keep it through the playoffs
  until the August 1 season rollover, when the new season's periods are all
  upcoming and it disappears until that season's Week 6 settles. The same rule
  gates the data route. The route shares one finished
  chart in memory for as long as it can be trusted (checked per viewer, never
  before the release gate): until the active week's last kickoff, then every two
  minutes while grades land, then an hour once the week has settled. It reads
  picks in pages past PostgREST's 1,000-row cap. The browser loads the chart
  only while the back is showing and only when the standings changed since it
  last loaded, never on a timer, and keeps the last chart so the back opens
  instantly while fresh data loads behind it.
  Everyone begins at zero on the regular-season chart. Completed periods carry
  every player's cumulative ATS wins forward; the active period is plotted for
  everyone at once, as soon as its last Pick'em pick settles, which is usually
  before the final game of the week because nobody has to have picked it. The
  week is settled when no pick is pending and every active player either holds
  all their picks for the week or every game has kicked off (a player with an open
  pick slot could still add one, so the chart waits for the last kickoff). A separate playoff chart starts at each
  player's final regular-season total and continues season totals. All players
  share exact week columns. The horizontal scale fits the visible weeks from
  baseline through the current week. Lines have no point markers or data table;
  shared paths use touching three-pixel ribbons, centered on the score. A line
  sits above another if it held the greater total more recently: compare their
  totals from the latest week back and stop at the first week they differ.
  Identical histories keep current-standings order, and lanes never swap
  mid-chart. Each week is one straight band from a player's slot at the
  start of the week to their slot at the end, so lines bend only at week
  boundaries. Inset highlights and shaded edges distinguish bands without gaps
  or overlapping strokes. Bands join at common week boundaries and taper to the
  zero baseline. The chart has sparse axis labels but no point callouts or
  duplicate data table. During the playoffs the playoff
  chart replaces the regular-season chart, and it is drawn one Eastern game
  day at a time (the same days playoff eligibility is frozen on): usually
  seven, Wild Card Sat, Sun and Mon, Divisional Sat and Sun, Conference
  Championships Sun, Super Bowl Sun, counted from the games on file, so a
  moved game moves its day. A game belongs to the Eastern day it kicks off on
  and a cancelled game is no day. A day is charted once every game of it has
  kicked off and none of its picks is pending, and nothing after a day that is
  not final yet is drawn. Each day's weekday sits under its line (none for a
  round that is only one day, such as the Conference Championships) and each
  round's name once under its days, on one line when it fits and otherwise a
  word a line (WILD CARD, DIVISIONAL, CONF / CHAMP, SUPER / BOWL; a one-line
  name sits centered vertically between the lines of the others), never cut
  short or touching its neighbor; the axis is titled Game day. Until the
  first playoff day is final the Playoffs half shows each player as one dot
  at their final regular-season total (players on the same total side by side
  from the starting line) and the first game day waits on the bottom axis (its
  weekday and round name, no scores); the lines grow from those dots day by day. A
  playoff round with no games on file is drawn as one point. The route reads every started playoff
  round's games, and trusts the shared chart until the next day's last pick
  could settle. Each person has a permanent color: eleven validated hues, shuffled
  three times at random and frozen, assigned in the order players joined the
  pool (inactive players keep their slot), so hiding, leaving, or joining never
  repaints anyone. The pad turns over flat; turned over, it widens to the full
  Standings rail (the Survivor Table's width) on the same parchment, and each
  face hides at the edge-on moment so no mirrored text shows.
  An All / 6 Wk toggle (regular season only) sits between the title and the
  flip button. 6 Wk shows exactly six weeks, moves one whole week at a time with
  the y-axis standing still beside it, and always opens on the most recent six
  weeks. The weeks move by dragging the graph itself sideways: it follows the
  finger or mouse and, on letting go, settles on the nearest whole week, so it
  always rests on exact weeks (with focus on the graph the arrow keys step a
  week, and Home, End, Page Up and Page Down go further). A sideways wheel does
  nothing and a vertical swipe stays the pop-up's. There is no bar over the
  chart. It draws exactly the six weeks in view: the lines and
  the grid stop at the window's first and last week, and every line starts
  there as a point, so players who share a score fan out of one point (as All
  does from zero). The starting points show only when the window rests on a
  week; between weeks they slide out of view instead of jumping in. Its y-axis fits the six-week stretch nearest the scroll,
  always a full six weeks, so the first and latest ends and the bounce past them
  never shorten it, and glides on a spring as the view scrolls, the lines with
  it; numbers that leave fade out. All always counts from zero, where everyone
  starts. In both views the bottom line is the lowest score shown and the top
  line is one or two wins over the leader, never on it; every line is numbered
  and evenly spaced in whole wins, six lines at most (of the two possible tops,
  the one that splits into more lines). Both views put the axis and the week
  numbers in exactly the same place.
  Axis margins are kept tight. On phones the key is a compact
  four-column grid; on wider screens its rows come out even (eleven names go
  six and five, not eight and three: `snapshotKeyColumns`). The key lists everyone in current-standings order;
  pressing a name hides or shows that person, the axis and stacking recompute
  for whoever remains, and hovering a name or line highlights one player. The
  playoff chart starts with players out of the playoff race hidden. The
  week-range choice and each phase's hidden players are remembered on the
  device (browser storage) and restored next time.

## Trophy Room

- The Trophy Room (`/trophy-room`) has been open to every active player since 2026-10-23 (`TROPHY_ROOM_PLAYER_OPENS_AT` in
  `src/lib/trophy-room-access.js`; the Commissioner could always open it). Until a player is let in, the page and the API answer
  "not open yet" / 404 and the name-menu link is absent.
- It shows three trophies (Pick'em, Bowl Pool, Survivor) on a turning table, built from 120 rendered pictures (3 degrees apart) drawn
  on a canvas, with three sharp resting views; a phone gets the same 120 views at 660 wide (the full set is more than an iPhone page
  can hold). Only the arrows at its sides (and the arrow keys) turn it, one trophy at a time; it cannot be dragged or swiped. The champions
  of the trophy at the front hang under it as cloth banners, one per person, carrying every year they won (a person's banner is drawn at the
  screen's full resolution and moves with a smooth swing and wave; each banner has its own pace, reach and starting point
  (`bannerFeel` in `src/lib/banner-wave.js`), a little different every visit, and gusts of wind cross the row left to right, so no two move in step). The banners never make the rafters bigger: they hang in one row at full size while they fit, shrink together to
  keep more in that one row, and only once they would be narrower than 6rem go onto more lines at that small size, as even as possible with
  the longer lines first (`fitBanners` in `src/lib/banner-fit.js`). Until the champions have loaded the rafters stay bare; "No ... champion
  yet" shows only for a trophy nobody has won.
- The brass plaques are part of the pictures. A new champion needs a new render: see `tools/trophy-render/README.md`.
- Below it is the All-Time Table, which counts graded **Pick'em picks only** (Survivor and Bowl Pool are not part of it; their champions
  appear only on the trophies and banners). Record view: Wins and Hit rate (every graded pick, regular season and playoffs), Perfect Weeks (every
  perfect week of every round but the Super Bowl: a regular 2-0 week, and a playoff round in which the player won every pick it allowed with no
  loss, 6-0 in the Wild Card round when it has six games, 4-0 in the Divisional, 2-0 in the Conference Championships; a round with fewer playable
  games allows fewer picks), places with ties. Other Stats view is **regular season only**: Shutout Free Weeks in a Row and Perfect Weeks in a Row
  (best run, current run beneath; regular weeks only; a week still being played extends Shutout Free the moment the player has a win in it, and
  ends Perfect the moment they have a loss in it), games decided by a half point (wins, losses, hit rate) and pushes picked (regular-season
  picks only; a playoff pick never counts); A to Z by default, no places, every column sorts. In both views, in every column, a "—" (nothing to
  show yet) is last whichever way it is sorted, below a real 0 or .000 and never tied with one; level half-point rates go to more wins, then
  fewer losses (`compareRows` in `src/lib/trophy-rank.js`). The two views are one two-way switch.
- Its figures are the same for everyone and change only when a game is graded, so the API builds them once a minute per server instance
  (`src/lib/short-cache.js`); a graded game shows within about a minute. Access is checked before the cache.
- A week counts toward the weekly figures (Perfect Weeks, both streaks) once every game in it is final, not only once the pool has advanced, and
  a player's own week counts sooner still: as soon as both of their picks are graded, since nothing left in the week can change their 2-0,
  1-1 or 0-2. A week with a pick still pending or voided is left out; a pick not made is a loss only once the whole week is final. One
  exception: a loss in a week still being played ends a 2-0 streak at once (the week can no longer be 2-0), though the week itself is not
  counted until both picks are graded.

## Haptics

- Haptics: the app gives five feels, one meaning each (`src/lib/haptics.js`): tick = chosen, light tick = taken back, lock-in = a heavier choice, success = saved, warning = that did not work, ratchet = one notch while pulling. Android vibrates (`navigator.vibrate`) for all of them; an iPhone cannot, but it gives its light tick when a finger flips a switch. Since iOS 26.5 the switch must be flipped by the finger itself (a page can no longer flip it from code), so a tapped button carries an invisible label with a hidden switch laid over it (`src/components/haptic-tap.tsx`): one tick per tap, and nothing after a wait or mid-drag (no success, warning or ratchet on an iPhone; the pull gives nothing there). The layer stays mounted through the tap even when the tap changes the button (the finger's switch flips only after the click finishes), and it lets taps through on a disabled button. Where: the Slate (picking a team ticks, taking it back is lighter, going over the limit or touching a closed game warns; a Survivor chip is a lock-in; Submit ticks, then success or a warning once the save answers), the Bowl Pool picks and Submit (the same), the pull-to-refresh chain (a notch as the down counter drops 4 to 3 and 3 to 2, lock-in at 1; Android only), the Notifications page (email plan and final-lines choices, the Turn on / Send test / Turn off buttons, the tick boxes), the "Turn on notifications" banner, the Trophy Room arrows, a tap on a Bowl Card score tile, the theme button, chat Send, and a wrong PIN (a warning on Android). On an iPhone the Notifications tick boxes become the phone's own switch. Never on scrolling, page loads, background updates, arriving notifications, animations or the Commissioner desk. Haptics are always on: there is no switch to turn them off (an old `pickem-vibration` "off" left in a phone's `localStorage` is ignored). A device without haptics, or one that refuses, simply gets nothing and every button works as before.

## The clubhouse

- The clubhouse (`/clubhouse`): the Commissioner and the players let into the clubhouse beta (`players.clubhouse_access`, set per player
  from One player on `/admin/players`: pick the name, then Clubhouse On/Off; audited) see the header's light switch and can open it; everyone else is sent to
  the Standings. The launch switch, Clubhouse for everyone on `/admin/players` (two taps, audited, `pool_settings.clubhouse_open`, off by
  default), opens it to every player at once; the classic pages stay the default and the light switch is each player's way between them.
  If the setting cannot be read it reads as closed. It reads and writes only through the classic pages' routes, so it can never show a player more than those pages do.
  Its chalkboard is a still chalk drawing that opens the Season Snapshot (and, once 10 bowls are final, the Bowl Pool's day-by-day chart, `src/lib/chalkboard.js`) and opens the
  full chart; it shows the Season Snapshot only to those the Standings show it to (the Commissioner, everyone once Week 6 settles).
  Its Chat sign wears a red envelope while a chat message from someone else (this season, not deleted) is newer than the player's
  `players.chat_seen_at`, which `/api/home` reports as `newChat`. Only a chat on screen marks it read (`/api/pool-chat?seen=1`: the classic
  pages' chat dock, or the clubhouse's chat sheet while it is open, never the clubhouse's reads ahead); opening the sheet takes the envelope off at once.
