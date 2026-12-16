import { startTransition, useEffect, useRef, useState, type Dispatch } from "react";
import { fetchWithSession, SessionUnavailableError } from "@/lib/auth-session";
import { selectAvailableScoringPeriods, selectDefaultScoringPeriod } from "@/lib/scoring-period";
import type { SlateGame as BoardGame, SlateResponse as BoardResponse, SlateScoringPeriod as ScoringPeriod } from "@/lib/api-contracts";
import type { SlateAction } from "@/lib/slate-state";

/**
 * The Slate's reads (src/app/board/page.tsx): the first load, tried once more by itself if it fails; a week chosen from the list; and a
 * quiet read again at each kickoff, so the pool's picks for that game appear as they go public. It keeps the page's clock on the server's
 * time, ticking each minute. Every answer goes to the page's reducer (src/lib/slate-state.ts); a read overtaken by a newer one is dropped.
 */
export function useSlateBoard(
  dispatch: Dispatch<SlateAction>,
  { week, isLoading, clockSynchronized, games }: { week: ScoringPeriod | null; isLoading: boolean; clockSynchronized: boolean; games: BoardGame[] },
) {
  const [currentTime, setCurrentTime] = useState(() => Date.now());
  const activeBoardRequest = useRef<AbortController | null>(null);
  const boardRequestId = useRef(0);
  const serverClockOffset = useRef(0);
  const kickoffVisibilityRefreshedGameIds = useRef(new Set<string>());

  async function loadWeek(period: ScoringPeriod) {
    const requestId = boardRequestId.current + 1;
    boardRequestId.current = requestId;
    activeBoardRequest.current?.abort();

    const request = new AbortController();
    activeBoardRequest.current = request;
    const requestTimer = window.setTimeout(() => request.abort(), 15_000);

    dispatch({ type: "load-started", loadId: requestId, week: period });
    kickoffVisibilityRefreshedGameIds.current.clear();

    try {
      const response = await fetchWithSession(
        `/api/board?scoringPeriodId=${period.id}`,
        {
        signal: request.signal,
        },
      );

      const data = (await response.json()) as BoardResponse;

      if (requestId !== boardRequestId.current) return;

      if (!response.ok) {
        dispatch({ type: "load-failed", loadId: requestId, message: data.error ?? "The Slate could not be loaded." });
        return;
      }

      const serverTime = Date.parse(data.serverTime);
      if (!Number.isFinite(serverTime)) {
        dispatch({ type: "load-failed", loadId: requestId, message: "The Slate clock could not be verified safely." });
        return;
      }

      serverClockOffset.current = serverTime - Date.now();
      setCurrentTime(serverTime);
      kickoffVisibilityRefreshedGameIds.current = new Set(
        data.games
          .filter((game) => Date.parse(game.kickoffAt) <= serverTime)
          .map((game) => game.id),
      );

      // The first paint of a full Slate is the heaviest work on the page. As a transition, React renders it in slices and yields between
      // them, so the loading football and the page stay live while the games appear.
      startTransition(() => dispatch({ type: "board-loaded", loadId: requestId, board: data }));
    } catch (error) {
      if (requestId === boardRequestId.current) {
        if (error instanceof SessionUnavailableError) {
          window.location.replace("/login");
          return;
        }

        dispatch({ type: "load-failed", loadId: requestId, message: "The Slate is taking too long to load. Please try again." });
      }
    } finally {
      window.clearTimeout(requestTimer);
      if (requestId === boardRequestId.current) activeBoardRequest.current = null;
      startTransition(() => dispatch({ type: "load-finished", loadId: requestId }));
    }
  }

  useEffect(() => {
    let disposed = false;
    let retryTimer: number | null = null;

    // A first load that fails (iPhone Safari cuts a request off when the tab is backgrounded) is tried once more by itself before an error is shown.
    async function loadBoard(attempt = 1) {
      let retrying = false;
      const requestedWeekId = new URLSearchParams(window.location.search).get("week");
      const params = new URLSearchParams({ bootstrap: "1" });
      if (requestedWeekId) params.set("week", requestedWeekId);

      // a request that hangs (a backgrounded iPhone tab) is dropped after fifteen seconds so it can be tried again
      const request = new AbortController();
      const requestTimer = window.setTimeout(() => request.abort(), 15_000);
      try {
        const response = await fetchWithSession(`/api/board?${params}`, { signal: request.signal });
        const data = (await response.json()) as BoardResponse;

        if (disposed) return;
        if (!response.ok || !data.bootstrap) {
          dispatch({ type: "load-failed", loadId: boardRequestId.current, message: data.error ?? "The Slate could not be loaded." });
          return;
        }

        const loadedWeeks = data.bootstrap.weeks;
        const manualAccessAt = data.bootstrap.nextWeekAvailableAt
          ? Date.parse(data.bootstrap.nextWeekAvailableAt)
          : null;
        const availableWeeks = selectAvailableScoringPeriods(loadedWeeks, {
          now: Date.parse(data.serverTime),
          nextWeekAvailableAt: manualAccessAt,
        }) as ScoringPeriod[];
        const initialWeek = requestedWeekId
          ? availableWeeks.find((period) => period.id === requestedWeekId) ??
            selectDefaultScoringPeriod(loadedWeeks)
          : selectDefaultScoringPeriod(loadedWeeks);

        if (!initialWeek) {
          dispatch({ type: "load-failed", loadId: boardRequestId.current, message: "The weekly schedule could not be loaded." });
          return;
        }

        serverClockOffset.current = Date.parse(data.serverTime) - Date.now();
        setCurrentTime(Date.parse(data.serverTime));
        kickoffVisibilityRefreshedGameIds.current = new Set(
          data.games
            .filter((game) => Date.parse(game.kickoffAt) <= Date.parse(data.serverTime))
            .map((game) => game.id),
        );
        const loadId = boardRequestId.current;
        startTransition(() => dispatch({ type: "bootstrap-loaded", loadId, weeks: loadedWeeks, nextWeekAvailableAt: manualAccessAt, week: initialWeek, board: data }));
      } catch (error) {
        // A loader that was set aside (the page left, or React's development mode starting it twice) says nothing: its late failure would
        // otherwise land on the Slate the newer load already filled, showing the games and "taking too long" together.
        if (disposed) return;
        if (error instanceof SessionUnavailableError) {
          window.location.replace("/login");
          return;
        }
        if (attempt < 2) {
          retrying = true;
          retryTimer = window.setTimeout(() => { retryTimer = null; void loadBoard(attempt + 1); }, 1_500);
          return;
        }
        dispatch({ type: "load-failed", loadId: boardRequestId.current, message: "The Slate is taking too long to load. Please try again." });
      } finally {
        window.clearTimeout(requestTimer);
        if (!disposed && !retrying) { const loadId = boardRequestId.current; startTransition(() => dispatch({ type: "load-finished", loadId })); }
      }
    }

    void loadBoard();

    return () => {
      disposed = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
    };
  }, [dispatch]);

  useEffect(() => {
    const refreshTime = window.setInterval(
      () => setCurrentTime(Date.now() + serverClockOffset.current),
      60_000,
    );
    return () => window.clearInterval(refreshTime);
  }, []);

  useEffect(() => {
    if (!week || isLoading || !clockSynchronized || games.length === 0) return;

    const requestId = boardRequestId.current;
    const dueGameIds = games
      .filter((game) => new Date(game.kickoffAt).getTime() <= currentTime && !kickoffVisibilityRefreshedGameIds.current.has(game.id))
      .map((game) => game.id);

    const refreshPublicVisibility = async (gameIds: string[]) => {
      gameIds.forEach((gameId) => kickoffVisibilityRefreshedGameIds.current.add(gameId));

      try {
        const response = await fetchWithSession(`/api/board?scoringPeriodId=${week.id}`);
        const data = (await response.json()) as BoardResponse;
        if (requestId !== boardRequestId.current) return;
        if (!response.ok) {
          gameIds.forEach((gameId) => kickoffVisibilityRefreshedGameIds.current.delete(gameId));
          return;
        }

        const serverTime = Date.parse(data.serverTime);
        if (!Number.isFinite(serverTime)) {
          gameIds.forEach((gameId) => kickoffVisibilityRefreshedGameIds.current.delete(gameId));
          return;
        }

        serverClockOffset.current = serverTime - Date.now();
        setCurrentTime(serverTime);
        dispatch({ type: "kickoff-refreshed", loadId: requestId, board: data });
      } catch {
        // The next minute tick retries a harmless read. Keep player drafts in
        // memory rather than resetting the entire Slate after a brief outage.
        gameIds.forEach((gameId) => kickoffVisibilityRefreshedGameIds.current.delete(gameId));
      }
    };

    if (dueGameIds.length) {
      void refreshPublicVisibility(dueGameIds);
      return;
    }

    const nextKickoff = games
      .map((game) => new Date(game.kickoffAt).getTime())
      .filter((kickoffAt) => kickoffAt > currentTime)
      .sort((left, right) => left - right)[0];
    if (!nextKickoff) return;

    // A small cushion lets the kickoff boundary settle server-side before the
    // public receipt is read. The same server clock governs both behaviors.
    const timer = window.setTimeout(
      () => void refreshPublicVisibility(games.filter((game) => new Date(game.kickoffAt).getTime() === nextKickoff).map((game) => game.id)),
      Math.max(nextKickoff - currentTime, 0) + 500,
    );
    return () => window.clearTimeout(timer);
  }, [clockSynchronized, currentTime, dispatch, games, isLoading, week]);

  return { currentTime, loadWeek, boardRequestId };
}
