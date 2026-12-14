"use client";

import { haptic } from "@/lib/haptics-client";
import { useEffect, useRef, type ReactNode } from "react";
import { WheelIcon } from "@/components/commissioner/wheel-icons";
import { slideFrom, springFrom, springUp, stretch, unstretch } from "@/lib/springs";

export type SpokeState = "ok" | "warn" | "bad" | "idle";

/** What a status ring says, for anyone who cannot see its colour. */
export const STATE_WORDS: Record<SpokeState, string> = { ok: "all good", warn: "look soon", bad: "needs you now", idle: "nothing to report" };

/** The mark on a medallion: the count when there is one, "!" for amber or red with no count, nothing otherwise. Never colour alone. */
function pipText(state: SpokeState, count: number) {
  if (count > 0) return String(count);
  return state === "warn" || state === "bad" ? "!" : "";
}

/** One brass medallion with its status ring and, when something needs the Commissioner, a mark. */
export function Medallion({ icon, state, count = 0 }: { icon: string; state: SpokeState; count?: number }) {
  const pip = pipText(state, count);
  return <>
    <span aria-hidden="true" className={`cw-halo is-${state}`} />
    <span aria-hidden="true" className="cw-med"><WheelIcon className="cw-icon" name={icon} /></span>
    {pip ? <span aria-hidden="true" className={`cw-pip is-${state}`}>{pip}</span> : null}
  </>;
}

/** How long a sheet takes to slide away (ms). */
const SLIDE_MS = 240;

/**
 * A sheet that rises from the bottom on a phone and sits in the middle on a computer. It is the browser's own dialog, so focus stays inside
 * and focus goes back to the button that opened it. There is no X: a sheet is put away by sliding it down with a finger, by tapping the
 * handle at its top or the empty space above it, or with Escape, and every one of those slides it closed rather than blinking it out.
 * An untitled sheet keeps its title for screen readers only (the page inside it carries its own heading).
 * `guard` may hold a sheet open (it answers false: the page asks first, say about picks not sent); `closeSignal` going up slides it away.
 * `fromTop` drops it down from the top instead (owner, 2026-12-13: the Commissioner's and the Treasurer's pop-ups come down from the top),
 * the mirror image: its handle at the bottom, and it goes away upward. Inside, "down" and "up" below mean away from and back past its rest.
 */
export function Sheet({ open, onClose, title, children, bare = false, untitled = false, guard, closeSignal = 0, fromTop = false }: { open: boolean; onClose: () => void; title: string; children: ReactNode; bare?: boolean; untitled?: boolean; guard?: () => boolean; closeSignal?: number; fromTop?: boolean }) {
  const ref = useRef<HTMLDialogElement | null>(null);
  const body = useRef<HTMLDivElement | null>(null);
  // A finger on the sheet: where it started (y already allowing for where the sheet was), how far it has gone (dy, 1:1 with the finger),
  // where the sheet is (at: dy going down, stretched going up), which way it was locked (null until it has moved 6px; "none" leaves it to
  // the content), whether it may go down (content at its top) or up (content at its end), and its recent marks for the finger's speed.
  const drag = useRef<{ x: number; y: number; dy: number; at: number; way: "down" | "up" | "none" | null; mayDown: boolean; mayUp: boolean; trail: { t: number; at: number }[] } | null>(null);
  const leaving = useRef<number | null>(null);
  const leavingForced = useRef(false);

  const away = fromTop ? -1 : 1;   // which way on screen is "away": down for a sheet from the bottom, up for one from the top
  const stillPlease = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Follows the finger (animate false), or springs the sheet back to where it rests from `from` px down, carrying the finger's speed
  // (px/ms, downward positive) into the spring (owner, 2026-12-12: momentum), so a flick back up carries on instead of starting over.
  const lift = (dy: number, animate: boolean, from = 0, velocity = 0) => {
    const node = body.current;
    if (!node) return;
    // From below its rest it springs up (and on past it, by how hard it was thrown); from above (stretched up) it settles back down.
    const spring = from < 0 ? springUp(-from, velocity, { duration: 260, easing: "ease-out" }) : springFrom(from, -velocity, { duration: 200, easing: "ease-out" });
    node.style.transition = animate && !stillPlease() ? `transform ${spring.duration}ms ${spring.easing}` : "none";
    node.style.transform = dy !== 0 ? `translateY(${away * dy}px)` : "";
  };
  // Where the sheet is right now, mid-move included: a finger can catch it springing back or sliding away and carry on from there.
  const whereNow = () => { const node = body.current; return node ? away * new DOMMatrixReadOnly(getComputedStyle(node).transform).m42 : 0; };
  // Slides the sheet down off the screen from wherever it is, then closes the dialog (whose close event tells the page).
  const slideAway = (forced = false, from = 0, velocity = 0) => {
    const dialog = ref.current;
    const node = body.current;
    if (!dialog || !dialog.open || leaving.current !== null) return;
    if (!forced && guard && !guard()) { lift(0, true, from, velocity); return; }   // held open: the page asks first
    if (!forced) haptic("lightTick");   // put away by the player: the light tick of something taken back
    const finish = () => { leaving.current = null; dialog.close(); dialog.classList.remove("is-leaving"); if (node) { node.style.transition = ""; node.style.transform = ""; } };
    if (!node || stillPlease()) { finish(); return; }
    dialog.classList.add("is-leaving");
    // A flick hands its speed on: the slide starts as fast as the finger was going (a tap or a slow pull gets the usual quick slide).
    const slide = slideFrom(window.innerHeight - from, velocity, { duration: SLIDE_MS, easing: "ease-in" });
    node.style.transition = `transform ${slide.duration}ms ${slide.easing}`;
    node.style.transform = `translateY(${away * window.innerHeight}px)`;
    leavingForced.current = forced;
    leaving.current = window.setTimeout(finish, slide.duration);
  };
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && leaving.current !== null) {   // opened again while it was sliding away: bring it back
      window.clearTimeout(leaving.current);
      leaving.current = null;
      dialog.classList.remove("is-leaving");
      if (body.current) { body.current.style.transition = ""; body.current.style.transform = ""; }
    }
    if (open && !dialog.open) {
      dialog.showModal();
      // A bare sheet opens with focus on the sheet itself, not on its handle, so no focus ring is drawn on the handle for a finger.
      if (bare) dialog.focus({ preventScroll: true });
    }
    if (!open && dialog.open) slideAway(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs on open/bare only; slideAway reads refs and the latest guard
  }, [open, bare]);
  useEffect(() => () => { if (leaving.current !== null) window.clearTimeout(leaving.current); }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new signal slides it away
  useEffect(() => { if (closeSignal > 0) slideAway(true); }, [closeSignal]);

  // While the finger moves the sheet, the content under it does not scroll as well (owner, 2026-12-13: on an iPhone a long list, the Trophy
  // Room, stretched past its top inside the sheet as the sheet came down, so the trophies slid further than the grab bar). The browser only
  // lets the first move of a touch be held back, so a move that will become a pull is held from the start: mostly up or down, the way the
  // sheet may go from there.
  useEffect(() => {
    const node = body.current;
    if (!open || !node) return;
    const hold = (event: TouchEvent) => {
      const pull = drag.current;
      if (!pull || !event.cancelable || pull.way === "none") return;
      const dx = event.touches[0].clientX - pull.x, dy = away * (event.touches[0].clientY - pull.y);   // "away" positive, as the pull counts it
      const pulling = pull.way !== null || (Math.abs(dy) > Math.abs(dx) && (dy > 0 ? pull.mayDown : pull.mayUp));
      if (pulling) event.preventDefault();
    };
    node.addEventListener("touchmove", hold, { passive: false });
    return () => node.removeEventListener("touchmove", hold);
  }, [open, away]);

  // Whether the finger is on content scrolled to its top: the sheet itself, and every list inside it that scrolls on its own (a pop-up
  // scrolls only its data, under a heading that stands still).
  const atTop = (target: Element | null) => {
    for (let node = target; node && node !== body.current?.parentElement; node = node.parentElement) if (node.scrollTop > 0) return false;
    return true;
  };
  // Whether the finger is on content with nothing more to scroll to below (scrolled to its end, or too short to scroll at all).
  const atEnd = (target: Element | null) => {
    for (let node = target; node && node !== body.current?.parentElement; node = node.parentElement) if (node.scrollHeight - node.clientHeight - node.scrollTop > 1 && /auto|scroll/.test(getComputedStyle(node).overflowY)) return false;
    return true;
  };
  // Sliding it down with a finger puts it away. A pull only counts from the top of the content (otherwise it is the content scrolling) and
  // only when it goes mostly down (a swipe along a chart is the chart's); it follows the finger, and springs back unless it went far enough.
  // Pushed up past where it rests (owner, 2026-12-12: like an iPhone sheet), it gives, harder the further it goes, and settles back when
  // let go; that only from content with nothing more to scroll to, so a long list still scrolls.
  return <dialog
    aria-label={title}
    className={`cw-sheet${bare ? " is-bare" : ""}${untitled ? " is-untitled" : ""}${fromTop ? " is-top" : ""}`}
    tabIndex={-1}
    onCancel={(event) => { event.preventDefault(); slideAway(); }}
    onClick={(event) => { if (event.target === event.currentTarget) slideAway(); }}
    onClose={onClose}
    ref={ref}
  >
    <div
      className="cw-sheet-body"
      onTouchEnd={() => {
        const pull = drag.current;
        drag.current = null;
        if (!pull) return;
        // The finger's speed over its last twentieth of a second (px/ms, downward positive): recent enough to catch a throw back up.
        const now = performance.now();
        const recent = pull.trail.filter((mark) => now - mark.t <= 50);
        const first = recent[0], last = recent[recent.length - 1];
        const velocity = first && last && last.t - first.t > 8 ? (last.at - first.at) / (last.t - first.t) : 0;   // already "away" positive
        const from = pull.at;
        if (pull.way === "none" || (pull.way === null && from === 0)) return;
        // Put away when pulled far enough and not thrown back up, or when flicked down hard even a short way.
        if (from > 0 && pull.mayDown && ((from > 90 && velocity > -0.15) || (from > 20 && velocity > 0.6))) slideAway(false, from, velocity);
        else if (leaving.current === null) lift(0, true, from, velocity);
      }}
      // The phone took the touch away mid-pull (a banner, a system swipe): the sheet springs back to its rest instead of staying where the
      // finger left it (owner, 2026-12-13: "the exact spot where they settle changes slightly sometimes"). Never put away by a lost touch.
      onTouchCancel={() => {
        const pull = drag.current;
        drag.current = null;
        if (pull && leaving.current === null && whereNow() !== 0) lift(0, true, whereNow());
      }}
      onTouchMove={(event) => {
        const pull = drag.current;
        if (!pull) return;
        const dx = event.touches[0].clientX - pull.x;
        pull.dy = away * (event.touches[0].clientY - pull.y);
        if (pull.way === null && Math.hypot(dx, pull.dy) > 6) pull.way = Math.abs(pull.dy) <= Math.abs(dx) ? "none" : pull.dy > 0 ? (pull.mayDown ? "down" : "none") : pull.mayUp ? "up" : "none";
        if (pull.way === null || pull.way === "none") return;
        // Down it follows the finger; up past its rest it gives, less and less (the further it goes, the harder it gets).
        pull.at = pull.dy >= 0 ? (pull.mayDown ? pull.dy : 0) : pull.mayUp ? -stretch(-pull.dy) : 0;
        pull.trail.push({ t: performance.now(), at: pull.at });
        if (pull.trail.length > 12) pull.trail.shift();
        lift(pull.at, false);
      }}
      onTouchStart={(event) => {
        const touch = event.touches[0];
        // Caught mid-move (springing back, or sliding away after a pull): it stops under the finger and follows it from there.
        if (leaving.current !== null) {
          if (leavingForced.current) { drag.current = null; return; }
          window.clearTimeout(leaving.current);
          leaving.current = null;
          ref.current?.classList.remove("is-leaving");
        }
        const at = whereNow();
        if (at !== 0) lift(at, false);
        // Caught above its rest, the finger takes it from as far up as that stretch would have needed.
        const dy = at >= 0 ? at : -unstretch(-at);
        const target = event.target as Element;
        // From the top it goes away upward, so it may only do that from content at its end, and give (downward) from content at its top.
        const [mayAway, mayGive] = fromTop ? [atEnd(target), atTop(target)] : [atTop(target), atEnd(target)];
        drag.current = { x: touch.clientX, y: touch.clientY - away * dy, dy, at, way: at > 0 ? "down" : at < 0 ? "up" : null, mayDown: at !== 0 || mayAway, mayUp: at !== 0 || mayGive, trail: [{ t: performance.now(), at }] };
      }}
      ref={body}
    >
      {fromTop ? null : <button aria-label="Close" className="cw-handle" onClick={() => slideAway()} type="button" />}
      <h2>{title}</h2>
      {open ? children : null}
      {fromTop ? <button aria-label="Close" className="cw-handle" onClick={() => slideAway()} type="button" /> : null}
    </div>
  </dialog>;
}
