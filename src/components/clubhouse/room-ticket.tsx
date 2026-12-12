"use client";

import { haptic } from "@/lib/haptics-client";
import Link from "next/link";
import { useLayoutEffect, useRef, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { Lamp, Logo, type LampState } from "@/components/clubhouse/lamps";
import { launchSpring } from "@/lib/springs";

/** One place on your ticket (see src/lib/clubhouse-ticket.js, where every state is decided). */
type TicketPlace = { team?: string; line?: string; label: string; note: string; state: LampState | "missed"; survivor?: boolean; champion?: boolean };
/** What the ticket shows, as `roomTicket` works it out. */
// Between seasons (src/lib/clubhouse-season.js) the ticket can carry its own heading, and say which room its stub opens (the Trophy Room in the off-season).
export type RoomTicketData = { places: TicketPlace[]; status: { label: string; text: string } | null; action: "PICK" | "VIEW" | "ROOM"; stub: string; title?: { week: string; name: string }; open?: "slate" | "trophies" };

/** A result keeps its score in one piece ("Lost" then "17–24"), so a narrow place breaks the line between the word and the score, never inside the score. */
function noteParts(note: string) {
  const at = note.indexOf(" ");
  return at > 0 && /\d/.test(note.slice(at)) ? <>{note.slice(0, at)} <span className="slip-score">{note.slice(at + 1)}</span></> : note;
}

/** A line as it is printed: a true minus sign. */
const printed = (line: string) => line.replace(/^-/, "−");

/**
 * Your ticket, pinned at the foot of every clubhouse screen: an admission ticket on cream card. The body names it (the week over
 * YOUR TICKET, in the Big Board's own lettering) and carries one place a pick in a single row, divided by hairlines: the team's logo with
 * its lamp at the logo's shoulder, the team and line, and the kickoff or how it came out. Survivor's place is its team's logo under the
 * word Survivor. A place still to fill is an empty ring, named; a place missed is a fainter one. Across a perforation the dark stub is
 * the one thing to press. One row always, so the ticket stays the same short height in a playoff round and never covers the room:
 * on a phone a round of five or six shows each place as its logo (or ring) and line alone; on a desktop each place lies on its side.
 */
export function RoomTicket({ ticket, week, savedAt = null, onOpen, href, tucked = false, onTuck }: { ticket: RoomTicketData; week: string; savedAt?: string | null; onOpen?: () => void; href?: string; tucked?: boolean; onTuck?: (tucked: boolean) => void }) {
  // Tucking it away (the real clubhouse): the arrow just above the ticket folds it to half its height (its heading put away, every pick
  // still on it) and the same arrow, turned the other way, opens it whole again. Pressing the ticket itself still opens your ticket.
  // The fold is one motion: the ticket's edge glides to its new height while each logo slides to where it now sits, the words fade
  // in place, and the heading fades as it goes (see `useTicketFold`).
  const slip = useRef<HTMLSpanElement>(null);
  const fold = useTicketFold(slip, tucked);
  const drag = useTicketDrag(tucked, (next) => { fold(); onTuck?.(next); });
  const dock = useRef<HTMLDivElement>(null);
  useClearOfTicket(dock, tucked);
  const { places } = ticket;
  // The heading's right side mirrors its left: a small word over what it says.
  // Nothing while picks are owed (the stub counts them); otherwise the week in a few words, or Saved with the time for a while after a save.
  const said = savedAt ? { label: "Saved", text: savedAt } : ticket.status;
  const status = said ? <span className={`slip-status${savedAt ? " is-saved" : ""}`}>{said.label ? <i>{said.label}</i> : null}<span>{said.text}</span></span> : null;
  const size = places.length >= 5 ? " is-many" : places.length === 4 ? " is-four" : "";
  const inside = (
    <span className={`slip${places.length > 3 ? " is-round" : ""}${tucked ? " is-tucked" : ""}`} ref={slip}>
      <span className="slip-body">
        <span className="slip-head"><span className="slip-title"><i>{ticket.title?.week ?? week}</i><b>{ticket.title?.name ?? "YOUR TICKET"}</b></span>{status}</span>
        <span className={`slip-places${size}`} style={{ ["--cols" as string]: places.length }}>
          {places.map((place, index) => (
            <span className={`slip-place is-${place.state}${place.survivor ? " is-survivor" : ""}${place.champion ? " is-champion" : ""}`} key={index} style={{ "--place": index } as CSSProperties}>
              <span className="slip-mark">
                {/* A champion (the off-season) has a gold medal in the logo's place, and no lamp: nothing left to light. */}
                {place.champion ? <span aria-hidden="true" className="slip-medal" /> : place.team ? <Logo eager team={place.team} /> : <span aria-hidden="true" className="slip-ring" />}
                {place.champion ? null : <Lamp state={place.state === "missed" ? "off" : place.state} survivor={place.survivor} />}
              </span>
              <span className="slip-words">
                {place.team && !place.survivor
                  ? <span className="slip-pick"><b>{place.team}</b> {printed(place.line ?? "")}</span>
                  : <span className="slip-pick is-label">{place.label}{place.survivor && place.team ? <span className="sr-only"> {place.team}</span> : null}</span>}
                <small>{noteParts(place.note)}</small>
              </span>
            </span>
          ))}
        </span>
      </span>
      <span aria-hidden="true" className="slip-stub">
        {ticket.stub ? <small>{ticket.stub}</small> : null}
        <b>{ticket.action}</b>
        <i />
      </span>
    </span>
  );
  const ticketButton = href ? <Link className="club-room-ticket" href={href} onClick={() => haptic("tick")}>{inside}</Link> : <button className="club-room-ticket" onClick={() => { haptic("tick"); onOpen?.(); }} type="button">{inside}</button>;
  if (!onTuck) return ticketButton;
  return (
    <div className={`club-ticket-dock${tucked ? " is-tucked" : ""}`} data-no-pull-refresh="" ref={dock} {...drag}>
      <button aria-expanded={!tucked} aria-label={tucked ? "Open up your ticket" : "Tuck your ticket away"} className="club-ticket-tab" onClick={() => { fold(); onTuck(!tucked); }} type="button">
        <svg aria-hidden="true" className="club-ticket-arrow" fill="none" height="10" viewBox="0 0 12 8" width="12"><path d="M1.5 1.75 6 6.25l4.5-4.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg>
      </button>
      {ticketButton}
    </div>
  );
}

/**
 * The room's labels stay clear of the ticket (owner, 2026-12-09: on a desktop the whole ticket covered the Bowl Pool plate): a label the
 * ticket would cover, wholly or in part, steps up until its foot is just above the ticket's tab, and steps back down when the ticket is
 * tucked away and no longer reaches it. Measured, so it holds at every window size.
 */
function useClearOfTicket(dock: RefObject<HTMLDivElement | null>, tucked: boolean) {
  useLayoutEffect(() => {
    const node = dock.current;
    if (!node) return;
    const clear = () => {
      const ticket = node.getBoundingClientRect();
      const top = node.querySelector(".club-ticket-tab")?.getBoundingClientRect().top ?? ticket.top;
      document.querySelectorAll<HTMLElement>(".club-room-plates, .club-room-spot > .club-room-tag, .club-room-bubble").forEach((label) => {
        label.style.removeProperty("translate");
        const box = label.getBoundingClientRect();
        const lift = Math.ceil(box.bottom - (top - 8));
        if (box.right > ticket.left && box.left < ticket.right && box.top < ticket.bottom && lift > 0) label.style.translate = `0 ${-lift}px`;
      });
    };
    clear();
    // Once the fold has finished, measure again: the ticket is its new height then.
    const later = window.setTimeout(clear, fold().duration + 40);
    const watch = new ResizeObserver(clear);
    watch.observe(node);
    window.addEventListener("resize", clear);
    return () => { window.clearTimeout(later); watch.disconnect(); window.removeEventListener("resize", clear); };
  }, [dock, tucked]);
}

/** How far a pull has to go before letting go tucks the ticket away (or opens it up again). */
const PULL = 36;
/** How far the ticket follows the finger before it starts to hold back: twice the pull, so the mark is passed well before it. */
const REACH = 72;

/**
 * Pulling the ticket (owner, 2026-12-03: pulled down, the ticket and its arrow tab "act disconnected"): the tab and the ticket are one
 * piece that follows the finger. Pull it down past PULL and let go to tuck it away; pull a tucked ticket up to open it again. The
 * phone ticks once as the pull passes the point where letting go will do it. Short of that, it settles back where it was. The other
 * way it gives a little and springs back. A pull is never a tap: the ticket does not open your ticket after one.
 */
function useTicketDrag(tucked: boolean, onPull: (tucked: boolean) => void) {
  const pull = useRef<{ id: number; y: number; moving: boolean; armed: boolean } | null>(null);
  const swallowClick = useRef(false);
  const place = (node: HTMLElement, offset: number, settle: boolean) => {
    const spring = launchSpring({ duration: 420, easing: "cubic-bezier(.32, .72, 0, 1)" });   // following a pull: the launch spring
    node.style.transition = settle ? `translate ${spring.duration}ms ${spring.easing}` : "none";
    node.style.translate = offset ? `0 ${offset}px` : "";
    // The arrow turns with the pull: from up (whole) toward down (tucked), or back, all the way over once letting go will do it.
    const turned = Math.min(1, Math.max(0, (tucked ? -offset : offset) / PULL));
    if (settle || !offset) node.style.removeProperty("--turn");
    // The arrow points the way the ticket will go (owner, 2026-12-11): down while whole, up while tucked, turning over as it is pulled.
    else node.style.setProperty("--turn", String(tucked ? 180 - 180 * turned : 180 * turned));
  };
  // The way it goes (down to tuck, up to open) follows the finger up to REACH, then gives a quarter as much, at most 20px more, so it never
  // leaves the screen however far the finger goes (owner, 2026-12-03: it could be dragged clear off the bottom). The other way gives a third
  // as much, at most 14px.
  const follow = (dy: number) => {
    const along = tucked ? -dy : dy;
    if (along < 0) return Math.sign(dy) * Math.min(14, Math.abs(dy) / 3);
    return Math.sign(dy) * (along <= REACH ? along : REACH + Math.min(20, (along - REACH) / 4));
  };
  return {
    onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
      if (!event.isPrimary || event.button !== 0) return;
      pull.current = { id: event.pointerId, y: event.clientY, moving: false, armed: false };
    },
    onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
      const now = pull.current;
      if (!now || now.id !== event.pointerId) return;
      const dy = event.clientY - now.y;
      if (!now.moving) {
        if (Math.abs(dy) < 6) return;
        now.moving = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        event.currentTarget.classList.add("is-pulling");
      }
      const armed = (tucked ? -dy : dy) >= PULL;
      if (armed !== now.armed) { now.armed = armed; if (armed) haptic("tick"); }
      place(event.currentTarget, follow(dy), false);
    },
    onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
      const now = pull.current;
      pull.current = null;
      if (!now || now.id !== event.pointerId || !now.moving) return;
      swallowClick.current = true;
      event.currentTarget.classList.remove("is-pulling");
      place(event.currentTarget, 0, true);
      if (now.armed) onPull(!tucked);
    },
    onPointerCancel(event: ReactPointerEvent<HTMLDivElement>) {
      if (pull.current?.moving) { event.currentTarget.classList.remove("is-pulling"); place(event.currentTarget, 0, true); }
      pull.current = null;
    },
    // A logo is a picture: pressed and moved, the browser would start dragging it and the pull would stop.
    onDragStart(event: ReactMouseEvent<HTMLDivElement>) { event.preventDefault(); },
    onClickCapture(event: ReactMouseEvent<HTMLDivElement>) {
      if (!swallowClick.current) return;
      swallowClick.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}

/** The fold's timing: one smooth deceleration, no overshoot (the curve iOS uses for its sheets). The fold changes the ticket's height,
 *  the heaviest kind of movement for a phone, so it keeps this short curve rather than a spring (owner, 2026-12-12: the springs felt choppy). */
const FOLD = { duration: 420, easing: "cubic-bezier(.32, .72, 0, 1)" };
const fold = () => FOLD;

type FoldStart = { height: number; marks: { x: number; y: number; w: number }[] };

/**
 * The ticket's fold, played by measuring (FLIP): `fold()` notes where everything is just before the switch; once the new layout is in,
 * each piece starts from where it was and glides to where it is. Positions are taken from the slip's own corner, so a logo rides with
 * the ticket's edge as it moves. Nothing plays as the page opens, and nothing at all with reduced motion.
 */
function useTicketFold(slip: RefObject<HTMLSpanElement | null>, tucked: boolean) {
  const start = useRef<FoldStart | null>(null);
  useLayoutEffect(() => {
    const from = start.current;
    start.current = null;
    const node = slip.current;
    if (!from || !node || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Every position is read before anything moves: once the height starts playing, the layout under it is mid-fold.
    const box = node.getBoundingClientRect();
    const marks = [...node.querySelectorAll<HTMLElement>(".slip-mark")].map((mark) => ({ mark, now: mark.getBoundingClientRect() }));
    node.animate([{ height: `${from.height}px`, overflow: "hidden" }, { height: `${box.height}px`, overflow: "hidden" }], fold());
    marks.forEach(({ mark, now }, index) => {
      const was = from.marks[index];
      if (!was) return;
      const dx = was.x - (now.left - box.left);
      const dy = was.y - (now.top - box.top);
      const scale = now.width ? was.w / now.width : 1;
      mark.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${scale})`, transformOrigin: "0 0" }, { transform: "none", transformOrigin: "0 0" }], fold());
    });
    node.querySelectorAll<HTMLElement>(".slip-words").forEach((words) => {
      words.animate([{ opacity: 0, transform: tucked ? "translateX(-6px)" : "translateY(4px)" }, { opacity: 1, transform: "none" }], { ...fold(), delay: tucked ? 130 : 90, fill: "backwards" });
    });
    const head = node.querySelector<HTMLElement>(".slip-head");
    head?.animate(tucked ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1 }], tucked ? { duration: 110, easing: "ease-out" } : { ...fold(), delay: 140, fill: "backwards" });
  }, [slip, tucked]);
  return () => {
    const node = slip.current;
    if (!node) return;
    const box = node.getBoundingClientRect();
    const marks = [...node.querySelectorAll<HTMLElement>(".slip-mark")].map((mark) => {
      const rect = mark.getBoundingClientRect();
      return { x: rect.left - box.left, y: rect.top - box.top, w: rect.width };
    });
    start.current = { height: box.height, marks };
  };
}
