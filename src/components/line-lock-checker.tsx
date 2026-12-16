"use client";

import { useEffect, useState } from "react";
import { fetchWithSession, SessionUnavailableError } from "@/lib/auth-session";
import { Line, State, Switch, Tape, Tool } from "@/components/commissioner/desk-kit";
import { dateFormat } from "@/lib/date-format";

type LockResult = {
  message: string;
  checkedAt: string;
  dueGames: number;
  lockedGames: number;
  fallbackLocks: number;
  pickEmLocks: number;
  missingGames: string[];
  providerAvailable: boolean;
  requestsRemaining: string | null;
  warnings: string[];
};

type LatestLockRun = {
  status: "success" | "failed" | "started";
  started_at: string;
  completed_at: string | null;
  details: Omit<LockResult, "message"> | null;
  error_message: string | null;
  needsAttention?: boolean;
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

/** Official line locks, on the desk's checks plate: the switch, the last lock as one line (its times behind the "i"), and a run's result under it. */
export default function LineLockChecker() {
  const [result, setResult] = useState<LockResult | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [isChecking, setIsChecking] = useState(false);
  const [latestRun, setLatestRun] = useState<LatestLockRun | null>(null);
  const [isLoadingLatest, setIsLoadingLatest] = useState(true);

  async function checkOfficialLines() {
    setResult(null);
    setErrorMessage("");
    setIsChecking(true);
    try {
      const response = await fetchWithSession("/api/admin/lock-lines", { method: "POST" });
      const data = await readResponse(response);
      if (!response.ok) {
        setErrorMessage(data.error ?? "The official spread check failed.");
        return;
      }
      setResult(data);
    } catch (error) {
      setErrorMessage(error instanceof SessionUnavailableError ? error.message : "The official spread check failed. Please try again.");
    } finally {
      setIsChecking(false);
    }
  }

  async function requestLatestLock() {
    const response = await fetchWithSession("/api/admin/lock-lines");
    const data = await readResponse(response);
    if (!response.ok) throw new Error(data.error ?? "The latest official line lock could not be loaded.");
    return data.latestRun as LatestLockRun | null;
  }

  useEffect(() => {
    let cancelled = false;
    async function loadInitialLock() {
      try {
        const latestLock = await requestLatestLock();
        if (!cancelled) setLatestRun(latestLock);
      } catch (error) {
        if (!cancelled) setErrorMessage(error instanceof Error ? error.message : "The latest official line lock could not be loaded.");
      } finally {
        if (!cancelled) setIsLoadingLatest(false);
      }
    }
    void loadInitialLock();
    return () => { cancelled = true; };
  }, []);

  async function loadLatestLock() {
    setErrorMessage("");
    setIsLoadingLatest(true);
    try {
      setLatestRun(await requestLatestLock());
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The latest official line lock could not be loaded.");
    } finally {
      setIsLoadingLatest(false);
    }
  }

  const failing = latestRun?.status === "failed" && latestRun.needsAttention;
  return <>
    <Tool
      action={<Switch busy={isChecking} onClick={() => void checkOfficialLines()}>{isChecking ? "Checking…" : "Lock due lines"}</Switch>}
      info="Locks only the games whose official line time has come. Safe to run more than once."
      note={errorMessage ? <span className="cd-error">{errorMessage}</span> : result ? result.message : undefined}
      title="Official line locks"
    />
    {result ? <Line right={`${result.lockedGames}/${result.dueGames}`} sub={`${result.fallbackLocks} fallback${result.fallbackLocks === 1 ? "" : "s"} · ${result.pickEmLocks} pick'em`} title="Locked this run" tone={result.missingGames.length ? "warn" : "ok"} /> : null}
    {result?.missingGames.map((game) => <Tape key={game}>{`Needs attention: ${game}`}</Tape>)}
    {result?.warnings.map((warning) => <Tape key={warning}>{warning}</Tape>)}
    {latestRun ? <Line
      info={`Started ${when(latestRun.started_at)}${latestRun.completed_at ? `, finished ${when(latestRun.completed_at)}` : ""}.${latestRun.details ? ` ${latestRun.details.dueGames} due, ${latestRun.details.lockedGames} locked, ${latestRun.details.fallbackLocks} fallbacks.` : ""}${latestRun.status === "failed" && !latestRun.needsAttention ? " It failed, but nothing is waiting on it now." : ""}`}
      right={<><State tone={failing ? "bad" : latestRun.status === "failed" ? "off" : "ok"}>{failing ? "Needs you" : latestRun.status === "failed" ? "Failed, no impact" : "Done"}</State><button className="cd-more" disabled={isLoadingLatest} onClick={() => void loadLatestLock()} type="button">{isLoadingLatest ? "Loading…" : "Refresh"}</button></>}
      sub={failing && latestRun.error_message ? latestRun.error_message : when(latestRun.completed_at ?? latestRun.started_at)}
      title="Last lock"
      tone={failing ? "bad" : undefined}
    /> : !isLoadingLatest && !errorMessage ? <Line title="No line locks recorded yet" /> : null}
  </>;
}
