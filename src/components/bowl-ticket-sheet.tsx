"use client";

import { useLayoutEffect, useRef } from "react";
import BowlScoreTile from "@/components/bowl-score-tile";
import { YearChoice, type YearPick } from "@/components/clubhouse/big-board";
import { Lamp } from "@/components/clubhouse/lamps";
import PlayerTrophyName from "@/components/player-trophy-name";
import { nearestStop } from "@/lib/sheet-settle.js";

// The Bowl ticket's Standings page: the whole Bowl Pool on one sheet. The ticket itself is src/components/bowl-ticket.tsx.

export type BowlSheetCell = { kind: "pick"; team: string; result: "W" | "L" | null } | { kind: "hidden" } | { kind: "none"; result: "W" | "L" | null; missed?: boolean };
export type BowlSheetData = {
  games: Array<{ id: string; name: string; day: string; locked: boolean; matchup: Array<{ team: string; line: string }> }>;
  startIndex: number;
  rows: Array<{ id: string; name: string; trophies?: string[]; holdsTrophy?: boolean; wins: number; losses: number; place: number; tied: boolean; tiebreaker?: number | null; you: boolean; cells: BowlSheetCell[] }>;
};
/**
 * How long the sheet takes to glide onto a whole bowl and row: longer the further it has to go, so the move is always seen (owner,
 * 2026-12-13: at a fixed fifth of a second it "just instantly pops there"). It starts moving at once, so there is no air before it.
 */
const SETTLE_MS = { least: 280, most: 460, perPx: 2.2 };
/** How long a pause in the scrolling counts as its end, where the browser does not say. */
const PAUSE_MS = 70;

/**
 * The whole Bowl Pool on one sheet (the classic Bowl Card), in the ticket's navy: a row per player in standings order with their record,
 * a column per bowl under its short name and day. It scrolls sideways with the record and name held still, and opens with the last bowl that has ended as its first column.
 * A kicked-off bowl shows each player's school in the result's colour; before kickoff a lit lamp means a pick is in, unlit means none
 * yet (nobody else's pick is shown before kickoff). Your own row always shows your picks.
 */
export function BowlSheet({ sheet, year }: { sheet: BowlSheetData; year?: YearPick }) {
  const scroller = useRef<HTMLDivElement>(null);
  // Only as it opens, never as a bowl ends with the sheet open, so a player's own scrolling is never undone.
  const startAt = useRef(sheet.startIndex);
  useLayoutEffect(() => {
    const node = scroller.current;
    if (!node || startAt.current < 1) return;
    const place = () => {
      const column = node.querySelectorAll<HTMLElement>("thead th.club-bowl-sheet-game")[startAt.current];
      const held = node.querySelector<HTMLElement>("thead th.club-bowl-sheet-game");
      if (!column || !held || node.clientWidth === 0) return false;
      node.scrollLeft = column.offsetLeft - held.offsetLeft;
      return true;
    };
    if (place()) return;
    // Drawn in a pop-up that has not opened yet (it opens on the Sheet), it has no size to scroll in: placed the moment it has one.
    const sized = new ResizeObserver(() => { if (place()) sized.disconnect(); });
    sized.observe(node);
    return () => sized.disconnect();
  }, []);
  // The header's height, which follows the bowl names' wrapping, for the room the rows have.
  useLayoutEffect(() => {
    const node = scroller.current, head = node?.querySelector("thead");
    if (!node || !head) return;
    // The Sheet is only ever as tall as the header and a whole number of rows, so its foot never cuts a row in half (owner, 2026-11-28),
    // whatever the screen: it measures the room below it and keeps the rows that fit whole.
    const area = node.closest<HTMLElement>(".club-window-scroll");
    const fit = () => {
      const headHeight = head.getBoundingClientRect().height;
      const row = node.querySelector("tbody tr")?.getBoundingClientRect().height ?? 0;
      if (!area || row <= 0) return;
      const chrome = (node.offsetHeight - node.clientHeight) + parseFloat(getComputedStyle(node).paddingBottom || "0");   // the sideways bar and the room kept for it
      // Sideways (a short screen) the pop-up itself scrolls, so the sheet is sized to the screen, not to what is left under the heading.
      const tall = window.matchMedia("(max-height: 520px)").matches ? window.innerHeight * 0.8 : area.getBoundingClientRect().bottom - node.getBoundingClientRect().top;
      const room = tall - chrome - headHeight;
      const rows = Math.max(1, Math.floor(room / row + 0.01));
      node.style.maxHeight = `${headHeight + rows * row + chrome}px`;
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(head);
    if (area) watch.observe(area);
    return () => watch.disconnect();
  }, []);
  // A flick glides as far as it goes (owner, 2026-12-05: snapping made it "one game at a time" and "super sticky"); the moment the sheet
  // comes to rest with no finger on it, it eases onto the nearest whole bowl beside the held columns and the nearest whole row under the
  // header, in a fifth of a second (owner, 2026-12-06: "too much air" before it settled; snappier). Where the browser says when a scroll
  // has ended it settles then; elsewhere after a short pause in the scrolling.
  useLayoutEffect(() => {
    const node = scroller.current;
    if (!node) return;
    let touching = false, pressing = false, timer = 0, frame = 0, easing = false;
    const stop = () => { window.cancelAnimationFrame(frame); easing = false; };
    const ease = (left: number, top: number) => {
      const from = { left: node.scrollLeft, top: node.scrollTop }, began = performance.now();
      const span = Math.min(SETTLE_MS.most, SETTLE_MS.least + SETTLE_MS.perPx * Math.hypot(left - from.left, top - from.top));
      easing = true;
      const step = (now: number) => {
        const t = Math.min(1, (now - began) / span), k = 1 - (1 - t) ** 2;   // ease out: moving at once, gentle at the end
        node.scrollLeft = from.left + (left - from.left) * k;
        node.scrollTop = from.top + (top - from.top) * k;
        if (t < 1) frame = window.requestAnimationFrame(step);
        else window.requestAnimationFrame(() => { easing = false; });   // its own last scroll event has gone by
      };
      frame = window.requestAnimationFrame(step);
    };
    const settle = () => {
      window.clearTimeout(timer);
      if (touching || pressing || easing) return;
      const heads = [...node.querySelectorAll<HTMLElement>("thead th.club-bowl-sheet-game"), ...node.querySelectorAll<HTMLElement>("thead th.club-bowl-sheet-tb")];   // the bowls, then the tiebreaker (whose heading comes first in the page, on the day row)
      const head = node.querySelector("thead"), rows = [...node.querySelectorAll<HTMLElement>("tbody tr")];
      if (!heads.length || !head) return;
      const left = nearestStop(node.scrollLeft, heads.map((th) => th.offsetLeft - heads[0].offsetLeft), node.scrollWidth - node.clientWidth);
      const headFoot = head.getBoundingClientRect().bottom;
      const top = nearestStop(node.scrollTop, rows.map((row) => node.scrollTop + row.getBoundingClientRect().top - headFoot), node.scrollHeight - node.clientHeight);
      if (Math.abs(left - node.scrollLeft) < 1 && Math.abs(top - node.scrollTop) < 1) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) node.scrollTo({ left, top, behavior: "instant" });
      else ease(left, top);
    };
    const later = () => { if (easing) return; window.clearTimeout(timer); timer = window.setTimeout(settle, PAUSE_MS); };
    const down = () => { touching = true; stop(); window.clearTimeout(timer); };
    const up = () => { touching = false; later(); };
    // A mouse held on the sheet (dragging its scroll bar on a computer) holds it too: it eases onto a bowl only once let go (owner, 2026-12-14:
    // it settled on a column mid-drag and the games showed twice).
    const press = (event: PointerEvent) => { if (event.pointerType !== "touch") { pressing = true; stop(); window.clearTimeout(timer); } };
    const release = () => { if (!pressing) return; pressing = false; later(); };
    const ended = () => { if (!pressing) settle(); };
    node.addEventListener("scroll", later, { passive: true });
    node.addEventListener("scrollend", ended);
    node.addEventListener("pointerdown", press);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    node.addEventListener("touchstart", down, { passive: true });
    node.addEventListener("touchend", up, { passive: true });
    node.addEventListener("touchcancel", up, { passive: true });
    node.addEventListener("wheel", stop, { passive: true });
    return () => {
      stop();
      window.clearTimeout(timer);
      node.removeEventListener("scroll", later);
      node.removeEventListener("scrollend", ended);
      node.removeEventListener("pointerdown", press);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      node.removeEventListener("touchstart", down);
      node.removeEventListener("touchend", up);
      node.removeEventListener("touchcancel", up);
      node.removeEventListener("wheel", stop);
    };
  }, []);
  // The bowls clumped by day, in order: each day's label and how many bowls it has, and which columns start a day.
  const days = sheet.games.reduce<Array<{ label: string; start: number; count: number }>>((list, game, index) => {
    const last = list.at(-1);
    if (last && last.label === game.day) last.count += 1;
    else list.push({ label: game.day, start: index, count: 1 });
    return list;
  }, []);
  const dayStart = new Set(days.map((day) => day.start));
  const cell = (value: BowlSheetCell, player: string, bowl: string) => {
    if (value.kind === "hidden") return <Lamp label={`${player}, ${bowl}: pick in, hidden until kickoff`} state="in" />;
    if (value.kind === "pick") return <b aria-label={`${player}, ${bowl}: ${value.team}${value.result === "W" ? ", won" : value.result === "L" ? ", lost" : ""}`} className={`club-bowl-sheet-pick is-${value.result ? value.result.toLowerCase() : "open"}`}>{value.team}</b>;
    if (value.result === "L") return <b aria-label={`${player}, ${bowl}: no pick, a loss`} className="club-bowl-sheet-pick is-l">—</b>;
    if (value.missed) return <b aria-label={`${player}, ${bowl}: no pick`} className="club-bowl-sheet-pick is-missed">—</b>;
    return <Lamp label={`${player}, ${bowl}: no pick`} state="off" />;
  };
  return (
    <section aria-label="Bowl sheet" className="club-window-part club-bowl-sheet">
      <div aria-label="Bowl sheet, scrolls sideways" className="club-bowl-sheet-scroll" ref={scroller} role="region" tabIndex={0}>
        <table style={{ width: `calc(8.7rem + ${sheet.games.length} * 6.6rem + 6.2rem)` }}>
          <colgroup><col className="club-bowl-sheet-col-rec" /><col className="club-bowl-sheet-col-name" />{sheet.games.map((game) => <col className="club-bowl-sheet-col-game" key={game.id} />)}<col className="club-bowl-sheet-col-tb" /></colgroup>
          <thead>
            {/* Three heading rows: each day over its bowls (as the classic Bowl Card clumps them), the bowl names (centred on one line with
                each other however many lines each takes), then each bowl's schools and spreads. */}
            <tr>
              {/* With the year list, the corner over Wins and Player holds the year, centred (owner, 2026-11-29); Wins and Player drop to the last row. */}
              {year ? <td className="club-bowl-sheet-year" colSpan={2} rowSpan={2}><YearChoice pick={year} /></td> : <>
                <th className="club-bowl-sheet-rec" rowSpan={3} scope="col">Wins</th>
                <th className="club-bowl-sheet-name" rowSpan={3} scope="col">Player</th>
              </>}
              {days.map((day) => <th className="club-bowl-sheet-day is-day-start" colSpan={day.count} key={day.start} scope="colgroup"><span>{day.label}</span></th>)}
              {/* Last, as on the classic Bowl Card: each player's guess of the total points in the title game. */}
              <th className="club-bowl-sheet-tb" rowSpan={3} scope="col">Tiebreaker</th>
            </tr>
            <tr>
              {sheet.games.map((game, index) => <th className={`club-bowl-sheet-game${dayStart.has(index) ? " is-day-start" : ""}`} key={game.id} scope="col">{game.name}</th>)}
            </tr>
            <tr>
              {year ? <><th className="club-bowl-sheet-rec" scope="col">Wins</th><th className="club-bowl-sheet-name" scope="col">Player</th></> : null}
              {sheet.games.map((game, index) => <th className={`club-bowl-sheet-lines${dayStart.has(index) ? " is-day-start" : ""}`} key={game.id}><span className="club-bowl-sheet-matchup">{game.matchup.every((side) => side.team === "TBD") ? <span className="is-tbd">Teams TBD</span> : game.matchup.map((side, index) => <span key={index}><b>{side.team}</b> <i>{side.line}</i></span>)}</span></th>)}
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((row, rowIndex) => (
              <tr className={row.you ? "is-you" : undefined} key={row.id}>
                <td className="club-bowl-sheet-rec"><BowlScoreTile landDelay={(rowIndex + 1) * 90} once="sheet" settled value={row.wins} /></td>
                <th className="club-bowl-sheet-name" scope="row"><PlayerTrophyName name={row.name} showTrophy={Boolean(row.holdsTrophy)} titles={row.trophies} /></th>
                {row.cells.map((value, index) => <td className={`club-bowl-sheet-game${dayStart.has(index) ? " is-day-start" : ""}`} key={sheet.games[index].id}>{cell(value, row.name, sheet.games[index].name)}</td>)}
                <td aria-label={`${row.name}, tiebreaker: ${row.tiebreaker ?? "none yet"}`} className="club-bowl-sheet-tb">{row.tiebreaker ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
