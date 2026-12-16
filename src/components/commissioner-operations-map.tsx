"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Lamp, Switch, Titled, Verdict, type Tone } from "@/components/commissioner/desk-kit";
import { fetchWithSession, SessionUnavailableError } from "@/lib/auth-session";
import { dateFormat } from "@/lib/date-format";

type StageState = "complete" | "active" | "waiting" | "attention";
type Stage = { id: string; label: string; state: StageState; detail: string; next: string };
type OperationsMap = {
  checkedAt: string;
  overall: "healthy" | "attention";
  headline: string;
  summary: string;
  currentStageId: string;
  openIncidentCount: number;
  providerAllowance?: number | null;
  providerCreditSnapshot?: { used: number; remaining: number; limit: number; reportedAt: string } | null;
  release?: string | null;
  stages: Stage[];
};

type OperationsWorkspace = "season";

const workspaceForStage: Record<string, { panel?: OperationsWorkspace; href?: string; label: string }> = {
  schedule: { panel: "season", label: "Open the season tab" },
  selections: { href: "/", label: "Open pool standings" },
};

const stateLabel: Record<StageState, string> = {
  complete: "Complete",
  active: "In progress",
  waiting: "Waiting",
  attention: "Needs attention",
};
/** Each stage's lamp: done is green, under way amber, not yet dark, a problem red. */
const stageTone: Record<StageState, Tone> = { complete: "ok", active: "warn", waiting: "off", attention: "bad" };

async function loadOperationsMap() {
  const response = await fetchWithSession("/api/admin/operations-map");
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? "The live operations map could not be loaded.");
  return payload as OperationsMap;
}

/**
 * Where the pool stands, on the control desk (owner, 2026-11-30: Game day joins the desk): the verdict lamp and headline, the week's stages as a
 * row of lamps (tap one for what it is doing; what happens next is behind its "i"), and the watchdog and credits behind the verdict's "i".
 */
export default function CommissionerOperationsMap({ onOpenWorkspace, onStatus }: { onOpenWorkspace?: (panel: OperationsWorkspace) => void; onStatus?: (overall: "healthy" | "attention") => void }) {
  const [map, setMap] = useState<OperationsMap | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const statusCallback = useRef(onStatus);
  useEffect(() => { statusCallback.current = onStatus; });

  async function refresh() {
    setLoading(true);
    setError("");
    try {
      const result = await loadOperationsMap();
      setMap(result);
      statusCallback.current?.(result.overall);
      setSelectedId((current) => current && result.stages.some((stage) => stage.id === current) ? current : result.currentStageId);
    } catch (reason) {
      if (reason instanceof SessionUnavailableError) window.location.replace("/login");
      else setError(reason instanceof Error ? reason.message : "The live operations map could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const selected = useMemo(
    () => map?.stages.find((stage) => stage.id === selectedId) ?? map?.stages[0] ?? null,
    [map, selectedId],
  );
  const workspace = selected ? workspaceForStage[selected.id] : undefined;
  const checked = map ? dateFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(map.checkedAt)) : "";
  const watch = map ? `${map.openIncidentCount ? `${map.openIncidentCount} open watchdog incident${map.openIncidentCount === 1 ? "" : "s"}` : "The watchdog is quiet"}${map.providerAllowance !== null && map.providerAllowance !== undefined ? ` · ${map.providerAllowance} odds credits left` : ""}.` : undefined;

  return <>
    <Verdict
      actions={<Switch busy={loading} onClick={() => void refresh()}>{loading ? "Checking…" : "Refresh"}</Switch>}
      info={map ? <>{map.summary} {watch}</> : undefined}
      line={map ? `Checked ${checked}` : undefined}
      title={map ? map.headline : error ? "The pool could not be checked" : "Checking the pool…"}
      tone={!map ? (error ? "bad" : "off") : map.overall === "attention" ? "bad" : "ok"}
    >
      {map ? <>
        <ol aria-label="Current pool operations flow" className="commissioner-flow cd-steps">
          {map.stages.map((stage) => <li key={stage.id}>
            <button aria-current={map.currentStageId === stage.id ? "step" : undefined} aria-pressed={selected?.id === stage.id} className="cd-step" onClick={() => setSelectedId(stage.id)} type="button">
              <Lamp size="sm" tone={stageTone[stage.state]} />
              <span>{stage.label}</span>
              <small>{stateLabel[stage.state]}</small>
            </button>
          </li>)}
        </ol>
        {selected ? <div aria-live="polite" className="cd-step-detail">
          <Titled info={<>Next: {selected.next}</>} title={selected.detail} />
          {workspace?.href ? <Link className="cd-link" href={workspace.href}>{workspace.label} <span aria-hidden="true">→</span></Link>
            : onOpenWorkspace && workspace?.panel ? <button className="cd-link" onClick={() => onOpenWorkspace(workspace.panel!)} type="button">{workspace.label} <span aria-hidden="true">→</span></button> : null}
        </div> : null}
      </> : null}
    </Verdict>
    {error ? <p className="cd-error" role="alert">{error}</p> : null}
  </>;
}
