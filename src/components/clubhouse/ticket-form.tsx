"use client";

import { haptic } from "@/lib/haptics-client";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import type { BoardView } from "@/lib/board-view.js";
import { useStableCallback } from "@/lib/use-stable-callback";
import { gameOf, inOrder, lineOf, owedCount, WeekChoice, weekWords, YearChoice, type Ticket, type YearPick } from "@/components/clubhouse/big-board";
import { Lamp, LAMP_SAYS, lampFor, Logo, type LampState } from "@/components/clubhouse/lamps";
import { SaveBar } from "@/components/clubhouse/save-bar";
import SurvivorPokerChip from "@/components/survivor-poker-chip";

/**
 * Your ticket, opened from your row: the week's games as plain rows, twice. First pick against the spread; then, while you are
 * still in Survivor, pick one team straight up from the same rows, the teams you have used marked. One Submit. `onSubmit` may answer
 * with a message when the pick could not be saved, which is shown under the button.
 */
/** What a decided side says about itself: its final score, whether it covered its line (a push counts as a miss, and the gold says it), and who took it. */
function coverNote(result: BoardView["games"][number]["results"][string]) {
  const covered = result.ats === "W";
  const size = result.margin === null ? "" : ` ${Math.abs(result.margin)}`;
  return { score: result.score, covered, says: covered ? `COVERED BY${size}`.trim() : result.margin === 0 ? "PUSH · A MISS" : `MISSED BY${size}`.trim(), pickers: result.pickers };
}

/**
 * `onDirty` hears, every time it changes, whether the ticket holds picks not sent yet: a way to send them (it answers whether they were
 * saved), or null once nothing is waiting. The clubhouse uses it to ask before the ticket is put away with picks still on it.
 * `survivorOnly` shows the Survivor half alone (the Commissioner's Survivor practice in the Workshop Lab): no Pick'em lines, lamps or switches, and every game shown.
 */
export function TicketForm({ view, onSubmit, poolAction, onPoolAction, onWeek, year, startOn = "pickem", footer = null, onDirty, survivorOnly: onlySurvivor = false }: { view: BoardView; onSubmit: (ticket: Ticket) => void | string | Promise<void | string>; poolAction?: boolean; onPoolAction?: (on: boolean) => void; onWeek?: (weekId: string) => void; year?: YearPick; startOn?: "pickem" | "survivor"; footer?: ReactNode; onDirty?: (send: (() => Promise<boolean>) | null) => void; survivorOnly?: boolean }) {
  // The Slate's All games / Pool action: Pool action leaves out a game that has kicked off with nobody's pick in it. Saved the Slate's way when `onPoolAction` is given.
  const [localAction, setLocalAction] = useState(view.poolAction);
  // Out of the Pick'em race before the playoffs: the ticket is Survivor's alone.
  const survivorOnly = onlySurvivor || Boolean(view.pickemOut);
  const actionOnly = !survivorOnly && (poolAction ?? localAction);
  const chooseAction = (on: boolean) => { setLocalAction(on); onPoolAction?.(on); };
  const shownGames = actionOnly ? view.games.filter((game) => game.action) : view.games;
  const [picks, setPicks] = useState(view.mine.picks);
  const [chip, setChip] = useState(view.mine.survivor);
  // Each tap on a chip tosses it, as on the Slate: the count remounts the chip so its flip plays again.
  const [tossed, setTossed] = useState<Record<string, number>>({});
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState("");
  // A full ticket asked to take one more team: which team, until the player says which pick it replaces (or cancels).
  const [swap, setSwap] = useState<string | null>(null);
  // Just sent: the picks fill with gold once, then the ticket stays where it is.
  const [justSent, setJustSent] = useState(false);
  const survivor = view.survivor;
  const pickingSurvivor = survivor.playing;
  // The ticket opens on Pick'em, or on Survivor when the Survivor table's Pick button brought the player here.
  const [mode, setMode] = useState<"pickem" | "survivor">(survivorOnly || (startOn === "survivor" && pickingSurvivor) ? "survivor" : "pickem");
  const name = (team: string) => view.names[team] ?? team;
  const weekText = weekWords(view);   // as the Big Board words it
  // Most picks you may make: the week's, plus any extra the Commissioner gave you (optional, so only the week's own count moves you on).
  const cap = view.pickLimit;
  const upTo = cap > view.maxPicks ? "up to " : "";

  const choose = (team: string, gameId: string) => {
    const game = view.games.find((item) => item.id === gameId)!;
    const other = team === game.home ? game.away : game.home;
    // The same feels as the Slate: a pick ticks, taking one back is lighter, a full ticket warns.
    if (picks.includes(team)) { haptic("lightTick"); setSwap(null); setPicks(picks.filter((pick) => pick !== team)); return; }
    // A full ticket, as on the Slate: it asks which pick the new team replaces (only a pick whose game has not kicked off can go).
    if (picks.length >= cap && !picks.includes(other)) {
      if (picks.some((pick) => !gameOf(view, pick).kickedOff)) { haptic("tick"); setSwap(team); } else haptic("warning");
      return;
    }
    setSwap(null);
    const next = [...picks.filter((pick) => pick !== other), team];
    haptic("tick");
    setPicks(next);
    // The last pick moves you on to Survivor, if it is still to do.
    if (next.length === view.maxPicks && pickingSurvivor && !chip && !picks.includes(other)) setMode("survivor");
  };

  const ordered = inOrder(view, picks);
  const replace = (out: string) => { if (!swap) return; haptic("tick"); setPicks([...picks.filter((pick) => pick !== out), swap]); setSwap(null); };
  // A playoff round names each line by its game (a pick for every game); a regular week by Pick 1 and Pick 2.
  const lines = view.playoff
    ? view.games.map((game) => { const team = picks.find((pick) => pick === game.away || pick === game.home); return { label: `${game.away} @ ${game.home}`, value: team ? `${team} ${lineOf(view, team)}` : null }; })
    : [...(survivorOnly ? [] : Array.from({ length: cap }, (_, index) => ({ label: `Pick ${index + 1}`, value: ordered[index] ? `${ordered[index]} ${lineOf(view, ordered[index])}` : null }))), ...(pickingSurvivor ? [{ label: "Survivor", value: chip ? name(chip) : null }] : [])];
  // A lamp for every pick, in the ticket's own order: dark until picked, a ring while it is only on the ticket, lit once sent, then
  // green or red when its game is decided.
  const lampOf = (team: string | undefined, sentTeams: Array<string | null>, graded: (team: string) => string | null): LampState =>
    !team ? "off" : !sentTeams.includes(team) ? "picked" : lampFor(graded(team));
  const atsNow = (team: string) => gameOf(view, team).results[team].ats;
  const winNow = (team: string) => gameOf(view, team).results[team].su;
  const lamps: Array<{ label: string; state: LampState; survivor?: boolean }> = [
    ...(survivorOnly ? [] : Array.from({ length: cap }, (_, index) => ({ label: `Pick ${index + 1}`, state: lampOf(ordered[index], view.mine.picks, atsNow) }))),
    ...(pickingSurvivor ? [{ label: "Survivor", state: lampOf(chip ?? undefined, [view.mine.survivor], winNow), survivor: true }] : []),
  ];
  const hasSent = (!survivorOnly && view.mine.picks.length > 0) || Boolean(view.mine.survivor);
  const changed = (!survivorOnly && ordered.join() !== inOrder(view, view.mine.picks).join()) || (pickingSurvivor && chip !== view.mine.survivor);
  // How many picks differ from the ticket as sent: a swap is one change, as is a Survivor team.
  const sentPicks = inOrder(view, view.mine.picks);
  // What has been sent, and what is still owed (as the ticket bar counts it).
  const owed = survivorOnly ? 0 : owedCount(view);
  const sentCount = (survivorOnly ? 0 : view.mine.picks.length) + (pickingSurvivor && view.mine.survivor ? 1 : 0);
  const changes = (survivorOnly ? 0 : Math.max(ordered.filter((team) => !sentPicks.includes(team)).length, sentPicks.filter((team) => !ordered.includes(team)).length)) + (pickingSurvivor && chip !== view.mine.survivor ? 1 : 0);

  async function send(): Promise<boolean> {
    setSending(true);
    setProblem("");
    try {
      const answer = await onSubmit({ picks: ordered, survivor: pickingSurvivor ? chip : null });
      if (typeof answer === "string") { setProblem(answer); return false; }
      setJustSent(true);
      return true;
    } finally { setSending(false); }
  }
  // The latest send, for the page that asks before the ticket is put away with picks still on it.
  const sendNow = useStableCallback(send);
  useEffect(() => { onDirty?.(changed ? sendNow : null); }, [changed, onDirty, sendNow]);
  useEffect(() => () => onDirty?.(null), [onDirty]);
  // Whether any line on the ticket can still move: the key under the games says what the gold means only when it matters.
  const anyMoving = shownGames.some((game) => !game.kickedOff && !game.lineFinal);
  const anyLocked = shownGames.some((game) => game.lineFinal);

  return (
    <div className={`club-bigboard is-tote trace-gilt club-window${justSent ? " is-just-sent" : ""}`}>
      <header>
        {/* Your lamps on the left; the week on the right, the same bubble in the same place as the Big Board’s (owner, 2026-11-27). */}
        <ul aria-label="Your picks" className="club-lamps">
          {lamps.map((lamp) => <li key={lamp.label}><Lamp label={`${lamp.label}: ${LAMP_SAYS[lamp.state]}`} state={lamp.state} survivor={lamp.survivor} /><small aria-hidden="true">{lamp.survivor ? "SURV" : lamp.label.replace("Pick ", "P")}</small></li>)}
        </ul>
        <span className="club-tote-when">
          {year ? <YearChoice pick={year} /> : null}
          <span className="club-tote-slot">{onWeek && view.weeks.length > 1 ? <WeekChoice onWeek={onWeek} text={weekText} view={view} /> : <span className="club-ticket-week">{weekText}</span>}</span>
        </span>
      </header>
      {view.playoff?.you.forfeited || view.playoff?.you.out ? <p className="club-ticket-raceover">{view.playoff.you.forfeited ? "You forfeited · your score stands" : "Out of the race · your score stands"}</p> : null}

      {/* One row (owner, 2026-12-03: "take up less room and be more intuitive... super satisfying"): Pick'em | Survivor as one switch whose
          gold knob slides across, each half saying how far along it is (2/2, ✓), while Survivor is still yours to pick; and Pool action as a
          small on/off toggle at the end of the row. */}
      {survivorOnly ? null : <div className="club-ticket-switches">
        {pickingSurvivor ? (
          <div aria-label="What to pick" className={`club-seg${mode === "survivor" ? " is-right" : ""}`} role="group">
            <i aria-hidden="true" className="club-seg-knob" />
            <button aria-label={`Pick’em: pick ${upTo}${cap} vs. the spread`} aria-pressed={mode === "pickem"} onClick={() => { haptic("tick"); setMode("pickem"); }} title={`Pick ${upTo}${cap} vs. the spread`} type="button">Pick’em<em aria-hidden="true">{picks.length}/{picks.length > view.maxPicks ? cap : view.maxPicks}</em></button>
            <button aria-label={`Survivor: pick 1, ${survivor.left} teams left`} aria-pressed={mode === "survivor"} onClick={() => { haptic("tick"); setMode("survivor"); }} title={`Pick 1 · ${survivor.left} teams left`} type="button"><span aria-hidden="true">♠</span>Survivor<em aria-hidden="true">{chip ? "✓" : "0/1"}</em></button>
          </div>
        ) : null}
        <div aria-label="Games shown" className="club-pool-filter" role="group">
          <button aria-pressed={actionOnly} onClick={() => { haptic("tick"); chooseAction(!actionOnly); }} title="Only the games with a pool pick in them, once they kick off" type="button"><i aria-hidden="true" />Pool action</button>
        </div>
      </div>}
      {survivor.out && !view.champion ? <p className="club-window-out">You’re out of Survivor{survivor.outWeek ? ` (lost in week ${survivor.outWeek})` : ""}. The pool goes on: follow it at the Survivor table.</p> : null}

      {/* The games, the ticket and its send button scroll as one, under the heading that stands still. */}
      <div className="club-window-scroll">
      <section aria-label={mode === "survivor" ? "Survivor" : "Pick’em"} className={`club-window-part${mode === "survivor" ? " is-felt" : ""}`}>
        {shownGames.length === 0 ? <p className="club-board-note">No pool action in this week’s games yet. Switch to All games to see them.</p> : null}
        {mode === "pickem" && anyMoving ? <p className={`club-line-key${anyLocked ? " is-keyed" : ""}`}>{anyLocked ? <><span><b className="is-gold">Gold line:</b>{" "}locked.</span><span><b>White line:</b>{" "}moves until 8 AM on game day.</span></> : <>Lines can move until 8 AM on game day, then lock in gold.</>}</p> : null}
        <ol>
          {shownGames.map((game) => {
            // A postponed game: your pick on it stays open (keep it, or tap it off to swap); its other team cannot be newly picked.
            const locked = game.kickedOff || (game.postponed && !view.mine.picks.some((pick) => pick === game.away || pick === game.home));
            const cell = (team: string) => {
              if (mode === "survivor") {
                const entry = survivor.teams[team];
                const picked = chip === team;
                return (
                  <button aria-label={name(team)} aria-pressed={picked} className={`club-board-cell is-survivor ${picked ? "is-picked" : ""}${picked && view.mine.survivor === team ? " is-sent" : ""} ${entry.free ? "" : "is-locked"}`} disabled={!entry.free} onClick={() => { haptic(picked ? "lightTick" : "lockIn"); setChip(picked ? null : team); if (!picked) setTossed((at) => ({ ...at, [team]: (at[team] ?? 0) + 1 })); }} type="button">
                    {/* Survivor on the felt (owner, 2026-11-28): each team is the pool's own poker chip, tossed when you pick it. */}
                    <span className="club-board-chip"><SurvivorPokerChip abbreviation={team} animate={Boolean(tossed[team])} key={`${team}-${tossed[team] ?? 0}`} official={picked && view.mine.survivor === team} pickMark="YOUR PICK" selected={picked} size="slate" teamName={name(team)} unavailable={!entry.free} /></span>
                    <span className="club-board-team">{team}</span>
                    <span className="club-board-used">{entry.usedWeek ? `USED WK ${entry.usedWeek}` : entry.used ? "USED" : entry.locked ? "KICKED OFF" : ""}</span>
                    <span aria-hidden="true" className="club-board-trace" />
                  </button>
                );
              }
              const picked = picks.includes(team);
              const line = team === game.away ? game.awayLine : game.homeLine;
              const result = game.results[team];
              // Once a game is decided each side shows its final score and how it did against the spread, so who covered is plain.
              const final = result.ats !== null && result.score !== null ? coverNote(result) : null;
              // From kickoff, while the game is being played, each side names who took it (picks are public once a game kicks off).
              const live = !final && locked && result.pickers.length > 0 ? result.pickers : null;
              return (
                <button aria-label={`${name(team)} ${line}${final ? `, final ${final.score}, ${final.says.toLowerCase()}, picked by ${final.pickers.length ? final.pickers.join(", ") : "no one"}` : live ? `, picked by ${live.join(", ")}` : ""}`} aria-pressed={picked} className={`club-board-cell ${picked ? "is-picked" : ""}${picked && view.mine.picks.includes(team) ? " is-sent" : ""} ${locked ? "is-locked" : ""}`} disabled={locked} onClick={() => choose(team, game.id)} type="button">
                  <span className="club-board-team"><Logo team={team} />{team}</span>
                  <span className={`club-board-line ${game.lineFinal ? "is-final" : ""}`}>{line}</span>
                  {final ? <span className={`club-board-final ${final.covered ? "is-covered" : ""}`}><b>{final.score}</b>{/* A side nobody picked shows its score alone: no "No picks" label (owner, 2026-12-13). */}{final.pickers.length ? <em className={final.pickers.length > 2 ? "is-stacked" : undefined}>{final.pickers.map((picker, index) => <Fragment key={picker}>{index ? <i aria-hidden="true"> · </i> : ""}<u>{picker.toUpperCase()}</u></Fragment>)}</em> : null}</span> : null}
                  {live ? <span className="club-board-final is-live"><em className={live.length > 2 ? "is-stacked" : undefined}>{live.map((picker, index) => <Fragment key={picker}>{index ? <i aria-hidden="true"> · </i> : ""}<u>{picker.toUpperCase()}</u></Fragment>)}</em></span> : null}
                  <span aria-hidden="true" className="club-board-trace" />
                </button>
              );
            };
            return (
              <li key={game.id}>
                <span className="club-board-time">{game.kickoff.toUpperCase()}{game.postponed ? <span className="club-board-status is-postponed">Postponed · your pick is open</span> : game.kickedOff ? (game.results[game.away].ats !== null ? <span className="club-board-status is-final">Final</span> : <span className="club-board-status is-live">Live</span>) : null}{game.venue ? <span className="club-board-venue"><span aria-hidden="true">📍</span> {game.venue}</span> : null}</span>
                {cell(game.away)}
                <span aria-hidden="true" className="club-board-at">@</span>
                {cell(game.home)}
              </li>
            );
          })}
        </ol>
      </section>

      <section aria-label="Your ticket" className="club-window-ticket">
        <dl>
          {lines.map((line) => <div key={line.label}><dt>{line.label}</dt><dd>{line.value ?? "—"}</dd></div>)}
        </dl>
        {problem ? <p className="club-window-problem" role="alert">{problem}</p> : null}
        <p className="club-board-note">{view.playoff ? "Pick every game against the spread. Send the whole round at once, and change any pick until its game kicks off." : view.champion ? `Survivor is decided: ${view.champion} won it.` : "Change any pick until its game kicks off."}</p>
      </section>
      {/* The send button rides a bar pinned to the foot of the ticket while there is something to send, so it is never a scroll away. */}
      <SaveBar changes={changes} pinned={changed || Boolean(swap)} prompt={swap ? (
        <div className="club-ticket-swap" role="alert">
          <span>Picks are full</span>
          <button className="club-ticket-swap-cancel" onClick={() => { haptic("lightTick"); setSwap(null); }} type="button">Cancel</button>
          <p>Replace which one with {swap} {lineOf(view, swap)}?</p>
          <div className="club-ticket-swap-choices">
            {ordered.filter((pick) => !gameOf(view, pick).kickedOff).map((pick) => <button key={pick} onClick={() => replace(pick)} type="button">{pick} {lineOf(view, pick)}</button>)}
          </div>
        </div>
      ) : null}>
        <button className="club-window-submit" disabled={!changed || sending} onClick={() => void send()} type="button">
          {/* Sent but not all in (owner, 2026-12-03): the button counts what is still owed rather than saying "Saved ✓". "Save" everywhere picks are sent (owner, 2026-12-14). */}
          {sending ? "Saving…" : changed ? (hasSent ? "Save changes" : "Save picks") : hasSent ? (owed > 0 ? `${sentCount} of ${sentCount + owed} in · ${owed} to pick` : "Saved ✓") : "Save picks"}
        </button>
      </SaveBar>
      {/* Below the games and the send button, inside the ticket: Forfeit in the playoffs. */}
      {footer}
      </div>
    </div>
  );
}
