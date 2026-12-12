"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { snapshotAxis, snapshotNearestLine, snapshotFromZero, snapshotRibbons, snapshotRibbonPath, snapshotRoundGroups, snapshotRoundLines, snapshotStackOrder, snapshotStretch, snapshotWeekLines, snapshotWindowRange, snapshotX } from "@/lib/season-snapshot-chart.js";
import { WINDOW_WEEKS, type Player, type Week } from "./season-snapshot-data";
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
const LABEL_LINE = 11;
/** The radius of a player's starting dot on the playoff chart before any game day is charted. */
const START_DOT = 5;
/** The narrowest a name's box in the player key may be, in rem: the same width the stylesheet gives it. */
export const KEY_MIN_REM = 6.6;
export const CHALK_KEY_MIN_REM = 5.8;

export function SnapshotChart({
  title, showTitle, weeks: allWeeks, players, colors, baseline: startBaseline, hoverId, onHover, isPlayoff, windowed = false, axisName, chalk = false, fromZero = false, onStretch,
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
  const stretchWeek = fromZero && scrolls ? valueWeeks[Math.max(0, Math.min(valueWeeks.length, Math.round(edges.to)) - 1)] : undefined;
  const stretchKey = stretchWeek ? stretchWeek.scores.map((score) => `${score.playerId}:${score.wins}`).join(",") : "";
  useEffect(() => {
    if (!onStretch) return;
    onStretch(stretchKey ? new Map(stretchKey.split(",").map((pair) => { const at = pair.lastIndexOf(":"); return [pair.slice(0, at), Number(pair.slice(at + 1))] as [string, number]; })) : null);
  }, [onStretch, stretchKey]);
  const target = snapshotAxis(range.min, range.max, !scrolls && !isPlayoff);
  const { low, ceiling, ticks, leaving } = useSpringAxis(target);
  const plotHeight = height - PLOT_TOP - bottom;
  const x = (weekIndex: number) => snapshotX(weekIndex, weekCount, plotWidth, PLOT_LEFT, right);
  const y = (wins: number) => PLOT_TOP + plotHeight * (1 - (wins - low) / (ceiling - low));
  const drawnTicks = [...ticks.map((tick) => ({ tick, gone: false })), ...leaving.map((tick) => ({ tick, gone: true }))];
  const clip = useId().replaceAll(":", "");
  // Lines that share a path stack by who held the greater total most recently.
  // Painting runs bottom lane first so the line that was ahead most recently is on top.
  const stacked = useMemo(() => snapshotStackOrder(valueWeeks, players, baseline), [valueWeeks, players, baseline]);
  // The 6-week view starts its lines at the whole week at or before its left edge: the starting points show only when
  // the window rests on a week, and while it moves between weeks they slide out of view instead of jumping in.
  const firstWeek = scrolls ? Math.floor(edges.from) : 0;
  // The lines are drawn once for the axis they are heading to, and only stretched while the axis glides there (owner, 2026-11-30:
  // redrawing every line on every frame made the 6 Wk scrolling stutter). At rest the stretch is none, so they sit exactly as drawn.
  // The ribbons in the order they are painted (bottom lane first): drawn below, and the map a tap is read against.
  const ribbons = useMemo(() => {
    const xAt = (weekIndex: number) => snapshotX(weekIndex, weekCount, plotWidth, PLOT_LEFT, right);
    const yAt = (wins: number) => PLOT_TOP + plotHeight * (1 - (wins - target.low) / (target.ceiling - target.low));
    const rank = new Map(stacked.map((player, index) => [player.id, index]));
    return snapshotRibbons(valueWeeks, stacked, baseline, xAt, yAt, 3, firstWeek)
      .sort((a, b) => (rank.get(b.playerId) ?? 0) - (rank.get(a.playerId) ?? 0));
  }, [valueWeeks, stacked, baseline, weekCount, plotWidth, right, plotHeight, target.low, target.ceiling, firstWeek]);
  const lines = useMemo(() => {
    return ribbons
      .map((ribbon) => <g className={`season-snapshot-ribbon ${hoverId && hoverId !== ribbon.playerId ? "is-dim" : ""}`} key={`${ribbon.weekIndex}:${ribbon.playerId}`} onPointerEnter={(event) => { if (event.pointerType === "mouse") onHover(ribbon.playerId); }} onPointerLeave={(event) => { if (event.pointerType === "mouse") onHover(null); }}>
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
          {drawnTicks.map(({ tick, gone }) => <text className={`season-snapshot-tick${gone ? " is-leaving" : ""}`} fill="#536077" fontFamily="Arial, sans-serif" fontSize="11" key={tick} textAnchor="end" x={AXIS_WIDTH - 4} y={y(tick) + 4}>{tick}</text>)}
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
            {weeks.map((week, index) => <g key={week.id}>
              <line stroke="#e8e0d1" strokeDasharray="2 4" x1={x(index + 1)} x2={x(index + 1)} y1={PLOT_TOP} y2={height - bottom} />
              {byDay
                ? (week.roundDays ?? 2) > 1 ? <text fill="#536077" fontFamily="Arial, sans-serif" fontSize="10" fontWeight="700" textAnchor="middle" x={x(index + 1)} y={height - 5 - nameLines * LABEL_LINE}>{week.day}</text> : null
                : labels[index].map((line, lineIndex) => <text fill="#39465b" fontFamily="Arial, sans-serif" fontSize="10" fontWeight="700" key={lineIndex} textAnchor={index === weeks.length - 1 ? "end" : "middle"} x={x(index + 1)} y={height - 5 - (bottom - PLOT_BOTTOM) / 2 + (lineIndex - (labels[index].length - 1) / 2) * LABEL_LINE}>{line}</text>)}
            </g>)}
            {rounds.map((round) => <g key={`${round.label}:${round.first}`}>
              {round.lines.map((line, lineIndex) => <text fill="#39465b" fontFamily="Arial, sans-serif" fontSize="10" fontWeight="700" key={lineIndex} textAnchor="middle" x={(x(round.first + 1) + x(round.last + 1)) / 2} y={height - 5 - ((nameLines - 1) * LABEL_LINE) / 2 + (lineIndex - (round.lines.length - 1) / 2) * LABEL_LINE}>{line}</text>)}
            </g>)}
            {/* The window clip sits on a wrapper: the reveal animation's own clip-path replaces one on the lines' group. */}
            <g clipPath={scrolls ? `url(#${clip}-window)` : undefined}><g className="season-snapshot-lines" clipPath={`url(#${clip}-plot)`}>
              <g transform={lineTransform}>{lines}</g>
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
