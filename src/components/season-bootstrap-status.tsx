"use client";

import { useEffect, useState } from "react";
import { fetchWithSession } from "@/lib/auth-session";
import { Gauge, Gauges, Line, Plate, State, Switch } from "@/components/commissioner/desk-kit";
import { dateFormat } from "@/lib/date-format";

type Status = {
  seasonYear: number; seasonState: string | null; regularPeriods: number;
  loadedGames: number; complete: boolean;
  lastRun: { status: string; completed_at: string | null; error_message: string | null; details: { outcome?: string } } | null;
  turnover: {
    status: "blocked" | "completed"; completed_at: string | null; blockers: string[];
    preserved_counts: Record<string, number>; deleted_counts: Record<string, number>;
  } | null;
};

function countValues(counts: Record<string, number>) {
  return Object.values(counts).reduce((sum, count) => sum + (Number(count) || 0), 0);
}
const when = (value: string | null) => (value ? dateFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value)) : "not run yet");

/**
 * The season's schedule on the control desk (owner, 2026-12-02): three gauges (games pinned, regular weeks, the season's state), the last
 * automatic attempt and the season turnover as lines, and the switch to run the automatic check now.
 */
export default function SeasonBootstrapStatus() {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function load() {
    const response = await fetchWithSession("/api/admin/season-bootstrap-status");
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error ?? "Season bootstrap status could not be loaded.");
    setStatus(data);
  }
  useEffect(() => {
    let cancelled = false;
    async function loadInitialStatus() {
      try {
        const response = await fetchWithSession("/api/admin/season-bootstrap-status");
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error ?? "Season bootstrap status could not be loaded.");
        if (!cancelled) setStatus(data);
      } catch (reason) {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "Season bootstrap status could not be loaded.");
      }
    }
    void loadInitialStatus();
    return () => { cancelled = true; };
  }, []);
  async function runNow() {
    setBusy(true); setError("");
    try {
      const response = await fetchWithSession("/api/admin/season-bootstrap-status", { method: "POST" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Automatic bootstrap could not run.");
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Automatic bootstrap could not run."); }
    finally { setBusy(false); }
  }
  const deleted = status?.turnover ? countValues(status.turnover.deleted_counts) : 0;
  return <Plate
    actions={<Switch busy={busy} onClick={() => void runNow()}>{busy ? "Running…" : "Check now"}</Switch>}
    info="From August 1 the automation checks daily for the full regular-season schedule. A partial or malformed feed changes nothing; once it is complete the schedule is pinned and the provider calls stop."
    title={status ? `${status.seasonYear} schedule` : "The schedule"}
  >
    {error ? <p className="cd-error" role="alert">{error}</p> : null}
    {status ? <>
      <Gauges label="The schedule">
        <Gauge label="Games pinned" sub={status.complete ? "Fully loaded" : "Waiting safely"} tone={status.complete ? "ok" : "warn"} value={String(status.loadedGames)} />
        <Gauge label="Regular weeks" tone="ok" value={String(status.regularPeriods)} />
        <Gauge label="Season" sub="Its state" tone="off" value={(status.seasonState ?? "none").replaceAll("_", " ").toUpperCase()} wide />
      </Gauges>
      <ul className="cd-list cd-tapes">
        <Line right={when(status.lastRun?.completed_at ?? null)} sub={status.lastRun?.details?.outcome ? status.lastRun.details.outcome.replaceAll("_", " ") : undefined} title="Last automatic check" />
        {status.turnover ? <Line
          info={status.turnover.status === "completed" ? `Season turnover is certified. Official games, lines, picks, championships, and message receipts were preserved; ${deleted.toLocaleString()} disposable record${deleted === 1 ? "" : "s"} were cleared. Completed ${when(status.turnover.completed_at)}.` : undefined}
          right={<State tone={status.turnover.status === "completed" ? "ok" : "bad"}>{status.turnover.status === "completed" ? "Certified" : "Review"}</State>}
          sub={status.turnover.status === "completed" ? undefined : status.turnover.blockers.join(" · ")}
          title="Season turnover"
          tone={status.turnover.status === "completed" ? undefined : "bad"}
        /> : null}
      </ul>
    </> : <p className="cd-line-right">Loading…</p>}
  </Plate>;
}
