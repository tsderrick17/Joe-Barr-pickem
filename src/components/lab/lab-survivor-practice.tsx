"use client";

import { useEffect, useState } from "react";
import { ToteBoard } from "@/components/clubhouse/big-board";
import { Lamp, LAMP_SAYS, lampFor, Logo } from "@/components/clubhouse/lamps";
import { TicketForm } from "@/components/clubhouse/ticket-form";
import { fetchWithSession, SessionUnavailableError } from "@/lib/auth-session";
import { boardViewSupported, realBoardView, type BoardView } from "@/lib/board-view.js";
import { practiceBoard, practiceView, type PracticePick } from "@/lib/survivor-practice.js";
import { useStableCallback } from "@/lib/use-stable-callback";
import type { SlateResponse, StandingsResponse } from "@/lib/api-contracts";

/**
 * Lab try-out (owner, 2026-12-03): the Commissioner's Survivor practice ticket. This week's real games on the Survivor half of the real
 * ticket, as though the Commissioner were still alive: one team straight up, each team once a season, locked at kickoff. The picks are
 * kept apart from the pool and never count; nobody else sees them. Under the ticket, this week's real Big Board with the practice team in
 * your own Survivor cell (so the column can be watched through the week: PICK, the logo, then lit won or lost), then the practice season.
 */
export function LabSurvivorPractice() {
  const [view, setView] = useState<BoardView | null>(null);
  const [board, setBoard] = useState<BoardView | null>(null);
  const [picks, setPicks] = useState<PracticePick[]>([]);
  const [note, setNote] = useState("Loading this week…");
  const [round, setRound] = useState(0);

  const read = useStableCallback(async () => {
    try {
      const [homeResponse, boardResponse, practiceResponse] = await Promise.all([
        fetchWithSession("/api/home"), fetchWithSession("/api/board?bootstrap=1"), fetchWithSession("/api/admin/survivor-practice", { cache: "no-store" }),
      ]);
      const home = await homeResponse.json() as StandingsResponse;
      const board = boardResponse.ok ? await boardResponse.json() as SlateResponse : null;
      const practice = await practiceResponse.json().catch(() => ({})) as { picks?: PracticePick[]; error?: string };
      if (!homeResponse.ok || !practiceResponse.ok) { setNote(practice.error ?? "This week could not be loaded."); return; }
      setPicks(practice.picks ?? []);
      if (home.isPlayoff) { setNote("Survivor has no playoff weeks. Practice picks start again with next season’s Week 1."); setView(null); setBoard(null); return; }
      if (!board || !boardViewSupported(home, board)) { setNote("This week’s games are not out yet."); setView(null); setBoard(null); return; }
      const real = realBoardView({ home, board });
      const practiced = practiceView(real, practice.picks ?? []);
      setView(practiced);
      setBoard(practiceBoard(real, practiced));
      setNote("");
      setRound((value) => value + 1);
    } catch (reason) {
      if (reason instanceof SessionUnavailableError) window.location.replace("/login");
      else setNote("This week could not be loaded.");
    }
  });
  useEffect(() => { void read(); }, [read]);

  async function save(ticket: { survivor: string | null }) {
    if (!view?.weekId || !ticket.survivor) return "Choose a team for this week.";
    const pick = view.ids[ticket.survivor];
    const response = await fetchWithSession("/api/admin/survivor-practice", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ weekId: view.weekId, gameId: pick.gameId, teamId: pick.teamId }),
    });
    const data = await response.json().catch(() => ({})) as { error?: string };
    if (!response.ok) return data.error ?? "Your practice team could not be saved. Please try again.";
    await read();
  }

  return (
    <section aria-label="Survivor practice" className="lab-practice">
      <p className="workshop-lab-intro">Practice only: your team here never counts and nobody else sees it. You stay alive whatever happens.</p>
      {view ? <TicketForm key={`${view.weekId}-${round}`} onSubmit={save} survivorOnly view={view} /> : <p className="workshop-lab-intro">{note}</p>}
      {board ? <div aria-label="Big Board with your practice pick" className="lab-practice-board" role="region"><ToteBoard onOpen={() => window.scrollTo({ top: 0, behavior: "smooth" })} view={board} /></div> : null}
      {picks.length ? (
        <ol aria-label="Your practice season" className="lab-practice-season">
          {picks.map((pick) => <li key={pick.weekId}><span>{pick.week}</span><b><Logo team={pick.team} />{pick.team}</b><Lamp label={`${pick.week}, ${pick.team}: ${LAMP_SAYS[lampFor(pick.result)]}`} state={lampFor(pick.result)} survivor /></li>)}
        </ol>
      ) : null}
    </section>
  );
}
