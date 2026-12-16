"use client";

import { useEffect, useState } from "react";
import { fetchWithSession } from "@/lib/auth-session";
import { Line, State, Switch, Tool } from "@/components/commissioner/desk-kit";
import { dateFormat } from "@/lib/date-format";

type Group = "schedules" | "authorization" | "providers" | "alerts";
type Check = { check_id: string; label: string; passed: boolean; detail: string; group: Group };
type Result = { checkedAt: string; status: "healthy" | "attention"; checks: Check[] };
const groupLabels: Record<Group, string> = {
  schedules: "Schedules",
  authorization: "Authorization",
  providers: "External services",
  alerts: "Commissioner alerts",
};

async function fetchPreflight() {
  const response = await fetchWithSession("/api/admin/automation-preflight");
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "Launch preflight could not be completed.");
  return data as Result;
}

/**
 * Launch preflight, on the desk's checks plate: one line with its lamp and the count; anything to review is listed at once, and every check
 * that passed is behind "Show all" (owner, 2026-11-29: less copy up front).
 */
export default function AutomationPreflight() {
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [showAll, setShowAll] = useState(false);
  async function run() {
    setLoading(true);
    setError("");
    try { setResult(await fetchPreflight()); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Launch preflight could not be completed."); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const initial = await fetchPreflight();
        if (!cancelled) setResult(initial);
      } catch (reason) {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "Launch preflight could not be completed.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, []);

  const review = result?.checks.filter((check) => !check.passed) ?? [];
  const passed = result?.checks.filter((check) => check.passed) ?? [];
  const checked = result ? dateFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(result.checkedAt)) : "";
  const shown = showAll ? result?.checks ?? [] : review;

  return <>
    <Tool
      action={<Switch busy={loading} onClick={() => void run()}>{loading ? "Checking…" : "Run"}</Switch>}
      info={`Checks every schedule, the watchdog heartbeat, cron sign-in, the free NFL provider check, Brevo, the PickemJB sender and a Commissioner alert address. It sends no email and changes nothing.${result ? ` Last run ${checked}.` : ""}`}
      note={error ? <span className="cd-error">{error}</span> : result ? <>
        <State tone={review.length ? "bad" : "ok"}>{review.length ? `${review.length} to review` : `All ${passed.length} ready`}</State>
        <button aria-expanded={showAll} className="cd-more" onClick={() => setShowAll((was) => !was)} type="button">{showAll ? "Show less" : `Show all ${result.checks.length}`}</button>
      </> : undefined}
      title="Launch preflight"
    />
    {shown.map((item) => <Line info={item.detail} key={item.check_id} right={<State tone={item.passed ? "ok" : "bad"}>{item.passed ? "Ready" : "Review"}</State>} sub={groupLabels[item.group]} title={item.label} tone={item.passed ? undefined : "bad"} />)}
  </>;
}
