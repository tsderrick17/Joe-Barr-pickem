"use client";

import { useState } from "react";
import { LAB_ELIMINATION_MOMENTS, LAB_ELIMINATION_SCALE } from "@/lib/lab-elimination.js";

/** How long a run of wins is along a track, and where a win count falls on it: the track keeps 3px clear at each end. */
const span = (wins: number) => `calc((100% - 6px) * ${wins / LAB_ELIMINATION_SCALE})`;
const at = (wins: number) => `calc(3px + (100% - 6px) * ${wins / LAB_ELIMINATION_SCALE})`;

/**
 * Lab try-out: who can still catch the leader in the playoffs, as reach bars on the Big Board's green felt (design B, owner 2026-12-04).
 * Each player's bar fills gold to their wins; a dashed reach runs on for the picks still to play. A white line stands at the leader's
 * wins: a player whose reach gets to the line can still tie, so is still alive; one whose reach falls short is out, shown grey with no
 * reach. The playoffs' own rule, measured from the start of each game day. Static: the stepper moves through the game days.
 * Sample players only; nothing here reads or writes the pool.
 */
export function LabElimination() {
  const [index, setIndex] = useState(0);
  const moment = LAB_ELIMINATION_MOMENTS[index];
  const last = LAB_ELIMINATION_MOMENTS.length - 1;

  return (
    <section aria-label="Elimination try-out" className="lab-elim-room">
      <div aria-label="Game day" className="lab-stepper" role="group">
        <button aria-label="Earlier game day" disabled={index <= 0} onClick={() => setIndex(index - 1)} type="button">‹</button>
        <strong aria-live="polite">{moment.label}</strong>
        <button aria-label="Later game day" disabled={index >= last} onClick={() => setIndex(index + 1)} type="button">›</button>
      </div>
      <div className="club-tote lab-elim" style={{ ["--line" as string]: at(moment.leader) }}>
        <header className="lab-elim-head">
          <span>{moment.round}</span>
          <span>{moment.winner ? `${moment.winner} wins` : `${moment.left} ${moment.left === 1 ? "game" : "games"} left`}</span>
        </header>
        <div aria-hidden="true" className="lab-elim-row lab-elim-mark"><span className="lab-elim-track"><b>{moment.winner ? moment.leader : `${moment.leader} to tie`}</b></span></div>
        <ol aria-label="Who can still catch the leader" className="lab-elim-bars">
          {moment.players.map((player) => (
            <li aria-label={`${player.name}, ${player.wins} wins, ${player.out ? "out" : `can reach ${player.wins + moment.left}`}`} className={`lab-elim-row${player.out ? " is-out" : ""}`} key={player.name}>
              <b>{player.name}</b>
              <span className="lab-elim-track">
                <i className="lab-elim-fill" style={{ width: span(player.wins) }} />
                {player.out ? null : <i className="lab-elim-reach" style={{ left: at(player.wins), width: span(moment.left) }} />}
              </span>
              <em>{player.wins}</em>
            </li>
          ))}
        </ol>
        <p aria-hidden="true" className="lab-elim-key">
          <span><i className="lab-elim-fill" />Wins</span>
          <span><i className="lab-elim-reach" />Games left</span>
          <span>Reach the line to stay alive</span>
        </p>
      </div>
    </section>
  );
}
