"use client";

import { useEffect, useState } from "react";
import { fetchWithSession, SessionUnavailableError } from "@/lib/auth-session";
import { Line, State, Switch, Tape, Tool } from "@/components/commissioner/desk-kit";
import { dateFormat } from "@/lib/date-format";

type ScoreSyncResult = {
  message: string;
  eligibleGames: number;
  providerChecked: boolean;
  finalScoresImported: number;
  picksGraded: number;
  picksAwaitingLine: number;
  warnings: string[];
  weekRollover?: {
    action: "activated" | "waiting" | "completed" | "blocked" | "none";
    currentWeek: string | null;
    nextWeek: string | null;
    rolloverAt: string | null;
    reason: string | null;
  };
};

type ScoreSyncDetails = Omit<ScoreSyncResult, "message">;

type LatestRun = {
  status: "success" | "failed" | "started";
  started_at: string;
  completed_at: string | null;
  details: ScoreSyncDetails | null;
  error_message: string | null;
};

async function readResponse(response: Response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return {};
  }
}

const when = (value: string) => dateFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value));
const counts = (details: ScoreSyncDetails) => `${details.eligibleGames} eligible · ${details.finalScoresImported} final${details.finalScoresImported === 1 ? "" : "s"} saved · ${details.picksGraded} picks graded${details.picksAwaitingLine > 0 ? ` · ${details.picksAwaitingLine} awaiting a line` : ""}`;

/** Final scores, on the desk's checks plate: the switch, the last check as one line (its times behind the "i"), and a run's result under it. */
export default function ScoreSyncChecker() {
  const [result, setResult] = useState<ScoreSyncResult | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [isChecking, setIsChecking] = useState(false);
  const [latestRun, setLatestRun] = useState<LatestRun | null>(null);
  const [isLoadingLatest, setIsLoadingLatest] = useState(true);

  async function checkFinalScores() {
    setErrorMessage("");
    setResult(null);
    setIsChecking(true);
    try {
      const response = await fetchWithSession("/api/admin/sync-scores", { method: "POST" });
      const data = await readResponse(response);
      if (!response.ok) {
        setErrorMessage(data.error ?? "The final score check failed.");
        return;
      }
      setResult(data);
    } catch (error) {
      setErrorMessage(error instanceof SessionUnavailableError ? error.message : "The final score check failed. Please try again.");
    } finally {
      setIsChecking(false);
    }
  }

  async function requestLatestCheck() {
    const response = await fetchWithSession("/api/admin/sync-scores");
    const data = await readResponse(response);
    if (!response.ok) throw new Error(data.error ?? "The latest score check could not be loaded.");
    return data.latestRun as LatestRun | null;
  }

  useEffect(() => {
    let cancelled = false;
    async function loadInitialCheck() {
      try {
        const latestCheck = await requestLatestCheck();
        if (!cancelled) setLatestRun(latestCheck);
      } catch (error) {
        if (!cancelled) setErrorMessage(error instanceof Error ? error.message : "The latest score check could not be loaded.");
      } finally {
        if (!cancelled) setIsLoadingLatest(false);
      }
    }
    void loadInitialCheck();
    return () => { cancelled = true; };
  }, []);

  async function loadLatestCheck() {
    setErrorMessage("");
    setIsLoadingLatest(true);
    try {
      setLatestRun(await requestLatestCheck());
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The latest score check could not be loaded.");
    } finally {
      setIsLoadingLatest(false);
    }
  }

  const handoff = result?.weekRollover && result.weekRollover.action !== "none" ? result.weekRollover : null;
  return <>
    <Tool
      action={<Switch busy={isChecking} onClick={() => void checkFinalScores()}>{isChecking ? "Checking…" : "Check scores"}</Switch>}
      info="Follows the automatic rule: only games at least two hours and fifty minutes past kickoff are checked, and only final scores are saved."
      note={errorMessage ? <span className="cd-error">{errorMessage}</span> : result ? result.message : undefined}
      title="Final scores"
    />
    {result ? <Line sub={`${result.providerChecked ? "Score provider checked" : "Provider not needed"} · ${counts(result)}`} title="This check" tone="ok" /> : null}
    {result?.warnings.map((warning) => <Tape key={warning}>{warning}</Tape>)}
    {handoff ? <Line
      info={handoff.rolloverAt ? `Scheduled handoff: ${when(handoff.rolloverAt)}.` : undefined}
      sub={handoff.action === "completed" ? `${handoff.currentWeek} was rubber-stamped${handoff.nextWeek ? ` and ${handoff.nextWeek} is now active.` : "."}` : handoff.action === "activated" ? `${handoff.currentWeek} is now active.` : handoff.reason}
      title="Weekly handoff"
    /> : null}
    {latestRun ? <Line
      info={`Started ${when(latestRun.started_at)}${latestRun.completed_at ? `, finished ${when(latestRun.completed_at)}` : ""}.${latestRun.details ? ` ${counts(latestRun.details)}.` : ""}${latestRun.details?.weekRollover && latestRun.details.weekRollover.action !== "none" ? ` Weekly handoff: ${latestRun.details.weekRollover.reason ?? "completed"}.` : ""}`}
      right={<><State tone={latestRun.status === "failed" ? "bad" : latestRun.status === "started" ? "warn" : "ok"}>{latestRun.status === "success" ? "Done" : latestRun.status === "failed" ? "Failed" : "Running"}</State><button className="cd-more" disabled={isLoadingLatest} onClick={() => void loadLatestCheck()} type="button">{isLoadingLatest ? "Loading…" : "Refresh"}</button></>}
      sub={latestRun.error_message ?? when(latestRun.completed_at ?? latestRun.started_at)}
      title="Last check"
      tone={latestRun.status === "failed" ? "bad" : undefined}
    /> : !isLoadingLatest && !errorMessage ? <Line title="No score checks recorded yet" /> : null}
    {latestRun?.details?.warnings?.map((warning) => <Tape key={`last-${warning}`}>{warning}</Tape>)}
  </>;
}
