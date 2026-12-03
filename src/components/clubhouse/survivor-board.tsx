"use client";

import { haptic } from "@/lib/haptics-client";
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { YearChoice, type YearPick } from "@/components/clubhouse/big-board";
import { HiddenPick, Logo } from "@/components/clubhouse/lamps";
import PlayerTrophyName from "@/components/player-trophy-name";
import type { StandingsResponse } from "@/lib/api-contracts";

/**
 * The Survivor table in the Big Board's housing (green and gold, black panels, a lit ring round each week's team), with the same two tabs
 * over it. It shows exactly what the Survivor Table does: a row per player, a team for each week they have picked, IN or OUT beside the
 * name, and a hidden pick as one lit spade lamp until its game kicks off. It scrolls sideways; the status and the name stay put.
 * Only the weeks played so far and the one after are columns (never the empty rest of the season), and it opens scrolled to the
 * latest week, not week 1.
 */

/** The columns to show: every week up to the latest anyone has picked, plus the next one while Survivor is still being played (once it is
 * decided, or nobody is left in, there is no next week to show), and never fewer than `minimum` while the season has that many. */
function survivorWeekCount(rows: StandingsResponse["survivorRows"], decided = false, minimum = 1) {
  const total = Math.max(0, ...rows.map((row) => row.picks.length));
  const last = Math.max(-1, ...rows.flatMap((row) => row.picks.map((pick, index) => (pick ? index : -1))));
  const over = decided || (rows.length > 0 && rows.every((row) => row.status !== "active"));
  return Math.min(total, Math.max(minimum, last + (over ? 1 : 2)));
}
// A desktop has the room for six weeks side by side (owner, 2026-11-28): it always shows at least six columns.
const DESKTOP = "(min-width: 1024px)";
const watchDesktop = (change: () => void) => { const query = window.matchMedia(DESKTOP); query.addEventListener("change", change); return () => query.removeEventListener("change", change); };
const mark = (value: string) => (value === "W" ? "W" : value === "L" ? "L" : null);

export default function SurvivorToteBoard({ home, onBoard, onPick, year }: { home: StandingsResponse; onBoard?: () => void; onPick?: () => void; year?: YearPick }) {
  const rows = home.survivorRows ?? [];
  const desktop = useSyncExternalStore(watchDesktop, () => window.matchMedia(DESKTOP).matches, () => false);
  const played = survivorWeekCount(rows, Boolean(home.survivorComplete));   // the weeks with something to show
  const WEEKS = survivorWeekCount(rows, Boolean(home.survivorComplete), desktop ? 6 : 1);
  const scroller = useRef<HTMLDivElement>(null);
  // Open on the latest week, and stay there while the sheet and its logos settle, until the player scrolls it themselves.
  useLayoutEffect(() => {
    const node = scroller.current;
    if (!node) return;
    let touched = false;
    const toEnd = () => { if (!touched) node.scrollLeft = node.scrollWidth; };
    const hold = () => { touched = true; };
    toEnd();
    const watch = new ResizeObserver(toEnd);
    watch.observe(node);
    if (node.firstElementChild) watch.observe(node.firstElementChild);
    node.addEventListener("pointerdown", hold);
    node.addEventListener("wheel", hold, { passive: true });
    node.addEventListener("keydown", hold);
    return () => { watch.disconnect(); node.removeEventListener("pointerdown", hold); node.removeEventListener("wheel", hold); node.removeEventListener("keydown", hold); };
  }, [WEEKS]);
  return (
    <div className="club-tote club-survivor-tote">
      <header>
        <h3>SURVIVOR</h3>
        {/* The table is the whole season, so it names the season, not a week (owner, 2026-11-29), in the same place as the Big Board's year:
            the place where the Big Board has its week holds Make pick, or stays empty. */}
        <span className={year ? "club-tote-when" : "club-survivor-when"}>
          {year ? <YearChoice pick={year} /> : <span>{String(home.week ?? "").toUpperCase()}</span>}
          {/* Your Survivor pick is made on your ticket: this opens it on Survivor. */}
          {(() => { const pick = onPick ? <button className="club-survivor-pick" onClick={() => { haptic("tick"); onPick(); }} type="button">Make pick <span aria-hidden="true">›</span></button> : null; return year ? <span className="club-tote-slot">{pick}</span> : pick; })()}
        </span>
      </header>
      {onBoard ? (
        <div className="club-tote-links">
          <button onClick={() => { haptic("tick"); onBoard(); }} type="button">Big Board</button>
          <span aria-current="page">Survivor</span>
        </div>
      ) : null}
      {!home.survivorAvailable ? <p className="club-survivor-note">Survivor is not running right now.</p> : (
        <div aria-label="Survivor Table, scrolls sideways" className="club-survivor-scroll" ref={scroller} role="region" tabIndex={0}>
          <table style={{ minWidth: `${8.2 + WEEKS * 2.6}rem` }}>
            <colgroup><col className="club-survivor-col-status" /><col className="club-survivor-col-name" />{Array.from({ length: WEEKS }, (_, index) => <col className="club-survivor-col-week" key={index} />)}</colgroup>
            <thead>
              <tr>
                <th className="club-survivor-status" scope="col"><span className="sr-only">Status</span></th>
                <th className="club-survivor-name" scope="col">PLAYER</th>
                {Array.from({ length: WEEKS }, (_, index) => <th key={index} scope="col">{index + 1}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const champion = Boolean(home.survivorComplete) && row.playerId === home.survivorChampionPlayerId;
                const out = !champion && row.status !== "active";
                return (
                  <tr className={`${row.playerId === home.viewerPlayerId ? "is-you" : ""}${out ? " is-out" : ""}`} key={row.id}>
                    <td className="club-survivor-status">{champion ? <span className="club-tote-won">WON</span> : out ? <span className="club-tote-out">OUT</span> : <span className="club-tote-in">IN</span>}</td>
                    <th className="club-tote-name club-survivor-name" scope="row"><PlayerTrophyName name={row.firstName.toUpperCase()} showTrophy={Boolean(row.holdsSurvivorTrophy)} titles={row.trophies} /></th>
                    {Array.from({ length: WEEKS }, (_, index) => {
                      const pick = row.picks[index];
                      const result = pick ? mark(pick.resultMark) : null;
                      return (
                        <td className={!pick && (out || index >= played) ? "is-blank" : undefined} key={index}>
                          {pick?.abbreviation
                            ? <span aria-label={`${pick.label ?? pick.abbreviation}${result === "W" ? ", win" : result === "L" ? ", loss" : ""}`} className={`club-tote-logo${result ? ` is-${result.toLowerCase()}` : ""}`} role="img"><Logo team={pick.abbreviation} /></span>
                            : pick?.isHidden ? <HiddenPick label="Selection submitted and hidden until kickoff" survivor /> : null}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
