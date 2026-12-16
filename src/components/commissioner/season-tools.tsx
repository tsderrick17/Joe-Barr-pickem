"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { fetchWithSession, SessionUnavailableError } from "@/lib/auth-session";
import { currentSeasonYear } from "@/lib/season";
import { Line, Plate, Switch, Tool } from "@/components/commissioner/desk-kit";
import { dateFormat } from "@/lib/date-format";

const SeasonBootstrapStatus = dynamic(() => import("@/components/season-bootstrap-status"));
const SeasonReadiness = dynamic(() => import("@/components/season-readiness"));
const OpeningWeekChecklist = dynamic(() => import("@/components/opening-week-checklist"));

type Spread = {
  team: string;
  spread: number | null;
};

type BookmakerSpread = {
  source: string;
  outcomes: Spread[];
};

type OddsEvent = {
  id: string;
  kickoffAt: string;
  awayTeam: string;
  homeTeam: string;
  bookmakerSpreads: BookmakerSpread[];
};

type OddsPreview = {
  requestsRemaining: string | null;
  events: OddsEvent[];
};

type ImportGame = {
  externalGameId: string;
  kickoff: string;
  scoringWeek: string;
  awayTeam: string;
  homeTeam: string;
  spread: Array<{
    team: string;
    point: number | null;
  }>;
};

type ImportPreview = {
  commissioner: string;
  requestsRemaining: string | null;
  games: ImportGame[];
  note: string;
};

type ImportResult = {
  message: string;
  importedGames: number;
  preliminarySpreadsSaved: number;
  weeksUpdated: number;
  requestsRemaining: string | null;
};

type FullSchedulePreview = {
  season: number;
  games: number;
  weeks: number;
  weekCounts: Record<string, number>;
  source: string;
  note: string;
};

/** The Season page: set-up status, the readiness checks, the odds feed check and the game imports. */
export default function SeasonTools() {
  const [preview, setPreview] = useState<OddsPreview | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const [importPreview, setImportPreview] =
    useState<ImportPreview | null>(null);
  const [importErrorMessage, setImportErrorMessage] = useState("");
  const [isImportLoading, setIsImportLoading] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [fullSchedulePreview, setFullSchedulePreview] = useState<FullSchedulePreview | null>(null);
  const [fullScheduleMessage, setFullScheduleMessage] = useState("");
  const [fullScheduleError, setFullScheduleError] = useState("");
  const [fullScheduleBusy, setFullScheduleBusy] = useState(false);

  async function readResponse(response: Response) {
    const text = await response.text();

    try {
      return text ? JSON.parse(text) : {};
    } catch {
      return {};
    }
  }

  async function previewOdds() {
    setErrorMessage("");
    setIsLoading(true);

    try {
      const response = await fetchWithSession("/api/admin/odds-preview");
      const data = await readResponse(response);

      if (!response.ok) {
        setErrorMessage(data.error ?? "The odds preview could not load.");
        return;
      }

      setPreview(data);
    } catch (error) {
      setErrorMessage(
        error instanceof SessionUnavailableError
          ? error.message
          : "The odds preview could not load. Please try again.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function previewImport() {
    setImportErrorMessage("");
    setImportResult(null);
    setIsImportLoading(true);

    try {
      const response = await fetchWithSession("/api/admin/import-preview");
      const data = await readResponse(response);

      if (!response.ok) {
        setImportErrorMessage(data.error ?? "The import preview could not load.");
        return;
      }

      setImportPreview(data);
    } catch (error) {
      setImportErrorMessage(
        error instanceof SessionUnavailableError
          ? error.message
          : "The import preview could not load. Please try again.",
      );
    } finally {
      setIsImportLoading(false);
    }
  }

  async function importGames() {
    if (!importPreview) {
      setImportErrorMessage("Preview the game import before importing.");
      return;
    }

    const confirmed = window.confirm(
      `Import ${importPreview.games.length} scheduled games into the ${currentSeasonYear()} season?\n\nThis adds games and preliminary DraftKings spread history. It does not lock any official lines.`,
    );

    if (!confirmed) {
      return;
    }

    setImportErrorMessage("");
    setImportResult(null);
    setIsImporting(true);

    try {
      const response = await fetchWithSession("/api/admin/import-games", {
        method: "POST",
      });
      const data = await readResponse(response);

      if (!response.ok) {
        setImportErrorMessage(data.error ?? "The game import could not run.");
        return;
      }

      setImportResult(data);
    } catch (error) {
      setImportErrorMessage(
        error instanceof SessionUnavailableError
          ? error.message
          : "The game import could not run. Please try again.",
      );
    } finally {
      setIsImporting(false);
    }
  }

  async function previewFullSchedule() {
    setFullScheduleBusy(true); setFullScheduleError(""); setFullScheduleMessage("");
    try {
      const response = await fetchWithSession("/api/admin/import-full-schedule");
      const data = await readResponse(response);
      if (!response.ok) throw new Error(data.error ?? "The full-season schedule could not be validated.");
      setFullSchedulePreview(data);
    } catch (error) {
      setFullScheduleError(error instanceof Error ? error.message : "The full-season schedule could not be validated.");
    } finally { setFullScheduleBusy(false); }
  }

  async function importFullSchedule() {
    if (!fullSchedulePreview || !window.confirm(`Load and permanently pin all ${fullSchedulePreview.games} regular-season games for ${fullSchedulePreview.season}?`)) return;
    setFullScheduleBusy(true); setFullScheduleError(""); setFullScheduleMessage("");
    try {
      const response = await fetchWithSession("/api/admin/import-full-schedule", { method: "POST" });
      const data = await readResponse(response);
      if (!response.ok) throw new Error(data.error ?? "The full-season schedule could not be imported.");
      setFullScheduleMessage(data.message);
    } catch (error) {
      setFullScheduleError(error instanceof Error ? error.message : "The full-season schedule could not be imported.");
    } finally { setFullScheduleBusy(false); }
  }

  // The Season on the control desk (owner, 2026-12-02): the schedule, the readiness checks, the odds feed check and the game imports, each a
  // plate of switches; what each does is behind its "i", and every write keeps its full confirmation.
  const spreadWords = (outcomes: Array<{ team: string; value: number | null }>) => outcomes.map((outcome) => `${outcome.team} ${outcome.value !== null && outcome.value > 0 ? "+" : ""}${outcome.value}`).join(" / ");
  const kickoff = (value: string) => dateFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value));
  return <div className="cd-page">
    <SeasonBootstrapStatus />

    <Plate info="Before the opener, or for a rare lifecycle recovery. Both are read-only." label="Season readiness checks" title="Season readiness checks">
      <ul className="cd-list">
        <SeasonReadiness />
        <OpeningWeekChecklist />
      </ul>
    </Plate>

    <Plate info="A read-only look at the NFL odds feed. It adds no games and locks no lines." label="Odds feed" title="Odds feed">
      <ul className="cd-list">
        <Tool action={<Switch busy={isLoading} onClick={() => void previewOdds()}>{isLoading ? "Checking…" : "Check feed"}</Switch>} note={errorMessage ? <span className="cd-error">{errorMessage}</span> : preview ? `${preview.events.length} game${preview.events.length === 1 ? "" : "s"} listed · ${preview.requestsRemaining ?? "not reported"} requests left this month` : undefined} title="NFL odds feed" />
        {preview?.events.map((event) => {
          const line = event.bookmakerSpreads.find((bookmaker) => bookmaker.outcomes.length === 2);
          return <Line key={event.id} right={line ? spreadWords(line.outcomes.map((outcome) => ({ team: outcome.team, value: outcome.spread }))) : "No spread yet"} sub={`${kickoff(event.kickoffAt)}${line ? ` · ${line.source}` : ""}`} title={`${event.awayTeam} at ${event.homeTeam}`} />;
        })}
      </ul>
    </Plate>

    <Plate info="Each import checks first and writes only after you confirm." label="Import games" title="Import games">
      <ul className="cd-list">
        <Tool
          action={<Switch busy={fullScheduleBusy} onClick={() => void previewFullSchedule()}>{fullScheduleBusy ? "Checking…" : "Validate"}</Switch>}
          info="Run once in the preseason. It checks every regular-season game and week (272 games over 18 weeks today; a longer season is read from the feed) before saving anything, then pins every matchup to its pool week for good."
          note={fullScheduleError ? <span className="cd-error">{fullScheduleError}</span> : fullScheduleMessage ? fullScheduleMessage : fullSchedulePreview ? `${fullSchedulePreview.games} games across ${fullSchedulePreview.weeks} weeks passed. ${fullSchedulePreview.note}` : undefined}
          title="Full-season schedule"
        />
        {fullSchedulePreview ? <Tool action={<Switch busy={fullScheduleBusy} lit onClick={() => void importFullSchedule()}>Load and pin full season</Switch>} title={`Load ${fullSchedulePreview.games} games`} /> : null}
        <Tool
          action={<Switch busy={isImportLoading} disabled={isImporting} onClick={() => void previewImport()}>{isImportLoading ? "Preparing…" : "Preview"}</Switch>}
          info="In season, each import checks the complete NFL schedule first, then refreshes the DraftKings line history. Safe future kickoff changes apply by themselves; anything locked, settled or moving between weeks is held for review without stopping the rest."
          note={importErrorMessage ? <span className="cd-error">{importErrorMessage}</span> : importPreview ? `${importPreview.games.length} live game${importPreview.games.length === 1 ? "" : "s"} found · ${importPreview.requestsRemaining ?? "not reported"} requests left. ${importPreview.note}` : undefined}
          title="Game import"
        />
        {importPreview ? <Tool action={<Switch busy={isImporting} lit onClick={() => void importGames()}>{isImporting ? "Importing…" : `Import ${importPreview.games.length} games`}</Switch>} note={importResult ? `${importResult.message} ${importResult.importedGames} games saved · ${importResult.preliminarySpreadsSaved} preliminary spreads · ${importResult.weeksUpdated} weeks updated.` : undefined} title="Import them" /> : null}
        {importPreview?.games.map((game) => <Line key={game.externalGameId} right={game.spread.length === 2 ? spreadWords(game.spread.map((outcome) => ({ team: outcome.team, value: outcome.point }))) : "No spread yet"} sub={`${game.scoringWeek} · ${kickoff(game.kickoff)}`} title={`${game.awayTeam} at ${game.homeTeam}`} />)}
      </ul>
    </Plate>
  </div>;
}
