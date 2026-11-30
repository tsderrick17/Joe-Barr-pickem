"use client";

import { useCallback, useId, useState } from "react";
import { fetchWithSession, SessionUnavailableError } from "@/lib/auth-session";

type Week = { id: string; name: string; status: string; open: boolean; picksMade: number; limit: number; extra: number; reason: string | null; canTakeBack: boolean };

/**
 * Extra picks, on a player's card (owner, 2026-11-29): the Commissioner's way to make something right, such as the player whose game was
 * abandoned being let pick three the next week. A short row; the form opens in place (never a pop-up) with the week, how many (1 to 3) and a
 * few words of why. Extras are optional for the player, graded like any pick, and can be taken back until they are used.
 */
export default function ExtraPicks({ playerId, firstName, onDone }: { playerId: string; firstName: string; onDone: (message: { ok: boolean; text: string }) => void }) {
  const [open, setOpen] = useState(false);
  const [weeks, setWeeks] = useState<Week[] | null>(null);
  const [weekId, setWeekId] = useState("");
  const [extra, setExtra] = useState(1);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const panel = useId();

  const load = useCallback(async () => {
    setProblem("");
    try {
      const response = await fetchWithSession(`/api/admin/extra-picks?playerId=${encodeURIComponent(playerId)}`);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setProblem(data.error ?? "Extra picks could not be loaded."); return; }
      const list = (data.weeks ?? []) as Week[];
      setWeeks(list);
      setWeekId((current) => (list.some((week) => week.id === current && week.open) ? current : list.find((week) => week.open)?.id ?? ""));
    } catch (failure) {
      setProblem(failure instanceof SessionUnavailableError ? "Please sign in first." : "Extra picks could not be loaded. Check your connection and try again.");
    }
  }, [playerId]);

  async function send(method: "POST" | "DELETE", body: Record<string, unknown>, done: string) {
    setBusy(true);
    setProblem("");
    try {
      const response = await fetchWithSession("/api/admin/extra-picks", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ playerId, ...body }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setProblem(data.error ?? "That did not go through. Nothing changed."); return; }
      onDone({ ok: true, text: done });
      setReason("");
      await load();
    } catch (error) {
      setProblem(error instanceof SessionUnavailableError ? "Please sign in first." : "That did not go through. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const given = (weeks ?? []).filter((week) => week.extra > 0);
  const chosen = (weeks ?? []).find((week) => week.id === weekId);

  return (
    <div className="player-extra">
      <p className="player-extra-row">
        <span>Extra picks</span>
        <button aria-controls={panel} aria-expanded={open} aria-label={`Extra picks for ${firstName}`} className="desk-button" onClick={() => { const next = !open; setOpen(next); if (next && weeks === null) void load(); }} type="button">{open ? "Close" : "Open"}</button>
      </p>
      {open ? (
        <div className="player-extra-panel" id={panel}>
          {weeks === null && !problem ? <p className="player-extra-note">Loading…</p> : null}
          {weeks !== null ? (
            <>
              {given.length ? (
                <ul aria-label={`Extra picks ${firstName} has been given`} className="player-extra-given">
                  {given.map((week) => (
                    <li key={week.id}>
                      <span><b>{week.name}</b> · +{week.extra}{week.reason ? <> · {week.reason}</> : null}{week.picksMade > week.limit ? <> · used {week.picksMade - week.limit}</> : null}</span>
                      {week.canTakeBack ? <button className="player-forfeit-button" disabled={busy} onClick={() => void send("DELETE", { weekId: week.id }, `Took back ${firstName}’s extra pick${week.extra === 1 ? "" : "s"} for ${week.name}.`)} type="button">Take back</button> : <small>Used</small>}
                    </li>
                  ))}
                </ul>
              ) : null}
              {weeks.some((week) => week.open) ? (
                <form className="player-extra-form" onSubmit={(event) => {
                  event.preventDefault();
                  if (!chosen) return;
                  void send("POST", { weekId, extra, reason }, `${firstName} can make ${chosen.limit + extra} picks in ${chosen.name}.`);
                }}>
                  <label>
                    <span>Week</span>
                    <select className="desk-input" onChange={(event) => setWeekId(event.target.value)} value={weekId}>
                      {weeks.filter((week) => week.open).map((week) => <option key={week.id} value={week.id}>{week.name}{week.extra ? ` (+${week.extra})` : ""}</option>)}
                    </select>
                  </label>
                  <div aria-label="How many extra picks" className="player-extra-count" role="group">
                    {[1, 2, 3].map((count) => <button aria-pressed={extra === count} className="desk-button" key={count} onClick={() => setExtra(count)} type="button">+{count}</button>)}
                  </div>
                  <label>
                    <span>Why</span>
                    <input className="desk-input" maxLength={200} onChange={(event) => setReason(event.target.value)} placeholder="A few words, e.g. Bills–Bengals abandoned" value={reason} />
                  </label>
                  <button className="desk-button-solid" disabled={busy || !reason.trim() || !chosen} type="submit">{chosen?.extra ? "Change" : "Give"} {extra === 1 ? "1 extra pick" : `${extra} extra picks`}</button>
                </form>
              ) : <p className="player-extra-note">No open week to give extra picks in.</p>}
            </>
          ) : null}
          {problem ? <p className="player-extra-problem" role="alert">{problem}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
