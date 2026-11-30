"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import type { YearPick } from "@/components/clubhouse/big-board";
import type { Room } from "@/components/clubhouse/use-room-read";
import type { SlateResponse, StandingsResponse } from "@/lib/api-contracts";
import { fetchWithSession, SessionUnavailableError } from "@/lib/auth-session";
import { realBoardView } from "@/lib/board-view.js";
import { selectDefaultScoringPeriod } from "@/lib/scoring-period.js";
import { currentSeasonYear } from "@/lib/season";
import { useStableCallback } from "@/lib/use-stable-callback";

/**
 * Looking back from the board's sheet: another week of this season, or any week of an earlier one chosen from the year list. One choice
 * turns all four tabs; `startOver` (opening the sheet from the room) brings it back to this season's week.
 */
export function useSeasonLookBack(room: Room | null, newBoard: boolean, guarded: (go: () => void) => void) {
  // Another week on the Big Board: that week's Slate, and every player's wins added up through it. With `year`, an earlier season chosen from the
  // year list: its Standings read (`home`) too, which Survivor and the Big Board's names come from.
  const [lookBack, setLookBack] = useState<{ weekId: string; board: SlateResponse; totals: Record<string, number>; year?: number; home?: StandingsResponse } | null>(null);
  // Only the latest choice of year or week lands: a slower read from an earlier choice (or from before the sheet was put away) never paints over it.
  const choice = useRef(0);
  const view = useMemo(() => (room && newBoard ? realBoardView({ home: lookBack?.home ?? room.home, board: lookBack?.board ?? room.board }, { weekId: lookBack?.weekId ?? null, totals: lookBack?.totals ?? null, past: Boolean(lookBack?.year) }) : null), [room, newBoard, lookBack]);
  /** A week's board and the pool's running wins through it (a past season's when `year` is given), or null when either read fails. */
  const readWeek = async (weekId: string | null, year?: number) => {
    const season = year ? `&season=${year}` : "";
    const response = await fetchWithSession(`/api/board?bootstrap=1${season}${weekId ? `&week=${encodeURIComponent(weekId)}` : ""}`, { cache: "no-store" });
    if (!response.ok) return null;
    const board = await response.json() as SlateResponse;
    // A past season opens on its last regular week, as the server chose it.
    const shown = weekId ?? (board.bootstrap?.weeks ?? []).filter((week) => week.period_type === "regular").at(-1)?.id ?? null;
    if (!shown) return null;
    const totals = await fetchWithSession(`/api/board-totals?week=${encodeURIComponent(shown)}`, { cache: "no-store" });
    if (!totals.ok) return null;
    return { weekId: shown, board, totals: ((await totals.json()) as { totals?: Record<string, number> }).totals ?? {} };
  };
  // The Big Board opens on this week; choosing another week reads that week from the Slate (the default week is the room's own read).
  const chooseWeek = useStableCallback(async (weekId: string) => {
    const current = room ? selectDefaultScoringPeriod(room.board.bootstrap?.weeks ?? [])?.id : null;
    if (!room || weekId === (lookBack?.weekId ?? current)) return;
    const year = lookBack?.year;
    const mine = ++choice.current;
    if (!year && weekId === current) { setLookBack(null); return; }
    try {
      // The week's own games and picks, and the pool's running wins through it: the board shows the pool as it stood when that week ended.
      const week = await readWeek(weekId, year);
      if (week && mine === choice.current) setLookBack({ ...week, ...(year ? { year, home: lookBack?.home } : {}) });
    } catch (reason) {
      if (reason instanceof SessionUnavailableError) window.location.replace("/login");
    }
  });
  // The season the sheet shows: this one, or an earlier one chosen from the year list (every season the pool has run, newest first). One
  // choice turns all four tabs; opening the sheet from the room starts it on this season again.
  const thisYear = room?.home.seasonYear ?? currentSeasonYear();
  const chooseYear = useStableCallback(async (year: number) => {
    if (!room || year === (lookBack?.year ?? thisYear)) return;
    const mine = ++choice.current;
    if (year === thisYear) { setLookBack(null); return; }
    try {
      const [homeResponse, week] = await Promise.all([fetchWithSession(`/api/home?season=${year}`, { cache: "no-store" }), readWeek(null, year)]);
      if (!homeResponse.ok || !week || mine !== choice.current) return;
      setLookBack({ ...week, year, home: await homeResponse.json() as StandingsResponse });
    } catch (reason) {
      if (reason instanceof SessionUnavailableError) window.location.replace("/login");
    }
  });
  const yearPick: YearPick = { year: lookBack?.year ?? thisYear, years: room?.home.seasons?.length ? room.home.seasons : [thisYear], onYear: (year) => guarded(() => void chooseYear(year)) };
  const startOver = useCallback(() => { choice.current += 1; setLookBack(null); }, []);
  return { lookBack, view, chooseWeek, chooseYear, yearPick, startOver };
}
