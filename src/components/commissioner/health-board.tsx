"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Gauge, Gauges, Line, Plate, State, Switch, Tape, Tool, Verdict } from "@/components/commissioner/desk-kit";
import { fetchWithSession } from "@/lib/auth-session";
import { formatAdminNumber } from "@/lib/format-admin-number.js";
import { dateFormat } from "@/lib/date-format";

/**
 * Health on the control desk (owner, 2026-11-29): one verdict that joins the quiet watchdog and the automation's own check (all quiet, or what
 * needs you, each with its lamp), the gauges for what runs by itself, this week's warnings on ticker tape, the activity log, and the emergency
 * switches at the foot. The same reads and the same buttons as before: nothing here runs on its own.
 */

type Alert = { id: string; severity: string; title: string; detail: string; detected_at: string; notified_at: string | null; notification_error: string | null };
type Warning = { id: string; job: string; message: string; details: Record<string, unknown>; occurrences: number; last_seen_at: string };
type Watchdog = { openAlerts: Alert[]; warnings?: Warning[]; lastRun: { status: string; completed_at: string | null; error_message: string | null } | null };
type Run = { completed_at: string | null; started_at: string; status: "started" | "success" | "failed" };
type Health = {
  status: "healthy" | "attention";
  problems: string[];
  latestSuccessfulLocks: Run | null;
  latestSuccessfulScores: Run | null;
  scoreCandidates: number;
  scoreProviderFailureStreak: number;
  scoreProviderRetryAt: string | null;
  scoreCheckStatus: "retrying" | "due" | "scheduled" | "idle";
  scheduleProviderCircuit: { consecutive_failures: number; next_retry_at: string; last_error: string } | null;
  scheduleProviderCooldownActive: boolean;
  reminderHealth: { overdueScheduled: number; staleSending: number; recentEmailFailures: number };
  providerAllowance: number | null;
  scoreTier: { tier: "normal" | "lean" | "minimal" | "paused"; message: string };
  retention: { candidates: number; cutoff: string };
  criticalWorkers: { healthy: boolean; messages: string[] };
};

const JOB_NAMES: Record<string, string> = {
  line_locks: "Line locking", scores: "Score sync", bowl_scores: "Bowl Pool sync", reminders: "Reminders", reminder_schedule: "Reminder schedule",
  season_bootstrap: "Season setup", watchdog: "Watchdog", schedule_refresh: "Schedule refresh", pool_integrity: "Health checks",
  sign_in: "Sign-ins",
};
const detailText = (details: Record<string, unknown>) => Object.entries(details).map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(", ") : String(value)}`).join(" · ");
const eastern = (value: string | null | undefined, parts: Intl.DateTimeFormatOptions) => (value ? dateFormat("en-US", { timeZone: "America/New_York", ...parts }).format(new Date(value)) : null);
const when = (value: string | null | undefined) => eastern(value, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) ?? "not recorded";
const clock = (value: string | null | undefined) => eastern(value, { hour: "numeric", minute: "2-digit" })?.replace(" ", "") ?? "—";
const day = (value: string | null | undefined) => eastern(value, { weekday: "short", month: "short", day: "numeric" }) ?? "not recorded";

async function readJson(response: Response) {
  const text = await response.text();
  try { return text ? JSON.parse(text) : {}; } catch { return {}; }
}
async function readWatchdog() {
  const response = await fetchWithSession("/api/admin/watchdog");
  const data = await readJson(response);
  if (!response.ok) throw new Error(data.error ?? "Watchdog status could not be loaded.");
  return data as Watchdog;
}
async function readHealth() {
  const response = await fetchWithSession("/api/admin/automation-health");
  const data = await readJson(response);
  if (!response.ok) throw new Error(data.error ?? "Automation health could not be loaded.");
  return data as Health;
}

/** `log`: the activity log, set between the warnings and the switches; `tools`: more switches (error alerts, player sign-ins). */
export default function HealthBoard({ log, tools }: { log?: ReactNode; tools?: ReactNode }) {
  const [watchdog, setWatchdog] = useState<Watchdog | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<"read" | "watchdog" | "scores" | "schedule" | null>("read");

  const show = useCallback((dog: PromiseSettledResult<Watchdog>, auto: PromiseSettledResult<Health>) => {
    if (dog.status === "fulfilled") setWatchdog(dog.value);
    if (auto.status === "fulfilled") setHealth(auto.value);
    const failed = [dog, auto].find((result) => result.status === "rejected") as PromiseRejectedResult | undefined;
    setError(failed ? (failed.reason instanceof Error ? failed.reason.message : "Health could not be loaded.") : "");
  }, []);
  const read = useCallback(async () => {
    const [dog, auto] = await Promise.allSettled([readWatchdog(), readHealth()]);
    show(dog, auto);
  }, [show]);
  useEffect(() => {
    let cancelled = false;
    void Promise.allSettled([readWatchdog(), readHealth()]).then(([dog, auto]) => {
      if (cancelled) return;
      show(dog, auto);
      setBusy(null);
    });
    return () => { cancelled = true; };
  }, [show]);

  async function refresh() {
    setBusy("read"); setMessage("");
    try { await read(); } finally { setBusy(null); }
  }
  async function runWatchdog() {
    setBusy("watchdog"); setError(""); setMessage("");
    try {
      const response = await fetchWithSession("/api/admin/watchdog", { method: "POST" });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error ?? "Watchdog could not run.");
      await read();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Watchdog could not run."); }
    finally { setBusy(null); }
  }
  async function runEmergency(kind: "scores" | "schedule") {
    const explanation = kind === "scores"
      ? "Run a final-score check now? This intentionally bypasses the automatic score schedule, and costs 2 provider credits, but keeps the overlap safeguards."
      : "Run a schedule and line-history refresh now? This intentionally bypasses the automatic schedule cooldown and may consume one provider request.";
    if (!window.confirm(explanation)) return;
    setBusy(kind); setError(""); setMessage("");
    try {
      const response = await fetchWithSession(kind === "scores" ? "/api/admin/sync-scores" : "/api/admin/import-games", { method: "POST" });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error ?? "The emergency run could not be completed.");
      setMessage(data.message ?? "The emergency run completed safely.");
      setHealth(await readHealth());
    } catch (reason) { setError(reason instanceof Error ? reason.message : "The emergency run could not be completed."); }
    finally { setBusy(null); }
  }

  const alerts = watchdog?.openAlerts ?? [];
  const problems = health?.status === "attention" ? health.problems : [];
  const needs = alerts.length + problems.length;
  const loaded = Boolean(watchdog || health);
  const scheduleCooling = health?.scheduleProviderCooldownActive === true;
  const warnings = watchdog?.warnings;

  return <div className="cd-page">
    <Verdict
      actions={<>
        <Switch busy={busy === "read"} disabled={busy !== null} onClick={() => void refresh()}>{busy === "read" ? "Checking…" : "Refresh"}</Switch>
        <Switch busy={busy === "watchdog"} disabled={busy !== null} lit onClick={() => void runWatchdog()}>{busy === "watchdog" ? "Checking…" : "Run watchdog now"}</Switch>
      </>}
      info="The watchdog checks every five minutes. It emails and texts you only when a new problem needs you, never for harmless retries or a single bad email address."
      line={`Last check ${watchdog?.lastRun?.completed_at ? when(watchdog.lastRun.completed_at) : "not run yet"}`}
      title={!loaded ? "Checking the pool…" : needs ? `${needs} ${needs === 1 ? "thing needs" : "things need"} you` : "All quiet"}
      tone={!loaded ? "off" : needs ? "bad" : "ok"}
    >
      {needs ? <ul aria-label="What needs you" className="cd-list">
        {alerts.map((alert) => <Line key={alert.id} right={<State tone="bad">{alert.severity}</State>} info={`Opened ${when(alert.detected_at)} · ${alert.notified_at ? "you were notified" : alert.notification_error ? `email retry pending: ${alert.notification_error}` : "notification pending"}.`} sub={alert.detail} title={alert.title} tone="bad" />)}
        {problems.map((problem) => <Line key={problem} right={<State tone="warn">Automation</State>} title={problem} tone="warn" />)}
      </ul> : null}
    </Verdict>
    {error ? <p className="cd-error" role="alert">{error}</p> : null}
    {message ? <p className="cd-note" role="status">{message}</p> : null}

    {health ? <Plate title="Runs by itself">
      <Gauges label="What runs by itself">
        <Gauge label="Lines" sub={`Last lock · ${day(health.latestSuccessfulLocks?.completed_at ?? health.latestSuccessfulLocks?.started_at)}`} value={clock(health.latestSuccessfulLocks?.completed_at ?? health.latestSuccessfulLocks?.started_at)} />
        <Gauge label="Workers" sub={health.criticalWorkers.healthy ? "Line locks, scores and reminders on time" : health.criticalWorkers.messages.join(" ")} tone={health.criticalWorkers.healthy ? "ok" : "bad"} value={health.criticalWorkers.healthy ? "ON TIME" : "BEHIND"} />
        <Gauge
          label="Final scores"
          sub={health.scoreCheckStatus === "retrying" ? `Missed · next try ${when(health.scoreProviderRetryAt)}` : health.scoreCheckStatus === "due" ? `${health.scoreCandidates} game${health.scoreCandidates === 1 ? "" : "s"} waiting for a final` : `Last success ${when(health.latestSuccessfulScores?.completed_at ?? health.latestSuccessfulScores?.started_at)}`}
          tone={health.scoreProviderFailureStreak > 0 ? "warn" : "ok"}
          value={health.scoreCheckStatus === "retrying" ? String(health.scoreProviderFailureStreak) : health.scoreCheckStatus === "due" ? "DUE" : health.scoreCheckStatus === "scheduled" ? "SET" : "NONE"}
        />
        <Gauge label="NFL schedule" sub={scheduleCooling ? `${health.scheduleProviderCircuit!.consecutive_failures} failed refreshes · next try ${when(health.scheduleProviderCircuit!.next_retry_at)}` : "No provider cooldown"} tone={scheduleCooling ? "warn" : "ok"} value={scheduleCooling ? "WAIT" : "READY"} />
        <Gauge
          label="Odds credits left"
          sub={`${health.scoreTier.tier === "normal" ? "" : `${health.scoreTier.message} · `}${health.reminderHealth.overdueScheduled} held reminders · ${formatAdminNumber(health.retention.candidates)} old records`}
          tone={health.scoreTier.tier === "paused" ? "bad" : health.scoreTier.tier === "normal" ? "ok" : "warn"}
          value={health.providerAllowance === null ? "—" : formatAdminNumber(health.providerAllowance)}
        />
      </Gauges>
    </Plate> : null}

    {warnings ? <Plate info="What the automation worked around without stopping. These are not incidents and send no email." title={warnings.length ? `Warnings this week · ${warnings.length}` : "No warnings this week"}>
      {warnings.length ? <ul className="cd-list">
        {warnings.map((warning) => <Tape info={`${JOB_NAMES[warning.job] ?? warning.job}${Object.keys(warning.details).length ? ` · ${detailText(warning.details)}` : ""} · seen ${warning.occurrences} ${warning.occurrences === 1 ? "time" : "times"}, last ${when(warning.last_seen_at)}.`} key={warning.id} right={`×${warning.occurrences} · ${clock(warning.last_seen_at)}`}>{warning.message}</Tape>)}
      </ul> : null}
    </Plate> : null}

    {log}

    <Plate info="For a verified emergency only. Each keeps the sign-in checks, the overlap guard, the line locks, the week pins and the database's own checks." title="Emergency switches">
      <ul className="cd-list">
        <Tool action={<Switch busy={busy === "scores"} disabled={busy !== null || !health} onClick={() => void runEmergency("scores")}>{busy === "scores" ? "Checking…" : "Run score check"}</Switch>} info="Skips the automatic score schedule. Costs 2 odds credits." title="Check final scores" />
        <Tool action={<Switch busy={busy === "schedule"} disabled={busy !== null || !health} onClick={() => void runEmergency("schedule")}>{busy === "schedule" ? "Refreshing…" : "Override cooldown"}</Switch>} info="Refreshes the NFL schedule and line history now, past the provider's cooldown." title="Refresh the schedule" />
        {tools}
      </ul>
    </Plate>
  </div>;
}
