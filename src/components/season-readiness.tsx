"use client";

import { useEffect, useState } from "react";
import { fetchWithSession } from "@/lib/auth-session";
import { Line, State, Switch, Tool, type Tone } from "@/components/commissioner/desk-kit";
import { dateFormat } from "@/lib/date-format";

type ReadinessCheck = { id: string; label: string; detail: string; state: "pass" | "setup" | "attention" };
type Result = { checkedAt: string; status: "ready" | "setup" | "attention"; checks: ReadinessCheck[] };

async function fetchReadiness() {
  const response = await fetchWithSession("/api/admin/season-readiness");
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error ?? "Season readiness could not be checked.");
  return payload as Result;
}

const summary = { ready: "Ready", setup: "Ready for the regular season", attention: "Needs attention" };
const summaryTone: Record<Result["status"], Tone> = { ready: "ok", setup: "ok", attention: "bad" };
const checkTone: Record<ReadinessCheck["state"], Tone> = { pass: "ok", setup: "warn", attention: "bad" };
const checkWord = { pass: "Ready", setup: "Later", attention: "Review" };

/**
 * Season readiness on the control desk (owner, 2026-12-02): one line with its lamp; anything to review listed at once, every check behind
 * "Show all", each check's detail behind its "i". Read-only, as before.
 */
export default function SeasonReadiness() {
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [showAll, setShowAll] = useState(false);

  async function run() {
    setLoading(true);
    setError("");
    try { setResult(await fetchReadiness()); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Season readiness could not be checked."); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => { void run(); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const shown = result ? (showAll ? result.checks : result.checks.filter((item) => item.state === "attention")) : [];
  const checked = result ? dateFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(result.checkedAt)) : "";
  return <>
    <Tool
      action={<Switch busy={loading} onClick={() => void run()}>{loading ? "Checking…" : "Refresh"}</Switch>}
      info={`One read-only check of the handoffs, game timing, playoff capacity and the reminder queue.${result ? ` Checked ${checked}.` : ""}`}
      note={error ? <span className="cd-error">{error}</span> : result ? <>
        <State tone={summaryTone[result.status]}>{summary[result.status]}</State>
        <button aria-expanded={showAll} className="cd-more" onClick={() => setShowAll((was) => !was)} type="button">{showAll ? "Show less" : `Show all ${result.checks.length}`}</button>
      </> : undefined}
      title="Season readiness"
    />
    {shown.map((item) => <Line info={item.detail} key={item.id} right={<State tone={checkTone[item.state]}>{checkWord[item.state]}</State>} title={item.label} tone={item.state === "attention" ? "bad" : undefined} />)}
  </>;
}
