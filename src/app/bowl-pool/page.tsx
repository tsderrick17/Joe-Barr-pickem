"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { bowlGameNote, bowlPoolLaunchAt, bowlTeamName } from "@/lib/bowl-pool.js";

import { BowlClaimSeat, BowlCrest } from "@/components/bowl-pool-marks";
import { bowlSpreadLabel } from "@/components/bowl-card";
import { bowlReceiptSummary, bowlSelectionsEqual } from "@/lib/bowl-receipt.js";
import { bowlTeamForSide, cfpRounds, titleGameId } from "@/lib/bowl-ticket-view.js";
import { fetchWithSession } from "@/lib/auth-session";
import { currentSeasonYear } from "@/lib/season";
import { FootballLoadingScreen } from "@/components/football-loader";
import { HapticTap } from "@/components/haptic-tap";
import { haptic } from "@/lib/haptics-client";
import HowItWorksToggle from "@/components/how-it-works-toggle";
import { howItWorksStart } from "@/lib/how-it-works.js";
import { dateFormat } from "@/lib/date-format";

type BowlGame = {
  id: string;
  provider_game_id?: string;
  is_cfp?: boolean | null;
  bowl_name: string;
  kickoff_at: string;
  status?: string;
  line_lock_at?: string;
  venue_city?: string;
  venue_state?: string;
  time_confirmed?: boolean;
  away_team_id?: string;
  home_team_id?: string;
  awayTeam?: { id: string; full_name: string; short_name?: string | null; abbreviation?: string | null; primary_color?: string | null; secondary_color?: string | null } | null;
  homeTeam?: { id: string; full_name: string; short_name?: string | null; abbreviation?: string | null; primary_color?: string | null; secondary_color?: string | null } | null;
  line?: { favorite_team_id?: string | null; locked_spread?: number | string; locked_at?: string | null } | null;
};

/** Kickoff time in Eastern as "7:30P" or "12:00A": A or P instead of AM or PM keeps the narrow date column on one line. */
function shortKickoffTime(kickoffAt: string) {
  return dateFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }).format(new Date(kickoffAt)).replace(/\s?AM$/i, "A").replace(/\s?PM$/i, "P");
}

export default function BowlPoolPage() {
  const [isLoading, setIsLoading] = useState(true);
  const [hasLaunched, setHasLaunched] = useState(false);
  const [optedIn, setOptedIn] = useState<boolean | null>(null);
  const [bowlLoaded, setBowlLoaded] = useState(false);
  const [selections, setSelections] = useState<Record<string, "favorite" | "underdog">>({});
  const [savedSelections, setSavedSelections] = useState<Record<string, "favorite" | "underdog">>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [championshipTotalGuess, setChampionshipTotalGuess] = useState("");
  const [savedChampionshipTotalGuess, setSavedChampionshipTotalGuess] = useState("");
  const [games, setGames] = useState<BowlGame[]>([]);
  const [championshipGameId, setChampionshipGameId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [submissionError, setSubmissionError] = useState("");
  // How the instructions start (src/lib/how-it-works.js): open for a new player, folded once Bowl picks have been saved.
  const [howItWorks, setHowItWorks] = useState<"open" | "folded" | null>(null);
  const [rulesToggled, setRulesToggled] = useState<boolean | null>(null);
  const rulesFoldId = useId();

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setHasLaunched(Date.now() >= Date.parse(bowlPoolLaunchAt(currentSeasonYear())));
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    void fetchWithSession("/api/bowl-pool").then(async (response) => {
      if (!response.ok) { setOptedIn(false); return; }
      const payload = await response.json() as { isCommissioner?: boolean; games?: BowlGame[]; season?: { championship_game_id?: string | null }; optedIn?: boolean; entry?: { championship_total_guess?: number | null } | null; ownPicks?: Array<{ game_id: string; selected_team_id: string }>; ownPreviewSelections?: Array<{ game_id: string; side: "favorite" | "underdog" }> };
      const nextGames = payload.games ?? [];
      setGames(nextGames);
      setChampionshipGameId(payload.season?.championship_game_id ?? null);
      if (payload.optedIn !== undefined) setOptedIn(payload.optedIn);
      setHowItWorks(howItWorksStart({ familiar: Boolean(payload.ownPicks?.length || payload.ownPreviewSelections?.length) }));
      const guess = payload.entry?.championship_total_guess == null ? "" : String(payload.entry.championship_total_guess);
      setChampionshipTotalGuess(guess);
      setSavedChampionshipTotalGuess(guess);
      if (payload.ownPicks) {
        const next = Object.fromEntries([...(payload.ownPreviewSelections ?? []).map((pick) => [pick.game_id, pick.side] as const), ...payload.ownPicks.flatMap((pick) => {
          const game = nextGames.find((candidate) => candidate.id === pick.game_id);
          if (!game) return [];
          const side = pick.selected_team_id === bowlTeamForSide(game, "favorite").id ? "favorite" : "underdog";
          return [[pick.game_id, side as "favorite" | "underdog"]];
        })]);
        setSelections(next);
        setSavedSelections(next);
      }
    }).catch(() => setOptedIn(false)).finally(() => setBowlLoaded(true));
  }, [hasLaunched]);

  // The account is read first (a signed-out visitor is sent to sign in), as before; nothing in it changes the page any more.
  useEffect(() => {
    let active = true;
    void fetchWithSession("/api/profile")
      .catch(() => undefined)
      .finally(() => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, []);

  // The same for everyone, the Commissioner included (owner, 2026-12-16): before the opening the page says when it opens.
  const canView = hasLaunched;
  const rulesOpen = rulesToggled ?? howItWorks !== "folded";
  const firstKickoffMs = games.reduce<number | null>((earliest, game) => {
    if (!game.kickoff_at) return earliest;
    const kickoff = new Date(game.kickoff_at).getTime();
    return earliest === null || kickoff < earliest ? kickoff : earliest;
  }, null);
  const poolLocked = firstKickoffMs !== null && nowMs >= firstKickoffMs;
  const hasUnsavedChanges = !bowlSelectionsEqual(selections, savedSelections) || championshipTotalGuess !== savedChampionshipTotalGuess;
  const selectedGameCount = games.filter((game) => Boolean(selections[game.id])).length;
  const bowlReceipt = bowlReceiptSummary({ selectedCount: selectedGameCount, totalGames: games.length, tiebreaker: championshipTotalGuess, hasUnsavedChanges, isSubmitting });
  // A postponed or cancelled game has a future kickoff but is not open: a pick sent for it would refuse the whole Submit.
  const gameLocked = (game: BowlGame) => (Boolean(game.kickoff_at) && nowMs >= new Date(game.kickoff_at).getTime()) || ["postponed", "cancelled", "no_contest"].includes(game.status ?? "");
  // The page opens at the next bowl to kick off (owner, 2026-12-16, as the clubhouse's Picks do): the first still open to pick, past any
  // that are on now. The very first bowl needs no scroll; once every bowl has kicked off the page stays at its top.
  const nextGameId = games.find((game) => game.status !== "final" && !gameLocked(game))?.id ?? null;
  const placed = useRef(false);
  const showing = !isLoading && bowlLoaded && optedIn === true;
  useLayoutEffect(() => {
    // Once, as the schedule first shows, never again (a save, a new minute): a player's own scrolling is never undone.
    if (!showing || placed.current) return;
    placed.current = true;
    const row = nextGameId && nextGameId !== games[0]?.id ? document.querySelector<HTMLElement>(`[data-bowl-game="${nextGameId}"]`) : null;
    if (!row) return;
    // Just under what stays pinned at the top while the page scrolls: the phone's tabs and the receipt (measured, as they differ by screen).
    const pinned = () => [...document.querySelectorAll<HTMLElement>(".mobile-primary-nav, .bowl-receipt-frame")]
      .filter((node) => getComputedStyle(node).position === "sticky" && node.offsetHeight > 0)
      .reduce((lowest, node) => Math.max(lowest, (Number.parseFloat(getComputedStyle(node).top) || 0) + node.offsetHeight), 0);
    const place = () => { if (row.isConnected) window.scrollTo({ top: window.scrollY + row.getBoundingClientRect().top - pinned() - 8, behavior: "instant" }); };
    place();
    // What is above it can still settle as the page finishes drawing (the lettering, the crest): the row is held in place while it does, for a
    // moment, and let go at once when the player scrolls or taps. (Left to end by itself, so a second run of this effect cannot cut it short.)
    const settling = new ResizeObserver(place);
    settling.observe(row.closest("main") ?? document.body);
    const moves = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    const stop = () => { settling.disconnect(); window.clearTimeout(timer); for (const type of moves) window.removeEventListener(type, stop); };
    const timer = window.setTimeout(stop, 1500);
    for (const type of moves) window.addEventListener(type, stop, { passive: true });
  }, [showing, nextGameId, games]);
  const championshipLocked = Boolean(championshipGameId && games.find((game) => game.id === championshipGameId && gameLocked(game)));
  function chooseTeam(gameId: string, side: "favorite" | "underdog") {
    setSubmissionError("");
    if (selections[gameId] === side) {
      haptic("lightTick");
      setSelections((current) => Object.fromEntries(Object.entries(current).filter(([id]) => id !== gameId)));
      return;
    }
    haptic("tick");
    setSelections((current) => ({ ...current, [gameId]: side }));
  }
  async function submitSelections() {
    setIsSubmitting(true);
    setSubmissionError("");
    try {
      const selectionsToSave = Object.entries(selections).flatMap(([gameId, side]) => {
        const game = games.find((candidate) => candidate.id === gameId);
        if (!game || gameLocked(game)) return [];
        return [{ gameId, teamId: teamForSide(game, side)?.id ?? "", side }];
      });
      const parsedGuess = championshipTotalGuess.trim() === "" ? null : Number(championshipTotalGuess);
      const response = await fetchWithSession("/api/bowl-pool", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ optedIn: true, selections: selectionsToSave, championshipTotalGuess: parsedGuess }) });
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(payload?.error ?? "Your Bowl Pool selections could not be saved.");
      }
      haptic("success");
      setSavedSelections(selections);
      setSavedChampionshipTotalGuess(championshipTotalGuess);
    } catch (error) {
      haptic("warning");
      setSubmissionError(error instanceof Error ? error.message : "Your Bowl Pool selections could not be saved.");
    } finally { setIsSubmitting(false); }
  }

  async function changeOptIn(nextOptedIn: boolean) {
    setOptedIn(nextOptedIn);
    try {
      const selectionsToSave = Object.entries(selections).flatMap(([gameId, side]) => { const game = games.find((candidate) => candidate.id === gameId); return game && !gameLocked(game) ? [{ gameId, teamId: teamForSide(game, side)?.id ?? "", side }] : []; });
      const response = await fetchWithSession("/api/bowl-pool", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ optedIn: nextOptedIn, selections: nextOptedIn ? selectionsToSave : [], championshipTotalGuess: championshipTotalGuess.trim() === "" ? null : Number(championshipTotalGuess) }) });
      if (!response.ok) { setOptedIn(!nextOptedIn); throw new Error("Your Bowl Pool participation could not be saved."); }
      if (nextOptedIn) { setSavedSelections(selections); setSavedChampionshipTotalGuess(championshipTotalGuess); }
    } catch { setOptedIn(!nextOptedIn); }
  }

  // The two sides are always the two different teams (owner, 2026-12-06: before the lines were in, both boxes showed the away team and
  // the underdog box saved it too). One shared rule with the clubhouse's Bowl ticket.
  function teamForSide(game: BowlGame, side: "favorite" | "underdog") {
    const id = bowlTeamForSide(game, side).id;
    return id !== null && id === (game.away_team_id ?? game.awayTeam?.id) ? game.awayTeam : game.homeTeam;
  }

  // (QF) and (SF) by the one rule the clubhouse's Picks and Sheet use (ESPN's playoff flag, then the bowl's own name), not a word in its key:
  // synced games are keyed "espn:<id>" and named "Fiesta Bowl", so the old test never found a round (owner, 2026-12-09).
  const rounds = cfpRounds(games, championshipGameId ?? titleGameId(games));
  function displayBowlName(game: BowlGame) {
    // Without a sponsor's "presented by" tail, as the clubhouse says it (24-team check, 2026-12-11).
    const name = (game.bowl_name || "Bowl game").replace(/\s+presented by [^(]*?(\s*\(|$)/i, "$1");
    const round = rounds.get(game.id);
    if (round === "Quarterfinal") return `${name.replace(/\s*\([^)]*\)$/, "")} (QF)`;
    if (round === "Semifinal") return `${name.replace(/\s*\([^)]*\)$/, "")} (SF)`;
    return name;
  }

  if (!isLoading && !canView) return <main className="bowl-pool-page mx-auto max-w-6xl px-2 pb-8 pt-0 sm:px-6 sm:pb-10"><p className="mt-4 border border-slate-300 bg-(color:--themed-bg-26) p-4 text-center text-sm font-bold text-slate-600">The Bowl Pool opens {dateFormat("en-US", { timeZone: "America/New_York", month: "long", day: "numeric" }).format(new Date(bowlPoolLaunchAt(currentSeasonYear())))}.</p></main>;
  // The spinning football holds the page until both the viewer and the Bowl Pool itself have arrived, like Standings and the Slate.
  if (isLoading || !bowlLoaded) return <FootballLoadingScreen background="bg-(color:--themed-bg-18) text-(color:--themed-text-18)" />;

  return (
    <main className="bowl-pool-page mx-auto max-w-6xl px-2 pb-8 pt-0 sm:px-6 sm:pb-10">
      {canView ? (
        <>
          {poolLocked ? optedIn === false ? <div className="mt-4 border border-slate-300 bg-(color:--themed-bg-26) p-4 text-center text-sm font-bold text-slate-600">Bowl Pool entry is closed for this year. Check back next year.</div> : null : optedIn === null ? <div aria-busy="true" className="mt-4 flex items-center justify-center gap-3 border border-slate-300 bg-(color:--themed-bg-26) p-3 text-center text-sm font-bold text-slate-500">Loading…</div> : optedIn === false ? <BowlClaimSeat onClaim={() => void changeOptIn(true)} /> : null}
          {optedIn === true ? <div className="bowl-receipt-frame"><div className="bowl-receipt-frame-inner"><section className="bowl-receipt-strip slate-mini-nav slate-receipt-strip is-pickem-only" aria-label="Your Bowl Pool receipt">
            <div className="slate-receipt-ticket">
              <span>BOWL RECEIPT</span>
              <button className={`slate-receipt-print ${hasUnsavedChanges ? "needs-attention" : ""}`} disabled={isSubmitting} onClick={() => { haptic("tick"); void submitSelections(); }} type="button">SUBMIT<HapticTap /></button>
              <span aria-live="polite" className={`receipt-printing-status ${isSubmitting ? "is-printing" : ""}`} role="status">
                <span aria-hidden="true" className="receipt-printing-marks"><i /><i /><i /></span>
                <span>{isSubmitting ? "PRINTING" : ""}</span>
              </span>
            </div>
            <div className="slate-receipt-pool bowl-receipt-summary">
              <span>BOWL POOL</span>
              <div className="bowl-receipt-metrics">
                <div className="bowl-receipt-metric"><strong>{bowlReceipt.picksLabel}</strong><small>GAMES SELECTED</small></div>
                <div className={`bowl-receipt-metric ${bowlReceipt.tiebreakerLabel === "DUE" ? "is-due" : ""}`}><strong>{bowlReceipt.tiebreakerLabel}</strong><small>TIEBREAKER</small></div>
              </div>
              <em aria-live="polite" className={bowlReceipt.state === "complete" ? "is-complete" : bowlReceipt.state === "unsaved" ? "is-unsaved" : ""}>{bowlReceipt.status}</em>
            </div>
            {submissionError ? <p className="slate-receipt-warning" role="alert">{submissionError}</p> : null}
          </section></div></div> : null}
          {optedIn === true ? <section className="bowl-pool-board mt-3 border border-slate-300 bg-(color:--themed-bg-26) p-2 sm:p-6" id="bowl-selections">
          <div className="bowl-title-row flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-slate-200 pb-4">
            <BowlCrest seasonYear={currentSeasonYear()} title="BOWL POOL" />
            {/* Every instruction folds away under How it works once a player has saved Bowl picks. */}
            <div className="bowl-how"><HowItWorksToggle className="bowl-how-toggle" controls={rulesFoldId} onToggle={() => setRulesToggled(!rulesOpen)} open={rulesOpen} /></div>
            <div className={`how-fold ${rulesOpen ? "is-open" : ""}`} id={rulesFoldId} inert={!rulesOpen}>
              <div className="how-fold-inner"><ul aria-label="Bowl Pool instructions" className="bowl-rules-compact"><li>Participation is optional.</li><li>Pick every bowl, including playoffs, against the spread.</li><li>Click a team to pick it, then click SUBMIT to save.</li><li>A game with no pick counts as a loss.</li><li>Selections lock and are revealed to others at kickoff.</li><li>Tiebreaker is total points in Championship game.</li></ul></div>
            </div>
            {!poolLocked ? <div className="bowl-optout"><button onClick={() => void changeOptIn(false)} type="button">Opt out</button></div> : null}
          </div>
          <div className="bowl-schedule mt-4 overflow-hidden border border-slate-300 sm:mt-5">
            <div className="bowl-legend-row grid grid-cols-[3.25rem_minmax(5rem,1.45fr)_minmax(3.75rem,1fr)_1.75rem_minmax(3.75rem,1fr)] bg-(color:--themed-bg-25) px-1 py-2 text-[10px] font-black uppercase tracking-[0.06em] text-slate-600 sm:grid-cols-[minmax(6rem,0.7fr)_minmax(11rem,1.3fr)_minmax(8rem,1fr)_minmax(5rem,0.55fr)_minmax(8rem,1fr)] sm:gap-x-3 sm:px-4 sm:text-xs sm:tracking-[0.12em]">
              <span>Date<br />Time</span><span>Bowl<br />Location</span><span className="text-center">Fav</span><span className="text-center">Line</span><span className="text-center">Dog</span>
            </div>
            {!optedIn ? <div className="bowl-schedule-note border-t border-slate-200 px-4 py-6 text-center text-sm text-slate-600">Check the box above to view the bowl schedule and participate.</div> : (games.length ? games : [{ id: "frisco-placeholder", bowl_name: "Frisco", kickoff_at: "", venue_city: "Frisco", venue_state: "TX", time_confirmed: true }]).map((game, index) => (
              <div className={`bowl-selection-game-row grid min-h-16 grid-cols-[3.25rem_minmax(5rem,1.45fr)_minmax(3.75rem,1fr)_1.75rem_minmax(3.75rem,1fr)] items-center border-t border-slate-200 px-1 pb-1.5 pt-2 text-slate-600 sm:grid-cols-[minmax(6rem,0.7fr)_minmax(11rem,1.3fr)_minmax(8rem,1fr)_minmax(5rem,0.55fr)_minmax(8rem,1fr)] sm:gap-x-3 sm:px-4 sm:py-0 ${index % 2 ? "bg-(color:--themed-bg-25)" : "bg-(color:--themed-bg-26)"}`} data-bowl-game={game.id} key={game.id}>
                <span className="text-[11px] leading-4 sm:text-xs sm:leading-5">{game.kickoff_at ? dateFormat("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" }).format(new Date(game.kickoff_at)) : "Date TBD"}<br />{game.time_confirmed === false ? "Time TBD" : game.kickoff_at ? shortKickoffTime(game.kickoff_at) : ""}</span>
                <span className="min-w-0"><strong className="bowl-game-name flex min-h-8 items-center truncate text-[11px] text-slate-700 sm:text-sm sm:whitespace-normal">{displayBowlName(game)}</strong>{bowlGameNote(game, new Date(nowMs)) ? <small className="bowl-game-status block truncate font-bold">{bowlGameNote(game, new Date(nowMs))}</small> : <small className="block truncate">{game.venue_city && game.venue_state ? `${game.venue_city}, ${game.venue_state}` : "Location TBD"}</small>}</span>
                <button aria-label={`Select favorite team${teamForSide(game, "favorite")?.full_name ? `: ${teamForSide(game, "favorite")?.full_name}` : ""}`} aria-pressed={selections[game.id] === "favorite"} className={`bowl-pick-box relative min-w-0 overflow-hidden text-center text-[11px] text-slate-950 disabled:cursor-not-allowed disabled:text-slate-950 disabled:opacity-100 sm:text-sm ${selections[game.id] === "favorite" ? "bowl-team-selection" : ""}`} disabled={gameLocked(game)} onClick={() => chooseTeam(game.id, "favorite")} title={teamForSide(game, "favorite")?.full_name ?? "Team TBD"} type="button"><span className="bowl-team-label block truncate">{bowlTeamName(teamForSide(game, "favorite"))}</span><HapticTap /></button>
                <span className={`bowl-game-line text-center text-xs sm:text-sm ${game.line?.locked_at ? "is-official" : ""}`} aria-label="Spread">{bowlSpreadLabel(game.line?.locked_spread)}</span>
                <button aria-label={`Select underdog team${teamForSide(game, "underdog")?.full_name ? `: ${teamForSide(game, "underdog")?.full_name}` : ""}`} aria-pressed={selections[game.id] === "underdog"} className={`bowl-pick-box relative min-w-0 overflow-hidden text-center text-[11px] text-slate-950 disabled:cursor-not-allowed disabled:text-slate-950 disabled:opacity-100 sm:text-sm ${selections[game.id] === "underdog" ? "bowl-team-selection" : ""}`} disabled={gameLocked(game)} onClick={() => chooseTeam(game.id, "underdog")} title={teamForSide(game, "underdog")?.full_name ?? "Team TBD"} type="button"><span className="bowl-team-label block truncate">{bowlTeamName(teamForSide(game, "underdog"))}</span><HapticTap /></button>
              </div>
            ))}
          </div>
          <label className="mt-5 flex flex-col gap-2 border-t border-slate-200 pt-4 text-base font-bold text-slate-700">Tiebreaker<span className="text-sm font-normal leading-5 text-slate-600">Guess the total points both teams score in the National Championship. If players tie on wins, the closest guess wins, over or under.</span><input aria-label="Total points in the National Championship" className="w-[6rem] border border-slate-400 bg-(color:--themed-bg-26) px-3 py-2 text-lg font-normal disabled:cursor-not-allowed disabled:bg-(color:--themed-bg-25)" disabled={championshipLocked} inputMode="numeric" min="0" max="200" type="number" value={championshipTotalGuess} onChange={(event) => { setSubmissionError(""); setChampionshipTotalGuess(event.target.value.replace(/\D/g, "").slice(0, 3)); }} /></label>
        </section> : null}
        </>
      ) : null}
    </main>
  );
}
