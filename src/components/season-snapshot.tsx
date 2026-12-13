"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { SNAPSHOT_ALL_UP_TO, snapshotKeyColumns, snapshotLegendSpot, snapshotPreset } from "@/lib/season-snapshot-chart.js";
import { hiddenKey, loadSeasonSnapshot, POOL_KEY, RANGE_KEY, readSavedSnapshot, readSetting, saveSetting, snapshotColors, snapshotRefreshKey, VIEW_KEY, type Player, type Range, type Snapshot, type SnapshotPreset, type Week } from "./season-snapshot-data";
import { KEY_MIN_REM, CHALK_KEY_MIN_REM, SnapshotChart } from "./season-snapshot-plot";
import { haptic } from "@/lib/haptics-client";
export { loadSeasonSnapshot, snapshotColors, snapshotRefreshKey, type Snapshot };

/** How far inside the plot's box the chalkboard's legend sits: clear of the axis on the left, the week names below, and the last week's line. */
const LEGEND_INSET_LEFT = 12, LEGEND_INSET_TOP = 4, LEGEND_INSET_RIGHT = 16, LEGEND_INSET_BOTTOM = 22;

/** The chart and its player key. Kept separate from loading so it renders from plain data. */
function SnapshotView({ standings, snapshot, isPlayoff, range = "all", view, bowl = false, chalk = false, viewerId, fromZero = false, reveal = true, onDrawn }: { standings: Player[]; snapshot: Snapshot; isPlayoff: boolean; range?: Range; fromZero?: boolean; reveal?: boolean; onDrawn?: () => void; view?: "regular" | "playoffs"; bowl?: boolean; chalk?: boolean; viewerId?: string | null }) {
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
  // With "Start at 0" on, the names show each player's wins in the six-week stretch on screen, as the lines do (owner, 2026-12-11).
  const [stretchTotals, setStretchTotals] = useState<Map<string, number> | null>(null);
  const chartTotals = fromZero && range === "six" && !showPlayoffs && stretchTotals ? stretchTotals : new Map((lastPoint?.scores ?? []).map((score) => [score.playerId, score.wins]));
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

  // The chalkboard's legend keeps off the lines (owner, 2026-12-13): it moves to a corner no line runs through, else to open room elsewhere,
  // and when one column finds no room it goes to two columns (it never goes away). Worked out again whenever the chart settles (a slide of the 6 Wk view, a player shown or hidden, the axis moving).
  const chartsRef = useRef<HTMLDivElement>(null);
  const legendRef = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<{ left: number; top: number; two: boolean } | null>(null);
  useLayoutEffect(() => {
    const charts = chartsRef.current, picker = pickerRef.current, legend = legendRef.current;
    if (!chalk || !charts || !picker || !legend) return;
    const measure = () => {
      const scroller = charts.querySelector<HTMLElement>(".season-snapshot-plot-scroll"), home = picker.offsetParent;
      if (!scroller || !home) return;
      const box = scroller.getBoundingClientRect(), origin = home.getBoundingClientRect();
      const plot = { left: box.left - origin.left + LEGEND_INSET_LEFT, top: box.top - origin.top + LEGEND_INSET_TOP, right: box.right - origin.left - LEGEND_INSET_RIGHT, bottom: box.bottom - origin.top - LEGEND_INSET_BOTTOM };
      // Points along every line in view, every few pixels, in the same pixels as the legend's spot.
      const from = box.left + LEGEND_INSET_LEFT, to = box.right - LEGEND_INSET_RIGHT;
      const points: Array<[number, number]> = [];
      charts.querySelectorAll<SVGPathElement>(".season-snapshot-lines .season-snapshot-ribbon > path:first-child").forEach((path) => {
        const reach = path.getBoundingClientRect(), matrix = path.getScreenCTM();
        if (!matrix || reach.right < from || reach.left > to) return;
        const length = path.getTotalLength(), count = Math.max(2, Math.ceil(length / 5));
        for (let index = 0; index <= count; index += 1) {
          const at = path.getPointAtLength((length * index) / count);
          const x = matrix.a * at.x + matrix.c * at.y + matrix.e, y = matrix.b * at.x + matrix.d * at.y + matrix.f;
          if (x >= from && x <= to) points.push([x - origin.left, y - origin.top]);
        }
      });
      // The legend's size in one column and in two, measured both ways and put back as it was.
      const wasTwo = legend.classList.contains("is-two");
      legend.classList.remove("is-two");
      const one = { width: picker.offsetWidth, height: picker.offsetHeight };
      legend.classList.add("is-two");
      const two = { width: picker.offsetWidth, height: picker.offsetHeight };
      legend.classList.toggle("is-two", wasTwo);
      const next = snapshotLegendSpot(plot, [one, two], points);
      const nextTwo = next.shape === 1;
      setSpot((current) => current && Math.abs(current.left - next.left) < 1 && Math.abs(current.top - next.top) < 1 && current.two === nextTwo ? current : { left: next.left, top: next.top, two: nextTwo });
    };
    measure();
    let timer = 0;
    const settle = () => { window.clearTimeout(timer); timer = window.setTimeout(measure, 160); };
    const mutations = new MutationObserver(settle);
    mutations.observe(charts, { attributes: true, childList: true, subtree: true });
    const sizes = new ResizeObserver(settle);
    sizes.observe(charts);
    sizes.observe(legend);
    return () => { window.clearTimeout(timer); mutations.disconnect(); sizes.disconnect(); };
  }, [chalk]);
  const legendSpot = spot && !picking ? spot : null;

  return <div className="season-snapshot-layout">
    <div className="season-snapshot-charts" ref={chartsRef}>
      {/* The playoff chart replaces the regular-season chart; it starts from each
          player's final regular-season total. */}
      {showPlayoffs
        ? <SnapshotChart baseline={playoffBaseline} chalk={chalk} onDrawn={onDrawn} reveal={reveal} colors={colors} hoverId={hoverId} isPlayoff onHover={setHoverId} players={visible} showTitle={false} title="Playoffs" weeks={snapshot.playoffs} />
        : <SnapshotChart baseline={{}} chalk={chalk} onDrawn={onDrawn} reveal={reveal} colors={colors} hoverId={hoverId} isPlayoff={false} onHover={setHoverId} players={visible} showTitle={false} axisName={bowl ? "Bowl day" : undefined} title={bowl ? "Bowl Pool" : "Regular season"} weeks={snapshot.regular} windowed={range === "six"} fromZero={fromZero && range === "six"} onStretch={setStretchTotals} />}
    </div>
    {chalk ? <>
      {/* One running list of who is drawn, in the chart's top left; tapping it opens the list of everyone to choose from (owner, 2026-11-29). */}
      <div className="season-snapshot-picker" ref={pickerRef} style={legendSpot ? { left: legendSpot.left, top: legendSpot.top } : undefined}>
        <div className={`season-snapshot-legend${legendSpot?.two ? " is-two" : ""}`} ref={legendRef}>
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
  // The lines draw in from the left the first time the chart shows; switching to another pool or half of the season after that fades the
  // new chart in where it sits instead of drawing it again (owner, 2026-12-13).
  const [drawnOnce, setDrawnOnce] = useState(false);
  const onDrawn = useCallback(() => setDrawnOnce(true), []);
  const [retry, setRetry] = useState(0);
  const [opened, setOpened] = useState(false);
  const [range, setRange] = useState<Range>("all");
  const [view, setView] = useState<"regular" | "playoffs">("playoffs");
  const [pool, setPool] = useState<"pickem" | "bowl">("pickem");
  // The clubhouse's 6 Wk "Start at 0" (owner, 2026-12-09): a small switch that pops up beside 6 Wk, like the ticket's Pool action.
  const [fromZero, setFromZero] = useState(false);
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
      {/* Left of All / 6 Wk, so the switch never moves when it appears (owner, 2026-12-09). */}
      {chalk && !showPlayoffs && range === "six" ? <div aria-label="Six-week start" className="club-pool-filter season-snapshot-zero" role="group">
        <button aria-pressed={fromZero} onClick={() => { haptic("tick"); setFromZero(!fromZero); }} title="Everyone starts the six weeks at zero" type="button"><i aria-hidden="true" />Start at 0</button>
      </div> : null}
      {!showPlayoffs ? <div aria-label="Weeks shown" className="season-snapshot-range" role="group">
        <button aria-pressed={range === "all"} onClick={() => chooseRange("all")} type="button">All</button>
        <button aria-pressed={range === "six"} onClick={() => chooseRange("six")} type="button">{onBowl ? "6 Days" : "6 Wk"}</button>
      </div> : null}
    </div>
    <div className="season-snapshot-body">
      {onBowl && bowl ? (bowl.weeks.length === 0 ? <p className="season-snapshot-message">The Bowl Pool&rsquo;s chart starts once the first bowl day is final.</p> : <SnapshotView fromZero={fromZero} viewerId={viewerId} bowl chalk={chalk} onDrawn={onDrawn} reveal={!drawnOnce} key="bowl" range={range} snapshot={{ regular: bowl.weeks, playoffs: [], colorOrder: snapshot?.colorOrder ?? [] }} standings={bowl.players} isPlayoff={false} view="regular" />) : error ? <div className="season-snapshot-message" role="alert">{error} <button className="underline" onClick={() => setRetry((current) => current + 1)} type="button">Retry</button></div> : !snapshot ? <p className="season-snapshot-message">Loading scores…</p> : <SnapshotView fromZero={fromZero} viewerId={viewerId} chalk={chalk} onDrawn={onDrawn} reveal={!drawnOnce} isPlayoff={isPlayoff} key={showPlayoffs ? "playoffs" : "regular"} range={range} snapshot={snapshot} standings={standings} view={shownView} />}
    </div>
  </div>;
}
