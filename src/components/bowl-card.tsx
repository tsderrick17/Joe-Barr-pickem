"use client";

import { useEffect, useRef, useState } from "react";
import Collapse from "@/components/collapse";
import { BowlClaimSeat, BowlCrest } from "@/components/bowl-pool-marks";
import BowlScoreTile from "@/components/bowl-score-tile";
import PlayerTrophyName from "@/components/player-trophy-name";
import { takeBowlPrefetch } from "@/lib/bowl-prefetch";
import { fetchWithSession } from "@/lib/auth-session";
import { bowlColumnName, bowlGameNote, bowlMatchupTeamLabels, bowlTeamDisplayLabel } from "@/lib/bowl-pool.js";
import { currentSeasonYear } from "@/lib/season";
import { dateFormat } from "@/lib/date-format.js";

type BowlStandingsData = {
  season?: { season_year: number };
  optedIn?: boolean;
  entryOpen?: boolean;
  games: Array<{ id: string; bowl_name: string; status?: string; provider_game_id?: string; is_cfp?: boolean; kickoff_at?: string; away_team_id?: string | null; home_team_id?: string | null; awayTeam?: { id: string; full_name: string; short_name?: string | null; abbreviation?: string | null } | null; homeTeam?: { id: string; full_name: string; short_name?: string | null; abbreviation?: string | null } | null; line?: { favorite_team_id?: string | null; locked_spread?: number | string | null; locked_at?: string | null } | null }>;
  standings: Array<{ playerId: string; playerName: string; wins: number; losses: number; tiebreakerTotal: number | null; trophies?: string[]; holdsTrophy?: boolean }>;
  championships?: Array<{ playerId: string; seasonYear: number; playerName: string }>;
  publicPicks: Array<{ playerId: string | null; game_id: string; selected_team_id: string; result: string }>;
  ownPicks?: Array<{ game_id: string; selected_team_id: string }>;
  ownPreviewSelections?: Array<{ game_id: string; side: "favorite" | "underdog" }>;
  automaticResults?: Array<{ playerId: string | null; game_id: string; result: string }>;
  privatePickMarkers?: Array<{ playerId: string | null; game_id: string }>;
};
type BowlMatrixGame = BowlStandingsData["games"][number];
type BowlCellView = { text: string; tone: "win" | "loss" | "pick" | "open" | "locked" };
const BOWL_CELL_CLASS: Record<BowlCellView["tone"], string> = { win: "bowl-cell-win", loss: "bowl-cell-loss", pick: "bowl-cell-pick", open: "bowl-cell-open", locked: "bowl-cell-locked" };


const BOWL_MATRIX_GAMES = [
  "Frisco", "LA", "Salute to Veterans", "Cure", "68 Ventures", "Xbox", "Myrtle Beach", "Gasparilla",
  "Playoff Game #1", "Playoff Game #2", "Playoff Game #3", "Playoff Game #4", "Potato", "Boca Raton", "New Orleans", "Frisco",
  "Hawai'i", "GameAbove Sports", "Rate", "First Responder", "Military", "Pinstripe", "Fenway", "Pop-Tarts", "Arizona", "New Mexico", "Gator",
  "Birmingham", "Independence", "Music City", "Alamo", "ReliaQuest", "Sun", "Citrus", "Las Vegas", "Armed Forces", "Liberty", "Duke's Mayo", "Holiday",
];

type Props = {
  viewerPlayerId: string | undefined;
  isCommissioner: boolean | undefined;
  /** Players to list (with no wins) before the Bowl Pool has its own standings. */
  fallbackRows: Array<{ id: string; firstName: string }>;
  minimized: boolean;
  /** The off-season: the card is shown whole and its hide button is gone. */
  displayLocked?: boolean;
  savingDisplay: boolean;
  onSetDisplay: (show: boolean) => Promise<void>;
  onError: (message: string) => void;
  /** Called once the card's first load has finished (even if it failed), so the page can reveal everything together. */
  onReady?: () => void;
  /** A past season chosen on the Standings: the card shows that season's Bowl Pool (null: this season). */
  seasonYear?: number | null;
};

/**
 * The Standings page's Bowl Card: the Claim your seat ticket before joining,
 * then the crest, the scoreboard header, and every player's results. It loads
 * its own data, so the rest of the page never redraws when it changes.
 */
/** The favorite is always listed on top, so the spread needs no minus sign. */
export function bowlSpreadLabel(spread: number | string | null | undefined) {
  if (spread == null || spread === "") return "—";
  return String(spread).replace(/^[-−]\s*/, "");
}

export default function BowlCard({ viewerPlayerId, isCommissioner, fallbackRows, minimized, displayLocked = false, savingDisplay, onSetDisplay, onError, onReady, seasonYear = null }: Props) {
  const [bowlStandings, setBowlStandings] = useState<BowlStandingsData | null>(null);
  const [claiming, setClaiming] = useState(false);
  const bowlScrollRef = useRef<HTMLDivElement | null>(null);
  // The score tiles spin once per visit: the first time the Bowl Card comes
  // into view, then land on the real totals about a second later.
  // The scores spin the first time a player looks at the card each day (Eastern), then stay
  // still for the rest of that day.
  const [bowlScoresSettled, setBowlScoresSettled] = useState(false);

  useEffect(() => {
    const loadBowlStandings = () => void ((seasonYear ? null : takeBowlPrefetch()) ?? fetchWithSession(seasonYear ? `/api/bowl-pool?season=${seasonYear}` : "/api/bowl-pool", { cache: "no-store" })).then(async (response) => {
      if (response.ok) setBowlStandings(await response.json() as BowlStandingsData);
    }).catch(() => undefined).finally(() => onReady?.());
    loadBowlStandings();
    const refreshFromHistory = (event: PageTransitionEvent) => { if (event.persisted) loadBowlStandings(); };
    window.addEventListener("pageshow", refreshFromHistory);
    return () => window.removeEventListener("pageshow", refreshFromHistory);
  }, [isCommissioner, onReady, seasonYear]);


  const bowlGames: BowlMatrixGame[] = bowlStandings?.games ?? BOWL_MATRIX_GAMES.map((bowlName, index) => ({ id: `placeholder-${index}`, bowl_name: bowlName }));
  const bowlScheduleReady = Boolean(bowlStandings?.games);
  const bowlRows = [...(bowlStandings?.standings ?? fallbackRows.map((row) => ({ playerId: row.id, playerName: row.firstName, wins: 0, losses: 0, tiebreakerTotal: null, trophies: [], holdsTrophy: false })) ?? [])].sort((first, second) => second.wins - first.wins || first.losses - second.losses || first.playerName.localeCompare(second.playerName));
  const bowlChampion = bowlStandings?.championships?.find((championship) => championship.seasonYear === bowlStandings.season?.season_year);
  const bowlGradedGames = bowlStandings?.games ? bowlStandings.games.filter((game) => ["final", "cancelled", "no_contest"].includes(game.status ?? "")).length : 0;
  const bowlName = (game: (typeof bowlGames)[number]) => bowlColumnName(game);
  const bowlTeamLabel = (team: { id?: string; full_name: string; short_name?: string | null; abbreviation?: string | null } | null | undefined, otherTeam?: { id?: string; full_name: string; short_name?: string | null; abbreviation?: string | null } | null) => {
    if (otherTeam) {
      const [teamLabel, otherLabel] = bowlMatchupTeamLabels(team, otherTeam);
      return team?.id === otherTeam.id ? otherLabel : teamLabel;
    }
    return bowlTeamDisplayLabel(team);
  };
  const bowlDateKey = (game: (typeof bowlGames)[number]) => game.kickoff_at ? dateFormat("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" }).format(new Date(game.kickoff_at)) : "Date TBD";
  const bowlDateGroups = bowlGames.reduce<Array<{ key: string; count: number }>>((groups, game) => { const key = bowlDateKey(game); const last = groups[groups.length - 1]; if (last?.key === key) last.count += 1; else groups.push({ key, count: 1 }); return groups; }, []);
  // Keep the grid's containing block as wide as its generated tracks. Without
  // this, CSS grid tracks overflow the 80rem shell while row borders stop at
  // the shell's edge (which made the table appear to end mid-schedule).
  // The same game width the columns use, so the rows always fill the table behind them.
  const bowlTableMinWidth = `calc(var(--bowl-tile-col, 3rem) + var(--bowl-name-col, 5rem) + 6.5rem + ${bowlGames.length} * var(--bowl-game-width, 7.5rem))`;
  const bowlGameBoundaryClass = (index: number) => {
    const key = bowlDateKey(bowlGames[index]);
    const previousKey = index > 0 ? bowlDateKey(bowlGames[index - 1]) : null;
    const nextKey = index < bowlGames.length - 1 ? bowlDateKey(bowlGames[index + 1]) : null;
    return `${previousKey !== key ? "bowl-edge border-l-2" : ""} ${nextKey !== key ? "border-r-2" : ""} border-[#8d877d]`;
  };
  const bowlTeam = (game: (typeof bowlGames)[number], side: "favorite" | "underdog") => {
    const away = game.awayTeam; const home = game.homeTeam; const favoriteId = game.line?.favorite_team_id;
    const favorite = favoriteId && away?.id === favoriteId ? away : favoriteId && home?.id === favoriteId ? home : away;
    const underdog = favorite?.id === away?.id ? home : away;
    return side === "favorite" ? favorite : underdog;
  };
  const bowlGameTeamLabels = (game: (typeof bowlGames)[number]) => {
    const favorite = bowlTeam(game, "favorite");
    const underdog = bowlTeam(game, "underdog");
    const [favoriteLabel, underdogLabel] = bowlMatchupTeamLabels(favorite, underdog);
    return { favorite, underdog, favoriteLabel, underdogLabel };
  };
  const bowlPickLabel = (game: BowlMatrixGame, teamId: string) => {
    const team = [game.awayTeam, game.homeTeam].find((candidate) => candidate?.id === teamId);
    if (!team) return null;
    const labels = bowlGameTeamLabels(game);
    return team.id === labels.favorite?.id ? labels.favoriteLabel : team.id === labels.underdog?.id ? labels.underdogLabel : bowlTeamLabel(team);
  };
  const graded = (result: string | undefined) => result === "win" ? "win" as const : result === "loss" ? "loss" as const : null;
  const bowlResult = (playerId: string | undefined, game: BowlMatrixGame) => {
    const pick = bowlStandings?.publicPicks.find((candidate) => candidate.playerId === playerId && candidate.game_id === game.id);
    const automatic = bowlStandings?.automaticResults?.find((candidate) => candidate.playerId === playerId && candidate.game_id === game.id);
    return { pick, outcome: graded(pick?.result ?? automatic?.result) };
  };
  // A graded pick keeps its team, in green for a win and red for a loss (owner, 2026-12-15); a result with no pick behind it is W or L.
  const resultCell = (outcome: "win" | "loss" | null, text: string | null): BowlCellView => outcome
    ? { text: text ?? (outcome === "win" ? "W" : "L"), tone: outcome }
    : { text: text ?? "·", tone: text ? "pick" : "open" };
  // Another player's pick: hidden until kickoff (the server only sends it then), the team from kickoff, coloured once graded.
  const bowlCell = (playerId: string, game: BowlMatrixGame): BowlCellView => {
    const { pick, outcome } = bowlResult(playerId, game);
    return resultCell(outcome, pick ? bowlPickLabel(game, pick.selected_team_id) : null);
  };
  const bowlOwnCell = (game: BowlMatrixGame): BowlCellView => {
    const saved = bowlStandings?.ownPicks?.find((pick) => pick.game_id === game.id);
    const { pick, outcome } = bowlResult(viewerPlayerId, game);
    const team = saved?.selected_team_id ?? pick?.selected_team_id;
    if (team || outcome) return resultCell(outcome, team ? bowlPickLabel(game, team) : null);
    const preview = bowlStandings?.ownPreviewSelections?.find((selection) => selection.game_id === game.id);
    return preview ? { text: preview.side === "favorite" ? "FAV" : "DOG", tone: "pick" } : { text: "·", tone: "open" };
  };

  // The card opens with the last bowl that has ended (final or called off) directly beside the frozen player columns (owner, 2026-12-16).
  // Before any bowl has ended it stays at its left edge. Only as the card opens (and opens again after being folded), never on a refresh as scores come in, so a player's own
  // scrolling is never undone.
  const bowlPlaced = useRef(false);
  useEffect(() => {
    if (minimized) { bowlPlaced.current = false; return; }
    if (bowlPlaced.current || !bowlStandings?.games?.length) return;
    const startIndex = bowlStandings.games.findLastIndex((game) => ["final", "postponed", "cancelled", "no_contest"].includes(game.status ?? ""));
    if (startIndex < 1) { bowlPlaced.current = true; return; }
    const frame = window.requestAnimationFrame(() => {
      const container = bowlScrollRef.current;
      const target = container?.querySelector<HTMLElement>(`[data-bowl-game-index="${startIndex}"]`);
      if (!container || !target) return;
      bowlPlaced.current = true;   // marked once placed, so a cancelled frame (a refresh before it ran) still gets its turn
      const targetLeft = target.getBoundingClientRect().left - container.getBoundingClientRect().left + container.scrollLeft;
      const stickyColumns = Number.parseFloat(window.getComputedStyle(container).scrollPaddingLeft) || 0;
      container.scrollLeft = Math.max(0, targetLeft - stickyColumns);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [bowlStandings, minimized]);
  useEffect(() => {
    // Runs only when the card itself changes: an ordinary re-render (a data
    // refresh) must never cancel the landing timer.
    const container = bowlScrollRef.current;
    if (!container || bowlScoresSettled) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const timer = window.setTimeout(() => setBowlScoresSettled(true), 0);
      return () => window.clearTimeout(timer);
    }
    let timer = 0;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      timer = window.setTimeout(() => setBowlScoresSettled(true), 350);
    }, { threshold: 0.25 });
    observer.observe(container);
    return () => { observer.disconnect(); window.clearTimeout(timer); };
  }, [bowlScoresSettled, minimized, bowlStandings]);

  async function claimBowlSeat() {
    if (savingDisplay || claiming) return;
    setClaiming(true);
    try {
      const response = await fetchWithSession("/api/bowl-pool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ optedIn: true, selections: [], championshipTotalGuess: null }),
      });
      if (!response.ok) throw new Error("Your seat in the Bowl Pool could not be saved.");
      const refreshed = await fetchWithSession("/api/bowl-pool", { cache: "no-store" });
      if (refreshed.ok) setBowlStandings(await refreshed.json() as BowlStandingsData);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Your seat in the Bowl Pool could not be saved.");
    } finally {
      setClaiming(false);
    }
  }

  return (
    <>
      {bowlStandings && bowlStandings.optedIn === false && bowlStandings.entryOpen ? <section className="bowl-card-section py-6 sm:py-7"><BowlCrest seasonYear={bowlStandings.season?.season_year ?? currentSeasonYear()} seasonSuffix="Special" title="BOWL CARD" /><BowlClaimSeat busy={savingDisplay || claiming} onClaim={() => void claimBowlSeat()} /></section> : bowlStandings ? <section className={`pickem-ledger bowl-card-section py-6 sm:py-7 ${minimized ? "is-minimized" : ""}`} aria-label="Bowl Card">
          <BowlCrest action={displayLocked ? undefined : <button aria-expanded={!minimized} aria-label={minimized ? "Show Bowl Card" : "Hide Bowl Card"} className="survivor-title-toggle" disabled={savingDisplay} onClick={() => void onSetDisplay(minimized)} title={minimized ? "Show Bowl Card" : "Hide Bowl Card"} type="button">{minimized ? "+" : "−"}</button>} seasonYear={bowlStandings.season?.season_year ?? currentSeasonYear()} seasonSuffix="Special" title="BOWL CARD" />
          <Collapse open={!minimized}>
            {bowlChampion ? <div className="border-b-2 border-(color:--themed-border-10) bg-[#f8f0d8] px-3 py-3 text-center font-bold text-[#5a430c]">🏆 {bowlChampion.playerName} — Bowl Pool Champion</div> : null}
            <div aria-label="Bowl Card, scrolls sideways" className="bowl-standings-scroll overflow-x-auto border-b-2 border-(color:--themed-border-10)" ref={bowlScrollRef} role="region" tabIndex={0}>
              <div style={{ minWidth: bowlTableMinWidth }}>
                <div className="grid bowl-standings-row bowl-standings-head-row" style={{ gridTemplateColumns: `var(--bowl-tile-col, 3rem) var(--bowl-name-col, 5rem) repeat(${bowlGames.length}, minmax(var(--bowl-game-width, 7.5rem), 1fr)) minmax(6.5rem, .72fr)` }}><span aria-hidden="true" className="bowl-standings-head-gutter bowl-standings-sticky sticky left-0 z-30 bg-(color:--themed-bg-18)" style={{ gridColumn: "span 2" }} />{bowlDateGroups.map((group, groupIndex) => <span className={`bowl-standings-date ${groupIndex === 0 ? "bowl-first-game" : ""} border-x-2 border-t-2 border-[#8d877d] bg-[#334155] px-2 py-2 text-center text-[10px] font-black uppercase tracking-wide text-white`} key={group.key} style={{ gridColumn: `span ${group.count} / span ${group.count}` }}>{group.key}</span>)}<span aria-hidden="true" className="bowl-standings-head-end bowl-edge border-l-2 border-[#8d877d] bg-transparent" /></div>
                <div className="grid bowl-standings-row bowl-standings-games-row" style={{ gridTemplateColumns: `var(--bowl-tile-col, 3rem) var(--bowl-name-col, 5rem) repeat(${bowlGames.length}, minmax(var(--bowl-game-width, 7.5rem), 1fr)) minmax(6.5rem, .72fr)` }}><span className="bowl-standings-summary-cell bowl-standings-sticky sticky left-0 z-30 flex min-h-28 flex-col items-center justify-center bg-(color:--themed-bg-18) px-1 text-center uppercase text-slate-700" style={{ gridColumn: "span 2" }}><span className="bowl-games-remaining-label text-[9px] font-black tracking-wide"><span className="block">Games</span><span className="block">remaining</span></span><BowlScoreTile animate landDelay={0} large once="card-games-left" settled={bowlScoresSettled && bowlScheduleReady} value={Math.max(0, bowlGames.length - bowlGradedGames)} /></span>{bowlGames.map((game, index) => { const labels = bowlGameTeamLabels(game); return <span className={`bowl-standings-game-cell ${index === 0 ? "bowl-first-game" : ""} flex flex-col items-center bg-[#f7f3ea] px-2 py-1.5 text-center text-[10px] leading-4 text-slate-700 ${bowlGameBoundaryClass(index)}`} data-bowl-game-index={index} key={`${game.id}-${index}`}><b className="bowl-standings-bowl-name flex min-h-8 w-full items-center justify-center text-xs uppercase leading-4 tracking-wide text-(color:--themed-text-24)">{bowlName(game)}</b><span className="bowl-standings-team block w-full truncate font-bold text-slate-950" title={labels.favorite?.full_name}>{labels.favoriteLabel}</span><span className={`bowl-standings-line block font-mono font-black ${game.line?.locked_at && !bowlGameNote(game) ? "is-official" : "text-slate-950"}`}>{bowlGameNote(game) ?? bowlSpreadLabel(game.line?.locked_spread)}</span><span className="bowl-standings-team block w-full truncate font-bold text-slate-950" title={labels.underdog?.full_name}>{labels.underdogLabel}</span></span>; })}<span className="bowl-standings-tiebreaker-header bowl-edge flex items-center justify-center border-l-2 border-[#8d877d] bg-(color:--themed-bg-18) px-2 py-1.5 text-center text-[10px] font-black uppercase tracking-wide text-slate-700">Tiebreaker</span></div>
                {bowlRows.map((row, rowIndex) => { const rowFill = rowIndex % 2 ? "is-alt bg-[#f3f0e8]" : "bg-(color:--themed-bg-20)"; const isViewer = row.playerId === viewerPlayerId; return <div className={`bowl-standings-player-row bowl-standings-row grid border-b border-(color:--themed-border-11) text-center text-xs ${rowIndex === 0 ? "border-t-2 border-t-[#1d1d1f]" : ""} ${rowFill}`} style={{ gridTemplateColumns: `var(--bowl-tile-col, 3rem) var(--bowl-name-col, 5rem) repeat(${bowlGames.length}, minmax(var(--bowl-game-width, 7.5rem), 1fr)) minmax(6.5rem, .72fr)` }} key={row.playerId}><span className={`bowl-standings-sticky bowl-standings-score-cell sticky left-0 z-30 px-1 py-2 text-center ${rowFill}`}><BowlScoreTile animate landDelay={(rowIndex + 1) * 90} once="card-wins" settled={bowlScoresSettled} value={row.wins} /></span><span className={`bowl-standings-sticky sticky left-[var(--bowl-tile-col,3rem)] z-30 truncate px-1 py-2 text-left font-serif text-[13px] font-extrabold leading-tight tracking-[0.01em] sm:text-base ${rowFill}`} title={row.playerName}><PlayerTrophyName name={row.playerName} showTrophy={Boolean(row.holdsTrophy)} titles={row.trophies} /></span>{bowlGames.map((game, index) => { const cell = isViewer ? bowlOwnCell(game) : bowlCell(row.playerId, game); const locked = !isViewer && bowlStandings?.privatePickMarkers?.some((pick) => pick.playerId === row.playerId && pick.game_id === game.id); const shown: BowlCellView = cell.tone === "open" && locked ? { text: "🔒", tone: "locked" } : cell; return <span className={`px-1 py-2 font-black ${BOWL_CELL_CLASS[shown.tone]} ${index === 0 ? "bowl-first-game" : ""} ${bowlGameBoundaryClass(index)}`} key={`${row.playerId}-${game.id}-${index}`}>{shown.text}{shown.tone === "win" || shown.tone === "loss" ? <span className="sr-only">{shown.tone === "win" ? ", won" : ", lost"}</span> : null}</span>; })}<span className="bowl-standings-tiebreaker-cell bowl-edge flex items-center justify-center border-l-2 border-[#8d877d] px-2 py-2 font-mono text-[13px] font-extrabold tabular-nums text-slate-700 sm:text-base">{row.tiebreakerTotal ?? "—"}</span></div>; })}
              </div>
            </div>
          </Collapse>
        </section> : null}
    </>
  );
}
