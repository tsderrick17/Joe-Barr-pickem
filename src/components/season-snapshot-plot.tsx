"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { snapshotAxisWithRoom, snapshotLegendSpot, snapshotMixPoints, snapshotRibbonSamples, snapshotNearestLine, snapshotFromZero, snapshotRibbons, snapshotRibbonPath, snapshotRoundGroups, snapshotRoundLines, snapshotStackOrder, snapshotStretch, snapshotWeekLines, snapshotWindowRange, snapshotX } from "@/lib/season-snapshot-chart.js";
import { WINDOW_WEEKS, type Player, type Week } from "./season-snapshot-data";
import { useStableCallback } from "@/lib/use-stable-callback";
import { SnapshotRail, usePlotDrag, useSpringAxis } from "./season-snapshot-motion";

// The Season Snapshot's chart itself: the lines, the axis, the week labels and the player key, drawn from plain data.

// Tight margins: the axis labels sit right against the plot.
const AXIS_WIDTH = 30;
const PLOT_LEFT = 6;
const PLOT_RIGHT = 14;
/** The playoff chart by game day: room for a round's name centered under its last day (SUPER, half of it, spills right of the line). */
const PLOT_RIGHT_DAYS = 20;
// Room over the top line, the same in both views, so the axis sits in the same place.
const PLOT_TOP = 10;
const PLOT_BOTTOM = 18;
/** A playoff round's name may take two lines under its week line; each line past the first needs this much more room. */
const LABEL_LINE = 13;   // the axis words are 12 px (the playoffs' day and round names 11: seven game days must fit side by side on a phone)
// About how wide one character of a week's name is (12 px bold): the last week's number stays centred under its line when half of it fits in
// the margin on the right (owner, 2026-12-14: "14 isn't centered on the line it's labeling"); a longer name ends at the edge instead.
const LABEL_CHAR = 7;
const LABEL_ROOM = 26;   // px a week needs for its number to stand clear of the next one ("13 14" ran together on a phone)
/** The chalkboard legend's size in one column and in two, and where it goes over the chart (in the chart's scroll box's pixels). */
export type LegendShape = { width: number; height: number };
export type LegendPlace = { left: number; top: number; two: boolean };
/** How far the legend keeps in from the scroll box's edges: off the axis side, the top, the right end of the lines and the week names. */
const LEGEND_INSET = { left: 12, top: 4, right: 16, bottom: 22 };
/** How long the lines take to glide to their new places when a switch changes the chart. */
const GLIDE_MS = 420;
type Ribbon = ReturnType<typeof snapshotRibbons>[number];
/** The radius of a player's starting dot on the playoff chart before any game day is charted. */
const START_DOT = 5;
/** The narrowest a name's box in the player key may be, in rem: the same width the stylesheet gives it. */
export const KEY_MIN_REM = 6.6;
export const CHALK_KEY_MIN_REM = 5.8;

export function SnapshotChart({
  title, showTitle, weeks: allWeeks, players, colors, baseline: startBaseline, hoverId, onHover, isPlayoff, windowed = false, axisName, chalk = false, fromZero = false, onStretch, reveal = true, onDrawn, legendShapes = null, onLegendPlace,
}: {
  title: string;
  showTitle: boolean;
  weeks: Week[];
  players: Player[];
  colors: Map<string, string>;
  baseline: Record<string, number>;
  hoverId: string | null;
  onHover: (id: string | null) => void;
  isPlayoff: boolean;
  windowed?: boolean;
  /** What a point is, under the axis: "Week" by default, "Game day" for the playoffs' days, "Bowl day" for the Bowl Pool. */
  axisName?: string;
  /** The clubhouse chalkboard: the lines' bends are rounded there (owner, 2026-11-25: try it on the clubhouse first). */
  chalk?: boolean;
  /** Draw the lines in from the left as the chart appears (the first chart shown); otherwise they fade in where they sit. */
  reveal?: boolean;
  /** Told once the chart is on screen. */
  /** The chalkboard legend's size in each shape (one column, two): the chart finds it a spot clear of the lines, making room on the axis if it must. */
  legendShapes?: LegendShape[] | null;
  /** Told where the legend goes, as soon as the lines are on their way to where it was worked out from. */
  onLegendPlace?: (spot: LegendPlace | null) => void;
  onDrawn?: () => void;
  /** The 6 Wk view's "Start at 0": every line starts at zero at the stretch's first week, and follows the stretch as it slides. */
  fromZero?: boolean;
  /** With "Start at 0": each player's wins over the stretch shown (its last whole week, counted from zero), so the names list says what the lines say; null otherwise. */
  onStretch?: (totals: Map<string, number> | null) => void;
}) {
  const weeks = allWeeks;
  const rowRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 700, height: 300 });
  useEffect(() => {
    const element = rowRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const next = { width: Math.round(entry.contentRect.width), height: Math.max(100, Math.round(entry.contentRect.height)) };
      setSize((current) => current.width === next.width && current.height === next.height ? current : next);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const { height } = size;
  // The playoffs are drawn a game day at a time: each day's weekday sits under its line and each round's name once under its days.
  const byDay = weeks.length > 0 && weeks.every((week) => week.day);
  const right = byDay ? PLOT_RIGHT_DAYS : PLOT_RIGHT;
  const viewport = Math.max(120, size.width - AXIS_WIDTH);
  const weekCount = Math.max(1, weeks.length);
  const scrolls = windowed && weeks.length > WINDOW_WEEKS;
  // In the 6-week view every week keeps a sixth of the visible width and the
  // extra weeks extend to the left; otherwise the season fits the view.
  const step = (viewport - PLOT_LEFT - right) / (scrolls ? WINDOW_WEEKS : weekCount);
  const plotWidth = scrolls ? PLOT_LEFT + step * weekCount + right : viewport;
  // Room under the plot for the names: one line, or two when a name takes two (a one-line name sits centered between them). Regular weeks
  // and playoff rounds without days name each week under its own line; game days put the weekday on the first line and the round's name below.
  const labels = weeks.map((week) => snapshotWeekLines(week.label));
  // Weeks too close for their numbers side by side (the whole season on a phone) are numbered every other week, counted back from
  // the latest so it always has its number (owner, 2026-12-13: "the bottom axis is getting a little crowded").
  const labelEvery = step < LABEL_ROOM ? 2 : 1;
  // A ribbon is as thick as this up and down, so a steep line looks thinner than a flat one: when the season is squeezed into a
  // phone, its climbs are steep, and the lines are drawn a pixel thicker to make up for it (owner, 2026-12-13). Whole pixels only: at
  // 3.5 a line drew 3 or 4 pixels thick depending on where it fell.
  const thickness = step < LABEL_ROOM * 1.6 ? 4 : 3;
  const rounds = byDay ? snapshotRoundGroups(weeks).map((group, index, all) => ({
    ...group,
    lines: snapshotRoundLines(group.label, (group.last - group.first + 1) * step, index === all.length - 1 ? right : undefined),
  })) : [];
  const nameLines = byDay ? Math.max(1, ...rounds.map((round) => round.lines.length)) : Math.max(1, ...labels.map((lines) => lines.length));
  const bottom = PLOT_BOTTOM + (nameLines - (byDay ? 0 : 1)) * LABEL_LINE;

  // The 6-week view always opens on the most recent six weeks.
  // The 6-week view draws exactly the weeks in view: the grid and the lines stop at the window's first and last week
  // instead of running on into the weeks either side. The clip follows the scroll without redrawing the chart.
  const drag = usePlotDrag(scrollRef, step, scrolls);
  const gridWindow = useRef<SVGRectElement>(null);
  const lineWindow = useRef<SVGRectElement>(null);
  const railThumb = useRef<HTMLDivElement>(null);
  const fitWindow = () => {
    const element = scrollRef.current, left = element?.scrollLeft ?? 0;
    gridWindow.current?.setAttribute("x", String(left));
    lineWindow.current?.setAttribute("x", String(left + PLOT_LEFT));
    if (element && railThumb.current && element.scrollWidth > 0) {
      railThumb.current.style.left = `${(100 * left) / element.scrollWidth}%`;
      railThumb.current.style.width = `${(100 * element.clientWidth) / element.scrollWidth}%`;
    }
  };
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (element && scrolls) element.scrollLeft = element.scrollWidth;
    fitWindow();
  }, [scrolls, plotWidth, weeks.length]);

  // The six-week stretch the axis is for, in weeks from the baseline: always a full six weeks, so the ends of the chart
  // (and the bounce past them) never shrink it. Kept to a twentieth of a week, so scrolling redraws only when the range
  // could change. Until the first scroll it is the latest six weeks, where the view opens.
  const edgesAt = (left: number) => snapshotStretch(left, step, weekCount, WINDOW_WEEKS);
  const [scrolled, setScrolled] = useState<{ from: number; to: number } | null>(null);
  // Leaving the 6-week view forgets where it was: it always reopens on the latest weeks.
  const [wasScrolling, setWasScrolling] = useState(scrolls);
  if (wasScrolling !== scrolls) {
    setWasScrolling(scrolls);
    setScrolled(null);
  }
  const edges = scrolls ? (scrolled ?? edgesAt(plotWidth - viewport)) : { from: 0, to: weekCount };
  // The clip and the bar follow every scroll at once; the axis's range is worked out at most once a frame.
  const scrollFrame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(scrollFrame.current), []);
  const onScroll = () => {
    fitWindow();
    if (scrollFrame.current) return;
    scrollFrame.current = requestAnimationFrame(() => {
      scrollFrame.current = 0;
      const element = scrollRef.current;
      if (!element) return;
      const next = edgesAt(element.scrollLeft);
      setScrolled((current) => current && current.from === next.from && current.to === next.to ? current : next);
    });
  };

  // Only the players still on the chart shape the axis, so hiding the leader rescales the chart to the people who
  // remain. In the 6-week view it also fits the six-week stretch nearest the scroll and follows it as the chart scrolls; the whole regular
  // season always counts from zero, where everyone starts.
  // "Start at 0" counts every total from the stretch's first whole week (it follows the stretch as it slides); otherwise the totals as they are.
  const zeroAt = scrolls ? Math.floor(edges.from) : 0;
  const { weeks: valueWeeks, baseline } = useMemo(() => (fromZero && scrolls ? snapshotFromZero(allWeeks, startBaseline, zeroAt) : { weeks: allWeeks, baseline: startBaseline }), [fromZero, scrolls, allWeeks, startBaseline, zeroAt]);
  const range = snapshotWindowRange(valueWeeks, players, baseline, edges.from, edges.to);
  // The names list follows the lines (owner, 2026-12-11): with "Start at 0" each name shows the wins in the stretch on screen.
  // Exactly the stretch's weeks, counted from where the lines start (owner, 2026-12-13: held part-way between two stops it counted seven
  // weeks, "12 wins over 6 weeks. That never happened").
  const stretchWeek = fromZero && scrolls ? valueWeeks[Math.max(0, Math.min(valueWeeks.length, zeroAt + WINDOW_WEEKS) - 1)] : undefined;
  const stretchKey = stretchWeek ? stretchWeek.scores.map((score) => `${score.playerId}:${score.wins}`).join(",") : "";
  useEffect(() => {
    if (!onStretch) return;
    onStretch(stretchKey ? new Map(stretchKey.split(",").map((pair) => { const at = pair.lastIndexOf(":"); return [pair.slice(0, at), Number(pair.slice(at + 1))] as [string, number]; })) : null);
  }, [onStretch, stretchKey]);
  // Lines that share a path stack by who held the greater total most recently.
  // Painting runs bottom lane first so the line that was ahead most recently is on top.
  const stacked = useMemo(() => snapshotStackOrder(valueWeeks, players, baseline), [valueWeeks, players, baseline]);
  // The 6-week view starts its lines at the whole week at or before its left edge: the starting points show only when
  // the window rests on a week, and while it moves between weeks they slide out of view instead of jumping in.
  const firstWeek = scrolls ? Math.floor(edges.from) : 0;
  // The axis, with room for the chalkboard's legend when it finds no clear spot (owner, 2026-12-13), and the legend's spot: both worked
  // out from where the lines are heading, for the window where the 6 Wk view comes to rest.
  const plotHeightAhead = height - PLOT_TOP - bottom;
  // Where the legend is now: it stays there, in its shape, while that stays clear (src/lib/season-snapshot-chart.js snapshotLegendSpot).
  const [heldKey, setHeldKey] = useState("");
  const heldPlace = useMemo(() => {
    if (!heldKey) return null;
    const [left, top, two] = heldKey.split(":");
    return { shape: two === "true" ? 1 : 0, left: Number(left), top: Number(top) };
  }, [heldKey]);
  const restLeft = scrolls ? Math.round(edges.from) * step : 0;
  const { target, legendPlace } = useMemo(() => {
    const startsAtZero = !scrolls && !isPlayoff;
    if (!legendShapes) return { target: snapshotAxisWithRoom(range.min, range.max, startsAtZero, () => true), legendPlace: null };
    const area = { left: LEGEND_INSET.left, top: LEGEND_INSET.top, right: viewport - LEGEND_INSET.right, bottom: height - LEGEND_INSET.bottom };
    const xAt = (weekIndex: number) => snapshotX(weekIndex, weekCount, plotWidth, PLOT_LEFT, right);
    const spotFor = (axis: { low: number; ceiling: number }) => {
      const yAt = (wins: number) => PLOT_TOP + plotHeightAhead * (1 - (wins - axis.low) / (axis.ceiling - axis.low));
      const lines = snapshotRibbons(valueWeeks, stacked, baseline, xAt, yAt, thickness, firstWeek);
      const points = snapshotRibbonSamples(lines, restLeft + area.left, restLeft + area.right, chalk).map(([px, py]) => [px - restLeft, py] as [number, number]);
      return snapshotLegendSpot(area, legendShapes, points, 4, heldPlace);
    };
    const axis = snapshotAxisWithRoom(range.min, range.max, startsAtZero, (candidate) => spotFor(candidate).clear);
    const spot = spotFor(axis);
    return { target: axis, legendPlace: { left: spot.left, top: spot.top, two: spot.shape === 1 } };
  }, [legendShapes, range.min, range.max, scrolls, isPlayoff, viewport, height, weekCount, plotWidth, right, plotHeightAhead, valueWeeks, stacked, baseline, firstWeek, restLeft, chalk, heldPlace, thickness]);
  const placeKey = legendPlace ? `${Math.round(legendPlace.left)}:${Math.round(legendPlace.top)}:${legendPlace.two}` : "";
  if (placeKey !== heldKey) setHeldKey(placeKey);   // remembered for the next answer (it comes back the same while that spot stays clear)
  useLayoutEffect(() => {
    if (!onLegendPlace) return;
    const [left, top, two] = placeKey.split(":");
    onLegendPlace(placeKey ? { left: Number(left), top: Number(top), two: two === "true" } : null);
  }, [onLegendPlace, placeKey]);
  const { low, ceiling, ticks, leaving } = useSpringAxis(target);
  const plotHeight = height - PLOT_TOP - bottom;
  const x = (weekIndex: number) => snapshotX(weekIndex, weekCount, plotWidth, PLOT_LEFT, right);
  const y = (wins: number) => PLOT_TOP + plotHeight * (1 - (wins - low) / (ceiling - low));
  const drawnTicks = [...ticks.map((tick) => ({ tick, gone: false })), ...leaving.map((tick) => ({ tick, gone: true }))];
  const clip = useId().replaceAll(":", "");
  // How the lines first appear is settled when the chart does, so a later change of the prop never restarts the animation.
  const [entrance] = useState(() => (reveal ? "" : " is-faded-in"));
  useEffect(() => { onDrawn?.(); }, [onDrawn]);
  // The lines are drawn once for the axis they are heading to, and only stretched while the axis glides there (owner, 2026-11-30:
  // redrawing every line on every frame made the 6 Wk scrolling stutter). At rest the stretch is none, so they sit exactly as drawn.
  // The ribbons in the order they are painted (bottom lane first): drawn below, and the map a tap is read against.
  const ribbons = useMemo(() => {
    const xAt = (weekIndex: number) => snapshotX(weekIndex, weekCount, plotWidth, PLOT_LEFT, right);
    const yAt = (wins: number) => PLOT_TOP + plotHeight * (1 - (wins - target.low) / (target.ceiling - target.low));
    const rank = new Map(stacked.map((player, index) => [player.id, index]));
    return snapshotRibbons(valueWeeks, stacked, baseline, xAt, yAt, thickness, firstWeek)
      .sort((a, b) => (rank.get(b.playerId) ?? 0) - (rank.get(a.playerId) ?? 0));
  }, [valueWeeks, stacked, baseline, weekCount, plotWidth, right, plotHeight, target.low, target.ceiling, firstWeek, thickness]);
  // When a switch changes the chart (All or 6 Wk, Start at 0, who is drawn), the lines glide from where they were to their new places,
  // and the week lines with them, instead of being drawn again (owner, 2026-12-13). Lines that join fade in where they belong; lines that
  // leave fade out as they go. Scrolling the 6 Wk view is not a switch: the lines stay put on the track as they always have.
  const glideKey = `${scrolls}|${fromZero}|${players.map((player) => player.id).join(",")}|${weekCount}`;
  const ribbonGroups = useRef(new Map<string, SVGGElement>());
  const weekGroups = useRef(new Map<string, SVGGElement>());
  const [ghosts, setGhosts] = useState<Array<Ribbon & { to: Ribbon["points"] }>>([]);
  const lastDrawn = useRef<{ key: string; ribbons: Ribbon[]; scroll: number; low: number; ceiling: number; plotHeight: number; xAt: (weekIndex: number) => number } | null>(null);
  // What is on screen now, in the terms the chart was last drawn in (each line, and each line on its way out), while a glide runs.
  const shown = useRef(new Map<string, { points: Ribbon["points"]; ribbon: Ribbon; leaving: boolean }>());
  const glide = useRef<{ frame: number; running: boolean; weekShift: Map<string, number> }>({ frame: 0, running: false, weekShift: new Map() });
  const drawRibbon = useStableCallback((group: SVGGElement | undefined, points: Ribbon["points"]) => {
    if (!group) return;
    const [fill, top, under] = group.children;
    fill?.setAttribute("d", snapshotRibbonPath(points, 0, 1, chalk));
    top?.setAttribute("d", snapshotRibbonPath(points, 0, 0.22, chalk));
    under?.setAttribute("d", snapshotRibbonPath(points, 0.78, 1, chalk));
  });
  // Stopping leaves every line exactly as the chart now draws it.
  const settle = useStableCallback(() => {
    cancelAnimationFrame(glide.current.frame);
    glide.current.running = false;
    glide.current.weekShift = new Map();
    shown.current.clear();
    for (const ribbon of lastDrawn.current?.ribbons ?? []) drawRibbon(ribbonGroups.current.get(`${ribbon.weekIndex}:${ribbon.playerId}`), ribbon.points);
    for (const group of weekGroups.current.values()) group.setAttribute("transform", "");
    setGhosts([]);
  });
  useLayoutEffect(() => {
    const scroll = scrollRef.current?.scrollLeft ?? 0;
    const xAt = (weekIndex: number) => snapshotX(weekIndex, weekCount, plotWidth, PLOT_LEFT, right);
    const before = lastDrawn.current;
    lastDrawn.current = { key: glideKey, ribbons, scroll, low: target.low, ceiling: target.ceiling, plotHeight, xAt };
    const running = glide.current.running;
    cancelAnimationFrame(glide.current.frame);
    // A switch, or a slide of the 6 Wk view to other weeks (owner, 2026-12-13), starts a glide; while one runs, each further step the
    // chart takes on its way (the axis, the totals settling) re-aims it from wherever the lines are at that moment.
    if (!before || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { settle(); return; }
    // A switch keeps each line where it was on screen while the track resizes under it; a slide of the 6 Wk view leaves the track as it
    // is (the scroll itself carries the lines sideways), so only the heights move.
    const sameChart = before.key === glideKey;
    const shift = sameChart ? 0 : scroll - before.scroll;
    const wins = (y: number) => before.low + (1 - (y - PLOT_TOP) / before.plotHeight) * (before.ceiling - before.low);
    const toY = (value: number) => PLOT_TOP + plotHeight * (1 - (value - target.low) / (target.ceiling - target.low));
    const yScale = (plotHeight / (target.ceiling - target.low)) / (before.plotHeight / (before.ceiling - before.low));
    // A shape on screen, put in the new chart's terms: the same place on screen (the 6 Wk track may have scrolled), its heights read as wins and
    // put on the axis the lines are now drawn for (the axis's own glide then carries both together).
    const was = (points: Ribbon["points"]) => points.map((point) => ({ x: point.x + shift, top: toY(wins(point.top)), bottom: toY(wins(point.bottom)), slopeTop: point.slopeTop === undefined ? undefined : point.slopeTop * yScale, slopeBottom: point.slopeBottom === undefined ? undefined : point.slopeBottom * yScale }));
    const keyOf = (ribbon: Ribbon) => `${ribbon.weekIndex}:${ribbon.playerId}`;
    const onScreen = new Map(running ? shown.current : before.ribbons.map((ribbon) => [keyOf(ribbon), { points: ribbon.points, ribbon, leaving: false }]));
    const now = new Set(ribbons.map(keyOf));
    // A line new to the chart starts where its week was (sliding in with the rest) at its own height, and fades in.
    const moves = ribbons.map((ribbon) => {
      const old = onScreen.get(keyOf(ribbon));
      return { key: keyOf(ribbon), ribbon, from: old ? was(old.points) : ribbon.points.map((point, end) => ({ ...point, x: before.xAt(ribbon.weekIndex + end) + shift })), to: ribbon.points, joins: !old || old.leaving };
    });
    const leaving = [...onScreen.entries()].filter(([key]) => !now.has(key)).map(([, { points, ribbon }]) => {
      const from = was(points);
      return { ...ribbon, points: from, to: from.map((point, end) => ({ ...point, x: xAt(ribbon.weekIndex + end) })) };
    });
    // The week lines and names slide with the lines.
    const weekShift = new Map(weeks.map((week, index) => [week.id, (glide.current.weekShift.get(week.id) ?? 0) * (running ? 1 : 0) + before.xAt(index + 1) + shift - xAt(index + 1)]));
    // Only what changes is redrawn each frame; when nothing does (the axis alone moved: its own glide carries the lines), no glide at all.
    const apart = (a: Ribbon["points"], b: Ribbon["points"]) => a.length !== b.length || a.some((point, index) => Math.abs(point.x - b[index].x) > 0.3 || Math.abs(point.top - b[index].top) > 0.3 || Math.abs(point.bottom - b[index].bottom) > 0.3);
    const changing = new Set(moves.filter((move) => move.joins || apart(move.from, move.to)).map((move) => move.key));
    if (!changing.size && !leaving.length && [...weekShift.values()].every((dx) => Math.abs(dx) < 0.3)) {
      if (running) settle();
      return;
    }
    const paint = (t: number) => {
      const eased = 1 - (1 - t) ** 3;
      shown.current = new Map();
      for (const move of moves) {
        const points = snapshotMixPoints(move.from, move.to, eased);
        if (changing.has(move.key)) drawRibbon(ribbonGroups.current.get(move.key), points);
        shown.current.set(move.key, { points, ribbon: move.ribbon, leaving: false });
      }
      for (const ghost of leaving) {
        const points = snapshotMixPoints(ghost.points, ghost.to, eased);
        drawRibbon(ribbonGroups.current.get(`ghost:${ghost.weekIndex}:${ghost.playerId}`), points);
        shown.current.set(keyOf(ghost), { points, ribbon: ghost, leaving: true });
      }
      glide.current.weekShift = new Map([...weekShift].map(([id, dx]) => [id, dx * (1 - eased)]));
      for (const [id, dx] of glide.current.weekShift) weekGroups.current.get(id)?.setAttribute("transform", Math.abs(dx) < 0.01 ? "" : `translate(${dx} 0)`);
    };
    setGhosts(leaving);
    for (const move of moves) if (move.joins) ribbonGroups.current.get(move.key)?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: GLIDE_MS, easing: "ease-out" });
    paint(0);
    glide.current.running = true;
    const start = performance.now();
    const step = (time: number) => {
      const t = Math.min(1, (time - start) / GLIDE_MS);
      if (t >= 1) { settle(); return; }
      paint(t);
      glide.current.frame = requestAnimationFrame(step);
    };
    glide.current.frame = requestAnimationFrame(step);
  }, [glideKey, ribbons, weekCount, plotWidth, right, plotHeight, target.low, target.ceiling, weeks, settle, drawRibbon]);
  useEffect(() => () => cancelAnimationFrame(glide.current.frame), []);

  const lines = useMemo(() => {
    return ribbons
      .map((ribbon) => <g className={`season-snapshot-ribbon ${hoverId && hoverId !== ribbon.playerId ? "is-dim" : ""}`} key={`${ribbon.weekIndex}:${ribbon.playerId}`} ref={(group) => { const key = `${ribbon.weekIndex}:${ribbon.playerId}`; if (group) ribbonGroups.current.set(key, group); else ribbonGroups.current.delete(key); }} onPointerEnter={(event) => { if (event.pointerType === "mouse") onHover(ribbon.playerId); }} onPointerLeave={(event) => { if (event.pointerType === "mouse") onHover(null); }}>
        <path d={snapshotRibbonPath(ribbon.points, 0, 1, chalk)} fill={colors.get(ribbon.playerId)} />
        <path d={snapshotRibbonPath(ribbon.points, 0, 0.22, chalk)} fill="white" fillOpacity="0.32" />
        <path d={snapshotRibbonPath(ribbon.points, 0.78, 1, chalk)} fill="#102030" fillOpacity="0.3" />
      </g>);
  }, [ribbons, hoverId, onHover, colors, chalk]);
  // A finger picks the line nearest where it taps (within a fingertip), not only one it lands exactly on: tapping the same line again, or
  // open chart, lets it go (owner, 2026-12-02). A press that moves (scrolling the 6 Wk view) is not a tap. The mouse keeps hovering.
  const press = useRef<{ x: number; y: number } | null>(null);
  // Read in the capture phase on the scroller, so the 6 Wk view's drag (which holds the finger on the scroller) cannot keep it from us.
  const plotRef = useRef<SVGSVGElement>(null);
  const pressLine = (event: ReactPointerEvent<HTMLDivElement>) => { press.current = event.pointerType === "mouse" ? null : { x: event.clientX, y: event.clientY }; };
  const tapLine = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = press.current;
    press.current = null;
    const plot = plotRef.current;
    if (event.pointerType === "mouse" || !start || !plot || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10 || startDots.length) return;
    const box = plot.getBoundingClientRect();
    const id = snapshotNearestLine(ribbons, event.clientX - box.left, event.clientY - box.top);
    onHover(id && id !== hoverId ? id : null);
  };
  const stretch = (target.ceiling - target.low) / (ceiling - low);
  const shift = (PLOT_TOP + plotHeight) * (1 - stretch) - ((target.low - low) * plotHeight) / (ceiling - low);
  const lineTransform = Math.abs(stretch - 1) < 1e-6 && Math.abs(shift) < 1e-3 ? undefined : `matrix(1 0 0 ${stretch} 0 ${shift})`;
  // Before anything is charted (the playoffs before the first game day is final, when that day only waits on the axis) there are no
  // lines yet: each player is one dot at their starting total, and players on the same total sit side by side from the starting line, top lane first.
  const sameTotal = new Map<number, number>();
  const startDots = weeks.some((week) => week.scores.length > 0) ? [] : stacked.map((player) => {
    const wins = baseline[player.id] ?? 0;
    const place = sameTotal.get(wins) ?? 0;
    sameTotal.set(wins, place + 1);
    return { player, cx: x(0) + place * (START_DOT * 2 + 1), cy: y(wins) };
  });

  return <section className="season-snapshot-chart">
    {showTitle ? <h4 className="season-snapshot-chart-title">{title}</h4> : null}
    <div className="season-snapshot-row" ref={rowRef}>
      <svg aria-hidden="true" className="season-snapshot-yaxis" height={height} width={AXIS_WIDTH}>
        <clipPath id={`${clip}-axis`}><rect height={height - bottom + 6} width={AXIS_WIDTH} x={0} y={0} /></clipPath>
        <g clipPath={`url(#${clip}-axis)`}>
          {drawnTicks.map(({ tick, gone }) => <text className={`season-snapshot-tick${gone ? " is-leaving" : ""}`} fill="#536077" fontFamily="Arial, sans-serif" fontSize="12" key={tick} textAnchor="end" x={AXIS_WIDTH - 4} y={y(tick) + 4}>{tick}</text>)}
        </g>
        <text className="season-snapshot-axis-label" textAnchor="middle" transform={`translate(12 ${PLOT_TOP + plotHeight / 2}) rotate(-90)`}>Wins</text>
      </svg>
      <div aria-label={`${title}: cumulative wins by week`} className={`season-snapshot-plot-scroll ${scrolls ? "is-windowed" : ""}`} onScroll={scrolls ? onScroll : undefined} onPointerDownCapture={pressLine} onPointerUpCapture={tapLine} ref={scrollRef} role="group" tabIndex={scrolls ? 0 : undefined} {...drag}>
        <div className="season-snapshot-plot-track" style={{ width: plotWidth }}>
          <svg aria-label={`${title}, cumulative wins by week`} height={height} ref={plotRef} role="img" viewBox={`0 0 ${plotWidth} ${height}`} width={plotWidth}>
            {/* Grid and lines stay above the week numbers, even mid-glide. */}
            <clipPath id={`${clip}-plot`}><rect height={height - bottom + 2} width={plotWidth} x={0} y={0} /></clipPath>
            {scrolls ? <>
              <clipPath id={`${clip}-grid`}><rect height={height - bottom + 2} ref={gridWindow} width={viewport - PLOT_RIGHT} y={0} /></clipPath>
              <clipPath id={`${clip}-window`}><rect height={height} ref={lineWindow} width={viewport - PLOT_LEFT - PLOT_RIGHT} y={0} /></clipPath>
            </> : null}
            <g clipPath={`url(#${clip}-${scrolls ? "grid" : "plot"})`}>
              {drawnTicks.map(({ tick, gone }) => <line className={`season-snapshot-tick${gone ? " is-leaving" : ""}`} key={tick} stroke="#d9d2c3" x1={0} x2={plotWidth - right} y1={y(tick)} y2={y(tick)} />)}
            </g>
            {weeks.map((week, index) => <g key={week.id} ref={(group) => { if (group) weekGroups.current.set(week.id, group); else weekGroups.current.delete(week.id); }}>
              <line stroke="#e8e0d1" strokeDasharray="2 4" x1={x(index + 1)} x2={x(index + 1)} y1={PLOT_TOP} y2={height - bottom} />
              {byDay
                ? (week.roundDays ?? 2) > 1 ? <text fill="#536077" fontFamily="Arial, sans-serif" fontSize="11" fontWeight="700" textAnchor="middle" x={x(index + 1)} y={height - 5 - nameLines * LABEL_LINE}>{week.day}</text> : null
                : (weeks.length - 1 - index) % labelEvery ? null : labels[index].map((line, lineIndex) => <text fill="#39465b" fontFamily="Arial, sans-serif" fontSize="12" fontWeight="700" key={lineIndex} textAnchor={index === weeks.length - 1 && (line.length * LABEL_CHAR) / 2 > right ? "end" : "middle"} x={x(index + 1)} y={height - 5 - (bottom - PLOT_BOTTOM) / 2 + (lineIndex - (labels[index].length - 1) / 2) * LABEL_LINE}>{line}</text>)}
            </g>)}
            {rounds.map((round) => <g key={`${round.label}:${round.first}`}>
              {round.lines.map((line, lineIndex) => <text fill="#39465b" fontFamily="Arial, sans-serif" fontSize="11" fontWeight="700" key={lineIndex} textAnchor="middle" x={(x(round.first + 1) + x(round.last + 1)) / 2} y={height - 5 - ((nameLines - 1) * LABEL_LINE) / 2 + (lineIndex - (round.lines.length - 1) / 2) * LABEL_LINE}>{line}</text>)}
            </g>)}
            {/* The window clip sits on a wrapper: the reveal animation's own clip-path replaces one on the lines' group. */}
            <g clipPath={scrolls ? `url(#${clip}-window)` : undefined}><g className={`season-snapshot-lines${entrance}`} clipPath={`url(#${clip}-plot)`}>
              <g transform={lineTransform}>{lines}{ghosts.map((ghost) => {
                const key = `ghost:${ghost.weekIndex}:${ghost.playerId}`;
                return <g aria-hidden="true" className="season-snapshot-ribbon is-leaving" key={key} ref={(group) => { if (group) { ribbonGroups.current.set(key, group); if (!group.getAnimations().length) group.animate([{ opacity: 1 }, { opacity: 0 }], { duration: GLIDE_MS, easing: "ease-in", fill: "forwards" }); } else ribbonGroups.current.delete(key); }}>
                  <path d={snapshotRibbonPath(ghost.points, 0, 1, chalk)} fill={colors.get(ghost.playerId)} />
                  <path d={snapshotRibbonPath(ghost.points, 0, 0.22, chalk)} fill="white" fillOpacity="0.32" />
                  <path d={snapshotRibbonPath(ghost.points, 0.78, 1, chalk)} fill="#102030" fillOpacity="0.3" />
                </g>;
              })}</g>
            </g></g>
            {startDots.map(({ player, cx, cy }) => <g className={`season-snapshot-ribbon season-snapshot-start ${hoverId && hoverId !== player.id ? "is-dim" : ""}`} key={player.id} onPointerEnter={(event) => { if (event.pointerType === "mouse") onHover(player.id); }} onPointerLeave={(event) => { if (event.pointerType === "mouse") onHover(null); }}>
              <circle cx={cx} cy={cy} fill={colors.get(player.id)} r={START_DOT} stroke="#fffdf7" strokeWidth="1.5" />
            </g>)}
          </svg>
        </div>
      </div>
    </div>
    <p aria-hidden="true" className="season-snapshot-week-label">{axisName ?? (byDay ? "Game day" : "Week")}</p>
    {/* The regular season keeps the bar's room in both views (hidden in All), so the chart stays put when the view switches. */}
    {scrolls || (!byDay && !isPlayoff) ? <div aria-hidden={!scrolls} className="season-snapshot-rail-row" style={{ paddingLeft: AXIS_WIDTH + PLOT_LEFT, paddingRight: PLOT_RIGHT, visibility: scrolls ? undefined : "hidden" }}>{scrolls ? <SnapshotRail scroller={scrollRef} step={step} thumb={railThumb} /> : <div className="season-snapshot-rail" />}</div> : null}
  </section>;
}
