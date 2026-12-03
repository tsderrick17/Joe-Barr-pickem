"use client";

// The Season Snapshot's motion: the 6-week glide and flick, the rail under the chart, the plot drag and the springing wins axis.
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { snapshotRailStop } from "@/lib/season-snapshot-chart.js";
import { WINDOW_WEEKS } from "./season-snapshot-data";

/**
 * Moving the 6-week view to rest on a week: one even ease-out of about a third of a second (owner, 2026-11-30: the scrolling did not
 * feel smooth). Run by the page, not the browser's own smooth scroll, so every phone glides the same and a new press stops it at once.
 */
const glides = new WeakMap<HTMLDivElement, number>();
function stopGlide(element: HTMLDivElement) {
  const frame = glides.get(element);
  if (frame) cancelAnimationFrame(frame);
  glides.delete(element);
}
function glideTo(element: HTMLDivElement, left: number) {
  stopGlide(element);
  const from = element.scrollLeft, distance = left - from;
  if (Math.abs(distance) < 0.5 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { element.scrollTo({ behavior: "instant", left }); return; }
  const duration = Math.min(480, 240 + Math.abs(distance) * 0.5), start = performance.now();
  const advance = (now: number) => {
    const done = Math.min(1, (now - start) / duration);
    element.scrollTo({ behavior: "instant", left: from + distance * (1 - (1 - done) ** 3) });
    if (done < 1) glides.set(element, requestAnimationFrame(advance));
    else glides.delete(element);
  };
  glides.set(element, requestAnimationFrame(advance));
}
/** Where a flick carries on to: the finger's speed over its last tenth of a second, run on for a moment, as a phone's own lists do. */
const FLICK_MS = 100, FLICK_CARRY = 160;
type Sample = { x: number; t: number };
function flickDistance(samples: Sample[]) {
  const last = samples.at(-1);
  if (!last || performance.now() - last.t > 120) return 0;   // paused before letting go: no throw
  const first = samples.find((sample) => last.t - sample.t <= FLICK_MS) ?? last;
  return last.t > first.t ? ((last.x - first.x) / (last.t - first.t)) * FLICK_CARRY : 0;
}

/**
 * The 6-week view's scroll bar, under the week numbers (owner, 2026-11-28): its thumb is the six weeks in view along the whole season.
 * Drag the thumb, or press the bar, and the graph follows; let go and it settles on the nearest week, as a drag of the graph does.
 */
export function SnapshotRail({ scroller, step, thumb }: { scroller: RefObject<HTMLDivElement | null>; step: number; thumb: RefObject<HTMLDivElement | null> }) {
  const grab = useRef<{ x: number; left: number; scale: number } | null>(null);
  const furthest = (element: HTMLDivElement) => element.scrollWidth - element.clientWidth;
  const settle = (element: HTMLDivElement) => glideTo(element, snapshotRailStop(element.scrollLeft, step, furthest(element)));
  return <div aria-hidden="true" className="season-snapshot-rail"
    onLostPointerCapture={() => { const element = scroller.current; if (grab.current && element) { grab.current = null; settle(element); } }}
    onPointerDown={(event) => {
      const element = scroller.current, track = event.currentTarget.getBoundingClientRect();
      if (!element || (event.pointerType === "mouse" && event.button !== 0)) return;
      stopGlide(element);
      const scale = element.scrollWidth / track.width;
      // A press off the thumb brings the thumb's middle to the finger first, then the drag carries on from there.
      if (event.target !== thumb.current) element.scrollTo({ behavior: "instant", left: Math.min(Math.max(0, (event.clientX - track.left) * scale - element.clientWidth / 2), furthest(element)) });
      grab.current = { x: event.clientX, left: element.scrollLeft, scale };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={(event) => {
      const element = scroller.current;
      if (!grab.current || !element) return;
      element.scrollTo({ behavior: "instant", left: Math.min(Math.max(0, grab.current.left + (event.clientX - grab.current.x) * grab.current.scale), furthest(element)) });
    }}
    onPointerUp={(event) => event.currentTarget.releasePointerCapture(event.pointerId)}>
    <div className="season-snapshot-rail-thumb" ref={thumb} />
  </div>;
}

/**
 * Moving the 6-week view: drag the graph itself, sideways, and it follows the finger or mouse; let go and it settles on the nearest
 * week, so it always rests on exact weeks. A vertical swipe is left to the page (the pop-up scrolls, or pulls closed), so a flick up or
 * down never shifts the weeks. The arrow keys step a week when the graph has focus (Home and End go to the first and latest weeks).
 */
export function usePlotDrag(scroller: RefObject<HTMLDivElement | null>, step: number, on: boolean) {
  const grab = useRef<{ x: number; left: number; samples: Sample[] } | null>(null);
  const furthest = (element: HTMLDivElement) => element.scrollWidth - element.clientWidth;
  const settle = (element: HTMLDivElement, left = element.scrollLeft) => glideTo(element, snapshotRailStop(left, step, furthest(element)));
  // Let go and the weeks carry on the way they were thrown, then rest on the nearest week; a slow drag just settles where it is.
  const release = () => {
    const element = scroller.current;
    if (!grab.current || !element) return;
    const thrown = flickDistance(grab.current.samples);
    grab.current = null;
    element.classList.remove("is-dragging");
    settle(element, element.scrollLeft - thrown);
  };
  const keys: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, PageUp: -WINDOW_WEEKS, PageDown: WINDOW_WEEKS, Home: -Infinity, End: Infinity };
  if (!on) return {};
  return {
    onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => {
      const weeks = keys[event.key];
      const element = scroller.current;
      if (weeks === undefined || !element) return;
      event.preventDefault();
      settle(element, Number.isFinite(weeks) ? element.scrollLeft + weeks * step : weeks * element.scrollWidth);
    },
    onLostPointerCapture: release,
    onPointerCancel: release,
    onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      const element = scroller.current;
      if (!element) return;
      stopGlide(element);
      grab.current = { x: event.clientX, left: element.scrollLeft, samples: [{ x: event.clientX, t: performance.now() }] };
      element.classList.add("is-dragging");
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => {
      const element = scroller.current;
      if (!grab.current || !element) return;
      const now = performance.now();
      grab.current.samples = [...grab.current.samples.filter((sample) => now - sample.t <= FLICK_MS), { x: event.clientX, t: now }];
      element.scrollTo({ behavior: "instant", left: Math.min(Math.max(0, grab.current.left - (event.clientX - grab.current.x)), furthest(element)) });
    },
    onPointerUp: release,
  };
}

type Axis = { low: number; ceiling: number; tickStep: number };
// Every tick from the bottom up to the top, which is always a tick.
const axisTicks = ({ low, ceiling, tickStep }: Axis) => Array.from({ length: Math.floor((ceiling - low) / tickStep + 1e-9) + 1 }, (_, index) => low + index * tickStep);
// A critically damped spring: the axis glides to each new range without overshoot, and a range that changes again
// mid-glide (a fast scroll) carries the motion on instead of restarting it. About a third of a second to settle.
const SPRING = 16;

/**
 * The wins axis as drawn: it follows the target range on a spring, so the lines and the numbers move together. The
 * numbers that leave the axis stay until the glide ends, fading out as they slide.
 */
export function useSpringAxis(target: Axis) {
  const { low, ceiling, tickStep } = target;
  const [shown, setShown] = useState({ low, ceiling });
  const [leaving, setLeaving] = useState<number[]>([]);
  const motion = useRef({ low, ceiling, lowSpeed: 0, ceilingSpeed: 0 });
  const lastTicks = useRef(axisTicks(target));
  useEffect(() => {
    const ticks = axisTicks({ low, ceiling, tickStep });
    const gone = lastTicks.current.filter((tick) => !ticks.includes(tick));
    lastTicks.current = ticks;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let previous = 0;
    const advance = (now: number) => {
      const state = motion.current;
      if (!previous) setLeaving((current) => {
        const next = [...new Set([...current, ...gone])].filter((tick) => !ticks.includes(tick));
        return next.length || current.length ? next : current;
      });
      const seconds = previous ? Math.min(1 / 30, (now - previous) / 1000) : 0;
      previous = now;
      state.lowSpeed += (SPRING * SPRING * (low - state.low) - 2 * SPRING * state.lowSpeed) * seconds;
      state.ceilingSpeed += (SPRING * SPRING * (ceiling - state.ceiling) - 2 * SPRING * state.ceilingSpeed) * seconds;
      state.low += state.lowSpeed * seconds;
      state.ceiling += state.ceilingSpeed * seconds;
      const near = (ceiling - low) / 500;
      const settled = still || (Math.abs(low - state.low) < near && Math.abs(ceiling - state.ceiling) < near && Math.abs(state.lowSpeed) < near * 10 && Math.abs(state.ceilingSpeed) < near * 10);
      if (settled) {
        motion.current = { low, ceiling, lowSpeed: 0, ceilingSpeed: 0 };
        setShown({ low, ceiling });
        setLeaving((current) => current.length ? [] : current);
        return;
      }
      setShown({ low: state.low, ceiling: state.ceiling });
      frame = requestAnimationFrame(advance);
    };
    frame = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(frame);
  }, [low, ceiling, tickStep]);
  // A number that came back before the glide ended is current again, not leaving: one of each on the axis.
  const ticks = axisTicks(target);
  return { ...shown, ticks, leaving: leaving.filter((tick) => !ticks.includes(tick)) };
}
