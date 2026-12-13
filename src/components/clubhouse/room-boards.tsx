"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Logo } from "@/components/clubhouse/lamps";
import { boardPages } from "@/lib/board-pages.js";

/**
 * What is drawn on the room's screens: the Big Board and the spreads board with today's news, laid over the picture in perspective, and
 * the chalkboard's sketch. The room itself (src/components/clubhouse/room-scene.tsx) places them.
 */

type Spot = { x: number; y: number; w: number; h: number };
type Point = number[];
export type Picture = { width: number; height: number; spots: Record<string, Spot>; screens?: Record<string, Point[]> };

/**
 * The CSS transform that lays a w by h box exactly over a four-cornered patch of the picture (top left, top right, bottom right, bottom
 * left, in pixels): the boards in the picture are seen in perspective, so what is drawn on them has to be too.
 */
function onto(w: number, h: number, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]: Point[]) {
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, det = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / det, k = (dx1 * sy - sx * dy1) / det;
  const a = x1 - x0 + g * x1, b = x3 - x0 + k * x3, d = y1 - y0 + g * y1, e = y3 - y0 + k * y3;
  return `matrix3d(${[a / w, d / w, 0, g / w, b / h, e / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1].join(",")})`;
}

/** A face drawn on one of the room's screens, sized in its own pixels and laid over the screen's corners in the picture. */
function Screen({ corners, box, w, h, className, children }: { corners: Point[] | undefined; box: { width: number; height: number } | null; w: number; h: number; className: string; children: ReactNode }) {
  if (!corners || !box) return null;
  const transform = onto(w, h, corners.map(([x, y]) => [x * box.width, y * box.height] as Point));
  return <div className={`club-room-screen ${className}`} style={{ height: h, transform, width: w }}>{children}</div>;
}

/**
 * Today's news in the room itself, the way it would be in a real clubhouse: the Big Board shows the standings (the top five, and you
 * if you are further down) and the spreads board shows this week's lines with your own picks lit. Nobody else's unstarted pick is
 * ever shown. The headline of each (and Survivor's) is also in its label, in type big enough to read at a glance.
 */
/** The Big Board in the room: the leader always on the top line, then up to five players a page, a new page every 8 seconds. */
const BOARD_PAGE = 5;
const BOARD_PAGE_MS = 8_000;
const TICKER_MS = 7_000;
/** The lines board's height in its own pixels: two rows of games (the TV in the picture is drawn to the same proportions). */
const SPREADS_H = 131;

/** One player's line on the Big Board. */
type RoomStanding = { name: string; wins: number; place: number | null; tied: boolean; move?: number };
/** One game on the spreads board: its kickoff as shown, the two teams (abbreviations) and each one's line. */
type RoomGame = { id: string; kickoff: string; at?: number; away: string; home: string; awayLine: string; homeLine: string; final?: { away: { score: number; covered: boolean }; home: { score: number; covered: boolean } }; bowl?: string; picked?: "away" | "home" | null };
/**
 * Everything the room shows by itself: the standings for the Big Board, the week's games for the spreads board, your own picks (lit
 * there), the line of news on a label, whether a pick is owed, a new chat message, and whether it is bowl season (from the Bowl Pool's opening day: it takes the poker table once Survivor is done, and the chalkboard turns between the two pools). The Lab
 * fills it with the sample league; the real clubhouse with the pool's own data, the same data the classic pages show.
 */
/** Between seasons (src/lib/clubhouse-season.js): the off-season or the preseason, the season's year, Week 1's kickoff day, the Pick'em champion. */
export type RoomSeason = { phase: "off" | "pre"; year: number; kickoff: string | null; champion: string | null };
export type RoomFeed = { season?: RoomSeason; week: string; standings: RoomStanding[]; games: RoomGame[]; mine: string[]; news: Partial<Record<string, string>>; owed: boolean; mail: boolean; bowl: boolean; survivorOver?: boolean; survivorShown?: boolean; survivorActive?: boolean };

export function RoomNews({ picture, frame, feed, night }: { picture: Picture; frame: { width: number; height: number } | null; feed: RoomFeed; night: boolean }) {
  const rows = feed.standings;
  const mine = feed.mine;
  // The top line always shows the leader and their wins (or, when level, how many lead and on what), so every page has a sense of
  // scale. Below it the rest of the standings turn a page every 8 seconds, the pages kept even (nine players are three pages of
  // three); a single leader is not repeated below, level leaders are. The lines run across the spreads board like a ticker (shown
  // twice in a row so the loop has no seam).
  const { leaders, pages: board } = boardPages(rows, BOARD_PAGE);
  const pages = Math.max(1, board.length);
  const [page, setPage] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setPage((at) => (at + 1) % pages), BOARD_PAGE_MS);
    return () => window.clearInterval(timer);
  }, [pages]);
  const standings = board[page % pages] ?? [];
  const season = feed.season;
  // The preseason before anyone has a win: the board waits on the kickoff, no places yet.
  const fresh = season?.phase === "pre" && rows.every((row) => !row.wins);
  // The off-season's lines board says when the pool is back; so does the preseason's before the schedule is in.
  const games = season?.phase === "off" ? [] : feed.games;
  // A game under way (kicked off, not yet final) shows a red LIVE light by its kickoff.
  const [now] = useState(() => Date.now());
  // The games stand two wide and two rows deep, so four whole games are always up. Every 7 seconds the board shifts up one row, like a
  // slot machine or the ticker along the bottom of ESPN, so each game is up for two shifts; the first two rows are repeated at the foot
  // so the last shift runs on into the first with no jump. The board has no band of its own (owner, 2026-11-29): the room says what it is.
  const rowCount = Math.ceil(games.length / 2);
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (rowCount <= 2) return;
    const timer = window.setInterval(() => setStep((at) => (at >= rowCount ? 1 : at + 1)), TICKER_MS);
    return () => window.clearInterval(timer);
  }, [rowCount]);
  // Two rows or fewer (four games or fewer) stand still; none at all leaves the board dark.
  const gameRows = rowCount === 0 ? [] : Array.from({ length: rowCount <= 2 ? rowCount : rowCount + 2 }, (_, row) => (games.length === 1 ? [games[0]] : [0, 1].map((side) => games[(2 * (row % rowCount) + side) % games.length])));
  return (
    <div aria-hidden="true" className="club-room-live">
      <Screen box={frame} className={`is-chalk${night ? " is-night" : ""}`} corners={picture.screens?.chalkboard} h={152} w={240}><ChalkSketch /></Screen>
      <Screen box={frame} className="is-board" corners={picture.screens?.board} h={196} w={267}>
        {/* One family of video board (owner, 2026-11-28): a gold band across the top (the week, then a dot a page; owner, 2026-12-03: no "PICK’EM"), the
            leader on a gold slab, each page turning over a row at a time. */}
        <header><b>{season ? `${season.year} · ${season.phase === "off" ? "FINAL" : "WEEK 1"}` : boardTitle(feed.week)}</b><span><span className="club-room-dots">{Array.from({ length: pages }, (_, at) => <i className={at === page ? "is-on" : undefined} key={at} />)}</span><span className="sr-only">{page + 1}/{pages}</span></span></header>
        {fresh ? <p className="club-room-leader"><i>KICKOFF</i><span>{season?.kickoff ?? "SOON"}</span><b /></p> : leaders.length ? <p className="club-room-leader"><i>{leaders.length === 1 ? (season?.phase === "off" ? "CHAMP" : "LEAD") : "TIED"}</i><span>{leaders.length === 1 ? leaders[0].name : `${leaders.length}-WAY TIE`}</span><b>{leaders[0].wins}</b></p> : null}
        <div className="club-roll">
          <ol data-page={page + 1} key={page}>
            {standings.map((row, index) => (
              <li key={`${row.name}-${index}`} style={{ ["--row" as string]: index }}>
                <i>{fresh ? "–" : <>{row.tied ? <small>T</small> : null}{row.place}</>}</i><span>{row.name}</span>{row.move && !fresh ? <em className={row.move > 0 ? "is-up" : "is-down"}>{row.move > 0 ? "▲" : "▼"}{Math.abs(row.move)}</em> : <em />}<b>{row.wins}</b>
              </li>
            ))}
          </ol>
        </div>
      </Screen>
      <Screen box={frame} className={`is-spreads${feed.owed ? " is-owed" : ""}`} corners={picture.screens?.spreads} h={SPREADS_H} w={360}>
        {season && !games.length ? <div className="club-room-message">{season.phase === "off" ? <><b>SEE YOU IN</b><b>SEPTEMBER</b><small>{season.year + 1} SEASON</small></> : <><b>WEEK 1</b><b>{season.kickoff ? season.kickoff.toUpperCase() : "COMING SOON"}</b><small>PICKS OPEN WHEN THE LINES POST</small></>}</div> : null}
        <div className="club-ticker-view">
          <div className={`club-ticker${step === 0 ? " is-snap" : ""}${rowCount === 1 ? " is-single" : ""}`} onTransitionEnd={() => setStep((at) => (at >= rowCount ? 0 : at))} style={{ ["--rows" as string]: gameRows.length, ["--step" as string]: step }}>
            {gameRows.map((row, index) => (
              <div key={index}>
                {row.map((game) => {
                  // One matchup, one card, the way a sportsbook board lists them: the kickoff, then the away team over the home team, each
                  // with its logo and line; your pick is lit in gold inside the card.
                  // A game that is over shows each side's final score instead of its line, the side that covered lit, and says FINAL.
                  // The spread stays on the card once the game is over, small beside the score: it is what the score was measured against. The logo
                  // gives way to make room for it (team, spread and score do not fit beside a logo in half a screen).
                  // A bowl in bowl season reads the same way, the favourite on top, by the schools' short names (no NFL logo), its bowl's short name in the corner, and
                  // your own bowl pick lit.
                  const side = (where: "away" | "home") => {
                    const team = game[where];
                    const done = game.final?.[where];
                    const line = where === "away" ? game.awayLine : game.homeLine;
                    const picked = game.bowl ? game.picked === where : mine.includes(team);
                    return <span className={`${picked ? "is-picked" : ""}${done?.covered ? " is-covered" : ""}${done ? " is-final" : ""}`}>{done || game.bowl ? null : <Logo eager team={team} />}<b>{team}</b>{done ? <i>{line}</i> : null}<em>{done ? done.score : line}</em></span>;
                  };
                  const when = game.final ? `FINAL · ${game.kickoff.split(" ")[0].toUpperCase()}` : game.kickoff.toUpperCase();
                  const live = game.at !== undefined && game.at <= now && !game.final;
                  return <p className={game.bowl ? "is-bowl" : undefined} key={`${game.id}-${index}`}><small>{live ? <i aria-hidden="true" className="club-room-live-light" /> : null}{game.bowl ? <><span className="club-ticker-bowl">{game.bowl}</span><span>{`\u2009·\u2009${when}`}</span></> : <span>{when}</span>}</small>{side("away")}{side("home")}</p>;
                })}
              </div>
            ))}
          </div>
        </div>
      </Screen>
    </div>
  );
}

/**
 * The chalkboard's slate: a still chalk drawing of a standings race, the way someone would sketch one by hand (no names, no numbers),
 * with old chalk dust where earlier races were wiped away. It is the same drawing all season; tapping the board opens the real chart.
 * The picture's own light is on it, so at night the chalk is a little dimmer.
 */
/** The sketch's race: seven runners' running totals over nine weeks, made up, weaving and crossing as a real season does. */
const SKETCH_RACE: Array<[string, number[]]> = [
  ["#f4f1e8", [0, 2, 3, 5, 6, 8, 10, 11, 13]],
  ["#f3d97a", [0, 1, 3, 4, 6, 7, 8, 10, 12]],
  ["#9fd3f2", [0, 2, 2, 4, 5, 6, 8, 9, 10]],
  ["#f2a3c4", [0, 1, 2, 3, 5, 6, 7, 8, 9]],
  ["#b8e0a8", [0, 0, 2, 3, 3, 5, 6, 7, 8]],
  ["#f0b98a", [0, 1, 1, 2, 3, 4, 4, 6, 7]],
  ["#c9b8f0", [0, 0, 1, 2, 2, 3, 4, 4, 5]],
];
const SKETCH = { x0: 24, x1: 220, y0: 128, y1: 20, top: 13 };
const sketchX = (week: number) => SKETCH.x0 + (week / 8) * (SKETCH.x1 - SKETCH.x0);
const sketchY = (wins: number) => SKETCH.y0 - (wins / SKETCH.top) * (SKETCH.y0 - SKETCH.y1);
/** A hand-drawn line through the weeks: gentle curves (Catmull-Rom), each point nudged a hair off true, as a hand would. */
function sketchPath(totals: number[], wobble: number) {
  const pts = totals.map((wins, week) => [sketchX(week), sketchY(wins) + (week ? Math.sin(week * 2.3 + wobble) * 0.7 : 0)]);
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

/**
 * The chalkboard's slate: a still chalk sketch of a standings race, the way someone would draw one by hand (no names, no numbers):
 * seven fine lines that weave over nine weeks, each with a soft halo of chalk dust and a dot where it ends, faint week guides, a light
 * hand-drawn axis, and old chalk dust where earlier races were wiped away. It is the same drawing all season; tapping it opens the
 * real chart. The picture's own light is on it, so at night the chalk is a little dimmer.
 */
function ChalkSketch() {
  return (
    <svg viewBox="0 0 240 152">
      <defs>
        <filter id="chalk-grain" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence baseFrequency="1.1" numOctaves="2" result="noise" seed="7" type="fractalNoise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" result="rough" scale="1.4" />
          <feColorMatrix in="noise" result="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.8 1.45" />
          <feComposite in="rough" in2="grain" operator="in" />
        </filter>
        <filter id="chalk-dust"><feGaussianBlur stdDeviation="5" /></filter>
        <filter id="chalk-halo"><feGaussianBlur stdDeviation="1.6" /></filter>
      </defs>
      {/* old races wiped with a felt */}
      <g className="chalk-dust" filter="url(#chalk-dust)">
        <ellipse cx="70" cy="60" rx="52" ry="18" />
        <ellipse cx="170" cy="112" rx="58" ry="16" />
      </g>
      <g className="chalk-halo" filter="url(#chalk-halo)">
        {SKETCH_RACE.map(([color, totals], index) => <path d={sketchPath(totals, index)} key={color} style={{ stroke: color }} />)}
      </g>
      <g filter="url(#chalk-grain)">
        {Array.from({ length: 8 }, (_, week) => <path className="chalk-guide" d={`M${sketchX(week + 1).toFixed(1)} 18 L${(sketchX(week + 1) + 0.6).toFixed(1)} 130`} key={week} />)}
        <path className="chalk-axis" d="M18 14 L18.6 132.5 L228 132" />
        {[54, 92].map((y) => <path className="chalk-tick" d={`M15 ${y} L21 ${y + 0.5}`} key={y} />)}
        {SKETCH_RACE.map(([color, totals], index) => <path className="chalk-line" d={sketchPath(totals, index)} key={color} style={{ stroke: color }} />)}
        {SKETCH_RACE.map(([color, totals]) => <circle className="chalk-end" cx={sketchX(8)} cy={sketchY(totals[8])} key={color} r="1.9" style={{ fill: color }} />)}
      </g>
    </svg>
  );
}

/** The room board's title: the week, or the round in one short word or two (Divisional, Conference) so it fits the band. */
function boardTitle(week: string) {
  return week.replace(/\s+round$/i, "").replace(/^conference championships?$/i, "Conference").toUpperCase();
}
