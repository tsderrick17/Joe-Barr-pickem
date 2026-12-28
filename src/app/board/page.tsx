"use client";

import { useEffect, useMemo, useReducer, useState, type CSSProperties } from "react";
import { fetchWithSession } from "@/lib/auth-session";
import { selectAvailableScoringPeriods } from "@/lib/scoring-period";
import {
  reconcileAtsDraftAtKickoff,
  reconcileSurvivorDraftAtKickoff,
} from "@/lib/slate-draft-locks";
import { isSurvivorSlateEditable } from "@/lib/survivor-availability";
import SlateDayList from "@/components/slate-day-list";
import { useStableCallback } from "@/lib/use-stable-callback";
import { decidePickChoice, decideRemoval, decideSurvivorChoice, describeSelectedTeams, filterPoolActionDays, groupGamesByDay, picksDiffer } from "@/lib/slate-view";
import SlateHeader from "@/components/slate-header";
import SlateReceipt from "@/components/slate-receipt";
import ForfeitPanel from "@/components/forfeit-panel";
import type { SlateGame as BoardGame, SlateScoringPeriod as ScoringPeriod } from "@/lib/api-contracts";
import { initialSlateState, slateReducer, type SelectedPick } from "@/lib/slate-state";
import { FootballLoadingScreen } from "@/components/football-loader";
import { haptic } from "@/lib/haptics-client";
import { useSlateBoard } from "@/lib/use-slate-board";
import { useSlateSave } from "@/lib/use-slate-save";

function SlateLoadingShell() {
  return (
    <FootballLoadingScreen background="bg-(color:--themed-bg-18) text-(color:--themed-text-18)" />
  );
}

function isEarlyGame(game: BoardGame) {
  return game.isInternational;
}

export default function BoardPage() {
  // The page's state is one reducer (src/lib/slate-state.ts): what the server said, the draft being edited, what was
  // last saved, which load is current, and the save in flight. Its reads and its clock are useSlateBoard; Submit is useSlateSave.
  const [state, dispatch] = useReducer(slateReducer, initialSlateState);
  const {
    weeks, week, nextWeekAvailableAt, games, showActionOnly, howItWorks, seasonOver, playoffEliminated, forfeitAvailable, forfeited, extraPicks, survivorUsedTeamIds, survivorAvailable,
    survivorChipsVisible, survivorOnReceipt, survivorStatus, clockSynchronized, isLoading, errorMessage, isSubmitting,
  } = state;
  const { draftPicks: selectedPicks, draftSurvivor: survivorPick, savedPicks, savedSurvivor: savedSurvivorPick, warning: selectionWarning, feedback: selectionFeedback } = state;
  // A team tapped while the picks are full, waiting for the player to say which pick it replaces.
  const [pendingSwap, setPendingSwap] = useState<SelectedPick | null>(null);

  const { currentTime, loadWeek, boardRequestId } = useSlateBoard(dispatch, { week, isLoading, clockSynchronized, games });

  const availableWeeks = useMemo<ScoringPeriod[]>(() => {
    return selectAvailableScoringPeriods(weeks, {
      now: currentTime,
      nextWeekAvailableAt,
    }) as ScoringPeriod[];
  }, [currentTime, nextWeekAvailableAt, weeks]);

  const gamesByDay = useMemo(() => groupGamesByDay(games), [games]);

  const actionOnlyActive = showActionOnly;

  const visibleGamesByDay = useMemo(() => {
    if (!actionOnlyActive) return gamesByDay;
    return filterPoolActionDays(gamesByDay, currentTime);
  }, [actionOnlyActive, currentTime, gamesByDay]);

  const selectedTeams = useMemo(
    () => describeSelectedTeams({ picks: selectedPicks, savedPicks, games, now: currentTime }),
    [currentTime, games, savedPicks, selectedPicks],
  );

  const teamAbbreviationFor = (pick: SelectedPick) => {
    const game = games.find((item) => item.id === pick.gameId);
    return (pick.teamId === game?.homeTeamId ? game?.homeTeamAbbreviation : game?.awayTeamAbbreviation)?.toUpperCase() ?? "this team";
  };

  const pickemHasUnsavedChanges = useMemo(() => picksDiffer(selectedPicks, savedPicks), [savedPicks, selectedPicks]);

  const survivorHasUnsavedChanges = survivorAvailable &&
    (survivorPick?.gameId !== savedSurvivorPick?.gameId || survivorPick?.teamId !== savedSurvivorPick?.teamId);
  const hasUnsavedChanges = pickemHasUnsavedChanges || survivorHasUnsavedChanges;

  useEffect(() => {
    if (!hasUnsavedChanges) return;

    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", warnBeforeLeaving);

    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [hasUnsavedChanges]);

  // The week's limit is what a ticket owes; the most it may hold also counts any extra picks the Commissioner gave this player.
  const requiredPicks = playoffEliminated ? 0 : week?.max_picks ?? 2;
  const selectionLimit = requiredPicks + extraPicks;

  // Out before the playoffs, a player still alive in Survivor keeps the Slate for it; only the Pick'em choosing closes.
  const survivorOnly = playoffEliminated && week?.period_type === "regular" && survivorStatus === "active" && survivorAvailable;
  const isReadOnly = week?.status === "complete" || (playoffEliminated && !survivorOnly) || forfeited || seasonOver;
  // The off-season, and a player out of the playoff race, get a quiet page with no receipt; only a player who is out also gets a banner.
  const seasonClosedForViewer = seasonOver || (playoffEliminated && !survivorOnly) || forfeited;
  const survivorSelectedGame = survivorPick
    ? games.find((game) => game.id === survivorPick.gameId) ?? null
    : null;
  const savedSurvivorGame = savedSurvivorPick
    ? games.find((game) => game.id === savedSurvivorPick.gameId) ?? null
    : null;
  const survivorLockGame = savedSurvivorGame ?? survivorSelectedGame;
  // The Survivor instruction is for a player who can still pick that week: gone once they are out (or Survivor has ended).
  const survivorHelp = !seasonOver && survivorAvailable && survivorOnReceipt && survivorStatus === "active" && week?.period_type !== "playoff";
  const survivorControlsEnabled = !seasonOver && isSurvivorSlateEditable({
    periodType: week?.period_type,
    periodStatus: week?.status,
    survivorAvailable,
    survivorStatus,
    selectedGameKickoffAt: survivorLockGame?.kickoffAt ?? null,
    now: new Date(currentTime),
  });
  // The Survivor section leaves the receipt the week after a player is out (or
  // after a champion is crowned) and returns with the next season.
  const showSurvivorReceipt = week?.period_type === "regular" &&
    survivorAvailable && survivorOnReceipt;
  const survivorTeamName = (pick: SelectedPick | null) => {
    if (!pick) return "";
    const game = games.find((item) => item.id === pick.gameId);
    return pick.teamId === game?.awayTeamId ? game.awayTeam : pick.teamId === game?.homeTeamId ? game.homeTeam : "";
  };
  const survivorPickDetails = (() => {
    if (!survivorPick) return null;
    const game = games.find((item) => item.id === survivorPick.gameId);
    if (!game) return null;
    const isAway = survivorPick.teamId === game.awayTeamId;
    const isHome = survivorPick.teamId === game.homeTeamId;
    if (!isAway && !isHome) return null;
    return {
      name: isAway ? game.awayTeam : game.homeTeam,
      abbreviation: isAway ? game.awayTeamAbbreviation : game.homeTeamAbbreviation,
    };
  })();
  const hasEarlyGame = games.some(isEarlyGame);
  // A finished row is as wide as the pool's two longest picker names on one line (plus a little room), so every row's
  // team line is the same length and a third or fourth name stacks beneath in pairs.
  const slateNamesWidth = (() => {
    const lengths = games.flatMap((game) => [...game.homePickers, ...game.awayPickers]).map((name) => name.length).sort((a, b) => b - a);
    return lengths.length ? ({ "--slate-names-ch": `${Math.ceil((lengths[0] + (lengths[1] ?? lengths[0])) * 1.08 + 3)}` } as CSSProperties) : undefined;
  })();

  useEffect(() => {
    if (isLoading || !clockSynchronized || games.length === 0) return;

    const now = new Date(currentTime);
    const atsDraft = reconcileAtsDraftAtKickoff({
      games,
      selections: selectedPicks,
      savedPicks,
      now,
    });
    const survivorDraft = reconcileSurvivorDraftAtKickoff({
      games,
      selection: survivorPick,
      savedPick: savedSurvivorPick,
      now,
    });

    if (!atsDraft.changed && !survivorDraft.changed) return;

    const reconcileTimer = window.setTimeout(() => {
      dispatch({
        type: "draft-reconciled",
        picks: atsDraft.changed ? atsDraft.selections : null,
        survivor: survivorDraft.changed ? { pick: survivorDraft.selection } : null,
        warning: atsDraft.discardedAtKickoff || survivorDraft.discardedAtKickoff
          ? "Kickoff passed. Unsaved changes for that game were discarded; submitted picks remain sealed."
          : null,
      });
    }, 0);

    return () => window.clearTimeout(reconcileTimer);
  }, [clockSynchronized, currentTime, games, isLoading, savedPicks, savedSurvivorPick, selectedPicks, survivorPick]);

  function chooseTeam(gameId: string, teamId: string) {
    if (isReadOnly) return;
    if (survivorOnly) { haptic("warning"); dispatch({ type: "warned", message: "You're out of the Pick'em race. Survivor picks still count." }); return; }

    dispatch({ type: "warning-cleared" });
    setPendingSwap(null);

    const choice = decidePickChoice({ picks: selectedPicks, games, gameId, teamId, now: currentTime, limit: selectionLimit });
    switch (choice.kind) {
      case "sealed":
        haptic("warning");
        dispatch({ type: "warned", message: choice.warning });
        return;
      case "limit":
        // Full: ask which open pick to replace, rather than making the player remove one first.
        if (selectedTeams.some((team) => team.canRemove)) { haptic("tick"); setPendingSwap({ gameId, teamId }); }
        else { haptic("warning"); dispatch({ type: "warned", message: choice.warning }); }
        return;
      case "remove":
        haptic("lightTick");
        dispatch({ type: "pick-removed", gameId, clearFeedback: true });
        return;
      case "swap":
      case "add":
        haptic("tick");
        dispatch({ type: "pick-added", gameId, teamId });
        return;
    }
  }

  function chooseSurvivorTeam(gameId: string, teamId: string) {
    if (!survivorControlsEnabled) return;

    const choice = decideSurvivorChoice({ games, gameId, teamId, now: currentTime, current: survivorPick, saved: savedSurvivorPick, usedTeamIds: survivorUsedTeamIds });
    if (choice.kind === "ignore") return;
    if (choice.kind === "warn") {
      haptic("warning");
      dispatch({ type: "warned", message: choice.warning });
      return;
    }

    haptic("lockIn");
    dispatch({ type: "survivor-chosen", pick: { gameId, teamId } });
  }

  // Replace one open pick with the team the player just tapped.
  function swapPick(oldGameId: string) {
    const next = pendingSwap;
    setPendingSwap(null);
    if (!next) return;
    const removal = decideRemoval({ games, gameId: oldGameId, now: currentTime });
    const choice = decidePickChoice({ picks: selectedPicks.filter((pick) => pick.gameId !== oldGameId), games, gameId: next.gameId, teamId: next.teamId, now: currentTime, limit: selectionLimit });
    if (!removal.allowed || choice.kind === "sealed") {
      dispatch({ type: "warned", message: !removal.allowed ? removal.warning : choice.kind === "sealed" ? choice.warning : "" });
      return;
    }
    dispatch({ type: "pick-removed", gameId: oldGameId, clearFeedback: false });
    dispatch({ type: "pick-added", gameId: next.gameId, teamId: next.teamId });
  }

  function removeSelection(gameId: string) {
    dispatch({ type: "warning-cleared" });
    const removal = decideRemoval({ games, gameId, now: currentTime });
    if (!removal.allowed) {
      dispatch({ type: "warned", message: removal.warning });
      return;
    }
    dispatch({ type: "pick-removed", gameId, clearFeedback: false });
  }

  // Flip between All Games and Pool Action, and remember the choice.
  const toggleDisplay = useStableCallback(() => {
    const next = !showActionOnly;
    dispatch({ type: "display-changed", showActionOnly: next });
    void fetchWithSession("/api/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ showPoolAction: next }) }).then(async (response) => {
      if (!response.ok) throw new Error();
    }).catch(() => {
      dispatch({ type: "display-changed", showActionOnly });
      dispatch({ type: "warned", message: "Your Slate display preference could not be saved." });
    });
  });

  async function chooseWeek(event: React.ChangeEvent<HTMLSelectElement>) {
    const selectedWeek = weeks.find(
      (period) => period.id === event.target.value,
    );

    if (!selectedWeek) return;

    if (
      hasUnsavedChanges &&
      !window.confirm("You have unsaved pick changes. Switch weeks anyway?")
    ) {
      return;
    }

    await loadWeek(selectedWeek);
  }

  const submitPicks = useSlateSave(dispatch, boardRequestId, { week, selectedPicks, survivorAvailable, survivorPick, survivorHasUnsavedChanges: Boolean(survivorHasUnsavedChanges) });

  // Stable handlers and one Survivor settings object let each game row skip a
  // redraw unless its own game or picks changed.
  const choose = useStableCallback(chooseTeam);
  const chooseSurvivor = useStableCallback(chooseSurvivorTeam);
  const survivorSettings = useMemo(() => (survivorChipsVisible && survivorStatus !== "eliminated" ? {
    enabled: true,
    interactive: survivorControlsEnabled,
    selectedTeamId: survivorPick?.teamId ?? null,
    savedTeamId: savedSurvivorPick?.teamId ?? null,
    usedTeamIds: survivorUsedTeamIds,
    onChoose: chooseSurvivor,
  } : undefined), [chooseSurvivor, savedSurvivorPick?.teamId, survivorChipsVisible, survivorControlsEnabled, survivorPick?.teamId, survivorStatus, survivorUsedTeamIds]);
  const selectedTeamByGame = useMemo(() => new Map(selectedPicks.map((pick) => [pick.gameId, pick.teamId])), [selectedPicks]);

  if (isLoading && !week) return <SlateLoadingShell />;

  if (errorMessage && !week) {
    return (
      <main className="min-h-screen bg-(color:--themed-bg-18) p-8 text-(color:--themed-text-18)">
        <p className="font-semibold text-red-700">{errorMessage}</p>
        <button
          className="mt-5 bg-[#1d1d1f] px-5 py-3 font-bold text-white"
          onClick={() => window.location.reload()}
          type="button"
        >
          Try again
        </button>
      </main>
    );
  }

  if (!week) {
    return null;
  }

  return (
    <main className="min-h-screen bg-(color:--themed-bg-14) text-(color:--themed-text-18)">
      <div className={`mx-auto max-w-5xl border-x border-(color:--themed-border-10) bg-(color:--themed-bg-20) px-4 pb-0 sm:px-5 sm:pb-0 md:px-10 ${seasonClosedForViewer ? "pt-5 sm:pt-8" : "pt-0"}`}>
        {seasonClosedForViewer ? null : <SlateReceipt
          isLoading={isLoading}
          isSubmitting={isSubmitting}
          onRemove={removeSelection}
          onSubmit={submitPicks}
          periodType={week?.period_type}
          pickemHasUnsavedChanges={pickemHasUnsavedChanges}
          selectedPickCount={selectedPicks.length}
          selectedTeams={selectedTeams}
          requiredPicks={requiredPicks}
          selectionLimit={selectionLimit}
          selectionWarning={selectionWarning}
          swapPrompt={pendingSwap ? {
            newTeam: teamAbbreviationFor(pendingSwap),
            options: selectedTeams.filter((team) => team.canRemove).map((team) => ({ gameId: team.gameId, label: team.abbreviation.toUpperCase() })),
          } : null}
          onSwap={swapPick}
          onCancelSwap={() => setPendingSwap(null)}
          survivor={{
            controlsEnabled: survivorControlsEnabled,
            details: survivorPickDetails,
            hasPick: Boolean(survivorPick),
            hasUnsavedChanges: Boolean(survivorHasUnsavedChanges),
            show: Boolean(showSurvivorReceipt),
            status: survivorStatus,
            teamName: survivorTeamName(survivorPick),
          }}
        />}

        <div className={seasonClosedForViewer ? "" : "pt-5 sm:pt-8"}>
          <SlateHeader
            actionOnlyActive={actionOnlyActive}
            availableWeeks={availableWeeks}
            hasEarlyGame={hasEarlyGame}
            howItWorks={howItWorks}
            onChooseWeek={chooseWeek}
            onToggleDisplay={toggleDisplay}
            extraPicks={extraPicks}
            pickLimit={requiredPicks}
            readOnly={seasonClosedForViewer}
            survivorHelp={survivorHelp}
            week={week}
          />
        </div>

        {errorMessage ? (
          <div className="mt-8">
            <p className="font-semibold text-red-700">{errorMessage}</p>
            <button
              className="mt-4 bg-[#1d1d1f] px-5 py-3 font-bold text-white"
              onClick={() => window.location.reload()}
              type="button"
            >
              Try again
            </button>
          </div>
        ) : isLoading ? (
          <p className="mt-8">Loading {week.display_name}…</p>
        ) : (
          <div className="mx-auto mt-4 w-full max-w-4xl space-y-3 md:mt-8 md:space-y-7" id="slate-matchups" style={slateNamesWidth}>
            {actionOnlyActive && visibleGamesByDay.length === 0 ? (
              <p className="slate-action-empty">Every game still open for selection appears here. Locked games join this view as pool picks become public at kickoff.</p>
            ) : null}
            <SlateDayList
              allowSelection={!isReadOnly}
              currentTime={currentTime}
              days={visibleGamesByDay}
              onChoose={choose}
              selectedTeamByGame={selectedTeamByGame}
              selectionFeedback={selectionFeedback}
              survivor={survivorSettings}
            />
          </div>
        )}
        {forfeitAvailable && !isReadOnly ? <ForfeitPanel /> : null}
      </div>

    </main>
  );
}
