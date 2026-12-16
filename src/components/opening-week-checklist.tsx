"use client";

import { useEffect, useState } from "react";
import { fetchWithSession } from "@/lib/auth-session";
import { Line, State, Switch, Tool, type Tone } from "@/components/commissioner/desk-kit";
import { dateFormat } from "@/lib/date-format";

type Check = { id: string; label: string; detail: string; state: "ready" | "setup" | "attention" | "manual" };
type Result = { checkedAt: string; status: "ready" | "setup" | "attention"; checks: Check[] };

async function loadChecklist() {
  const response = await fetchWithSession("/api/admin/opening-week-checklist");
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error ?? "The opening-week checklist could not be checked.");
  return payload as Result;
}

const summary = { ready: "Ready", setup: "Setup left", attention: "Needs attention" };
const summaryTone: Record<Result["status"], Tone> = { ready: "ok", setup: "warn", attention: "bad" };
const checkTone: Record<Check["state"], Tone> = { ready: "ok", setup: "warn", attention: "bad", manual: "warn" };
const checkWord = { ready: "Ready", setup: "Setup", attention: "Review", manual: "Check by hand" };

/**
 * The Opening Week checklist on the control desk (owner, 2026-12-02): one line with its lamp; anything to do listed at once, every check
 * behind "Show all", each check's detail behind its "i". Read-only: it never activates a week, changes a pick, imports or sends.
 */
export default function OpeningWeekChecklist() {
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [showAll, setShowAll] = useState(false);
  async function run() {
    setLoading(true); setError("");
    try { setResult(await loadChecklist()); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "The opening-week checklist could not be checked."); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    const timer = window.setTimeout(() => { void run(); }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  const shown = result ? (showAll ? result.checks : result.checks.filter((check) => check.state !== "ready")) : [];
  const checked = result ? dateFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(result.checkedAt)) : "";
  return <>
    <Tool
      action={<Switch busy={loading} onClick={() => void run()}>{loading ? "Checking…" : "Refresh"}</Switch>}
      info={`A read-only launch rehearsal: schedules, sign-in, the odds feed, Brevo, the sender and Commissioner alerts. It never activates a week, changes a pick, imports games or sends email.${result ? ` Checked ${checked}.` : ""}`}
      note={error ? <span className="cd-error">{error}</span> : result ? <>
        <State tone={summaryTone[result.status]}>{summary[result.status]}</State>
        <button aria-expanded={showAll} className="cd-more" onClick={() => setShowAll((was) => !was)} type="button">{showAll ? "Show less" : `Show all ${result.checks.length}`}</button>
      </> : undefined}
      title="Opening Week checklist"
    />
    {shown.map((check) => <Line info={check.detail} key={check.id} right={<State tone={checkTone[check.state]}>{checkWord[check.state]}</State>} title={check.label} tone={check.state === "attention" ? "bad" : undefined} />)}
  </>;
}
