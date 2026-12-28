"use client";

import AtsResultStamp from "@/components/ats-result-stamp";
import { startTransition, useEffect, useMemo, useRef, useState } from "react";
import PickemScoreboard from "@/components/pickem-scoreboard";
import MyTicket, { type TicketPick } from "@/components/my-ticket";
import SurvivorTable from "@/components/survivor-table";
import { rememberBowlCard, startBowlPrefetch } from "@/lib/bowl-prefetch";
import { dateFormat } from "@/lib/date-format.js";
import {
  fetchWithSession,
  SessionUnavailableError,
} from "@/lib/auth-session";
import BowlCard from "@/components/bowl-card";
import { useStableCallback } from "@/lib/use-stable-callback";
import { comparePickColumns } from "@/lib/pick-column-order.js";
import type { StandingsResponse as HomeData } from "@/lib/api-contracts";
import { FootballLoadingScreen } from "@/components/football-loader";
import { useImagesReady } from "@/lib/use-images-ready";
type DisplayPreferenceKey =
  | "showSurvivorStandings"
  | "showBowlCard"
  | "hidePickemEliminatedRows"
  | "hideSurvivorEliminatedRows";

/* While the signed-in data arrives, show only the spinning football on the page's own background. */
function StandingsLoadingShell() {
  return (
    <FootballLoadingScreen background="bg-(color:--themed-bg-18) text-(color:--themed-text-18)" />
  );
}

function ticketKickoff(value: string | null | undefined) {
  if (!value) return "Kickoff to be announced";
  const date = dateFormat("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
  }).format(new Date(value));
  const time = dateFormat("en-US", {
    timeZone: "America/New_York",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(value));
  return `${date} · ${time}`;
}

const HOME_REFRESH_MS = 5 * 60_000;
const RETURN_REFRESH_GAP_MS = 30_000;

export default function HomePage() {
  const [data, setData] = useState<HomeData | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [retryNonce, setRetryNonce] = useState(0);
  // A display choice is being saved (a second tap meanwhile is ignored). A ref, not state: changing it
  // must not redraw the page in the middle of a table rolling open or shut.
  const displaySaveInFlight = useRef(false);
  // The Standings page is revealed once both its own data and the Bowl Card's first load are in (or a
  // short wait has passed), so the Bowl Card never pops in after the rest of the page is already showing.
  const [bowlReady, setBowlReady] = useState(false);
  const markBowlReady = useStableCallback(() => setBowlReady(true));
  const hasData = data !== null;
  // The football stays until the Bowl Card has loaded and every logo is drawn, so nothing fills in after it goes.
  const imagesReady = useImagesReady(bowlReady);
  const revealed = bowlReady && imagesReady;
  useEffect(() => {
    if (!hasData) return;
    const timer = window.setTimeout(() => setBowlReady(true), 2500);
    return () => window.clearTimeout(timer);
  }, [hasData]);
  const [bowlPoolMinimized, setBowlPoolMinimized] = useState(false);
  const serverClockOffset = useRef(0);
  // A past season chosen from the season list: the same Standings with that season's data. Never remembered: a reload is this season.
  const [viewingSeason, setViewingSeason] = useState<number | null>(null);
  const viewingSeasonRef = useRef<number | null>(null);
  const chooseSeason = (year: number | null) => {
    viewingSeasonRef.current = year;
    setViewingSeason(year);
    window.dispatchEvent(new Event("pickem-standings-season"));
  };
  // A background refresh can finish after a display preference save and carry
  // an older profile snapshot. Keep the user's just-saved choice in front of
  // that stale response until the next refresh confirms it from the server.
  const displayPreferenceOverrides = useRef<Partial<Record<DisplayPreferenceKey, boolean>>>({});

  useEffect(() => {
    let revealTimer: number | null = null;
    let activeRequest: AbortController | null = null;
    let hasLoaded = false;
    let lastLoadStartedAt = 0;
    // A first load that fails (iPhone Safari cuts off a request when the tab is backgrounded, a cold start can run long) is tried once more by itself
    // before the player is shown an error; coming back to the tab reloads at once while there is still nothing to show.
    let failedFirstLoads = 0;
    let retryTimer: number | null = null;

    async function loadHome() {
      lastLoadStartedAt = Date.now();
      const request = new AbortController();
      let requestTimedOut = false;
      const requestTimer = window.setTimeout(() => {
        requestTimedOut = true;
        request.abort();
      }, 15_000);

      try {
        activeRequest?.abort();
        activeRequest = request;
        // First load only: the Bowl Card's read starts alongside this one (see bowl-prefetch.ts).
        if (!hasLoaded) startBowlPrefetch(() => fetchWithSession("/api/bowl-pool", { cache: "no-store" }));

        const response = await fetchWithSession(viewingSeasonRef.current ? `/api/home?season=${viewingSeasonRef.current}` : "/api/home", {
          signal: request.signal,
        });

        const result = (await response.json()) as HomeData;

        if (!response.ok) {
          setErrorMessage(result.error ?? "The Standings could not be loaded.");
          return;
        }

        const serverTimestamp = new Date(result.serverTime).getTime();
        if (!Number.isFinite(serverTimestamp)) {
          setErrorMessage("The Standings clock could not be verified safely.");
          return;
        }

        serverClockOffset.current = serverTimestamp - Date.now();

        setErrorMessage("");
        const effectiveResult = {
          ...result,
          ...displayPreferenceOverrides.current,
        };
        rememberBowlCard(result.seasonPhase === "off_season" || effectiveResult.showBowlCard);
        // As a transition, React paints the full Standings in slices and yields between them, so the loading football stays live.
        startTransition(() => {
          setData(effectiveResult);
          setBowlPoolMinimized(!effectiveResult.showBowlCard);
        });
        hasLoaded = true;
        failedFirstLoads = 0;

        if (revealTimer !== null) {
          window.clearTimeout(revealTimer);
        }

        if (result.nextRevealAt) {
          const refreshDelay = Math.max(
            250,
            new Date(result.nextRevealAt).getTime() -
              (Date.now() + serverClockOffset.current) +
              250,
          );

          revealTimer = window.setTimeout(() => {
            void loadHome();
          }, refreshDelay);
        }
      } catch (error) {
        if (request.signal.aborted && !requestTimedOut) {
          return;
        }

        if (error instanceof SessionUnavailableError) {
          window.location.replace("/login");
          return;
        }

        if (!hasLoaded) {
          failedFirstLoads += 1;
          if (failedFirstLoads < 2) {
            retryTimer = window.setTimeout(() => { retryTimer = null; void loadHome(); }, 1_500);
            return;
          }
          setErrorMessage(
            "The Standings are taking too long to load. Please try again.",
          );
        }
      } finally {
        window.clearTimeout(requestTimer);
        if (activeRequest === request) {
          activeRequest = null;
        }
      }
    }

    void loadHome();

    // Grades land on the five-minute score sync and reveals have their own
    // exact timer, so a slow background poll plus a refresh whenever the
    // player returns keeps the page current without constant server work.
    const refreshInterval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadHome();
      }
    }, HOME_REFRESH_MS);

    const refreshOnReturn = () => {
      if (document.visibilityState !== "visible") return;
      if (hasLoaded && Date.now() - lastLoadStartedAt < RETURN_REFRESH_GAP_MS) return;
      if (retryTimer !== null) { window.clearTimeout(retryTimer); retryTimer = null; }
      void loadHome();
    };

    window.addEventListener("focus", refreshOnReturn);
    document.addEventListener("visibilitychange", refreshOnReturn);
    const loadChosenSeason = () => void loadHome();
    window.addEventListener("pickem-standings-season", loadChosenSeason);

    return () => {
      window.clearInterval(refreshInterval);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      if (revealTimer !== null) {
        window.clearTimeout(revealTimer);
      }
      activeRequest?.abort();
      window.removeEventListener("focus", refreshOnReturn);
      document.removeEventListener("visibilitychange", refreshOnReturn);
      window.removeEventListener("pickem-standings-season", loadChosenSeason);
    };
  }, [retryNonce]);

  const viewerRow = useMemo(() => {
    return data?.rows.find((row) => row.id === data.viewerPlayerId) ?? null;
  }, [data]);

  const viewerPicks = viewerRow?.picks.filter((pick) => Boolean(pick.label)) ?? [];
  const viewerSurvivor =
    data?.survivorRows.find((row) => row.playerId === data.viewerPlayerId) ?? null;
  // Same column order as the Pick'em Pad: kickoff, with the API's order (game id)
  // keeping simultaneous kickoffs where they are.
  const ticketPicks: TicketPick[] = [...viewerPicks]
    .sort((first, second) => comparePickColumns({ kickoffAt: first.kickoffAt }, { kickoffAt: second.kickoffAt }))
    .map((pick, index) => ({
    gameId: `viewer-pick-${index}`,
    team: pick.label ?? "Selection",
    kickoff: ticketKickoff(pick.kickoffAt),
    spread: pick.spread ?? null,
    lineLocked: Boolean(pick.isLineLocked),
    resultMark: pick.resultMark === "W" || pick.resultMark === "L" ? pick.resultMark : "",
  }));
  // Pick columns on the Pad: the week's limit, or more in a week when the Commissioner gave a player extra picks (never a playoff round).
  const pickColumns = !data || data.isPlayoff ? data?.maxPicks ?? 0 : Math.max(data.maxPicks, ...Object.values(data.extraPicks ?? {}).map((extra) => data.maxPicks + extra), ...data.rows.map((row) => row.picks.length));
  const survivorResultMark: "W" | "L" | "" = viewerSurvivor?.pick?.resultMark === "W"
    ? "W"
    : viewerSurvivor?.pick?.resultMark === "L"
      ? "L"
      : "";
  const ticketSurvivor = viewerSurvivor?.pick?.label
    ? {
        abbreviation: viewerSurvivor.pick.abbreviation ?? "NFL",
        team: viewerSurvivor.pick.label,
        kickoff: ticketKickoff(viewerSurvivor.pick.kickoffAt),
        resultMark: survivorResultMark,
      }
    : null;

  /**
   * Saves a display choice (show or hide a table, hide eliminated rows). The page changes at once
   * and the save follows in the background: waiting for the server before changing anything made
   * the roll start late, and the page then redrew twice more (saving flag on, then off) in the
   * middle of the animation. If the save fails, the choice is put back and the error shown.
   */
  async function saveDisplayChoice(field: DisplayPreferenceKey, value: boolean, apply: (value: boolean) => void, previous: boolean) {
    if (displaySaveInFlight.current) return;
    displaySaveInFlight.current = true;
    // A refresh that lands before the save finishes must not bring the old choice back.
    displayPreferenceOverrides.current[field] = value;
    apply(value);
    try {
      const response = await fetchWithSession("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: value }),
      });
      if (!response.ok) {
        const result = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(result.error ?? "Unable to save that display choice.");
      }
    } catch (error) {
      displayPreferenceOverrides.current[field] = previous;
      apply(previous);
      setErrorMessage(error instanceof Error && error.message !== "Unable to save that display choice." ? error.message : "That display choice could not be saved. Please try again.");
    } finally {
      displaySaveInFlight.current = false;
    }
  }

  async function setSurvivorDisplay(show: boolean) {
    const apply = (value: boolean) => setData((current) => current ? { ...current, showSurvivorStandings: value } : current);
    await saveDisplayChoice("showSurvivorStandings", show, apply, !show);
  }

  async function setBowlCardDisplay(show: boolean) {
    const apply = (value: boolean) => {
      setBowlPoolMinimized(!value);
      setData((current) => current ? { ...current, showBowlCard: value } : current);
    };
    await saveDisplayChoice("showBowlCard", show, apply, !show);
  }

  async function setEliminatedRowsHidden(pool: "pickem" | "survivor", hidden: boolean) {
    const field = pool === "pickem" ? "hidePickemEliminatedRows" : "hideSurvivorEliminatedRows";
    const apply = (value: boolean) => setData((current) => current ? { ...current, [field]: value } : current);
    await saveDisplayChoice(field, hidden, apply, !hidden);
  }

  if (errorMessage && !data) {
    return (
      <main className="min-h-screen bg-(color:--themed-bg-18) p-8 text-(color:--themed-text-18)">
        <p className="font-semibold text-red-700">{errorMessage}</p>
        <button
          className="mt-5 bg-[#1d1d1f] px-5 py-3 font-bold text-white"
          onClick={() => setRetryNonce((value) => value + 1)}
          type="button"
        >
          Try again
        </button>
      </main>
    );
  }

  if (!data) {
    return <StandingsLoadingShell />;
  }

  // The off-season shows every table whole: the hide and "− OUT" choices (and their buttons) are suspended until August 1.
  const offSeason = data.seasonPhase === "off_season";
  // A player out of the playoff race gets a quiet page: no ticket, a banner, until August 1. In the off-season the ticket is simply
  // away and the Pick'em Pad stays as it is, with no note; the ticket comes back with the new season on August 1.
  const viewerEliminated = Boolean(viewerRow?.playoffEliminated);
  const viewerForfeited = Boolean(viewerRow?.forfeited);
  // Out before the playoffs, a player still alive in Survivor keeps the ticket for it.
  const survivorStillOn = !data.isPlayoff && !data.survivorComplete && (viewerSurvivor?.status ?? "active") === "active";
  const seasonClosedForViewer = offSeason || (viewerEliminated && !survivorStillOn) || viewerForfeited;
  const shown = offSeason ? { ...data, showSurvivorStandings: true, hidePickemEliminatedRows: false, hideSurvivorEliminatedRows: false, showBowlCard: true } : data;

  return (
    <>
    {revealed ? null : <StandingsLoadingShell />}
    <div className={revealed ? undefined : "h-0 overflow-hidden"} inert={!revealed}>
    <main className="min-h-screen bg-(color:--themed-bg-18) text-(color:--themed-text-18)">
      <h1 className="sr-only">Standings</h1>
      <div className="standings-stack mx-auto max-w-5xl px-4 sm:px-5 md:px-10">
        {errorMessage ? (
          <div className="mb-5 flex flex-col gap-3 border-2 border-(color:--themed-border-24) bg-(color:--themed-bg-24) p-4 text-red-900 sm:flex-row sm:items-center sm:justify-between">
            <p className="font-semibold">{errorMessage}</p>
            <button
              className="min-h-11 bg-(color:--fill-danger-solid) px-4 py-2 font-bold text-white"
              onClick={() => setRetryNonce((value) => value + 1)}
              type="button"
            >
              Try again
            </button>
          </div>
        ) : null}

        {(data.seasons?.length ?? 0) > 1 ? (
          <label className="standings-season">
            <span>Season</span>
            <select onChange={(event) => chooseSeason(Number(event.target.value) === data.seasons![0] ? null : Number(event.target.value))} value={viewingSeason ?? data.seasons![0]}>
              {data.seasons!.map((year) => <option key={year} value={year}>{year}</option>)}
            </select>
          </label>
        ) : null}

        {offSeason || seasonClosedForViewer ? null : <MyTicket
          isPlayoff={data.isPlayoff}
          maxPicks={viewerEliminated ? ticketPicks.length : data.maxPicks}
          picks={ticketPicks}
          readOnly={data.weekStatus === "complete"}
          survivorAvailable={data.survivorAvailable}
          survivorPick={ticketSurvivor}
          survivorRequired={viewerSurvivor?.requiredThisPeriod}
          survivorStatus={data.survivorComplete ? "complete" : viewerSurvivor?.status ?? "active"}
          week={data.week}
        />}

        <PickemScoreboard
          hideEliminatedRows={shown.hidePickemEliminatedRows}
          seasonSnapshotReleased={data.seasonSnapshotReleased ?? false}
          isPlayoff={data.isPlayoff}
          maxPicks={pickColumns}
          skin={data.padSkin ?? null}
          onToggleEliminatedRows={offSeason ? undefined : () => void setEliminatedRowsHidden("pickem", !data.hidePickemEliminatedRows)}
          rows={data.rows}
          viewerPlayerId={data.viewerPlayerId}
          week={data.week}
        />
        {false ? (
        <section className="py-6 sm:py-7">
          <p className="mb-4 text-xs font-bold tracking-[0.2em] text-slate-600">
            PICK&apos;EM THIS WEEK
          </p>
          <div className="border-y-2 border-(color:--themed-border-10)">
            <table
              className="w-full table-fixed border-collapse text-left"
            >
              <thead>
                <tr className="border-b-2 border-(color:--themed-border-10) text-xs tracking-[0.14em]">
                  <th className="w-12 px-2 py-3 sm:w-20 sm:px-3">WINS</th>
                  <th className="w-20 px-2 py-3 sm:w-40 sm:px-3"><span className="sr-only">Player</span></th>
                   {Array.from({ length: data!.maxPicks }, (_, index) => (
                    <th className="px-2 py-3 sm:px-3" key={index}>
                      PICK {index + 1}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                 {data!.rows.map((row) => {
                   const isViewer = row.id === data!.viewerPlayerId;

                  return (
                    <tr
                      className={`border-b border-(color:--themed-border-11) last:border-b-0 ${
                        isViewer ? "viewer-row bg-(color:--themed-bg-19)" : ""
                      }`}
                      key={row.id}
                    >
                      <td className="px-2 py-3 font-serif text-xl sm:px-3 sm:py-4 sm:text-2xl">
                        {row.wins}
                      </td>

                      <td className="px-2 py-3 sm:px-3 sm:py-4">
                        <span className="font-serif text-base leading-tight sm:text-xl">
                          {row.firstName}
                        </span>


                      </td>

                       {Array.from({ length: data!.maxPicks }, (_, pickNumber) => {
                        const pick = row.picks[pickNumber];

                        return (
                          <td className="break-words px-2 py-3 text-sm leading-tight sm:px-3 sm:py-4 sm:text-base" key={pickNumber}>
                            {pick?.label ? (
                              <span>
                                {pick.label}

                                {pick.spread ? (
                                  <strong className={`ml-1 font-mono text-sm ${pick.isLineLocked ? "official-line-color" : "text-slate-700"}`}>
                                    {pick.spread}
                                  </strong>
                                ) : null}

                                <AtsResultStamp className="ml-1.5" result={pick.resultMark} />
                              </span>
) : pick?.isHidden ? (
  <span
    aria-label="Pick submitted and hidden until kickoff"
    title="Pick submitted — revealed at kickoff"
  >
    🔒
  </span>
) : null}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

        </section>
        ) : null}

        {!data.isPlayoff || viewingSeason ? <SurvivorTable data={shown} displayLocked={offSeason} savingDisplay={false} setEliminatedRowsHidden={setEliminatedRowsHidden} setSurvivorDisplay={setSurvivorDisplay} /> : null}
        <BowlCard
          fallbackRows={data.rows}
          isCommissioner={data.isCommissioner}
          displayLocked={offSeason}
          minimized={offSeason ? false : bowlPoolMinimized}
          onError={setErrorMessage}
          onReady={markBowlReady}
          onSetDisplay={setBowlCardDisplay}
          savingDisplay={false}
          seasonYear={viewingSeason}
          viewerPlayerId={data.viewerPlayerId}
        />
      </div>
    </main>
    </div>
    </>
  );
}
