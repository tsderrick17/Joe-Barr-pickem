"use client";

import { useCallback, useId, useState } from "react";
import { fetchWithSession, SessionUnavailableError } from "@/lib/auth-session";
import { ChoiceChips, Stepper } from "@/components/commissioner/choice-chips";
import { Switch } from "@/components/commissioner/desk-kit";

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

  // On the control desk (owner, 2026-11-30): the week on a stepper (no drop-down), the count as chips, the reason in a desk field.
  const openWeeks = (weeks ?? []).filter((week) => week.open);
  return <div className="player-extra cd-player-extra">
    <div className="cd-player-row">
      <span>Extra picks</span>
      <button aria-controls={panel} aria-expanded={open} aria-label={`Extra picks for ${firstName}`} className="cd-switch" onClick={() => { const next = !open; setOpen(next); if (next && weeks === null) void load(); }} type="button">{open ? "Close" : "Open"}</button>
    </div>
    {open ? <div className="cd-extra-panel" id={panel}>
      {weeks === null && !problem ? <p className="cd-line-right">Loading…</p> : null}
      {weeks !== null ? <>
        {given.length ? <ul aria-label={`Extra picks ${firstName} has been given`} className="cd-list">
          {given.map((week) => <li className="cd-line" key={week.id}>
            <span aria-hidden="true" className="cd-line-mark" />
            <div><b>{week.name} · +{week.extra}{week.reason ? <> · {week.reason}</> : null}</b>{week.picksMade > week.limit ? <small>Used {week.picksMade - week.limit}</small> : null}</div>
            <div className="cd-line-right">{week.canTakeBack ? <Switch disabled={busy} onClick={() => void send("DELETE", { weekId: week.id }, `Took back ${firstName}’s extra pick${week.extra === 1 ? "" : "s"} for ${week.name}.`)}>Take back</Switch> : <span className="cd-state">Used</span>}</div>
          </li>)}
        </ul> : null}
        {openWeeks.length ? <form className="cd-extra-form" onSubmit={(event) => {
          event.preventDefault();
          if (!chosen) return;
          void send("POST", { weekId, extra, reason }, `${firstName} can make ${chosen.limit + extra} picks in ${chosen.name}.`);
        }}>
          <div className="cd-field"><span>Week</span><Stepper items={openWeeks.map((week) => ({ value: week.id, label: `${week.name}${week.extra ? ` (+${week.extra})` : ""}` }))} label="Week" onChange={setWeekId} value={weekId} /></div>
          <div className="cd-field"><span>How many</span><ChoiceChips label="How many extra picks" onChange={(value) => setExtra(Number(value))} options={["1", "2", "3"].map((count) => ({ value: count, label: `+${count}` }))} value={String(extra)} /></div>
          <label className="cd-field"><span>Why</span><input className="cd-input" maxLength={200} onChange={(event) => setReason(event.target.value)} placeholder="A few words, e.g. Bills–Bengals abandoned" value={reason} /></label>
          <button className="cd-switch is-lit" disabled={busy || !reason.trim() || !chosen} type="submit">{chosen?.extra ? "Change" : "Give"} {extra === 1 ? "1 extra pick" : `${extra} extra picks`}</button>
        </form> : <p className="cd-line-right">No open week to give extra picks in.</p>}
      </> : null}
      {problem ? <p className="cd-error" role="alert">{problem}</p> : null}
    </div> : null}
  </div>;
}
