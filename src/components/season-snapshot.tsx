"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { SNAPSHOT_ALL_UP_TO, snapshotAxis, snapshotKeyColumns, snapshotNearestLine, snapshotPreset, snapshotRibbons, snapshotRibbonPath, snapshotRoundGroups, snapshotRoundLines, snapshotStackOrder, snapshotStretch, snapshotWeekLines, snapshotWindowRange, snapshotX } from "@/lib/season-snapshot-chart.js";

import { hiddenKey, loadSeasonSnapshot, POOL_KEY, RANGE_KEY, readSavedSnapshot, readSetting, saveSetting, snapshotColors, snapshotRefreshKey, VIEW_KEY, WINDOW_WEEKS, type Player, type Range, type Snapshot, type SnapshotPreset, type Week } from "./season-snapshot-data";
import { SnapshotRail, usePlotDrag, useSpringAxis } from "./season-snapshot-motion";
export { loadSeasonSnapshot, snapshotColors, snapshotRefreshKey, type Snapshot };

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
const KEY_MIN_REM = 6.6;
const CHALK_KEY_MIN_REM = 5.8;

function SnapshotChart({
  title, showTitle, weeks, players, colors, baseline, hoverId, onHover, isPlayoff, windowed = false, axisName, chalk = false,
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
}) {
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
  const range = snapshotWindowRange(weeks, players, baseline, edges.from, edges.to);
  const target = snapshotAxis(range.min, range.max, !scrolls && !isPlayoff);
  const { low, ceiling, ticks, leaving } = useSpringAxis(target);
  const plotHeight = height - PLOT_TOP - bottom;
  const x = (weekIndex: number) => snapshotX(weekIndex, weekCount, plotWidth, PLOT_LEFT, right);
  const y = (wins: number) => PLOT_TOP + plotHeight * (1 - (wins - low) / (ceiling - low));
  const drawnTicks = [...ticks.map((tick) => ({ tick, gone: false })), ...leaving.map((tick) => ({ tick, gone: true }))];
  const clip = useId().replaceAll(":", "");
  // Lines that share a path stack by who held the greater total most recently.
  // Painting runs bottom lane first so the line that was ahead most recently is on top.
  const stacked = useMemo(() => snapshotStackOrder(weeks, players, baseline), [weeks, players, baseline]);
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
    return snapshotRibbons(weeks, stacked, baseline, xAt, yAt, 3, firstWeek)
      .sort((a, b) => (rank.get(b.playerId) ?? 0) - (rank.get(a.playerId) ?? 0));
  }, [weeks, stacked, baseline, weekCount, plotWidth, right, plotHeight, target.low, target.ceiling, firstWeek]);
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

/** The chart and its player key. Kept separate from loading so it renders from plain data. */
function SnapshotView({ standings, snapshot, isPlayoff, range = "all", view, bowl = false, chalk = false, viewerId }: { standings: Player[]; snapshot: Snapshot; isPlayoff: boolean; range?: Range; view?: "regular" | "playoffs"; bowl?: boolean; chalk?: boolean; viewerId?: string | null }) {
  // Once the playoffs begin the chart can show either half; before then, only the regular season.
  const showPlayoffs = !bowl && (view ? view === "playoffs" : isPlayoff || snapshot.playoffs.length > 0);
  // The Bowl Pool's chart (a point a bowl day) keeps its own hidden players.
  const phase = bowl ? "bowl" : showPlayoffs ? "playoffs" : "regular";
  // Last choice wins. With no saved choice, the playoff chart starts without
  // players who are out of the playoff race; press a name to bring one back.
  const [hidden, setHidden] = useState<Set<string>>(() => {
    const saved = readSetting(hiddenKey(phase));
    if (saved) {
      try {
        const ids: unknown = JSON.parse(saved);
        if (Array.isArray(ids)) return new Set(ids.filter((id): id is string => typeof id === "string"));
      } catch { /* fall through to the default */ }
    }
    if (showPlayoffs) return new Set(standings.filter((player) => player.eliminated).map((player) => player.id));
    // A big pool starts on its top five (and you), so the chart opens readable; a pool of eight or fewer shows everyone.
    if (standings.length <= SNAPSHOT_ALL_UP_TO) return new Set<string>();
    const shown = snapshotPreset("me-top5", [...standings].sort((a, b) => b.wins - a.wins).map((player) => player.id), viewerId, Object.fromEntries(standings.map((player) => [player.id, player.wins])));
    return new Set(standings.map((player) => player.id).filter((id) => !shown.has(id)));
  });
  const [hoverId, setHoverId] = useState<string | null>(null);
  // The chalkboard picks its players from a drop-down list (owner, 2026-11-28), so a pool of any size fits; a legend names who is drawn.
  const [picking, setPicking] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!picking) return;
    const away = (event: PointerEvent) => { if (!pickerRef.current?.contains(event.target as Node)) setPicking(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { event.stopPropagation(); setPicking(false); } };
    document.addEventListener("pointerdown", away); document.addEventListener("keydown", escape, true);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", escape, true); };
  }, [picking]);

  // Colors follow the person, never their rank or who is visible.
  const colors = snapshotColors(standings, snapshot.colorOrder, chalk);
  const visible = standings.filter((player) => !hidden.has(player.id));
  const chooseHidden = (next: Set<string>) => {
    setHidden(next);
    saveSetting(hiddenKey(phase), JSON.stringify([...next]));
    setHoverId(null);
  };
  const toggle = (id: string) => {
    const next = new Set(hidden);
    if (next.has(id)) next.delete(id); else next.add(id);
    chooseHidden(next);
  };
  const lastRegular = snapshot.regular.at(-1);
  const playoffBaseline = Object.fromEntries((lastRegular?.scores ?? []).map((score) => [score.playerId, score.wins]));
  // The key shows what the chart shows: each player's total at the chart's last
  // point, never the live standings. Standings move as games finish, the chart
  // moves once when the week settles, and the two must change together.
  const lastPoint = showPlayoffs ? (snapshot.playoffs.filter((week) => week.scores.length > 0).at(-1) ?? lastRegular) : lastRegular;
  const chartTotals = new Map((lastPoint?.scores ?? []).map((score) => [score.playerId, score.wins]));
  const keyRows = standings
    .map((player, order) => ({ player, order, total: chartTotals.get(player.id) ?? 0 }))
    .sort((a, b) => b.total - a.total || a.order - b.order);
  // Quick choices over the key: the top five on the chart, you and the top five (when you are not already in it), everyone, nobody.
  const rankedNow = keyRows.map(({ player }) => player.id);
  const meOutsideTop = Boolean(viewerId && rankedNow.includes(viewerId) && !snapshotPreset("top5", rankedNow, null, chartTotals).has(viewerId));
  const presets: Array<{ key: SnapshotPreset; label: string }> = [
    ...(standings.length > 5 ? [{ key: "top5" as const, label: "Top 5" }] : []),
    ...(meOutsideTop ? [{ key: "me-top5" as const, label: "Me + Top 5" }] : []),
    { key: "all", label: "All" },
    { key: "none", label: "None" },
  ];
  // The key's rows come out even (six and five, not eight and three): how many names go across follows from the room there is.
  const keyRef = useRef<HTMLDivElement>(null);
  const [keyColumns, setKeyColumns] = useState<number | null>(null);
  const names = keyRows.length;
  useLayoutEffect(() => {
    const element = keyRef.current;
    if (!element) return;
    const measure = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      // On the chalkboard the list opens over the chart, a little narrower than the Pad's: a wider name tile, so no name is cut short.
      const columns = snapshotKeyColumns(names, element.clientWidth, (chalk ? CHALK_KEY_MIN_REM : KEY_MIN_REM) * rem, parseFloat(getComputedStyle(element).columnGap) || 0);
      setKeyColumns((current) => current === columns ? current : columns);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [names, chalk, picking]);   // measured once the list is open (it is not there while closed)

  return <div className="season-snapshot-layout">
    <div className="season-snapshot-charts">
      {/* The playoff chart replaces the regular-season chart; it starts from each
          player's final regular-season total. */}
      {showPlayoffs
        ? <SnapshotChart baseline={playoffBaseline} chalk={chalk} colors={colors} hoverId={hoverId} isPlayoff onHover={setHoverId} players={visible} showTitle={false} title="Playoffs" weeks={snapshot.playoffs} />
        : <SnapshotChart baseline={{}} chalk={chalk} colors={colors} hoverId={hoverId} isPlayoff={false} onHover={setHoverId} players={visible} showTitle={false} axisName={bowl ? "Bowl day" : undefined} title={bowl ? "Bowl Pool" : "Regular season"} weeks={snapshot.regular} windowed={range === "six"} />}
    </div>
    {chalk ? <>
      {/* One running list of who is drawn, in the chart's top left; tapping it opens the list of everyone to choose from (owner, 2026-11-29). */}
      <div className="season-snapshot-picker" ref={pickerRef}>
        <div className="season-snapshot-legend">
          <ol aria-label="Players drawn">
            {keyRows.filter(({ player }) => !hidden.has(player.id)).map(({ player, total }) => <li className={hoverId && hoverId !== player.id ? "is-dim" : undefined} key={player.id}>
              <span aria-hidden="true" className="season-snapshot-swatch" style={{ backgroundColor: colors.get(player.id) }} />
              <span className="season-snapshot-key-name">{player.firstName}</span><strong>{total}</strong>
            </li>)}
          </ol>
          <button aria-expanded={picking} aria-label={`Players: ${visible.length} of ${standings.length} drawn. Choose who is drawn`} className="season-snapshot-legend-open" onClick={() => setPicking((open) => !open)} type="button">
            <span>{visible.length} of {standings.length}</span><span aria-hidden="true" className="season-snapshot-picker-caret">▾</span>
          </button>
        </div>
        {picking ? <div className="season-snapshot-picker-list">
          <div aria-label="Players shown on the chart" className="season-snapshot-key" ref={keyRef} style={keyColumns ? { "--key-columns": keyColumns } as CSSProperties : undefined}>
            {keyRows.map(({ player, total }) => {
              const shown = !hidden.has(player.id);
              return <button aria-label={`${player.firstName}, ${total} wins. ${shown ? "Shown; press to hide" : "Hidden; press to show"}`} aria-pressed={shown} className={`season-snapshot-key-row ${shown ? "" : "is-hidden"}`} key={player.id} onBlur={() => setHoverId(null)} onClick={() => toggle(player.id)} onFocus={() => shown && setHoverId(player.id)} onMouseEnter={() => shown && setHoverId(player.id)} onMouseLeave={() => setHoverId(null)} type="button">
                <span aria-hidden="true" className="season-snapshot-swatch" style={{ backgroundColor: colors.get(player.id) }} />
                <span className="season-snapshot-key-name">{player.firstName}</span><strong>{total}</strong>
              </button>;
            })}
            <div aria-label="Players to show" className="season-snapshot-presets" role="group">
              {presets.map(({ key, label }) => {
                const shown = snapshotPreset(key, keyRows.map(({ player }) => player.id), viewerId, chartTotals);
                const on = shown.size === visible.length && visible.every((player) => shown.has(player.id));
                return <button aria-pressed={on} className="season-snapshot-show-all" key={key} onClick={() => chooseHidden(new Set(standings.map((player) => player.id).filter((id) => !shown.has(id))))} type="button">{label}</button>;
              })}
              <span className="season-snapshot-count">{visible.length} of {standings.length} shown</span>
            </div>
          </div>
        </div> : null}
      </div>
    </> : <div aria-label="Players shown on the chart" className="season-snapshot-key" ref={keyRef} style={keyColumns ? { "--key-columns": keyColumns } as CSSProperties : undefined}>
      {keyRows.map(({ player, total }) => {
        const shown = !hidden.has(player.id);
        return <button aria-label={`${player.firstName}, ${total} wins. ${shown ? "Shown; press to hide" : "Hidden; press to show"}`} aria-pressed={shown} className={`season-snapshot-key-row ${shown ? "" : "is-hidden"}`} key={player.id} onBlur={() => setHoverId(null)} onClick={() => toggle(player.id)} onFocus={() => shown && setHoverId(player.id)} onMouseEnter={() => shown && setHoverId(player.id)} onMouseLeave={() => setHoverId(null)} type="button">
          <span aria-hidden="true" className="season-snapshot-swatch" style={{ backgroundColor: colors.get(player.id) }} />
          <span className="season-snapshot-key-name">{player.firstName}</span><strong>{total}</strong>
        </button>;
      })}
      <div aria-label="Players to show" className="season-snapshot-presets" role="group">
        {presets.map(({ key, label }) => {
          const shown = snapshotPreset(key, keyRows.map(({ player }) => player.id), viewerId, chartTotals);
          const on = shown.size === visible.length && visible.every((player) => shown.has(player.id));
          return <button aria-pressed={on} className="season-snapshot-show-all" key={key} onClick={() => chooseHidden(new Set(standings.map((player) => player.id).filter((id) => !shown.has(id))))} type="button">{label}</button>;
        })}
        <span className="season-snapshot-count">{visible.length} of {standings.length} shown</span>
      </div>
    </div>}
  </div>;
}

/** The Bowl Pool's chart, a point a bowl day (see `bowlSnapshot`), and its players, for the clubhouse chalkboard's Bowl side. */
type BowlChart = { weeks: Week[]; players: Player[] };

/**
 * The back of the Pick'em Pad, and the clubhouse chalkboard's full chart. Loads the first time it is turned over (or opened).
 * Given `bowl` (the chalkboard in bowl season), a Pick'em | Bowl switch picks which pool it charts.
 */
export default function SeasonSnapshot({ standings, refreshKey, isPlayoff, active, bowl, chalk = false, viewerId = null }: { standings: Player[]; refreshKey: string; isPlayoff: boolean; active: boolean; bowl?: BowlChart | null; chalk?: boolean; viewerId?: string | null }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [opened, setOpened] = useState(false);
  const [range, setRange] = useState<Range>("all");
  const [view, setView] = useState<"regular" | "playoffs">("playoffs");
  const [pool, setPool] = useState<"pickem" | "bowl">("pickem");
  // The saved view is read when the pad is first turned over, never during the
  // first render, so the server and browser always agree on the markup.
  if (active && !opened) {
    setOpened(true);
    setRange(readSetting(RANGE_KEY) === "six" ? "six" : "all");
    setView(readSetting(VIEW_KEY) === "regular" ? "regular" : "playoffs");
    setPool(readSetting(POOL_KEY) === "bowl" ? "bowl" : "pickem");
    const saved = readSavedSnapshot();
    if (saved) setSnapshot(saved);
  }

  const fetchSnapshot = useCallback((key: string) => loadSeasonSnapshot(key), []);

  // The chart only changes when a week's last pick settles, which also changes
  // the standings the page already refreshes. So it loads only while the back is
  // showing, and only when those standings differ from what it last loaded this
  // visit. Turning the pad back and forth costs nothing, and there is no polling.
  const loadedFor = useRef<string | null>(null);
  const requestId = useRef(0);
  useEffect(() => {
    if (!active) return;
    // The same key the clubhouse chalkboard reads with, so a chart the room already read opens at once; a retry asks again.
    const wanted = retry ? `${refreshKey}#${retry}` : refreshKey;
    if (loadedFor.current === wanted) return;
    const id = ++requestId.current;
    void fetchSnapshot(wanted).then((data) => {
      if (id !== requestId.current) return;
      loadedFor.current = wanted;
      setSnapshot(data);
      setError("");
    }).catch((reason) => {
      if (id === requestId.current) setError(reason instanceof Error ? reason.message : "Season Snapshot could not be loaded.");
    });
  }, [active, refreshKey, retry, fetchSnapshot]);

  // Once the playoffs begin a Season | Playoffs switch appears and the chart opens on the playoffs (starting dots, with the first game day
  // waiting on the axis, until that day is final). The week-range toggle belongs to the regular-season chart only.
  const onBowl = Boolean(bowl) && pool === "bowl";
  const hasPlayoffs = !onBowl && (isPlayoff || (snapshot?.playoffs.length ?? 0) > 0);
  const shownView = hasPlayoffs ? view : "regular";
  const showPlayoffs = shownView === "playoffs";
  const chooseView = (next: "regular" | "playoffs") => {
    setView(next);
    saveSetting(VIEW_KEY, next);
  };
  const choosePool = (next: "pickem" | "bowl") => {
    setPool(next);
    saveSetting(POOL_KEY, next);
  };
  const chooseRange = (next: Range) => {
    setRange(next);
    saveSetting(RANGE_KEY, next);
  };

  return <div className="season-snapshot">
    <div className="pickem-ledger-masthead">
      <h2>Season Snapshot</h2>
      {bowl ? <div aria-label="Pool shown" className="season-snapshot-range season-snapshot-view" role="group">
        <button aria-pressed={!onBowl} onClick={() => choosePool("pickem")} type="button">Pick&rsquo;em</button>
        <button aria-pressed={onBowl} onClick={() => choosePool("bowl")} type="button">Bowl</button>
      </div> : null}
      {hasPlayoffs ? <div aria-label="Season half shown" className="season-snapshot-range season-snapshot-view" role="group">
        <button aria-pressed={!showPlayoffs} onClick={() => chooseView("regular")} type="button">Season</button>
        <button aria-pressed={showPlayoffs} onClick={() => chooseView("playoffs")} type="button">Playoffs</button>
      </div> : null}
      {!showPlayoffs ? <div aria-label="Weeks shown" className="season-snapshot-range" role="group">
        <button aria-pressed={range === "all"} onClick={() => chooseRange("all")} type="button">All</button>
        <button aria-pressed={range === "six"} onClick={() => chooseRange("six")} type="button">{onBowl ? "6 Days" : "6 Wk"}</button>
      </div> : null}
    </div>
    <div className="season-snapshot-body">
      {onBowl && bowl ? (bowl.weeks.length === 0 ? <p className="season-snapshot-message">The Bowl Pool&rsquo;s chart starts once the first bowl day is final.</p> : <SnapshotView viewerId={viewerId} bowl chalk={chalk} key="bowl" range={range} snapshot={{ regular: bowl.weeks, playoffs: [], colorOrder: snapshot?.colorOrder ?? [] }} standings={bowl.players} isPlayoff={false} view="regular" />) : error ? <div className="season-snapshot-message" role="alert">{error} <button className="underline" onClick={() => setRetry((current) => current + 1)} type="button">Retry</button></div> : !snapshot ? <p className="season-snapshot-message">Loading scores…</p> : <SnapshotView viewerId={viewerId} chalk={chalk} isPlayoff={isPlayoff} key={showPlayoffs ? "playoffs" : "regular"} range={range} snapshot={snapshot} standings={standings} view={shownView} />}
    </div>
  </div>;
}
