"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { unzoom } from "@/lib/unzoom";
import { useRouter } from "next/navigation";
import { Sheet } from "@/components/commissioner/wheel-parts";
import type { BowlRead } from "@/lib/bowl-ticket-view.js";
import { BoardPopup, BowlPopup, ClubChat, prefetchBowlPool, prefetchPoolChat, prefetchTrophyRoom, DeckTabs, savedTime, SurvivorPopup, TicketPanel, TrophyPopup, UnsentPicks, type DeckTab } from "@/components/clubhouse/popups";
import { Constitution } from "@/components/clubhouse/constitution";
import { RoomScene, warmRoomPicture } from "@/components/clubhouse/room-scene";
import { RoomTicket } from "@/components/clubhouse/room-ticket";
import { FootballLoadingScreen } from "@/components/football-loader";
import SeasonSnapshot, { snapshotRefreshKey } from "@/components/season-snapshot";
import { boardViewSupported } from "@/lib/board-view.js";
import { bowlChartReady, bowlSnapshot } from "@/lib/chalkboard.js";
import { bowlPlateNews, bowlTickerGames, mergeTicker } from "@/lib/clubhouse-feed.js";
import { paneForHref, paneFromHash, setClubhouseMode } from "@/lib/clubhouse-mode.js";
import { useRoomRead } from "@/components/clubhouse/use-room-read";
import { useSeasonLookBack } from "@/components/clubhouse/use-season-look-back";
import { useTicketTuck } from "@/components/clubhouse/ticket-tuck";
import { useUnsentGuard } from "@/components/clubhouse/use-unsent-guard";
import { useClubhouseAccess } from "@/lib/use-commissioner-access";

/**
 * The clubhouse: another way to live in the same site, for the Commissioner only for now.
 *
 * One screen that never scrolls. The room is the front door; everything else is a pop-up over it, showing the new views on the pool's real data:
 *  - the Big Board and Survivor's spots open the Big Board (everyone's picks, and the ticket that sends yours), the games board / Your picks /
 *    the ticket open the same board with the ticket ready (a playoff round too: a pick for every game, and the race to catch the
 *    leader), the Survivor spot the Survivor table, the trophy the Trophy Room (trophies, plaques, records), the constitution the rules,
 *    the Bowl Pool's spot the Bowl ticket (picks and standings); the chat is a sheet. Only a week the new board does not cover opens the
 *    classic page, in place;
 *  - each open pop-up has its own address (#slate...), so the phone's back gesture closes it, a reload brings it back, and a link to another
 *    page (the header's, or one inside a pop-up) opens that page's pop-up in place rather than leaving the screen;
 *  - the room's boards and ticket come from one read (the Standings' and the Slate's own), which is read again whenever a pop-up is closed
 *    or a pick is sent (so a pick shows in the ticket's lamps at once), when the app comes back to the front, and every five minutes.
 * It can never show more than the classic pages do, and a pick sent here is the very same pick (the same POST the Slate makes).
 */

type Pane = "standings" | "slate" | "survivor" | "trophies" | "bowl" | "rules" | "notifications" | "snapshot" | "app" | "commissioner" | "treasurer";
const SPOT_PANE: Record<string, Pane> = { board: "standings", survivor: "survivor", sportsbook: "slate", picks: "slate", trophies: "trophies", bowl: "bowl", constitution: "rules", notify: "notifications", chalkboard: "snapshot", chalkface: "snapshot" };
const TITLE: Record<Pane, string> = { standings: "The Big Board", slate: "Your ticket", survivor: "Survivor", trophies: "Trophy Room", bowl: "Bowl Pool", rules: "Rulebook", notifications: "Notifications", snapshot: "Season Snapshot", app: "Get the app", commissioner: "Commissioner", treasurer: "Treasurer" };
// Notifications (the app, phone notifications, the email plan) is kept out of the room's first load and read ahead once the room is up.
const ClubNotifications = dynamic(() => import("@/components/clubhouse/notifications").then((module) => module.ClubNotifications));
// The Commissioner's wheel and the Treasurer (from the name menu; they drop down from the top) are loaded only when opened.
const ClubCommissioner = dynamic(() => import("@/components/clubhouse/commissioner-drop").then((module) => module.ClubCommissioner));
const ClubTreasurer = dynamic(() => import("@/components/clubhouse/commissioner-drop").then((module) => module.ClubTreasurer));
// Get the app (from the name menu: picture steps for this phone) likewise.
const ClubGetTheApp = dynamic(() => import("@/components/clubhouse/get-the-app").then((module) => module.ClubGetTheApp));
// The board's panes: one sheet with a switch on top (Big Board, your Ticket, then Survivor or the Bowl Pool by the time of year).
const DECK: Pane[] = ["standings", "slate", "survivor", "bowl"];
// The classic pages, loaded the first time they are opened: any week the new board does not cover.
const PAGES: Record<"standings" | "slate", ReturnType<typeof dynamic>> = {
  standings: dynamic(() => import("@/app/page")),
  slate: dynamic(() => import("@/app/board/page")),
};


export default function ClubhousePage() {
  const { access, retry: retryAccess } = useClubhouseAccess();   // the Commissioner and the clubhouse beta's players
  const router = useRouter();
  const [chatOpen, setChatOpen] = useState(false);
  const [pane, setPane] = useState<Pane | null>(null);
  const paneRef = useRef<Pane | null>(null);   // the pop-up that is current, so a pop-up closing under a newer one does not close that one
  useEffect(() => { paneRef.current = pane; }, [pane]);
  const { room, error, blinks, read } = useRoomRead(access, pane !== null);
  const { unsentRef, holdUnsent, asking, setAsking, askingRef, sendingUnsent, setSendingUnsent, guarded, deckClose, holdDeck } = useUnsentGuard();
  // Which pop-up is open: the new views, or (a week the new board does not cover) the classic page in place.
  const newBoard = room ? boardViewSupported(room.home, room.board) : false;
  const { lookBack, view, chooseWeek, yearPick, startOver } = useSeasonLookBack(room, newBoard, guarded);
  // When each week's picks were last saved here, for the Big Board's bar ("Saved at 7:42 PM").
  const [savedAt, setSavedAt] = useState<{ weekId: string; time: string } | null>(null);
  const openedHere = useRef(false);   // this pane was opened from the room in this visit, so closing it is one step back
  const main = useRef<HTMLElement>(null);
  const bar = useRef<HTMLElement>(null);
  const [frame, setFrame] = useState({ top: 0, bar: 0 });

  // One screen, no scrolling: the page holds still; each open page scrolls inside itself.
  useEffect(() => {
    const { documentElement: html, body } = document;
    const before = [html.style.overflow, body.style.overflow];
    html.style.overflow = "hidden"; body.style.overflow = "hidden";
    return () => { html.style.overflow = before[0]; body.style.overflow = before[1]; };
  }, []);

  // Not let in (or the account could not be read): the switch goes down on this device, so the Standings do not send them straight back.
  useEffect(() => { if (access === "denied") { setClubhouseMode(false); router.replace("/"); } }, [access, router]);

  // The room's picture starts down as the page opens, alongside the sign-in check and the pool's reads.
  useEffect(() => { warmRoomPicture(); }, []);

  // The open page is part of the address: #slate. Back closes it, a reload reopens it.
  useEffect(() => {
    const sync = () => {
      const next = paneFromHash(window.location.hash) as Pane | null;
      // The back gesture away from a ticket with picks waiting: stay on it and ask; leaving goes back after all.
      const current = paneRef.current;
      if (current && next !== current && (unsentRef.current || askingRef.current)) {
        window.history.pushState(null, "", `/clubhouse#${current}`);
        if (!askingRef.current) setAsking({ go: () => window.history.back() });
        return;
      }
      setPane(next);
      if (window.location.hash === "#chat") setChatOpen(true);   // #chat opens the chat
    };
    sync();
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    return () => { window.removeEventListener("popstate", sync); window.removeEventListener("hashchange", sync); };
  }, [askingRef, setAsking, unsentRef]);

  // The room read on screen when the chat was last closed: the envelope stays off until the next read (which already knows the chat was read).
  const [readAtClose, setReadAtClose] = useState<object | null>(null);
  const closeChat = useCallback(() => { setChatOpen(false); setReadAtClose(room); if (window.location.hash === "#chat") window.history.replaceState(null, "", "/clubhouse"); }, [room]);
  // Which side your ticket opens on: Pick'em, or Survivor when the Survivor table's Pick button opened it (only for that one opening).
  const [ticketStart, setTicketStart] = useState<"pickem" | "survivor">("pickem");
  const show = useCallback((next: Pane, start: "pickem" | "survivor" = "pickem") => {
    unzoom();   // a pop-up opened while pinch-zoomed on the room would open zoomed too
    setChatOpen(false);
    setTicketStart(start);
    if (paneFromHash(window.location.hash)) window.history.replaceState(null, "", `/clubhouse#${next}`);   // page to page: still one step back to the room
    else { window.history.pushState(null, "", `/clubhouse#${next}`); openedHere.current = true; startOver(); }   // opened from the room: the board starts on this season's week, whatever was chosen last time
    setPane(next);
  }, [startOver]);
  const close = useCallback(() => {
    if (openedHere.current) { openedHere.current = false; window.history.back(); }
    else { window.history.replaceState(null, "", "/clubhouse"); setPane(null); }
  }, []);

  // A link to another real page opens it in place (the header's links, and the links inside the open pages); the light switch and links
  // out of the clubhouse (the profile, the Commissioner's pages) behave as links do.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.classList.contains("view-switch") || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      const next = paneForHref(link.getAttribute("href") ?? "", window.location.origin) as Pane | null;
      if (!next) return;
      event.preventDefault();
      event.stopPropagation();
      show(next);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [show]);

  useEffect(() => {
    if (!pane) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && !document.querySelector("dialog[open]")) close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pane, close]);

  // An open page starts exactly where the room does (under the whole header, not just its sticky part), and the Slate's own sticky
  // receipt bar rides just under the way back, not under the header it never sees.
  useLayoutEffect(() => {
    const measure = () => setFrame({ top: Math.round((main.current?.getBoundingClientRect().top ?? 0) + window.scrollY), bar: bar.current?.offsetHeight ?? 0 });
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [room, pane]);

  const shown: Pane | null = pane;
  // Your ticket tucked away to half its height, or whole: remembered on this device.
  const [ticketTucked, tuckTicket] = useTicketTuck();
  const popup = (...panes: Pane[]) => Boolean(shown && panes.includes(shown) && (shown === "standings" || shown === "slate" ? newBoard : true));
  const classic: "standings" | "slate" | null = shown === "standings" || shown === "slate" ? (newBoard ? null : shown) : null;
  // The board's sheet: which pane it shows, and its switch, always all four: the Bowl Pool, Survivor, the Big Board and Ticket.
  const deck: Pane | null = shown && DECK.includes(shown) && popup(shown) && (shown === "survivor" || shown === "bowl" || view) ? shown : null;
  // Bowl Pool, Survivor, the Big Board, then your Ticket at the right (owner, 2026-11-28: Ticket and Big Board swapped).
  const tabs: DeckTab[] = [{ pane: "bowl", label: "Bowl Pool" }, { pane: "survivor", label: "Survivor" }, ...(view ? [{ pane: "standings", label: "Big Board" }, { pane: "slate", label: "Ticket" }] : [])];
  // The Bowl Pool's read, fetched ahead once its spot is in the room, so its ticket opens already full.
  const bowlInRoom = Boolean(room?.feed.bowl);
  const [bowlRead, setBowlRead] = useState<BowlRead>(null);
  useEffect(() => { if (bowlInRoom) void prefetchBowlPool().then(setBowlRead); }, [bowlInRoom]);
  // Out of bowl season the room does not need the Bowl Pool, but its tab sits beside the ticket and Survivor: read it ahead as soon as
  // any of those pop-ups opens, so the Bowl Pool tab opens already full instead of on "Loading".
  const deckOpen = Boolean(shown && DECK.includes(shown));
  useEffect(() => { if (deckOpen && !bowlInRoom) void prefetchBowlPool(); }, [deckOpen, bowlInRoom]);
  // The chalkboard in the room is a still chalk drawing; tapping it opens the Season Snapshot, which reads its chart when it opens, for
  // everyone who can see it on the Standings (the Commissioner, and every player once Week 6 has settled); once 10 bowls are final it
  // gains the Bowl Pool's chart, from the Bowl Pool's read above.
  const snapshotOpen = Boolean(room?.home.seasonSnapshotReleased);   // on everyone's schedule, the Commissioner's too
  const snapshotKey = room ? snapshotRefreshKey(room.home.rows) : "";
  const snapshotPlayers = useMemo(() => (room?.home.rows ?? []).map((row) => ({ id: row.id, firstName: row.firstName, wins: row.wins, eliminated: row.playoffEliminated })), [room]);
  // The Bowl Pool's chart joins once its first 10 bowls are final.
  const bowlChart = useMemo(() => (bowlInRoom && bowlRead && bowlChartReady(bowlRead) ? bowlSnapshot(bowlRead) : null), [bowlInRoom, bowlRead]);
  // In bowl season the room's ticker carries the bowls too: today's NFL games, today's bowls, then the rest sprinkled through each other.
  const roomFeed = useMemo(() => {
    if (!room) return null;
    if (!room.feed.bowl || !bowlRead) return room.feed;
    const now = Date.parse(room.board.serverTime ?? room.home.serverTime ?? new Date().toISOString());
    // The Bowl Pool's plate says what you have left to do there: claim a seat, or how many bowls to pick. It is the poker table's own
    // plate once Survivor is over, or the second plate under Survivor's while Survivor is still being played.
    const plate = bowlPlateNews(bowlRead, room.home.viewerPlayerId ?? null, now);
    return { ...room.feed, games: mergeTicker(room.feed.games, bowlTickerGames(bowlRead, now), now), ...(plate ? { news: { ...room.feed.news, [room.feed.survivorActive ? "bowl" : "survivor"]: plate } } : {}) };
  }, [room, bowlRead]);
  const shownFeed = useMemo(() => {
    const feed = roomFeed ?? room?.feed;
    if (!feed || !room || !feed.mail) return feed;
    return chatOpen || room === readAtClose ? { ...feed, mail: false } : feed;
  }, [roomFeed, room, chatOpen, readAtClose]);
  // The Trophy Room and the chat too, once the room is up.
  const roomUp = Boolean(room);
  // The chat and the Trophy Room are read ahead once the room has settled (not while it is still loading), so each opens already full;
  // the Trophy Room's read (the pool's whole history, the heaviest) is also kept by the browser for five minutes.
  useEffect(() => {
    if (!roomUp) return;
    // Notifications too (owner, 2026-12-13: it was slow to pop up): its code and the player's choices, so it opens already filled in.
    const timer = window.setTimeout(() => {
      void prefetchPoolChat(); void prefetchTrophyRoom();
      void import("@/components/clubhouse/notifications").then((module) => module.prefetchNotificationChoices()).catch(() => undefined);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [roomUp]);
  const leave = (...panes: Pane[]) => { if (paneRef.current && panes.includes(paneRef.current)) close(); };

  // The poker table is the Bowl Pool's in bowl season (once Survivor is no longer being played).
  const paneOfSpot = (spot: string): Pane | null => (spot === "survivor" && room && !room.feed.survivorActive && room.feed.bowl ? "bowl" : SPOT_PANE[spot] ?? null);

  // Never a football that spins forever: when the account or the room could not be read after a few tries, say so, with a way to try again.
  const stalled = access === "unreachable" ? "The clubhouse could not be loaded. Check your connection and try again." : error;
  if (stalled) return <main className="clubhouse-page"><p className="dash-error" role="alert">{stalled} <button className="dash-retry" onClick={() => { if (access === "unreachable") retryAccess(); else void read(true); }} type="button">Try again</button></p></main>;
  if (!room) return <FootballLoadingScreen background="bg-(color:--themed-bg-18) text-(color:--themed-text-18)" />;
  return (
    <main aria-label="Clubhouse" className={`clubhouse-page${blinks ? ` is-blink-${blinks % 2}` : ""}`} ref={main}>
      <RoomScene feed={shownFeed ?? room.feed} full hrefFor={(spot) => (spot === "chat" || spot === "bottles" ? "#chat" : paneOfSpot(spot) ? `#${paneOfSpot(spot)}` : null)} onSpot={(spot) => { if (spot === "chat" || spot === "bottles") setChatOpen(true); else if (paneOfSpot(spot)) show(paneOfSpot(spot)!); }} />
      <Sheet bare onClose={closeChat} open={chatOpen} title="Pool chat"><ClubChat onHide={closeChat} open={chatOpen} /></Sheet>
      {room.ticket ? <RoomTicket onOpen={() => show(room.ticket?.open ?? "slate")} onTuck={tuckTicket} tucked={ticketTucked} savedAt={savedAt && savedAt.weekId === view?.weekId ? savedAt.time : null} ticket={room.ticket} week={room.feed.week} /> : null}
      {deck ? <Sheet bare closeSignal={deckClose} guard={holdDeck} onClose={() => { unsentRef.current = null; leave(...DECK); }} open title={TITLE[deck]}>
        {tabs.length > 1 ? <DeckTabs current={deck} onChoose={(next) => guarded(() => show(next as Pane))} tabs={tabs} /> : null}
        {deck === "standings" && view ? <BoardPopup onOpenTicket={() => show("slate")} onWeek={(weekId) => void chooseWeek(weekId)} savedAt={savedAt && savedAt.weekId === view.weekId ? savedAt.time : null} view={view} year={yearPick} /> : null}
        {deck === "slate" && view ? <TicketPanel onChanged={() => read(false)} onDirty={holdUnsent} onSaved={() => { unsentRef.current = null; if (view.weekId) setSavedAt({ weekId: view.weekId, time: savedTime() }); }} onSent={() => show("standings")} onWeek={(weekId) => guarded(() => void chooseWeek(weekId))} startOn={ticketStart} view={view} year={yearPick} /> : null}
        {deck === "survivor" ? <SurvivorPopup home={lookBack?.home ?? room.home} onPick={view?.survivor.playing ? () => show("slate", "survivor") : undefined} year={yearPick} /> : null}
        {deck === "bowl" ? <BowlPopup key={yearPick.year} onDirty={holdUnsent} viewerPlayerId={room.home.viewerPlayerId ?? null} year={yearPick} /> : null}
      </Sheet> : null}
      {asking ? <UnsentPicks
        bowl={deck === "bowl"}
        busy={sendingUnsent}
        onDrop={() => { const { go } = asking; unsentRef.current = null; setAsking(null); go(); }}
        onSend={() => {
          const send = unsentRef.current;
          if (!send) { const { go } = asking; setAsking(null); go(); return; }
          setSendingUnsent(true);
          void send().then((saved) => {
            setSendingUnsent(false);
            const { go } = asking;
            setAsking(null);
            // Saved: carry on to wherever the player was going. Not saved: back to the ticket, which says why.
            if (saved) { unsentRef.current = null; go(); }
          });
        }}
        onStay={() => setAsking(null)}
      /> : null}
      {popup("snapshot") ? <Sheet bare onClose={() => leave("snapshot")} open title="Season Snapshot"><div className="club-snapshot is-chalkboard pickem-ledger">
        {snapshotOpen || bowlChart ? <SeasonSnapshot active bowl={bowlChart} chalk isPlayoff={room.home.isPlayoff} refreshKey={snapshotKey} standings={snapshotPlayers} viewerId={room.home.viewerPlayerId ?? null} /> : <p className="season-snapshot-message">The Season Snapshot opens once every Week 6 pick has settled.</p>}
      </div><div aria-hidden="true" className="club-chalk-tray"><i className="is-stick is-white" /><i className="is-stick is-orange" /><i className="is-stick is-sky" /><i className="is-stick is-pink" /><i className="is-stick is-lime" /><i className="is-stick is-green" /><i className="is-stick is-violet" /><i className="is-eraser" /></div></Sheet> : null}
      {popup("trophies") ? <Sheet bare onClose={() => leave("trophies")} open title="Trophy Room"><TrophyPopup /></Sheet> : null}
            {popup("rules") ? <Sheet bare onClose={() => leave("rules")} open title="Rulebook"><Constitution /></Sheet> : null}
      {popup("notifications") ? <Sheet bare onClose={() => leave("notifications")} open title="Notifications"><ClubNotifications /></Sheet> : null}
      {popup("app") ? <Sheet bare onClose={() => leave("app")} open title="Get the app"><ClubGetTheApp /></Sheet> : null}
      {popup("commissioner") && room.home.isCommissioner ? <Sheet bare fromTop onClose={() => leave("commissioner")} open title="Commissioner"><ClubCommissioner /></Sheet> : null}
      {popup("treasurer") && room.home.isCommissioner ? <Sheet bare fromTop onClose={() => leave("treasurer")} open title="Treasurer"><ClubTreasurer /></Sheet> : null}
      {classic ? <section aria-label="Standings" className="clubhouse-pane" style={{ top: frame.top, ["--site-nav-height" as string]: `${frame.bar}px` }}>
        <header className="club-room-bar" ref={bar}>
          <button className="club-room-back" onClick={close} type="button"><span aria-hidden="true">‹</span> Back to Clubhouse</button>
          <h3>{classic === "slate" ? "The Slate" : TITLE[classic]}</h3>
        </header>
        {(() => { const Page = PAGES[classic]; return <Page />; })()}
      </section> : null}
    </main>
  );
}
