import type { Dispatch, RefObject } from "react";
import { fetchWithSession, SessionUnavailableError } from "@/lib/auth-session";
import { PICKS_SAVED_EVENT } from "@/lib/app-badge.js";
import { haptic } from "@/lib/haptics-client";
import { buildSlateSubmission } from "@/lib/slate-submission";
import { picksDiffer } from "@/lib/slate-view";
import type { SlateResponse as BoardResponse, SlateScoringPeriod as ScoringPeriod } from "@/lib/api-contracts";
import type { SelectedPick, SlateAction } from "@/lib/slate-state";

// A pick save can briefly wait behind database work that is already in
// progress. Keep the request alive long enough for that safe, serialized save
// to return rather than telling a player it failed while the server finishes.
const PICK_SAVE_TIMEOUT_MS = 30_000;

/**
 * The Slate's Submit (src/app/board/page.tsx): sends the draft, records what was sent as saved, and after a save whose answer never came,
 * reads the week again to learn whether it went through. Built each render from the page's current draft, as before.
 */
export function useSlateSave(
  dispatch: Dispatch<SlateAction>,
  boardRequestId: RefObject<number>,
  { week, selectedPicks, survivorAvailable, survivorPick, survivorHasUnsavedChanges }: {
    week: ScoringPeriod | null;
    selectedPicks: SelectedPick[];
    survivorAvailable: boolean;
    survivorPick: SelectedPick | null;
    survivorHasUnsavedChanges: boolean;
  },
) {
  async function submitPicks() {
    if (!week) {
      return;
    }

    // What is sent is what gets recorded as saved, even if the draft changes while the save is in flight.
    const sentPicks = selectedPicks;
    const sentSurvivor = survivorAvailable ? { pick: survivorPick } : null;
    const loadId = boardRequestId.current;
    dispatch({ type: "submit-started" });
    const request = new AbortController();
    const requestTimer = window.setTimeout(() => request.abort(), PICK_SAVE_TIMEOUT_MS);

    try {
      const response = await fetchWithSession("/api/picks", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...buildSlateSubmission({
            scoringPeriodId: week.id,
            selections: sentPicks,
            survivorAvailable,
            survivorHasUnsavedChanges,
            survivorPick,
          }),
        }),
        signal: request.signal,
      });

      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
      };

      if (!response.ok) {
        haptic("warning");
        dispatch({ type: "submit-failed", message: data.error ?? "Your picks could not be saved. Please try again." });
        return;
      }

      haptic("success");
      dispatch({ type: "submit-succeeded", picks: sentPicks, survivor: sentSurvivor });
      window.dispatchEvent(new Event(PICKS_SAVED_EVENT));
    } catch (error) {
      if (error instanceof SessionUnavailableError) {
        window.location.replace("/login");
        dispatch({ type: "submit-failed", message: "" });
        return;
      }

      haptic("warning");
      dispatch({ type: "submit-failed", message: "Your picks are taking too long to save. Please try again." });
      // The save may have gone through even though its answer never arrived. Read what the server holds before
      // offering another submission: if it matches what was sent, the save worked and nothing is left unsaved.
      void confirmSaveOutcome(week.id, loadId, sentPicks);
    } finally {
      window.clearTimeout(requestTimer);
    }
  }

  async function confirmSaveOutcome(weekId: string, loadId: number, sentPicks: SelectedPick[]) {
    try {
      const response = await fetchWithSession(`/api/board?scoringPeriodId=${weekId}`, { cache: "no-store" });
      if (!response.ok) return;
      const board = (await response.json()) as BoardResponse;
      if (loadId !== boardRequestId.current) return;
      dispatch({ type: "saved-state-read", loadId, board });
      if (!picksDiffer(board.myPicks, sentPicks)) dispatch({ type: "warning-cleared" });
    } catch {
      // The player can retry; the draft is untouched either way.
    }
  }

  return submitPicks;
}
