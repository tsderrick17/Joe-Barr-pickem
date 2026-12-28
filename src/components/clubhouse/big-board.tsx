"use client";

import { haptic } from "@/lib/haptics-client";
import type { ReactNode } from "react";
import type { BoardView } from "@/lib/board-view.js";
import { favouriteLine } from "@/lib/game-lines.js";
import { HiddenPick, Logo, NoPick } from "@/components/clubhouse/lamps";
import PlayerTrophyName from "@/components/player-trophy-name";

/**
 * The tote board family, the owner's pick of the Pad skins, as the clubhouse's main piece. Drawn from a `BoardView` (the real clubhouse) or the Lab's sample one.
 *  - The Big Board: everyone's picks in one place, as the Pick'em Pad is today (wins, player, Pick 1, Pick 2, no place), with
 *    Survivor's chips in their own column. The standings fold into the same board: one tap turns it to the season table.
 *  - The board is where you pick. Tap the ticket bar under it (or your own row, marked by a warm tint with a gold edge) and the
 *    ticket opens over the board: this week's games as plain rows, pick two against the
 *    spread, then (while you are still in Survivor) the same games again as plain rows to pick one team straight up, the teams you
 *    have used marked with their week. One Save sends all of it, and your row on the board shows it. There is no separate screen
 *    for picking. Survivor stays on the ticket for as long as the Survivor pool is going, read only for a player who is out.
 * A pick that is made but not shown yet is dark lamps and a green IN; another player's pick stays covered until its game kicks off.
 */

/** What the viewer has sent in: up to two picks against the spread and, while still in Survivor, one team. */
export type Ticket = { picks: string[]; survivor: string | null };

/** The viewer's picks in kickoff order. */
export const inOrder = (view: BoardView, picks: string[]) => view.games.flatMap((game) => picks.filter((team) => team === game.away || team === game.home));
export const gameOf = (view: BoardView, team: string) => view.games.find((game) => game.away === team || game.home === team)!;
export const lineOf = (view: BoardView, team: string) => { const game = gameOf(view, team); return team === game.away ? game.awayLine : game.homeLine; };

/** A game's column heading: away, @ home, and the spread under the favourite (owner, 2026-12-06). */
function GameHead({ game }: { game: BoardView["games"][number] }) {
  const line = favouriteLine(game);
  return (
    <>
      <span>{game.away}</span>
      {line?.side === "away" ? <small>{line.text}</small> : null}
      <span className="is-home">{game.home}</span>
      {line && line.side !== "away" ? <small>{line.text}</small> : null}
    </>
  );
}

/**
 * A playoff round's face: a pick for every game, so each game is a column headed by its two teams, and a pick is the team's logo under
 * its game (lit green or red once decided, one lit lamp while another player's pick is hidden, a dashed ring with a plus where yours is owed). Under each
 * name, the race: how far back of the leader, or OUT / FORFEITED (the row greyed and struck through).
 */
function PlayoffFace({ view, open }: { view: BoardView; open: (() => void) | null }) {
  const name = (team: string) => view.names[team] ?? team;
  return (
    <table className="is-playoff">
      <colgroup><col className="club-tote-col-wins" /><col />{view.games.map((game) => <col className="club-tote-col-game" key={game.id} />)}</colgroup>
      <thead><tr><th scope="col">W</th><th scope="col">PLAYER</th>{view.games.map((game) => <th className="club-tote-game" key={game.id} scope="col"><GameHead game={game} /></th>)}</tr></thead>
      <tbody>
        {view.rows.map((row) => {
          const tap = row.you ? open : null;
          const cell = (label: string, body: ReactNode) => tap ? <button aria-label={label} className="club-tote-mine" onClick={tap} type="button">{body}</button> : body;
          const standing = row.forfeited ? "FORFEITED" : row.out ? "OUT" : row.back === 0 ? "LEADS" : row.back ? `${row.back} BACK` : "";
          return (
            <tr className={`${row.you ? "is-you" : ""}${row.out || row.forfeited ? " is-out" : ""}`} key={row.id}>
              <td className="club-tote-wins">{row.wins}</td>
              <th className="club-tote-name" scope="row"><span className="club-tote-player"><PlayerTrophyName name={row.name.toUpperCase()} showTrophy={Boolean(row.holdsTrophy)} titles={row.trophies} /></span>{standing ? <small>{standing}</small> : null}</th>
              {view.games.map((game, index) => {
                const slat = row.slats[index];
                const matchup = `${name(game.away)} at ${name(game.home)}`;
                return (
                  <td className="club-tote-surv" key={game.id}>
                    {slat === null ? (row.you && !game.kickedOff && !row.out && !row.forfeited ? cell(`${matchup}: not picked. Open your ticket`, <span className="club-tote-owed-ring" />) : <NoPick label={`${matchup}: no pick`} />)
                      : slat.hidden || !slat.team ? <HiddenPick />
                      : cell(`${matchup}: ${name(slat.team)} ${slat.line ?? ""}${slat.result === "W" ? ", won" : slat.result === "L" ? ", lost" : ""}${row.you ? ". Open your ticket" : ""}`, (
                        <span className={`club-tote-logo ${slat.result ? `is-${slat.result.toLowerCase()}` : ""}`} role="img" aria-label={name(slat.team)}><Logo team={slat.team} /></span>
                      ))}
                  </td>
                );
              })}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** The race in a line: who leads, and where you stand (or that your score stands). */
function raceLine(view: BoardView) {
  const race = view.playoff;
  if (!race) return null;
  const leaders = race.leaders.length === 1 ? `${race.leaders[0]} leads with ${race.leaderWins}` : race.leaders.length > 1 ? `${race.leaders.length} tied for the lead at ${race.leaderWins}` : "";
  const you = race.you.forfeited ? "You forfeited; your score stands" : race.you.out ? "You can no longer catch the leader; your score stands" : race.you.back === 0 ? "You lead" : race.you.back ? `You: ${race.you.back} back` : "";
  return [leaders, you].filter(Boolean).join(" · ");
}

function WeekFace({ view, open }: { view: BoardView; open: (() => void) | null }) {
  const name = (team: string) => view.names[team] ?? team;
  if (view.playoff) return <PlayoffFace open={open} view={view} />;
  return (
    <table className={view.columns > view.maxPicks ? "has-extra" : undefined}>
      <colgroup><col className="club-tote-col-wins" /><col />{Array.from({ length: view.columns }, (_, index) => <col className="club-tote-col-pick" key={index} />)}{view.showSurvivor ? <col className="club-tote-col-surv" /> : null}</colgroup>
      <thead><tr><th scope="col">W</th><th scope="col">PLAYER</th>{Array.from({ length: view.columns }, (_, index) => <th key={index} scope="col">PICK {index + 1}</th>)}{view.showSurvivor ? <th scope="col"><span aria-hidden="true">SURV</span><span className="sr-only">Survivor</span></th> : null}</tr></thead>
      <tbody>
        {view.rows.map((row) => {
          // Your own row is your ticket as it stands, and is the way in to change it.
          const tap = row.you ? open : null;
          const cell = (label: string, body: ReactNode) => tap ? <button aria-label={label} className="club-tote-mine" onClick={tap} type="button">{body}</button> : body;
          const survivor = row.survivor;
          return (
            <tr className={`${row.you ? "is-you" : ""}${row.out ? " is-out" : ""}`} key={row.id}>
              <td className="club-tote-wins">{row.wins}</td>
              <th className="club-tote-name" scope="row"><PlayerTrophyName name={row.name.toUpperCase()} showTrophy={Boolean(row.holdsTrophy)} titles={row.trophies} />{row.out ? <small>OUT</small> : null}</th>
              {row.slats.map((slat, index) => (
                <td className="lab-tote-pick" key={index}>
                  {slat === null ? (index >= row.slots ? null   // a Pick column only some players have (an extra pick): nothing for those who do not
                    : row.you ? cell(`Pick ${index + 1}: ${index >= view.maxPicks ? "extra pick, if you want it. " : "not picked. "}Open your ticket`, <span className="club-tote-owed">PICK</span>) : <NoPick label={`Pick ${index + 1}: none yet`} />)
                    : slat.hidden ? <HiddenPick /> : cell(`Pick ${index + 1}: ${slat.team} ${slat.line}. Open your ticket`, (
                      <span className={`club-tote-slip ${slat.result ? `is-${slat.result.toLowerCase()}` : ""}`}>
                        {/* A W or L tag in the box's corner as well as the colour (UX audit 2026-12-13: about 1 man in 12 can't tell the red from
                            the green; owner, 2026-12-14, picked the tag over a ✓ / ✗). */}
                        {slat.result ? <i aria-hidden="true" className="club-tote-tag">{slat.result}</i> : null}
                        <b>{slat.team}</b>
                        <small>{slat.line}</small>
                        <span className="sr-only">{slat.result === "W" ? "win" : slat.result === "L" ? "loss" : "not final"}</span>
                      </span>
                    ))}
                </td>
              ))}
              {view.showSurvivor ? (
                <td className="club-tote-surv">
                  {view.champion ? (row.id === view.championId ? <span className="club-tote-won">WON</span> : <span className="club-tote-out">OUT</span>)
                    : survivor.kind === "out" ? <span className="club-tote-out">OUT</span>
                    : survivor.kind === "hidden" ? <HiddenPick label="Survivor pick in, hidden until kickoff" survivor />
                    : survivor.kind === "owed" ? cell("Survivor: not picked. Open your ticket", <span className="club-tote-owed">PICK</span>)
                    : survivor.kind === "none" ? <NoPick label="Survivor: none yet" survivor />
                    : cell(`Survivor: ${name(survivor.team)}${row.you ? ". Open your ticket" : ""}`, (
                      <span aria-label={`${name(survivor.team)}${survivor.result === "W" ? ", Survivor win" : survivor.result === "L" ? ", Survivor loss" : ""}`} className={`club-tote-logo ${survivor.result ? `is-${survivor.result.toLowerCase()}` : ""}`} role="img"><Logo team={survivor.team} /></span>
                    ))}
                </td>
              ) : null}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** The picks still owed (Pick'em, then Survivor while still in it): the ticket bar and the ticket's send button both say it. */
export function owedCount(view: BoardView) {
  if (view.playoff?.you.out || view.playoff?.you.forfeited) return 0;
  // A playoff round owes a pick for every game still to kick off that has none.
  if (view.playoff) return view.games.filter((game) => !game.kickedOff && !view.mine.picks.some((team) => team === game.away || team === game.home)).length;
  return Math.max(0, view.maxPicks - view.mine.picks.length) + (view.survivor.playing && !view.mine.survivor ? 1 : 0);
}

/**
 * The tote board: this week's picks for everyone, and (when there is a way to) the bar that opens your ticket. The Lab and the real
 * clubhouse both draw it from a `BoardView`.
 */
/**
 * The week as a button: tapping it opens the phone's own week list (a select laid over the words), and choosing one changes the board.
 */
export function WeekChoice({ view, onWeek, text }: { view: BoardView; onWeek: (weekId: string) => void; text: ReactNode }) {
  return (
    <label className="club-tote-week">
      <span>{text}<i aria-hidden="true" /></span>
      <select aria-label="Change week" onChange={(event) => { haptic("tick"); onWeek(event.target.value); }} value={view.weekId ?? ""}>
        {view.weeks.map((week) => <option key={week.id} value={week.id}>{week.name}{week.status === "complete" ? " — Final" : ""}</option>)}
      </select>
    </label>
  );
}

/**
 * The week in its bubble: the week alone ("WEEK 3", a long playoff round shortened to "DIVISIONAL" or "CONFERENCE"), so the bubble is never
 * wider than its fixed place beside the year (owner, 2026-11-29: the year in exactly the same spot on the Big Board, the ticket and Survivor).
 * The full name and the status ("FINAL") are still read aloud, and both are in the week list ("Week 3 — Final").
 */
const SHORT_WEEK: Record<string, string> = { "DIVISIONAL ROUND": "DIVISIONAL", "CONFERENCE CHAMPIONSHIPS": "CONFERENCE" };
export function weekWords(view: BoardView): ReactNode {
  const short = SHORT_WEEK[view.week];
  return <>{short ? <><span aria-hidden="true">{short}</span><span className="sr-only">{view.week}</span></> : view.week}{view.status ? <span className="sr-only"> · {view.status}</span> : null}</>;
}

/** The season the sheet shows and the seasons it can show: every one the pool has run, newest first. */
export type YearPick = { year: number; years: number[]; onYear: (year: number) => void };

/**
 * The year as a button, the week's twin: tapping it opens the phone's own list of seasons, and choosing one turns the whole sheet (the Big
 * Board, the ticket, Survivor and the Bowl Pool) to that season. It shows even while there is only one season, so it is where players expect it.
 */
export function YearChoice({ pick, className = "" }: { pick: YearPick; className?: string }) {
  return (
    <label className={`club-tote-week lab-tote-year${className ? ` ${className}` : ""}`}>
      <span>{pick.year}<i aria-hidden="true" /></span>
      <select aria-label="Change season" onChange={(event) => { haptic("tick"); pick.onYear(Number(event.target.value)); }} value={pick.year}>
        {pick.years.map((year) => <option key={year} value={year}>{year}</option>)}
      </select>
    </label>
  );
}

/**
 * `savedAt`: when this player's picks for the week on the board were last saved here ("7:42 PM"), so the bar can say they are safe.
 */
export function ToteBoard({ view, onOpen, onSurvivor, onWeek, year, sent = false, savedAt = null }: { view: BoardView; onOpen: () => void; onSurvivor?: () => void; onWeek?: (weekId: string) => void; year?: YearPick; sent?: boolean; savedAt?: string | null }) {
  const owed = owedCount(view);
  // An extra pick the Commissioner gave you and you have not used: optional, so it is never owed, but the bar says it is there.
  const extraLeft = owed ? 0 : Math.max(0, view.pickLimit - Math.max(view.maxPicks, view.mine.picks.length));
  const weekText = weekWords(view);
  return (
    <div className="club-tote">
      <header>
        {/* No "PICK’EM" over the board (owner, 2026-12-03): the sheet is the Big Board, and its year and week say which board it is. */}
        {/* The year just left of the week (owner, 2026-11-29): any season, then any week of it. */}
        <span className="club-tote-when">
          {year ? <YearChoice pick={year} /> : null}
          <span className="club-tote-slot">{onWeek && view.weeks.length > 1 ? <WeekChoice onWeek={onWeek} text={weekText} view={view} /> : <span>{weekText}</span>}</span>
        </span>
      </header>
      {onSurvivor ? (
        <div className="club-tote-links">
          <span aria-current="page">Big Board</span>
          <button onClick={() => { haptic("tick"); onSurvivor(); }} type="button">Survivor</button>
        </div>
      ) : null}
      {view.playoff ? <p className="club-tote-race">{raceLine(view)}</p> : null}
      <div className="club-tote-data"><WeekFace open={view.canPick ? onOpen : null} view={view} /></div>
      {view.canPick ? (
        <button className={`club-tote-ticket${owed || extraLeft ? " is-owed" : ""}`} onClick={() => { haptic("tick"); onOpen?.(); }} type="button">
          {/* Set like the heading of your ticket in the room: a small word over what is left to do, and (once saved) when, on the right. */}
          <span className="club-tote-ticket-body">
            <span className="club-tote-ticket-title">
              <i>Your ticket</i>
              <b>{owed ? <><em>{owed}</em> {owed === 1 ? "PICK TO MAKE" : "PICKS TO MAKE"}</> : extraLeft ? <><em>{extraLeft}</em> {extraLeft === 1 ? "EXTRA PICK" : "EXTRA PICKS"}</> : savedAt ? "PICKS SAVED" : sent ? "SUBMITTED" : "ALL PICKS IN"}</b>
            </span>
            {!owed && savedAt ? <span className="club-tote-ticket-note"><i>Saved</i>{savedAt}</span> : null}
            {!owed && !savedAt ? <span className="club-tote-ticket-note"><i>Change</i>until kickoff</span> : null}
          </span>
          <span aria-hidden="true" className="club-tote-ticket-stub">{owed || extraLeft ? "PICK" : "VIEW"}<i /></span>
        </button>
      ) : null}
    </div>
  );
}
