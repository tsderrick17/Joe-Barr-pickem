"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchWithSession } from "@/lib/auth-session";
import { Gauge, Gauges, Line, State, Switch, Verdict } from "@/components/commissioner/desk-kit";
import { dateFormat } from "@/lib/date-format";

type Readiness = { championshipMarked?: boolean; scoreBackup?: { state: "off" | "ok" | "rejected" | "unreachable"; finals?: number }; checkedAt: string; seasonYear: number; playerVisibleAt: string; firstKickoffAt: string | null; games: number; missingTeams: number; missingLines: number; nextKickoffAt: string | null; openScheduleChanges: number; cronHealth: string; lockedGames: number; integrity: { healthy: boolean; problems: string[]; warnings?: string[] }; settlement: { healthy: boolean; problems: string[] } };

const eastern = (iso: string | null) => (iso ? dateFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(iso)) : "not set");

/**
 * Bowl Pool readiness on the control desk (owner, 2026-12-02): one verdict (ready, or what needs you, each its own line), when players can see
 * it and the first kickoff, and four gauges: games, lines, schedule changes to review and the workers.
 */
export default function BowlPoolReadiness() {
  const [data, setData] = useState<Readiness | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const read = useCallback(async () => {
    setBusy(true);
    try {
      const response = await fetchWithSession("/api/admin/bowl-pool-readiness");
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error ?? "Readiness unavailable.");
      setData(payload); setError("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Readiness unavailable."); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => void read(), 0); return () => window.clearTimeout(timer); }, [read]);

  const problems = data ? [
    ...(data.missingTeams ? [`${data.missingTeams} team slot${data.missingTeams === 1 ? "" : "s"} still to fill`] : []),
    ...(data.integrity.healthy ? [] : data.integrity.problems),
    ...(data.settlement.healthy ? [] : data.settlement.problems),
    ...(data.cronHealth === "healthy" ? [] : [data.cronHealth === "unavailable" ? "The workers' status could not be read" : "A worker's last run did not succeed"]),
    // The champion is crowned from the national championship's total (the tiebreaker); the schedule pull marks which game it is.
    ...(data.championshipMarked === false ? ["The national championship game is not marked, so no champion could be crowned"] : []),
    ...(data.scoreBackup?.state === "rejected" ? ["The score backup refused its key (CollegeFootballData)"] : []),
  ] : [];
  // The second score source (owner, 2026-12-03): without it ESPN's finals stand alone, as before, so it is a warning rather than a problem.
  const backupWarning = data?.scoreBackup?.state === "off" ? "Score backup not set up: add the CollegeFootballData key" : data?.scoreBackup?.state === "unreachable" ? "The score backup did not answer (CollegeFootballData)" : null;
  const warnings = [...(data?.integrity.healthy ? data.integrity.warnings ?? [] : []), ...(backupWarning ? [backupWarning] : [])];
  return <>
    <Verdict
      actions={<Switch busy={busy} onClick={() => void read()}>{busy ? "Checking…" : "Refresh"}</Switch>}
      info={data ? `Checked ${eastern(data.checkedAt)}. Grades and receipts ${data.settlement.healthy ? "reconcile" : "do not reconcile"}; the schedule ${data.integrity.healthy ? "matches ESPN" : "has discrepancies"}.${data.scoreBackup?.state === "ok" ? ` The score backup answers (${data.scoreBackup.finals} of last season’s postseason games final).` : ""}` : undefined}
      line={data ? `Players see it ${eastern(data.playerVisibleAt)} · first kickoff ${eastern(data.firstKickoffAt)}` : undefined}
      title={!data ? (error ? "Readiness unavailable" : "Checking the Bowl Pool…") : problems.length ? `${problems.length} ${problems.length === 1 ? "thing needs" : "things need"} you` : "Bowl Pool ready"}
      tone={!data ? (error ? "bad" : "off") : problems.length ? "bad" : warnings.length ? "warn" : "ok"}
    >
      {problems.length || warnings.length ? <ul aria-label="What needs you" className="cd-list">
        {problems.map((problem) => <Line key={problem} right={<State tone="bad">Fix</State>} title={problem} tone="bad" />)}
        {warnings.map((warning) => <Line key={warning} right={<State tone="warn">Check</State>} title={warning} tone="warn" />)}
      </ul> : null}
    </Verdict>
    {error && data ? <p className="cd-error" role="alert">{error}</p> : null}
    {data ? <div className="cd-plate" aria-label="Bowl Pool at a glance" role="group">
      <Gauges label="Bowl Pool at a glance">
        <Gauge label="Games" sub={data.missingTeams ? `${data.missingTeams} team slots open` : "Every team in"} tone={data.missingTeams ? "warn" : "ok"} value={String(data.games)} />
        <Gauge label="Lines in" sub={`${data.lockedGames} locked · a line due within a day shows below`} tone={data.missingLines ? "off" : "ok"} value={`${data.games - data.missingLines}/${data.games}`} />
        <Gauge label="Changes" sub="Awaiting review" tone={data.openScheduleChanges ? "warn" : "ok"} value={String(data.openScheduleChanges)} />
        <Gauge label="Next kickoff" sub={data.nextKickoffAt ? eastern(data.nextKickoffAt) : "None scheduled"} tone="off" value={data.nextKickoffAt ? dateFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" }).format(new Date(data.nextKickoffAt)).toUpperCase() : "—"} />
      </Gauges>
    </div> : null}
  </>;
}
