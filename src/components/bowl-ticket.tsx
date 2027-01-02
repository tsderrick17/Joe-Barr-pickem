"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { SaveBar } from "@/components/clubhouse/save-bar";
import type { YearPick } from "@/components/clubhouse/big-board";
import PlayerTrophyName from "@/components/player-trophy-name";
import type { BowlSide, BowlTicketGame } from "@/lib/bowl-ticket-view.js";
import { haptic } from "@/lib/haptics-client";
import { useStableCallback } from "@/lib/use-stable-callback";
import { type BowlSheetData, BowlSheet } from "./bowl-ticket-sheet";
import { BowlFlag, CFP_LOGO, BowlLogoFlag, BowlGauge } from "./bowl-ticket-marks";
export { type BowlSheetCell } from "./bowl-ticket-sheet";

type BowlTicketData = {
  optedIn: boolean;
  entryOpen: boolean;
  games: BowlTicketGame[];
  saved: Record<string, BowlSide>;
  guess: string;
  tiebreakerLocked: boolean;
  total: number;
  decided: number;
  owed: number;
  picked?: number;
  /** the first bowl's kickoff (ms) while it is still ahead and its time is set; the header counts down to it */
  firstKickoffAt?: number | null;
  standings: Array<{ id: string; name: string; trophies?: string[]; holdsTrophy?: boolean; wins: number; losses: number; you: boolean; place: number; tied: boolean }>;
  /** Everyone's picks on every bowl (the classic Bowl Card), when the Bowl Pool's read is the real one. */
  sheet?: BowlSheetData;
};


/** A day's three letters, spelled out for its heading. */
const WEEKDAYS: Record<string, string> = { SUN: "Sunday", MON: "Monday", TUE: "Tuesday", WED: "Wednesday", THU: "Thursday", FRI: "Friday", SAT: "Saturday" };

/**
 * The Bowl ticket: the Bowl Pool as one ticket, the Window's layout in the Bowl Pool's navy and old gold. The clubhouse draws it from the
 * Bowl Pool's own read (see bowl-ticket-view.js); the Workshop Lab draws it from sample bowls.
 *  - Picks and Standings on one page, swapped with the two tabs at the top.
 *  - The header's gauge shows how much of bowl season is decided, marked at a quarter, half and three quarters, with the bowls left under it.
 *  - Every bowl flies its own pennant: its real logo, in full colour, on a pennant in the logo's own colours (a bowl without a logo file
 *    flies a navy pennant lettered with its short name). A bowl you still owe a pick waves its pennant, its row carries a gold edge and
 *    its game time like any other, and the header counts them ("3 TO PICK"); once picked the pennant hangs still. A bowl that kicked off
 *    without your pick fades its pennant to grey and says MISSED (a loss). This is not the Pick'em ticket's lamps.
 * Save sends every open pick and the tiebreaker at once; a game that has kicked off is never sent. The tiebreaker (total points in the
 * title game) is entered in the ticket's own box beside Save, where it is always in sight, and Save reminds a player who left it blank.
 * `onDirty` hears whether there are picks or a tiebreaker not saved yet, with a way to save them (see TicketForm's).
 */
export function BowlTicketCard({ view, onSave, onOptOut, flagStyle = "logo", onDirty, savedAt = "", outsider = false, year, startOnSheet = false, past = false }: {
  view: BowlTicketData;
  onSave: (picks: Record<string, BowlSide>, guess: string) => Promise<string | void> | string | void;
  onOptOut?: () => void;
  flagStyle?: "name" | "logo";
  onDirty?: (save: (() => Promise<boolean>) | null) => void;
  /** When the picks were last saved ("7:42 PM"), kept by the page across the ticket being read again after a save. */
  savedAt?: string;
  /** A player who sat this year out, once entry has closed: they see the Sheet alone (no picks, no counts), to follow the pool. */
  outsider?: boolean;
  /** The clubhouse's year list, shown on the Sheet over Wins and Player (owner, 2026-11-29). */
  year?: YearPick;
  /** Open on the Sheet (a past season, looked back on). */
  startOnSheet?: boolean;
  /** An earlier season: nothing left to pick, so a player who sat it out is simply told so. */
  past?: boolean;
}) {
  const [tab, setTab] = useState<"picks" | "standings" | "sheet">(outsider || (startOnSheet && view.sheet) ? "sheet" : "picks");
  const [picks, setPicks] = useState<Record<string, BowlSide>>(view.saved);
  const [guess, setGuess] = useState(view.guess);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState("");
  const open = (game: BowlTicketGame) => !game.locked && game.state !== "waiting";   // a game without its teams has nothing to pick yet
  const changed = view.games.some((game) => open(game) && picks[game.id] !== view.saved[game.id]) || guess !== view.guess;
  const changes = view.games.filter((game) => open(game) && picks[game.id] !== view.saved[game.id]).length + (guess !== view.guess ? 1 : 0);
  const days = useMemo(() => [...new Set(view.games.map((game) => game.day))], [view.games]);
  const pickedCount = view.games.filter((game) => picks[game.id]).length;

  const choose = (game: BowlTicketGame, side: BowlSide) => {
    setProblem("");
    const next = { ...picks };
    if (next[game.id] === side) { delete next[game.id]; haptic("lightTick"); } else { next[game.id] = side; haptic("tick"); }
    setPicks(next);
  };

  async function save(): Promise<boolean> {
    setSending(true);
    setProblem("");
    try {
      const answer = await onSave(picks, guess);
      if (typeof answer === "string") { setProblem(answer); return false; }
      return true;
    } finally { setSending(false); }
  }
  const saveNow = useStableCallback(save);
  useEffect(() => { onDirty?.(changed ? saveNow : null); }, [changed, onDirty, saveNow]);
  useEffect(() => () => onDirty?.(null), [onDirty]);
  const titleGame = view.games.find((game) => game.tiebreaker) ?? null;
  // The Picks open at the next bowl to kick off (owner, 2026-12-16): the first still open to pick, past any that are on now. The very first
  // bowl needs no scroll; once every bowl has kicked off the list stays at its top.
  const nextId = view.games.find((game) => !game.locked && !game.final)?.id ?? null;
  const scrollRef = useRef<HTMLDivElement>(null);
  // A ticket drawn again after a save (it has a saved time) stays where the player was: the Bowl pop-up puts the scroll back itself.
  const keepPlace = useRef(savedAt !== "");
  const showTab = (next: "picks" | "standings" | "sheet") => { keepPlace.current = false; setTab(next); };
  useLayoutEffect(() => {
    // Only on opening the Picks (and on coming back to them), never as scores come in, so a player's own scrolling is never undone.
    if (keepPlace.current) return;
    const scroller = scrollRef.current;
    const next = tab === "picks" ? scroller?.querySelector<HTMLElement>("[data-next-bowl]") : null;
    if (!scroller || !next) return;
    const place = () => {
      if (scroller.clientHeight === 0) return false;
      // The first bowl of a day brings its day's heading with it; a later one sits a little below the top, the game before it just showing.
      const day = next.closest<HTMLElement>(".club-bowl-day");
      const target = day && day.querySelector(".club-bowl-game") === next ? day : next;
      scroller.scrollTop += target.getBoundingClientRect().top - scroller.getBoundingClientRect().top - (target === next ? 12 : 0);
      return true;
    };
    if (place()) return;
    // Drawn in a pop-up that has not opened yet, the list has no size to scroll in: it is placed the moment it has one, before it shows.
    const sized = new ResizeObserver(() => { if (place()) sized.disconnect(); });
    sized.observe(scroller);
    return () => sized.disconnect();
  }, [tab]);

  const caption = (game: BowlTicketGame): ReactNode => {
    if (game.note) return game.note.toUpperCase();
    if (game.state === "missed") return "MISSED · COUNTS AS A LOSS";
    if (game.final) return "FINAL";
    if (game.locked) return <span className="club-board-status is-live">Live</span>;   // the red LIVE badge, as on the Slate
    return game.time;
  };
  // Where it is played (city, state) rides on the same small line as the time, so a row never grows taller for it.
  const withPlace = (game: BowlTicketGame) => (game.place && !game.note && game.state !== "missed" ? <>{caption(game)} · {game.place}</> : caption(game));

  return (
    <div className="club-bigboard club-window club-bowl-ticket trace-gilt">
      {/* Two rows on one grid (owner, 2026-12-12: thoughtful, not patchworked): the title level with the dial, then the figures in groups that all look alike. */}
      <header className="club-bowl-head">
        <h3>Bowl Pool</h3>
        {!outsider && view.firstKickoffAt ? <KickoffCountdown at={view.firstKickoffAt} /> : null}
        {outsider ? <p className="club-bowl-outsider">{past ? "You sat this one out." : "You sat this one out. Follow along on the Sheet; the Bowl Pool opens again next December."}</p> : <div className="club-bowl-counts">
          {/* The figures, in groups that all look alike (owner, 2026-12-12): a gold label over each group, a navy tile for each figure. */}
          <div className="club-bowl-group">
            <span aria-hidden="true" className="club-bowl-group-label">Your picks</span>
            <dl>
              {view.owed ? <>
                <div className="is-owed"><dt>To pick</dt><dd>{view.owed}</dd></div>
                <div><dt>Picked</dt><dd>{view.picked ?? 0}</dd></div>
              </> : <div className="is-clear"><dt>Picks</dt><dd>{view.decided === view.total && view.total ? "All decided" : "All in"}</dd></div>}
            </dl>
          </div>
          {view.total > view.decided ? <div className="club-bowl-group is-left">
            <span aria-hidden="true" className="club-bowl-group-label">Bowls</span>
            <dl><div><dt><span className="sr-only">{view.total - view.decided === 1 ? "Game" : "Games"} </span>Left</dt><dd>{view.total - view.decided}</dd></div></dl>
          </div> : null}
        </div>}
        <BowlGauge bare plain played={view.decided} total={view.total} />
      </header>

      {outsider ? null : <div aria-label="Bowl Pool view" className="club-chips club-ticket-switch club-ticket-action" role="group">
        <button aria-pressed={tab === "picks"} onClick={() => { haptic("tick"); showTab("picks"); }} type="button">Picks</button>
        {/* With the sheet (the real Bowl Pool) the standings are its first column, so there is no separate Standings tab. */}
        {view.sheet ? <button aria-pressed={tab === "sheet"} onClick={() => { haptic("tick"); showTab("sheet"); }} type="button">Sheet</button> : <button aria-pressed={tab === "standings"} onClick={() => showTab("standings")} type="button">Standings</button>}
      </div>}

      {/* Everything under the heading scrolls as one, under the heading that stands still. */}
      <div className="club-window-scroll" ref={scrollRef}>
      {tab === "picks" ? <>
        <section aria-label="Bowl picks" className="club-window-part">
          {view.games.length === 0 ? <p className="club-board-note">The bowl schedule is not set yet.</p> : null}
          {days.map((day) => {
            // Each game day is its own card, headed by a gold tab for the weekday, the date beside it, and how many games that day has.
            const games = view.games.filter((game) => game.day === day);
            const [weekday, ...date] = day.split(" ");
            const dated = date.length > 0 && weekday !== "DATE";
            return (
            <div className="club-bowl-day" key={day}>
              {/* A calendar leaf for each day (owner, 2026-12-03: tell the calendar days apart; gold band 2026-12-05): the month on its gold band and the
                  date large; beside it the day spelled out once, and how many games it has at the right, all on one line. */}
              <h4>{dated ? <><span aria-hidden="true" className="club-bowl-leaf"><b>{date[0]}</b><strong>{date.slice(1).join(" ")}</strong></span><span className="club-bowl-dayname">{WEEKDAYS[weekday] ?? weekday}<span className="sr-only"> {date.join(" ")}</span><small>{games.length} {games.length === 1 ? "GAME" : "GAMES"}</small></span></> : <><span>{day}</span><small>{games.length} {games.length === 1 ? "GAME" : "GAMES"}</small></>}</h4>
              <ol>
                {games.map((game) => {
                  const cell = (index: number) => {
                    const team = game.cells[index];
                    const picked = picks[game.id] === team.side;
                    return (
                      <button aria-label={`${team.name} ${team.line}${team.score !== null ? `, final ${team.score}${team.covered ? ", covered" : ""}` : ""}`} aria-pressed={picked} className={`club-board-cell ${picked ? "is-picked" : ""} ${game.locked ? "is-locked" : ""}`} disabled={!open(game)} onClick={() => choose(game, team.side)} style={team.colors ? { "--team-primary": team.colors.primary, "--team-secondary": team.colors.secondary } as CSSProperties : undefined} type="button">
                        <span className={`club-board-team${team.long ? " is-long" : ""}`}>{team.name}</span>
                        <span className="club-board-line">{team.line}</span>
                        {team.score !== null ? <span className={`club-board-final ${team.covered ? "is-covered" : ""}`}><b>{team.score}</b>{team.covered ? <CoveredCheck /> : null}</span> : null}
                        <span aria-hidden="true" className="club-board-trace" />
                      </button>
                    );
                  };
                  return (
                    <li className={`club-bowl-game is-${game.state}`} data-next-bowl={game.id === nextId && game.id !== view.games[0]?.id ? "" : undefined} key={game.id}>
                      <span className="club-bowl-name">
                        {flagStyle === "logo" && (game.logo || game.playoff) ? (game.logo ? <BowlLogoFlag cloth={game.cloth} hoist={game.hoist} logo={game.logo} state={game.state} /> : <BowlLogoFlag cloth="rgb(0 0 0)" hoist="rgb(200 158 62)" logo={CFP_LOGO} state={game.state} />) : <BowlFlag flag={game.flag} state={game.state} />}
                        <span>{game.round === "Quarterfinal" || game.round === "Semifinal" ? <em className="club-bowl-round">CFP {game.round}</em> : null}<b>{game.bowl}</b><small>{withPlace(game)}</small></span>
                      </span>
                      {cell(0)}
                      <span aria-hidden="true" className="club-board-at">vs</span>
                      {cell(1)}
                      {game.tiebreaker ? (
                        <label className={`club-bowl-guess${!guess && !view.tiebreakerLocked ? " is-empty" : ""}`}>
                          <span><b>Tiebreaker</b> Your guess of the total points both teams score in the {game.bowl}. Closest wins.</span>
                          <input aria-label="Tiebreaker: total points in the title game" disabled={view.tiebreakerLocked} inputMode="numeric" maxLength={3} onChange={(event) => { setProblem(""); setGuess(event.target.value.replace(/\D/g, "")); }} placeholder="e.g. 48" value={guess} />
                        </label>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            </div>
            );
          })}
        </section>

        <section aria-label="Your bowl ticket" className="club-window-ticket">
          <dl>
            <div><dt>Picked</dt><dd>{pickedCount} of {view.total}</dd></div>
            <div><dt>Still to pick</dt><dd>{view.owed || "None"}</dd></div>
          </dl>
          {problem ? <p className="club-window-problem" role="alert">{problem}</p> : savedAt && !changed && !guess && titleGame && !view.tiebreakerLocked ? <p className="club-window-problem" role="status">Picks saved. Don’t forget your tiebreaker above.</p> : null}
          {onOptOut && view.entryOpen ? <button className="club-bowl-optout" onClick={onOptOut} type="button">Opt out of the Bowl Pool</button> : null}
        </section>
        {/* Save rides a bar pinned to the foot of the ticket while there is something to save, so it is never a scroll away. */}
        <SaveBar changes={changes} pinned={changed}>
          <button className="club-window-submit" disabled={!changed || sending} onClick={() => void save()} type="button">{sending ? "Saving…" : changed ? "Save picks" : savedAt ? `Saved at ${savedAt} ✓` : "Saved ✓"}</button>
        </SaveBar>
      </> : tab === "sheet" && view.sheet ? <BowlSheet sheet={view.sheet} year={year} /> : (
        <section aria-label="Bowl standings" className="club-window-part">
          <h4>STANDINGS<small>{view.decided ? `after ${view.decided} of ${view.total} bowls` : "no bowls played yet"}</small></h4>
          {view.standings.length === 0 ? <p className="club-board-note">No one has claimed a seat yet.</p> : null}
          <ol className="club-bowl-standings">
            {view.standings.map((row) => (
              <li className={row.you ? "is-you" : ""} key={row.id}>
                <span>{row.tied ? `T${row.place}` : row.place}</span>
                <b><PlayerTrophyName name={row.name} showTrophy={Boolean(row.holdsTrophy)} titles={row.trophies} /></b>
                <em>{row.wins} {row.wins === 1 ? "WIN" : "WINS"}</em>
              </li>
            ))}
          </ol>
        </section>
      )}
      </div>
    </div>
  );
}

/**
 * The side that covered (owner, 2026-12-15: in place of the word COVERED): a white brush-stroke check in a filled green circle, right
 * after the score and as tall as its digits. The cell's own name already says "covered" to a screen reader.
 */
function CoveredCheck() {
  return (
    <svg aria-hidden="true" className="club-bowl-covered" focusable="false" viewBox="0 0 20 20">
      <circle cx="10" cy="10" r="10" />
      <path d="M4.9 9.8Q6.6 10.6 8.3 12.4Q11 8 15.3 5.2Q15.7 5 15.5 5.5Q11.9 9.4 9.4 14.4Q8.8 15.4 8 14.6Q6.6 12.6 4.6 10.5Q4.4 10 4.9 9.8Z" />
    </svg>
  );
}

/**
 * The countdown to the first bowl (owner, 2026-12-11: the line under the title, in the flip-clock tiles): days, hours and minutes on
 * small navy tiles, ticking each minute. It disappears at kickoff; the parent stops rendering it once the time has passed.
 */
function KickoffCountdown({ at }: { at: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(tick);
  }, []);
  const left = Math.max(0, at - now);
  if (!left) return null;
  const minutes = Math.floor(left / 60_000);
  const parts: Array<[string, number]> = [["Days", Math.floor(minutes / 1440)], ["Hrs", Math.floor(minutes / 60) % 24], ["Min", minutes % 60]];
  const said = parts.map(([unit, value]) => `${value} ${unit.toLowerCase()}`).join(" ");
  return (
    <div aria-label={`First kickoff in ${said}`} className="club-bowl-countdown" role="timer">
      <span aria-hidden="true" className="club-bowl-group-label">First kickoff in</span>
      <span aria-hidden="true" className="club-bowl-countdown-tiles">
        {parts.map(([unit, value]) => <span className="club-bowl-countdown-tile" key={unit}><b>{String(value).padStart(2, "0")}</b><small>{unit}</small></span>)}
      </span>
    </div>
  );
}
