"use client";

import { useState } from "react";
import { fetchWithSession, SessionUnavailableError } from "@/lib/auth-session";
import { Line, State, Switch, Tool } from "@/components/commissioner/desk-kit";

type ReconciliationResult = {
  matchup: string;
  awayScore: number | null;
  homeScore: number | null;
  providerAwayScore?: number | null;
  providerHomeScore?: number | null;
  state: "match" | "mismatch" | "not_reported" | "provider_not_final";
};

type ReconciliationResponse = {
  checkedAt: string;
  checkedGames: number;
  mismatches: number;
  results: ReconciliationResult[];
};

/** Saved finals against the score provider, on the desk's checks plate: one switch, the answer under it, any game that differs as its own line. */
export default function FinalScoreReconciliation() {
  const [result, setResult] = useState<ReconciliationResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [isChecking, setIsChecking] = useState(false);

  async function check() {
    setErrorMessage("");
    setIsChecking(true);
    try {
      const response = await fetchWithSession("/api/admin/reconcile-finals", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Final-score reconciliation could not run.");
      setResult(data);
    } catch (error) {
      setErrorMessage(error instanceof SessionUnavailableError ? error.message : error instanceof Error ? error.message : "Final-score reconciliation could not run.");
    } finally {
      setIsChecking(false);
    }
  }

  return <>
    <Tool
      action={<Switch busy={isChecking} onClick={() => void check()}>{isChecking ? "Checking…" : "Compare"}</Switch>}
      info="Compares recently saved finals with the score provider. Read-only: it never changes scores, grades or Survivor."
      note={errorMessage ? <span className="cd-error">{errorMessage}</span> : result ? <State tone={result.mismatches ? "bad" : "ok"}>{result.mismatches ? `${result.mismatches} mismatch${result.mismatches === 1 ? "" : "es"} to review` : `All ${result.checkedGames} match`}</State> : undefined}
      title="Saved finals"
    />
    {result?.results.filter((game) => game.state !== "match").map((game) => <Line key={game.matchup} right={<State tone={game.state === "mismatch" ? "bad" : "warn"}>{game.state === "mismatch" ? "Differs" : game.state === "not_reported" ? "Not in feed" : "Not final"}</State>} sub={`Saved ${game.awayScore}–${game.homeScore}${game.state === "mismatch" ? ` · provider ${game.providerAwayScore}–${game.providerHomeScore}` : ""}`} title={game.matchup} tone={game.state === "mismatch" ? "bad" : "warn"} />)}
  </>;
}
