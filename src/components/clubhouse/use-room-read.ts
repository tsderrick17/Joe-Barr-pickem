"use client";

import { useEffect, useRef, useState } from "react";
import { reloadForNewRelease } from "@/lib/app-release.js";
import { PULL_REFRESH_EVENT } from "@/components/pull-to-refresh";
import type { RoomFeed } from "@/components/clubhouse/room-boards";
import type { RoomTicketData } from "@/components/clubhouse/room-ticket";
import type { SlateResponse, StandingsResponse } from "@/lib/api-contracts";
import { fetchWithSession, SessionUnavailableError } from "@/lib/auth-session";
import { clubhouseFeed } from "@/lib/clubhouse-feed.js";
import { selectDefaultScoringPeriod } from "@/lib/scoring-period.js";
import { useStableCallback } from "@/lib/use-stable-callback";

const REFRESH_MS = 5 * 60_000;       // as often as the Standings itself reads again
const RETURN_GAP_MS = 30_000;        // coming back to the app sooner than this reads nothing new
// A first read that fails or stalls (each read gives up after 15 seconds, see auth-session.ts) is tried again by itself after these waits
// before the room says it could not load; the loading football never spins forever (owner, 2026-12-12).
const FIRST_READ_RETRY_MS = [1_000, 4_000];

export type Room = { feed: RoomFeed; ticket: RoomTicketData | null; home: StandingsResponse; board: SlateResponse };

/**
 * Every player's wins as they stood a week ago, for the Big Board's ▲▼: through last week once this week has a graded game, else through
 * the week before (so the arrows show last week's moves until this week's games start to count). Regular season only; any failure just
 * leaves the arrows off.
 */
/** A finished week's totals never change, so each is read once per visit. */
const totalsByWeek = new Map<string, Promise<Record<string, number> | null>>();
async function standingsBefore(board: SlateResponse): Promise<Record<string, number> | null> {
  const weeks = (board.bootstrap?.weeks ?? []).filter((week) => week.period_type === "regular").sort((a, b) => a.display_order - b.display_order);
  const current = selectDefaultScoringPeriod(board.bootstrap?.weeks ?? []);
  const at = current && current.period_type === "regular" ? weeks.findIndex((week) => week.id === current.id) : -1;
  if (at < 0) return null;
  const graded = (board.games ?? []).some((game) => game.status === "final");
  const base = weeks[at - (graded ? 1 : 2)];
  if (!base) return null;
  const known = totalsByWeek.get(base.id);
  if (known) return known;
  const read = (async () => {
    try {
      const response = await fetchWithSession(`/api/board-totals?week=${encodeURIComponent(base.id)}`, { cache: "no-store" });
      if (!response.ok) return null;
      return ((await response.json()) as { totals?: Record<string, number> }).totals ?? null;
    } catch {
      return null;
    }
  })();
  totalsByWeek.set(base.id, read);
  const totals = await read;
  if (!totals) totalsByWeek.delete(base.id);   // a failed read is tried again next time
  return totals;
}

/**
 * The room's one read (the Standings' and the Slate's own), and when it is read again: on a pull-down refresh (which blinks every lit lamp
 * once when it is in), when the app comes back to the front after a while, and every five minutes while the room itself is on screen.
 */
export function useRoomRead(access: string, paneOpen: boolean) {
  const [room, setRoom] = useState<Room | null>(null);
  const [error, setError] = useState("");
  // Each pull-down refresh that finishes blinks every lit lamp once, so a refresh is never silent (the page's own timed reads stay quiet).
  const [blinks, setBlinks] = useState(0);
  const lastRead = useRef(0);
  // `fresh`: a read on coming back to the app or pulling down, when a newer build than the one on screen loads the page fresh instead.
  const read = useStableCallback(async (first: boolean, fresh = false): Promise<void> => {
    for (let tries = 0; ; tries += 1) {
      try {
        // The Slate's read needs a week: bootstrap=1 asks for the default week, as the Slate itself does on first load.
        const [homeResponse, boardResponse] = await Promise.all([fetchWithSession("/api/home"), fetchWithSession("/api/board?bootstrap=1")]);
        if (fresh && reloadForNewRelease(homeResponse)) return;
        const home = await homeResponse.json() as StandingsResponse;
        if (!homeResponse.ok) throw new Error(home.error ?? "The clubhouse could not be loaded.");
        // Without the week's games the room still opens: the standings on the Big Board, the games board dark, no ticket.
        const board = boardResponse.ok ? await boardResponse.json() as SlateResponse : { games: [], myPicks: [], serverTime: home.serverTime } as unknown as SlateResponse;
        lastRead.current = Date.now();
        // The room is drawn at once; last week's totals (only the Big Board's ▲▼ use them) follow, and are asked for once a visit.
        const ready = totalsByWeek.size > 0 ? null : clubhouseFeed({ home, board, before: null });
        if (ready) setRoom({ ...(ready as Omit<Room, "home" | "board">), home, board });
        const before = await standingsBefore(board);
        setRoom({ ...(clubhouseFeed({ home, board, before }) as Omit<Room, "home" | "board">), home, board });
        setError("");
        return;
      } catch (reason) {
        if (reason instanceof SessionUnavailableError) { window.location.replace("/login"); return; }
        // A later read that fails leaves the room as it was; only the first one has nothing to show, and is tried again before saying so.
        if (!first) return;
        if (tries >= FIRST_READ_RETRY_MS.length) { setError("The clubhouse could not be loaded. Check your connection and try again."); return; }
        await new Promise((resolve) => window.setTimeout(resolve, FIRST_READ_RETRY_MS[tries]));
      }
    }
  });

  useEffect(() => { if (access === "allowed") void read(true); }, [access, read]);
  // Pulling down to refresh reads the room again in place (no reload, no loading screen): the chain stays down until it is in.
  useEffect(() => {
    const refresh = (event: Event) => {
      event.preventDefault();
      const done = read(false, !paneOpen);   // never reloads under an open pop-up (picks there may not be sent yet)
      (event as CustomEvent<{ done: Promise<void> | null }>).detail.done = done;
      void done.then(() => setBlinks((count) => count + 1));
    };
    window.addEventListener(PULL_REFRESH_EVENT, refresh);
    return () => window.removeEventListener(PULL_REFRESH_EVENT, refresh);
  }, [read, paneOpen]);

  // The room is read again when the app returns to the front after a while, and every five minutes while the room itself is what is on
  // screen. (A pick sent from the ticket reads it again straight away; closing a pop-up that changed nothing does not.)
  useEffect(() => {
    if (access !== "allowed" || paneOpen) return;
    const timer = window.setInterval(() => void read(false), REFRESH_MS);
    const back = () => { if (document.visibilityState === "visible" && Date.now() - lastRead.current > RETURN_GAP_MS) void read(false, true); };
    document.addEventListener("visibilitychange", back);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", back); };
  }, [access, paneOpen, read]);
  return { room, error, blinks, read };
}
