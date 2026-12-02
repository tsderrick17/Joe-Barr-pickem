"use client";

import { useEffect, useState } from "react";
import { fetchWithSession } from "@/lib/auth-session";
import { easternKickoffIso } from "@/lib/bowl-commissioner-input.js";
import { dateFormat } from "@/lib/date-format.js";
import { ChoiceChips } from "@/components/commissioner/choice-chips";
import { Line, Plate, State, Switch, Titled } from "@/components/commissioner/desk-kit";

type BowlExceptionGame = { id: string; bowlName: string; kickoffAt: string; status: string; awayTeam: string; homeTeam: string };
type BowlScheduleChange = { id: string; game_id: string; old_kickoff_at: string | null; new_kickoff_at: string | null; reason: string | null; detected_at: string };

export default function BowlPoolExceptions() {
  const [recordableGames, setRecordableGames] = useState<BowlExceptionGame[]>([]);
  const [exceptions, setExceptions] = useState<BowlExceptionGame[]>([]);
  const [scheduleChanges, setScheduleChanges] = useState<BowlScheduleChange[]>([]);
  const [selectedGameId, setSelectedGameId] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [moves, setMoves] = useState<Record<string, { date: string; time: string }>>({});

  async function load() {
    const response = await fetchWithSession("/api/admin/bowl-pool/exceptions");
    const data = await response.json() as { recordableGames?: BowlExceptionGame[]; exceptions?: BowlExceptionGame[]; scheduleChanges?: BowlScheduleChange[]; error?: string };
    if (!response.ok) throw new Error(data.error ?? "Bowl Pool exceptions could not be loaded.");
    setRecordableGames(data.recordableGames ?? []); setExceptions(data.exceptions ?? []); setScheduleChanges(data.scheduleChanges ?? []);
  }

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try { await load(); }
      catch (reason) { if (active) setError(reason instanceof Error ? reason.message : "Bowl Pool exceptions could not be loaded."); }
    }
    void loadInitial();
    return () => { active = false; };
  }, []);

  async function record(status: "postponed" | "cancelled" | "no_contest") {
    const game = recordableGames.find((candidate) => candidate.id === selectedGameId);
    if (!game || !window.confirm(`Record ${game.bowlName} as ${status.replace("_", " ")}?`)) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetchWithSession("/api/admin/bowl-pool/exceptions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: game.id, status }) });
      const data = await response.json() as { message?: string; error?: string };
      if (!response.ok) throw new Error(data.error ?? "The Bowl Pool disruption could not be recorded.");
      setMessage(data.message ?? "Bowl Pool exception recorded."); setSelectedGameId(""); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "The Bowl Pool disruption could not be recorded."); }
    finally { setBusy(false); }
  }

  /** A postponed game gets its new date and time (Eastern, like every Bowl kickoff): its picks are kept and its reminders are rebuilt for the new time. */
  async function reschedule(game: BowlExceptionGame) {
    const move = moves[game.id] ?? { date: "", time: "" };
    const kickoffAt = easternKickoffIso(move.date, move.time);
    if (!kickoffAt) { setError("Choose the new date and the new time (Eastern) first."); setMessage(""); return; }
    const label = dateFormat("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York", timeZoneName: "short" }).format(new Date(kickoffAt));
    if (!window.confirm(`Move ${game.bowlName} to ${label}? Its picks are kept.`)) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetchWithSession("/api/admin/bowl-pool/exceptions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: game.id, status: "rescheduled", kickoffAt }) });
      const data = await response.json() as { message?: string; error?: string };
      if (!response.ok) throw new Error(data.error ?? "The game could not be rescheduled.");
      setMessage(data.message ?? "Bowl Pool game rescheduled."); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "The game could not be rescheduled."); }
    finally { setBusy(false); }
  }

  async function reviewChange(change: BowlScheduleChange) {
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetchWithSession("/api/admin/bowl-pool/exceptions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: change.game_id, status: "rescheduled", changeId: change.id }) });
      const data = await response.json() as { message?: string; error?: string };
      if (!response.ok) throw new Error(data.error ?? "The schedule change could not be reviewed.");
      setMessage(data.message ?? "Schedule change reviewed."); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "The schedule change could not be reviewed."); }
    finally { setBusy(false); }
  }

  // On the control desk (owner, 2026-12-02): ESPN's schedule changes to review, the bowls already marked (a postponed one takes its new date
  // and time here), then record a disruption: choose the game, throw one of three switches. Every confirmation keeps its full words.
  const statusWord = (status: string) => (status === "no_contest" ? "No contest" : status.charAt(0).toUpperCase() + status.slice(1));
  const changed = (change: BowlScheduleChange) => change.reason ?? `${dateFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }).format(new Date(change.old_kickoff_at ?? change.detected_at))} → ${dateFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }).format(new Date(change.new_kickoff_at ?? change.detected_at))}`;
  return <Plate info="Record a verified Bowl postponement, cancellation or no contest. Postponed games keep their picks; cancelled and no-contest picks are voided and audited. When a postponed game gets its new date, set it here." label="Bowl Pool exceptions" title="Fix a bowl">
    <div id="bowl-pool-exceptions">
      {error ? <p className="cd-error" role="alert">{error}</p> : null}
      {message ? <p className="cd-note" role="status">{message}</p> : null}
      <ul className="cd-list">
        {scheduleChanges.map((change) => <Line key={change.id} right={<Switch disabled={busy} onClick={() => void reviewChange(change)}>Mark reviewed</Switch>} sub="Schedule change from ESPN" title={changed(change)} tone="warn" />)}
        {exceptions.map((game) => <Line key={game.id} right={<State tone="warn">{statusWord(game.status)}</State>} sub={`${game.awayTeam} at ${game.homeTeam}`} title={game.bowlName} tone="warn" />)}
        {!scheduleChanges.length && !exceptions.length ? <Line right={<State tone="ok">Clear</State>} title="No bowl exceptions" /> : null}
      </ul>
      {exceptions.filter((game) => game.status === "postponed").map((game) => <div className="cd-block" key={`move-${game.id}`}>
        <div className="cd-sub-titled"><b>{`New kickoff · ${game.bowlName}`}</b></div>
        <div className="cd-form">
          <label><span>Date</span><input aria-label={`New date for ${game.bowlName}`} className="cd-input" onChange={(event) => setMoves((current) => ({ ...current, [game.id]: { date: event.target.value, time: current[game.id]?.time ?? "" } }))} type="date" value={moves[game.id]?.date ?? ""} /></label>
          <label><span>Time (Eastern)</span><input aria-label={`New time for ${game.bowlName}, Eastern`} className="cd-input" onChange={(event) => setMoves((current) => ({ ...current, [game.id]: { date: current[game.id]?.date ?? "", time: event.target.value } }))} type="time" value={moves[game.id]?.time ?? ""} /></label>
          <Switch disabled={busy} lit onClick={() => void reschedule(game)}>Reschedule</Switch>
        </div>
      </div>)}
      {recordableGames.length ? <div className="cd-block">
        <div className="cd-sub-titled"><Titled info="Postponed keeps the picks; cancelled and no contest void them, and the audit keeps them." title="Record a disruption" /></div>
        <ChoiceChips label="Bowl game" onChange={setSelectedGameId} options={recordableGames.map((game) => ({ value: game.id, label: `${game.awayTeam} at ${game.homeTeam}`, note: game.bowlName }))} value={selectedGameId} />
        <div className="cd-actions cd-row-actions">
          <Switch disabled={!selectedGameId || busy} onClick={() => void record("postponed")}>Postponed</Switch>
          <Switch disabled={!selectedGameId || busy} onClick={() => void record("cancelled")}>Cancelled</Switch>
          <Switch disabled={!selectedGameId || busy} onClick={() => void record("no_contest")}>No contest</Switch>
        </div>
      </div> : null}
    </div>
  </Plate>;
}
