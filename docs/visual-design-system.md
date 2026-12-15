# PickemJB visual system

How the site looks, and the owner's standing rules for changing it. Read before any change a player or the Commissioner will see.
Colours, sizes and shapes live in `src/styles/` (one file per piece, loaded in number order from `src/app/globals.css`); every
shared colour is a token in `src/styles/00-tokens.css`.

## Standing rules (owner)

- **The pool is for everyone, including people who are not good with phones.** Plain words, targets big enough to hit, nothing
  to learn. Neat, evenly spaced screens; nothing crowded, clipped or misaligned at any width.
- **Nothing may influence a player's picks.** No hints, nudges, "popular pick" figures or anything else that leans a player
  toward a side. A pick screen shows the games, the lines and the facts only.
- **Playoffs first.** Every change is built and checked for the playoff rounds too: 6, 4, 2 and 1 games, and no Survivor.
- **No font changes unless the owner asks.** The fonts are set in `src/app/layout.tsx` (`--font-graduate`, `--font-cormorant`,
  `--font-architects-daughter`) plus the system serif and sans.
- **Pop-ups have no X.** A sheet is put away by sliding it down, tapping its handle, tapping the space above it, or Escape, and it
  slides closed (`src/components/commissioner/wheel-parts.tsx`, `src/styles/51-commissioner-wheel.css`). Never add a close X.
- **Less copy up front on Commissioner controls.** Short labels; the detail sits behind a small engraved "i" that opens in place
  (`Titled` in `src/components/commissioner/desk-kit.tsx`). A confirmation keeps its full text.
- **A state is never colour alone.** Green means ready or won, amber waiting, red blocked or lost, and each comes with a word (on
  the Commissioner pages, a lamp and a word).

## Looks by area

| Area | Look | Stylesheets | Tokens |
| --- | --- | --- | --- |
| Slate, Standings, Pick'em Pad, My ticket | parchment paper, ink, teal official lines; the receipt is a die-cut ticket | `10-` to `42-` | `--gray-*`, `--blue-*`, `--sand-*`, `--teal-*`, `--receipt-*`, `--ticket-*`, `--pad-*`, `--themed-*` |
| Pick'em Pad holiday skins | Halloween, Thanksgiving and Christmas paper and ink | `15-pad-skins.css` | `--skin-*` |
| NCAA Bowl Pool | navy and gold: navy stubs and headers, gold rules and lettering, cream paper, bowl-logo pennants | `30-bowl-card.css`, `60-bowl-pool.css` | `--bowl-*` |
| Commissioner pages | the control desk: green felt, brass-bezelled plates, lamps for state, amber flip readouts for figures, ticker tape for warnings, brass switches; the Wheel at `/admin` | `50-` to `53-` | `--desk-*`, `--cw-*`, `--lamp-*`, `--dash-*` |
| Clubhouse (beta) and Workshop Lab | a physical room, phone first; a shared classic piece shown inside it takes the clubhouse's rounded-corner ticket look | `80-` to `83-` | `--club-*`, `--room-*`, `--depth-*` |
| Email artwork | the same pieces, pre-rendered as images | `src/lib/email-artwork.tsx` | (inline) |

The Commissioner desk, the Wheel and the clubhouse's boards look the same by day and by night: their tokens have no night values.
Cream "card" layouts were tried for the Commissioner pages and rejected; keep the desk.

## Day and night

`html[data-theme="night"]` switches the theme. Night is done with tokens, not rules: a token's day value is in the first block of
`00-tokens.css` and its night value in the night block further down. The stylesheet budget (`test/stylesheet-budget.json`, checked in `test/house-rules.test.mjs`,
measured by `scripts/css-report.mjs`) allows only 6 night-only rules, and every number in it may only go down.

## Class names

The clubhouse uses `club-`; the Workshop Lab's try-outs use `lab-`, and a Lab piece that goes live is renamed to `club-`. The
Commissioner desk uses `cd-`, the Wheel `cw-`.

## Layout contracts

- Matchup rows have equal team lanes around a dedicated line lane. Pregame rows may reclaim unused Survivor space; settled rows retain their score geometry.
- Dense tables scroll horizontally only when the viewport cannot fit the full matrix; they do not create incidental vertical scrollbars.
- Email artwork is rendered at a tighter canvas than desktop Slate artwork so iOS Mail does not shrink headings and team labels unnecessarily. The editor changes wording, not a user-facing image-spacing setting.
- Email images always have a link and descriptive fallback text. New messages use pre-rendered, immutable Storage assets; the versioned Vercel route remains for older messages and fallback delivery.
- The Season Snapshot's player colours are persistent identity cues; the standings key keeps names and win totals so colour is never the only way to identify a line.

## Receipt ticket

- The Slate receipt strip is transparent. Each section paints its own paper on a masked `::before` layer, so notches and serrated ends are real cutouts and content is never clipped.
- Tune the cuts with `--receipt-notch` (round notch radius) and `--receipt-scallop` (serrated end radius); both shrink on phones.
- The stub has a serrated left end; the last section on the ticket has the serrated right end; every perforation has a notch at top and bottom with a dashed line between.
- Do not add a background, border, or box-shadow to the strip itself; they would show through the cutouts. The drop shadow comes from `--receipt-shadow`.

## Checking a visual change

Every view and state has a screenshot test listed in [VIEW_STATES.md](VIEW_STATES.md): by day on a phone (390) and a desktop
(1280), by night on a phone only, and the narrow phone (360) and tablet only for the most crowded states. A new state ships with
its fixture, its screenshots and a row there. Tests never assert stylesheet or markup text.
