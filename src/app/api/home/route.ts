import { seasonSnapshotReleased, snapshotReleaseWeek } from "@/lib/season-snapshot.js";
import { envelopeFilter } from "@/lib/chat-envelope.js";
import { padSkinForWeek } from "@/lib/pad-skin.js";
import { activeWeekState } from "@/lib/season-snapshot-freshness.js";
import { NextRequest, NextResponse } from "next/server";
import { authenticateActivePlayer } from "@/lib/authenticate-active-player";
import { playerAccessErrorMessage } from "@/lib/player-access-result";
import { nextPickRevealAt, shouldRevealPick } from "@/lib/pick-visibility";
import { selectDefaultScoringPeriod } from "@/lib/scoring-period";
import { currentSeasonYear } from "@/lib/season";
import { seasonPhaseFromRows } from "@/lib/season-phase";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { loadForfeitedPlayerIds, loadPlayoffEligibility } from "@/lib/playoff-eligibility";
import { eliminationApplies, gapIsWideEnough } from "@/lib/playoff-math.js";
import { championNames } from "@/lib/champion-names.js";
import { readAllPages } from "@/lib/read-all-pages";
import { loadExtraPicks } from "@/lib/pick-allowances";
import { shapePadRows } from "@/lib/home-shape";
import { survivorChampionDisplayId } from "@/lib/inaugural-survivor-holder";
import { championshipTitle } from "@/lib/championship-title";
import { officiallyOutEntryIds } from "@/lib/survivor-official";
import { reigningChampionIds } from "@/lib/reigning-champions";
import { survivorEntryStatus, type StandingsResponse } from "@/lib/api-contracts";
import type { PeriodStatus } from "@/lib/db-statuses";

export const dynamic = "force-dynamic";


type GameRow = {
  id: string;
  kickoff_at: string;
};

type PreliminaryLineRow = {
  game_id: string;
  favorite_team_id: string | null;
  spread: number | string;
  captured_at: string;
};




export async function GET(request: NextRequest) {
  const access = await authenticateActivePlayer(request, { profile: "home" });
  if (!access.ok) return NextResponse.json(
    { error: playerAccessErrorMessage(access.code), code: access.code },
    { status: access.status },
  );
  const viewer = access.player;
  // A past season, chosen from the Standings' season list: the same Standings, that season's data. Anything else is this season.
  const asked = Number(new URL(request.url).searchParams.get("season"));
  const seasonYear = Number.isInteger(asked) && asked >= 2000 && asked < currentSeasonYear() ? asked : currentSeasonYear();
  const pastSeason = seasonYear !== currentSeasonYear();

  // The reads run in as few rounds as their dependencies allow (each round waits on the database once): the season,
  // the players and the championship ledger; then the season's weeks; then everything that needs only the weeks
  // (picks, Survivor, the snapshot's release week, playoff eligibility); then the labels for this week's picks.
  // Failures are still judged in the order the page has always reported them.
  const [seasonResult, playersResult, championshipsResult, seasonsResult] = await Promise.all([
    supabaseAdmin
      .from("seasons")
      .select("id, year, state")
      .eq("year", seasonYear)
      .maybeSingle(),
    // A past season counts everyone who played it, whether or not they still play.
    pastSeason
      ? supabaseAdmin.from("players").select("id, first_name").order("first_name")
      : supabaseAdmin
        .from("players")
        .select("id, first_name")
        .eq("active", true)
        .order("first_name"),
    supabaseAdmin
      .from("pool_championships")
      .select("player_id, pool, season_year")
      .order("season_year", { ascending: false }),
    // The pool's first season: every year from it to this one is a season the pool has run (one row, however many seasons there are).
    supabaseAdmin.from("seasons").select("year").order("year").limit(1).maybeSingle(),
  ]);

  if (seasonResult.error) {
    console.error("Home bootstrap query failed.", {
      seasonCode: seasonResult.error?.code,
    });
    return NextResponse.json(
      { error: "The current pool could not be loaded safely." },
      { status: 503 },
    );
  }

  const season = seasonResult.data;

  if (!season) {
    return NextResponse.json(
      { error: `The ${seasonYear} season has not been set up.` },
      { status: 404 },
    );
  }

  const [{ data: periods, error: periodsError }, { data: championSeason }] = await Promise.all([
    supabaseAdmin
      .from("scoring_periods")
      .select("id, display_name, display_order, status, period_type, max_picks, starts_at, ends_at")
      .eq("season_id", season.id)
      .order("display_order"),
    // A trophy is decorative, never a reason to make the whole pool
    // unavailable while a production migration is still catching up.
    supabaseAdmin
      .from("seasons")
      .select("survivor_champion_player_id, survivor_champion_crowned_at")
      .eq("id", season.id)
      .maybeSingle(),
  ]);

  if (periodsError || !periods?.length) {
    return NextResponse.json(
      { error: "The weekly schedule could not be loaded." },
      { status: 500 },
    );
  }

  const currentWeek = selectDefaultScoringPeriod(
    periods,
  );

  if (!currentWeek) {
    return NextResponse.json(
      { error: "The weekly schedule could not be loaded." },
      { status: 500 },
    );
  }

  const periodIds = periods.map((period) => period.id);

  const { data: everyone, error: playersError } = playersResult;

  if (playersError || !everyone) {
    return NextResponse.json(
      { error: "The player list could not be loaded." },
      { status: 500 },
    );
  }

  // A past season's players are the ones who played it: every player that season had a Survivor entry (the season's turnover makes one
  // for each active player), so those entries are the roster.
  let players = everyone;
  if (pastSeason) {
    const { data: entrants, error: entrantsError } = await supabaseAdmin.from("survivor_entries").select("player_id").eq("season_id", season.id);
    if (entrantsError) return NextResponse.json({ error: "The player list could not be loaded." }, { status: 500 });
    const played = new Set((entrants ?? []).map((entry) => entry.player_id));
    players = everyone.filter((player) => played.has(player.id));
  }

  // The clubhouse's new-message envelope: a chat message from someone else, or an automatic pool note, since this player last had the chat
  // open (this season only).
  const newChatRead = pastSeason ? Promise.resolve(false) : Promise.resolve(supabaseAdmin.from("pool_chat_messages").select("id")
    .eq("season_id", season.id).is("deleted_at", null).or(envelopeFilter(viewer.id)).gt("created_at", viewer.chat_seen_at)
    .limit(1).maybeSingle()).then(({ data, error }) => !error && Boolean(data), () => false);

  const playoffWeek = currentWeek.period_type === "playoff";
  const forfeitsRead = playoffWeek
    ? loadForfeitedPlayerIds(season.id).then((ids) => ({ ok: true as const, ids }), () => ({ ok: false as const }))
    : null;
  const eligibilityRead = playoffWeek && currentWeek.status === "active"
    ? loadPlayoffEligibility(season.id, currentWeek.id, players).then((eligibility) => ({ ok: true as const, eligibility }), () => ({ ok: false as const }))
    : null;
  const survivorRead = Promise.all([
    supabaseAdmin
      .from("survivor_entries")
      .select("id, player_id, status, eliminated_at, eliminated_scoring_period_id")
      .eq("season_id", season.id),
    readAllPages((from, to) => supabaseAdmin
      .from("survivor_picks")
      .select("survivor_entry_id, game_id, selected_team_id, scoring_period_id, result")
      .in("scoring_period_id", periodIds)
      .neq("result", "void")
      .order("id")
      .range(from, to)),
  ]).then(async ([entriesResult, picksResult]) => {
    if (entriesResult.error || picksResult.error) return { entriesResult, picksResult, labels: null };
    const survivorGameIds = [...new Set((picksResult.data ?? []).map((pick) => pick.game_id))];
    const survivorTeamIds = [...new Set((picksResult.data ?? []).map((pick) => pick.selected_team_id))];
    const labels = await Promise.all([
      survivorGameIds.length
        ? supabaseAdmin.from("games").select("id, kickoff_at").in("id", survivorGameIds)
        : Promise.resolve({ data: [], error: null }),
      survivorTeamIds.length
        ? supabaseAdmin.from("teams").select("id, full_name, abbreviation").in("id", survivorTeamIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    return { entriesResult, picksResult, labels };
  });
  // During Week 6 the snapshot opens once every Week 6 Pick'em pick has settled. This one extra read happens only then.
  const releaseWeek = snapshotReleaseWeek(periods);
  // Promise.resolve starts a query now (a query only runs once something waits on it).
  const releaseGamesRead = releaseWeek
    ? Promise.resolve(supabaseAdmin.from("games").select("id, kickoff_at").eq("scoring_period_id", releaseWeek.id))
    : null;
  const releasePicksRead = releaseWeek && releaseWeek.id !== currentWeek.id
    ? readAllPages((from, to) => supabaseAdmin.from("picks").select("player_id, game_id, result").eq("scoring_period_id", releaseWeek.id).neq("result", "void").order("id").range(from, to))
    : null;
  // The extra picks the Commissioner gave anyone this week (usually none): read alongside, and never worth failing the Standings for.
  const extraPicksRead = currentWeek.period_type === "playoff" ? Promise.resolve(null) : loadExtraPicks(currentWeek.id);   // never in a playoff round
  // A page that returns early never waits on these; an unexpected failure must not go unhandled.
  for (const read of [survivorRead, releaseGamesRead, releasePicksRead, extraPicksRead]) read?.catch(() => undefined);

  // Two narrow reads instead of one wide one: this week's picks in full (the pad shows them), and only the winning
  // picks' player ids for the season totals. The totals never needed the other columns, or the losses.
  const [currentWeekResult, seasonWinsResult] = await Promise.all([
    readAllPages((from, to) =>
      supabaseAdmin
        .from("picks")
        .select("player_id, game_id, selected_team_id, scoring_period_id, submitted_at, result")
        .eq("scoring_period_id", currentWeek.id)
        .neq("result", "void")
        .order("id")
        .range(from, to),
    ),
    readAllPages((from, to) =>
      supabaseAdmin
        .from("picks")
        .select("player_id, result")
        .in("scoring_period_id", periodIds)
        .eq("result", "win")
        .order("id")
        .range(from, to),
    ),
  ]);

  if (currentWeekResult.error || seasonWinsResult.error) {
    return NextResponse.json(
      { error: "The Standings picks could not be loaded." },
      { status: 500 },
    );
  }

  const currentWeekPicks = currentWeekResult.data ?? [];
  const allPicks = seasonWinsResult.data ?? [];

  // Before the playoffs a player can be out too (owner, 2026-12-28). The season totals just read say whether anyone's gap is wide enough to
  // matter, so the fuller read happens only then.
  const winsBy = new Map<string, number>(players.map((player) => [player.id, 0]));
  for (const pick of allPicks) if (winsBy.has(pick.player_id)) winsBy.set(pick.player_id, winsBy.get(pick.player_id)! + 1);
  let regularEliminatedPlayerIds = new Set<string>();
  if (!pastSeason && !playoffWeek && eliminationApplies(currentWeek) && gapIsWideEnough(periods, currentWeek.display_order, [...winsBy.values()])) {
    try {
      regularEliminatedPlayerIds = (await loadPlayoffEligibility(season.id, currentWeek.id, players)).eliminatedPlayerIds;
    } catch {
      return NextResponse.json({ error: "Pick'em eligibility could not be calculated safely." }, { status: 503 });
    }
  }

  const gameIds = [
    ...new Set(currentWeekPicks.map((pick) => pick.game_id)),
  ];

  const teamIds = [
    ...new Set(currentWeekPicks.map((pick) => pick.selected_team_id)),
  ];

  const [gamesResult, teamsResult, historyResult, lockedLinesResult] = await Promise.all([
    gameIds.length
      ? supabaseAdmin.from("games").select("id, kickoff_at").in("id", gameIds)
      : Promise.resolve({ data: [], error: null }),
    teamIds.length
      ? supabaseAdmin.from("teams").select("id, full_name, abbreviation").in("id", teamIds)
      : Promise.resolve({ data: [], error: null }),
    gameIds.length
      ? supabaseAdmin.from("spread_history").select("game_id, favorite_team_id, spread, captured_at").in("game_id", gameIds).order("captured_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    gameIds.length
      ? supabaseAdmin.from("game_lines").select("game_id, favorite_team_id, locked_spread").in("game_id", gameIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (
    gamesResult.error ||
    teamsResult.error ||
    historyResult.error ||
    lockedLinesResult.error
  ) {
    return NextResponse.json(
      { error: "The weekly Standings details could not be loaded." },
      { status: 503 },
    );
  }

  // A missing decorative ledger must never take down the real standings.
  const { data: championshipRows, error: championshipsError } = championshipsResult;
  if (championshipsError) {
    console.warn("Championship history is unavailable.", { code: championshipsError.code });
  }
  const trophiesByPlayerId = new Map<string, string[]>();
  const championshipCounts = new Map<string, number>();
  for (const championship of (championshipRows ?? [])) { const key = `${championship.season_year}:${championship.pool}`; championshipCounts.set(key, (championshipCounts.get(key) ?? 0) + 1); }
  for (const championship of (championshipRows ?? [])) {
    const poolLabel = championship.pool === "pickem" ? "Pick'em" : championship.pool === "survivor" ? "Survivor" : "Bowl Pool";
    const title = championshipTitle(championship.season_year, poolLabel, (championshipCounts.get(`${championship.season_year}:${championship.pool}`) ?? 0) > 1);
    const titles = trophiesByPlayerId.get(championship.player_id) ?? [];
    titles.push(title);
    trophiesByPlayerId.set(championship.player_id, titles);
  }

  let playoffEliminatedPlayerIds = regularEliminatedPlayerIds;
  let forfeitedPlayerIds = new Set<string>();
  if (forfeitsRead) {
    const forfeits = await forfeitsRead;
    if (!forfeits.ok) return NextResponse.json({ error: "Playoff forfeits could not be loaded safely." }, { status: 503 });
    forfeitedPlayerIds = forfeits.ids;
  }
  if (eligibilityRead) {
    const eligibility = await eligibilityRead;
    if (!eligibility.ok) return NextResponse.json({ error: "Playoff eligibility could not be calculated safely." }, { status: 503 });
    playoffEliminatedPlayerIds = eligibility.eligibility.eliminatedPlayerIds;
  }

  const survivorChampionPlayerId = survivorChampionDisplayId({
    seasonYear: season.year,
    recordedChampionId: championSeason?.survivor_champion_player_id ?? null,
    championships: championshipRows ?? [],
    activePlayers: players,
  });
  const survivorComplete = Boolean(championSeason?.survivor_champion_player_id);
  // The Survivor trophy sits on the latest season's champion (or co-champions); a new champion takes it from the last one.
  const survivorTrophyHolderIds = reigningChampionIds(championshipRows ?? [], "survivor");
  const pickemTrophyHolderIds = reigningChampionIds(championshipRows ?? [], "pickem");
  // Co-champions (a same-week finish or several survivors) are all named.
  const survivorChampionIds = ((championshipRows ?? []))
    .filter((row) => row.pool === "survivor" && row.season_year === season.year)
    .map((row) => row.player_id);
  const survivorChampionName = championSeason?.survivor_champion_player_id
    ? championNames((survivorChampionIds.length ? survivorChampionIds : [championSeason.survivor_champion_player_id])
      .map((id) => players.find((player) => player.id === id)?.first_name)) ?? "Survivor champion"
    : null;
  const games = gamesResult.data;
  const teams = teamsResult.data;

  const gameById = new Map(
    ((games ?? [])).map((game) => [game.id, game]),
  );
  const currentTime = new Date();
  const atsNextRevealAt = nextPickRevealAt(
    ((games ?? [])).map((game) => game.kickoff_at),
    currentTime,
  );

  const teamById = new Map(
    (teams ?? []).map((team) => [team.id, { name: team.full_name, abbreviation: team.abbreviation }]),
  );
  const lockedLineByGameId = new Map(
    ((lockedLinesResult.data ?? [])).map((line) => [line.game_id, line]),
  );
  const preliminaryLineByGameId = new Map<string, PreliminaryLineRow>();
  for (const line of (historyResult.data ?? [])) {
    if (!preliminaryLineByGameId.has(line.game_id)) preliminaryLineByGameId.set(line.game_id, line);
  }

  const rows = shapePadRows({
    players,
    allPicks,
    currentWeekPicks,
    gameById,
    teamById,
    lockedLineByGameId,
    preliminaryLineByGameId,
    trophiesByPlayerId,
    pickemTrophyHolderIds,
    playoffEliminatedPlayerIds,
    forfeitedPlayerIds,
    viewerPlayerId: viewer.id,
    now: currentTime,
  });

  let survivorAvailable = true;
  let survivorNotice: string | null = null;
  let survivorRows: Array<{
    id: string;
    playerId: string;
    firstName: string;
    status: "active" | "eliminated" | "complete";
    eliminatedAt: string | null;
    requiredThisPeriod: boolean;
    pick: {
      label: string | null;
      isHidden: boolean;
      resultMark: string;
    } | null;
    picks: Array<{
      abbreviation: string | null;
      label: string | null;
      isHidden: boolean;
      resultMark: string;
    } | null>;
  }> = [];
  let survivorGames: GameRow[] = [];

  {
    const survivor = await survivorRead;
    const { data: survivorEntries, error: survivorEntriesError } = survivor.entriesResult;
    const { data: survivorPicks, error: survivorPicksError } = survivor.picksResult;

    if (survivorEntriesError || survivorPicksError) {
      survivorAvailable = false;
      survivorNotice =
        "Survivor is temporarily unavailable. ATS standings remain current.";
      console.error("Survivor standings query failed.", {
        entriesCode: survivorEntriesError?.code,
        picksCode: survivorPicksError?.code,
      });
    } else {
      const [
        { data: survivorGameRows, error: survivorGamesError },
        { data: survivorTeams, error: survivorTeamsError },
      ] = survivor.labels!;

      if (survivorGamesError || survivorTeamsError) {
        survivorAvailable = false;
        survivorNotice =
          "Survivor is temporarily unavailable. ATS standings remain current.";
        console.error("Survivor labels query failed.", {
          gamesCode: survivorGamesError?.code,
          teamsCode: survivorTeamsError?.code,
        });
      } else {
        survivorGames = (survivorGameRows ?? []);
        const survivorGameById = new Map(
          survivorGames.map((game) => [game.id, game]),
        );
        const survivorTeamById = new Map(
          (survivorTeams ?? []).map((team) => [team.id, { name: team.full_name, abbreviation: team.abbreviation }]),
        );
        const playerNameById = new Map(
          players.map((player) => [player.id, player.first_name]),
        );
        // A lost entry reads IN until another entry makes a correct pick that week (everyone left losing together shares the title).
        const officiallyOut = officiallyOutEntryIds(survivorEntries ?? [], survivorPicks ?? []);
        survivorRows = (survivorEntries ?? [])
          .map((entry) => {
            const entryPicks = (survivorPicks ?? []).filter((item) => item.survivor_entry_id === entry.id);
            const pick = entryPicks.find((item) => item.scoring_period_id === currentWeek.id);
            const game = pick ? survivorGameById.get(pick.game_id) : null;
            const visible = pick
              ? shouldRevealPick(
                  {
                    viewerPlayerId: viewer.id,
                    pickPlayerId: entry.player_id,
                    kickoffAt: game?.kickoff_at,
                  },
                  currentTime,
                )
              : false;

            return {
              id: entry.id,
              playerId: entry.player_id,
              firstName:
                playerNameById.get(entry.player_id) ?? "Unknown player",
              trophies: trophiesByPlayerId.get(entry.player_id) ?? [],
              holdsSurvivorTrophy: survivorTrophyHolderIds.has(entry.player_id),
              status: entry.status === "eliminated" && !officiallyOut.has(entry.id) ? "active" : survivorEntryStatus(entry.status),
              eliminatedAt: entry.eliminated_at,
              // An elimination applies after the current scoring period. If
              // it was recorded in this period, keep Survivor on this week's
              // ticket and start the reduced requirement next period.
              requiredThisPeriod:
                entry.status === "active" ||
                entry.eliminated_scoring_period_id === currentWeek.id,
              pick: pick
                ? {
                    label: visible
                      ? survivorTeamById.get(pick.selected_team_id)?.name ??
                        "Unknown team"
                      : null,
                    abbreviation: visible
                      ? survivorTeamById.get(pick.selected_team_id)?.abbreviation ??
                        null
                      : null,
                    isHidden: !visible,
                    resultMark:
                      visible && pick.result === "win"
                        ? "W"
                        : visible && pick.result === "loss"
                          ? "L"
                          : "",
                    kickoffAt: game?.kickoff_at ?? null,
                  }
                : null,
              picks: periods.map((period) => {
                const periodPick = entryPicks.find((item) => item.scoring_period_id === period.id);
                if (!periodPick) return null;
                const periodGame = survivorGameById.get(periodPick.game_id);
                const visible = shouldRevealPick({ viewerPlayerId: viewer.id, pickPlayerId: entry.player_id, kickoffAt: periodGame?.kickoff_at }, currentTime);
                const team = survivorTeamById.get(periodPick.selected_team_id);
                return { abbreviation: visible ? team?.abbreviation ?? null : null, label: visible ? team?.name ?? "Unknown team" : null, isHidden: !visible, resultMark: visible && periodPick.result === "win" ? "W" : visible && periodPick.result === "loss" ? "L" : "" };
              }),
            };
          })
          .sort((first, second) => {
            if (first.status !== second.status) return first.status === "active" ? -1 : 1;
            if (first.status === "active") return first.firstName.localeCompare(second.firstName);
            return new Date(second.eliminatedAt ?? 0).getTime() - new Date(first.eliminatedAt ?? 0).getTime()
              || first.firstName.localeCompare(second.firstName);
          });
      }
    }
  }

  let snapshotReleased = seasonSnapshotReleased(periods);
  if (releaseWeek && releaseGamesRead) {
    const [weekGames, weekPicks] = await Promise.all([
      releaseGamesRead,
      releasePicksRead ?? Promise.resolve({ data: currentWeekPicks, error: null }),
    ]);
    // Unknown is closed: a failed read keeps the snapshot hidden, never takes down the Standings.
    snapshotReleased = !weekGames.error && !weekPicks.error && activeWeekState({
      now: currentTime.getTime(),
      maxPicks: releaseWeek.max_picks,
      games: weekGames.data ?? [],
      picks: weekPicks.data ?? [],
      playerIds: players.map((player) => player.id),
    }).settled;
  }

  return NextResponse.json({
    // Player-facing privacy refreshes must use the same authoritative clock as
    // the reveal decision above. A device with the wrong time must never make
    // another player's selection appear early or remain hidden after kickoff.
    serverTime: currentTime.toISOString(),
    viewerPlayerId: viewer.id,
    isCommissioner: viewer.is_commissioner,
    isTreasurer: viewer.is_treasurer,
    seasonPhase: seasonPhaseFromRows(season, periods),
    seasonSnapshotReleased: snapshotReleased,
    showSurvivorStandings: viewer.show_survivor_standings,
    showBowlCard: viewer.show_bowl_card,
    showPoolChat: viewer.show_pool_chat,
    newChat: await newChatRead,
    hidePickemEliminatedRows: viewer.hide_pickem_eliminated_rows,
    hideSurvivorEliminatedRows: viewer.hide_survivor_eliminated_rows,
    isPlayoff: currentWeek.period_type === "playoff",
    week: currentWeek.display_name,
    weekStatus: currentWeek.status as PeriodStatus,
    maxPicks: currentWeek.max_picks,
    extraPicks: Object.fromEntries((await extraPicksRead.catch(() => null)) ?? []),
    padSkin: padSkinForWeek(currentWeek),
    nextRevealAt: nextPickRevealAt(
      [...((games ?? [])).map((game) => game.kickoff_at), ...survivorGames.map((game) => game.kickoff_at)],
      currentTime,
    ) ?? atsNextRevealAt,
    rows,
    survivorAvailable: currentWeek.period_type === "playoff" && !pastSeason ? false : survivorAvailable,
    survivorNotice,
    survivorRows,
    survivorChampionPlayerId,
    survivorComplete,
    survivorCrownedAt: championSeason?.survivor_champion_crowned_at ?? null,
    survivorChampionName,
    seasonYear: season.year,
    seasons: Array.from({ length: Math.max(1, currentSeasonYear() - Number(seasonsResult.data?.year ?? currentSeasonYear()) + 1) }, (_, index) => currentSeasonYear() - index),
  } satisfies StandingsResponse);
}
