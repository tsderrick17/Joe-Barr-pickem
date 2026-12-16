"use client";

import { useEffect, useState } from "react";
import { supabaseAuth } from "@/lib/supabase-auth";
import { fetchWithSession } from "@/lib/auth-session";
import { ChoiceChips, Stepper } from "@/components/commissioner/choice-chips";
import { Line, Plate, State, Switch, Titled } from "@/components/commissioner/desk-kit";
import { dateFormat } from "@/lib/date-format";

type GameException = {
  id: string;
  awayTeam: string;
  homeTeam: string;
  week: string;
  kickoffAt: string;
  status: "postponed" | "cancelled" | "no_contest" | "pending_grade" | "moved";
};

type RecordableGame = Omit<GameException, "status">;

export default function GameExceptions() {
  const [exceptions, setExceptions] = useState<GameException[] | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [recordableGames, setRecordableGames] = useState<RecordableGame[]>([]);
  const [selectedGameId, setSelectedGameId] = useState("");
  const [disruptionWeek, setDisruptionWeek] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const [manualFinalGames, setManualFinalGames] = useState<RecordableGame[]>([]);
  const [finalGameId, setFinalGameId] = useState("");
  const [finalAway, setFinalAway] = useState("");
  const [finalHome, setFinalHome] = useState("");
  const [finalSource, setFinalSource] = useState("");
  const [isSavingFinal, setIsSavingFinal] = useState(false);

  async function requestExceptions() {
    const {
      data: { session },
    } = await supabaseAuth.getSession();

    if (!session) {
      throw new Error("Please sign in before viewing game exceptions.");
    }

    const response = await fetch("/api/admin/game-exceptions", {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    const data = await response.json().catch(() => null);

    if (!response.ok || !data) {
      throw new Error(data?.error ?? "Game exceptions could not be loaded.");
    }

    return data as { exceptions: GameException[]; recordableGames: RecordableGame[]; manualFinalGames: RecordableGame[] };
  }

  useEffect(() => {
    let cancelled = false;

    async function loadInitialExceptions() {
      try {
        const loadedExceptions = await requestExceptions();

        if (!cancelled) {
          setExceptions(loadedExceptions.exceptions);
          setRecordableGames(loadedExceptions.recordableGames);
          setManualFinalGames(loadedExceptions.manualFinalGames);
        }
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Game exceptions could not be loaded.",
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadInitialExceptions();

    return () => {
      cancelled = true;
    };
  }, []);

  async function loadExceptions() {
    setErrorMessage("");
    setIsLoading(true);

    try {
      const loadedExceptions = await requestExceptions();
      setExceptions(loadedExceptions.exceptions);
      setRecordableGames(loadedExceptions.recordableGames);
      setManualFinalGames(loadedExceptions.manualFinalGames);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Game exceptions could not be loaded.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  // The weeks with a game still to play, in kickoff order (the games come sorted by kickoff); the week shown is the one picked, else the nearest.
  const weeks = [...new Set(recordableGames.map((game) => game.week))];
  const shownWeek = weeks.includes(disruptionWeek) ? disruptionWeek : weeks[0] ?? "";

  async function recordDisruption(status: "postponed" | "cancelled" | "no_contest") {
    if (!selectedGameId) return;
    const selectedGame = recordableGames.find((game) => game.id === selectedGameId);
    if (!selectedGame || !window.confirm(`Record ${selectedGame.awayTeam} at ${selectedGame.homeTeam} as ${status}? ${status === "postponed" ? "Every pick on it opens again (players keep their pick unless they change it); if it is not rescheduled this week, its picks are void at the handoff." : "Pending picks will be voided immediately and remain in the audit history."}`)) return;

    setErrorMessage("");
    setSuccessMessage("");
    setIsRecording(true);
    try {
      const { data: { session } } = await supabaseAuth.getSession();
      if (!session) throw new Error("Please sign in before recording a game disruption.");
      const response = await fetch("/api/admin/game-disruptions", {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ gameId: selectedGameId, status }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "The disruption could not be recorded.");
      setSuccessMessage(data.message);
      setSelectedGameId("");
      await loadExceptions();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The disruption could not be recorded.");
    } finally {
      setIsRecording(false);
    }
  }

  const finalGame = manualFinalGames.find((game) => game.id === finalGameId);
  const finalReady = Boolean(finalGame) && finalAway !== "" && finalHome !== "" && finalSource.trim() !== "";

  // Undo a postponement, cancellation or no contest (the autopilot's or one recorded here) while its week is open.
  const [undoing, setUndoing] = useState<string | null>(null);
  async function undo(game: GameException) {
    const move = game.status === "moved";
    if (!window.confirm(move
      ? `Move ${game.awayTeam} at ${game.homeTeam} back to its old week? It goes back to postponed there, and the picks the move voided are pending again.`
      : `Undo the ${game.status === "no_contest" ? "no contest" : game.status} for ${game.awayTeam} at ${game.homeTeam}? The game goes back on the schedule and every pick it voided is pending again.`)) return;
    setUndoing(game.id); setErrorMessage(""); setSuccessMessage("");
    try {
      const response = await fetchWithSession("/api/admin/game-disruptions/undo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: game.id, ...(move ? { kind: "move" } : {}) }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "The disruption could not be undone.");
      setSuccessMessage(data.message);
      await loadExceptions();
    } catch (reason) {
      setErrorMessage(reason instanceof Error ? reason.message : "The disruption could not be undone.");
    } finally { setUndoing(null); }
  }

  async function saveVerifiedFinal() {
    if (!finalGame || !finalReady) return;
    if (!window.confirm(`Save ${finalGame.awayTeam} ${finalAway}, ${finalGame.homeTeam} ${finalHome} as the final? Every pick on this game is graded right away. Only do this after checking the score yourself.`)) return;

    setErrorMessage("");
    setSuccessMessage("");
    setIsSavingFinal(true);
    try {
      const { data: { session } } = await supabaseAuth.getSession();
      if (!session) throw new Error("Please sign in before entering a final score.");
      const response = await fetch("/api/admin/verified-final", {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ gameId: finalGame.id, awayScore: Number(finalAway), homeScore: Number(finalHome), source: finalSource.trim() }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "The final score could not be saved.");
      setSuccessMessage(data.message);
      setFinalGameId("");
      setFinalAway("");
      setFinalHome("");
      setFinalSource("");
      await loadExceptions();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The final score could not be saved.");
    } finally {
      setIsSavingFinal(false);
    }
  }

  const statusWord = (game: GameException) => (game.status === "pending_grade" ? "Awaiting a line or grade" : game.status === "moved" ? "Moved here" : game.status === "no_contest" ? "No contest" : game.status === "postponed" ? "Postponed" : "Cancelled");
  // Fix a game, on the control desk (owner, 2026-11-30): the games already marked, each with its Undo; then record a disruption (pick the game,
  // throw one of three switches) and, as a last resort, a verified final. The explanations are behind the "i"; the confirmations keep their full words.
  return <Plate
    actions={<Switch busy={isLoading} onClick={() => void loadExceptions()}>{isLoading ? "Checking…" : "Refresh"}</Switch>}
    info="Record a verified postponement, cancellation or no contest. Pending picks stay in the audit trail and are settled by the pool's rules."
    label="Game exceptions"
    title="Fix a game"
  >
    <div id="game-exceptions">
      {errorMessage ? <p className="cd-error" role="alert">{errorMessage}</p> : null}
      {successMessage ? <p className="cd-note" role="status">{successMessage}</p> : null}
      <ul className="cd-list">
        {exceptions?.length === 0 ? <Line right={<State tone="ok">Clear</State>} title="No game exceptions" /> : null}
        {exceptions?.map((game) => <Line
          key={game.id}
          right={<><State tone={game.status === "pending_grade" ? "bad" : "warn"}>{statusWord(game)}</State>{game.status === "pending_grade" ? null : <Switch busy={undoing === game.id} disabled={undoing !== null} onClick={() => void undo(game)}>{undoing === game.id ? "Undoing…" : game.status === "moved" ? "Undo move" : "Undo"}</Switch>}</>}
          sub={`${game.week} · ${dateFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(game.kickoffAt))}`}
          title={`${game.awayTeam} at ${game.homeTeam}`}
          tone={game.status === "pending_grade" ? "bad" : "warn"}
        />)}
      </ul>

      {recordableGames.length ? <div className="cd-block">
        <div className="cd-sub-titled"><Titled info="Postponed opens every pick on the game again (players keep theirs unless they change it); if it is not played this week, its picks are void at the handoff. Cancelled and no contest void the pending picks at once." title="Record a disruption" /></div>
        {/* One week at a time (owner, 2026-12-03: the whole rest of the season in one list was too much), the nearest week first. */}
        {weeks.length > 1 ? <Stepper items={weeks.map((week) => ({ value: week, label: week }))} label="Week" onChange={(week) => { setDisruptionWeek(week); setSelectedGameId(""); }} value={shownWeek} /> : null}
        <ChoiceChips label="Game" onChange={setSelectedGameId} options={recordableGames.filter((game) => game.week === shownWeek).map((game) => ({ value: game.id, label: `${game.awayTeam} at ${game.homeTeam}`, note: dateFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(game.kickoffAt)) }))} value={selectedGameId} />
        <div className="cd-actions cd-row-actions">
          <Switch disabled={!selectedGameId || isRecording} onClick={() => void recordDisruption("postponed")}>Postponed</Switch>
          <Switch disabled={!selectedGameId || isRecording} onClick={() => void recordDisruption("cancelled")}>Cancelled</Switch>
          <Switch disabled={!selectedGameId || isRecording} onClick={() => void recordDisruption("no_contest")}>No contest</Switch>
        </div>
      </div> : null}

      {manualFinalGames.length ? <div className="cd-block" id="verified-final">
        <div className="cd-sub-titled"><Titled info="The score provider can no longer supply these games (more than three days old). Enter a final only after checking it yourself on NFL.com or ESPN. Every pick on the game is graded right away." title="Verified final · last resort" /></div>
        <ChoiceChips label="Which game" onChange={setFinalGameId} options={manualFinalGames.map((game) => ({ value: game.id, label: `${game.awayTeam} at ${game.homeTeam}`, note: `${game.week} · ${dateFormat("en-US", { timeZone: "America/New_York" }).format(new Date(game.kickoffAt))}` }))} value={finalGameId} />
        {finalGame ? <div className="cd-form">
          <label><span>{finalGame.awayTeam}</span><input className="cd-input is-score" inputMode="numeric" max={150} min={0} onChange={(event) => setFinalAway(event.target.value)} type="number" value={finalAway} /></label>
          <label><span>{finalGame.homeTeam}</span><input className="cd-input is-score" inputMode="numeric" max={150} min={0} onChange={(event) => setFinalHome(event.target.value)} type="number" value={finalHome} /></label>
          <label className="is-wide"><span>Where you checked it</span><input className="cd-input" maxLength={200} onChange={(event) => setFinalSource(event.target.value)} placeholder="For example: NFL.com box score" type="text" value={finalSource} /></label>
          <Switch busy={isSavingFinal} disabled={!finalReady} lit onClick={() => void saveVerifiedFinal()}>{isSavingFinal ? "Saving…" : "Save verified final"}</Switch>
        </div> : null}
      </div> : null}
    </div>
  </Plate>;
}
