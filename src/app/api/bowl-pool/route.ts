import { refuseWhenSeasonClosed } from "@/lib/off-season-gate";
import { NextRequest, NextResponse } from "next/server";
import { authenticateActivePlayer } from "@/lib/authenticate-active-player";
import { playerAccessErrorMessage } from "@/lib/player-access-result";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { currentSeasonYear } from "@/lib/season";
import { bowlPoolLaunchAt, compareBowlPoolStandings, livePreviewSelections, shownTiebreaker } from "@/lib/bowl-pool.js";
import { activeBowlStandingsEntries } from "@/lib/bowl-pool-standings-entries.js";
import { retrySafeRead } from "@/lib/retry-safe-read";
import { parseBowlSubmission } from "@/lib/selection-submission";
import { championshipTitle } from "@/lib/championship-title";
import { reigningChampionIds } from "@/lib/reigning-champions";

async function seasonAndGames(seasonYear = currentSeasonYear()) {
  const { data: season, error: seasonError } = await retrySafeRead(() => supabaseAdmin.from("bowl_pool_seasons").select("id, season_year, player_visible_at, first_kickoff_at, championship_game_id").eq("season_year", seasonYear).maybeSingle());
  if (seasonError || !season) return { season: null, games: [], error: seasonError ?? new Error("Bowl Pool season is not configured.") };
  const { data: games, error } = await retrySafeRead(() => supabaseAdmin.from("bowl_pool_games").select("id, provider_game_id, bowl_name, kickoff_at, line_lock_at, order_index, status, is_cfp, away_team_id, home_team_id, away_score, home_score, venue_city, venue_state, time_confirmed").eq("season_id", season.id).order("order_index"));
  if (error) return { season, games: [], error };
  return { season, games: games ?? [], error: null };
}

export async function GET(request: NextRequest) {
  const access = await authenticateActivePlayer(request);
  if (!access.ok) return NextResponse.json({ error: playerAccessErrorMessage(access.code), code: access.code }, { status: access.status });
  const { player } = access;
  // A past season, chosen on the Standings: that season's Bowl Pool, read only (its picks were all revealed long ago).
  const asked = Number(new URL(request.url).searchParams.get("season"));
  const pastSeason = Number.isInteger(asked) && asked >= 2000 && asked < currentSeasonYear() ? asked : null;
  const context = await seasonAndGames(pastSeason ?? currentSeasonYear());
  if (!context.season) return NextResponse.json({ error: pastSeason ? `There was no Bowl Pool in ${pastSeason}.` : "The Bowl Pool is not configured yet." }, { status: pastSeason ? 404 : 503 });
  const now = new Date();
  // Before this season's opening nobody sees it, the Commissioner included (owner, 2026-12-16): the same Bowl Pool for everyone.
  if (!pastSeason && now < new Date(bowlPoolLaunchAt(currentSeasonYear()))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const gameIds = context.games.map((game) => game.id);
  const teamIds = [...new Set(context.games.flatMap((game) => [game.away_team_id, game.home_team_id]).filter((id): id is string => Boolean(id)))];
  const reads = await Promise.all([
    teamIds.length ? supabaseAdmin.from("bowl_pool_teams").select("id, display_name, short_name, abbreviation, primary_color, secondary_color").in("id", teamIds) : Promise.resolve({ data: [], error: null }),
    supabaseAdmin.from("bowl_pool_entries").select("id, status, championship_total_guess, opted_in_at, opted_out_at, preview_selections").eq("season_id", context.season.id).eq("player_id", player.id).maybeSingle(),
    supabaseAdmin.from("bowl_pool_picks").select("id, game_id, selected_team_id, result").eq("entry_id", (await supabaseAdmin.from("bowl_pool_entries").select("id").eq("season_id", context.season.id).eq("player_id", player.id).maybeSingle()).data?.id ?? "00000000-0000-0000-0000-000000000000"),
    supabaseAdmin.from("bowl_pool_entries").select("id, player_id, status, championship_total_guess").eq("season_id", context.season.id),
    supabaseAdmin.from("bowl_pool_picks").select("entry_id, game_id, selected_team_id, result"),
    gameIds.length ? supabaseAdmin.from("bowl_pool_game_lines").select("game_id, favorite_team_id, locked_spread, locked_at").in("game_id", gameIds) : Promise.resolve({ data: [], error: null }),
    supabaseAdmin.from("bowl_pool_game_results").select("entry_id, game_id, result"),
  ]);
  // Every one of these feeds the standings or the player's own picks, so a failed read is an error, not an empty page: a missing read of picks or entries
  // would show everyone with no picks.
  const failedRead = reads.find((read) => read.error);
  if (failedRead?.error) {
    console.error("Bowl Pool read failed.", { code: failedRead.error.code, message: failedRead.error.message });
    return NextResponse.json({ error: "The Bowl Pool could not be loaded right now. Please try again." }, { status: 503 });
  }
  const [{ data: teams }, { data: ownEntry }, { data: ownPicks }, { data: allEntries }, { data: allPicks }, { data: lines }, { data: automaticResults }] = reads;
  const teamById = new Map((teams ?? []).map((team) => [team.id, team]));
  const lineByGameId = new Map((lines ?? []).map((line) => [line.game_id, line]));
  const seasonEntryIds = new Set((allEntries ?? []).map((entry) => entry.id));
  const seasonPicks = (allPicks ?? []).filter((pick) => seasonEntryIds.has(pick.entry_id) && gameIds.includes(pick.game_id));
  const seasonAutomaticResults = (automaticResults ?? []).filter((result) => seasonEntryIds.has(result.entry_id) && gameIds.includes(result.game_id));
  const activeEntryIds = new Set((allEntries ?? []).filter((entry) => entry.status === "active" || entry.status === "complete").map((entry) => entry.id));
  const publicPicks = seasonPicks.filter((pick) => {
    const game = context.games.find((candidate) => candidate.id === pick.game_id);
    return activeEntryIds.has(pick.entry_id) && game && new Date(game.kickoff_at) <= now;
  }).map((pick) => ({ ...pick, playerId: (allEntries ?? []).find((entry) => entry.id === pick.entry_id)?.player_id ?? null }));
  // A pick on a bowl still to come shows everyone that it is in, never which team (owner, 2026-12-17: as Survivor's gold lamp does);
  // the team shows at kickoff. An opted-out player's picks show to them alone.
  const privatePickMarkers = seasonPicks.filter((pick) => {
      const game = context.games.find((candidate) => candidate.id === pick.game_id);
      const entry = (allEntries ?? []).find((candidate) => candidate.id === pick.entry_id);
      return game && new Date(game.kickoff_at) > now && (activeEntryIds.has(pick.entry_id) || entry?.player_id === player.id);
    }).map((pick) => ({ playerId: (allEntries ?? []).find((entry) => entry.id === pick.entry_id)?.player_id ?? null, game_id: pick.game_id }));
  for (const preview of Array.isArray(ownEntry?.preview_selections) ? ownEntry.preview_selections as Array<{ game_id?: string }> : []) {
    const game = context.games.find((candidate) => candidate.id === preview.game_id);
    if (game && new Date(game.kickoff_at) > now && !privatePickMarkers.some((marker) => marker.playerId === player.id && marker.game_id === game.id)) {
      privatePickMarkers.push({ playerId: player.id, game_id: game.id });
    }
  }
  const playerIds = [...new Set((allEntries ?? []).map((entry) => entry.player_id))];
  const { data: players, error: playersError } = playerIds.length ? await supabaseAdmin.from("players").select("id, first_name").in("id", playerIds) : { data: [], error: null };
  // Without the names every standings row would read "Player".
  if (playersError) {
    console.error("Bowl Pool player names read failed.", { code: playersError.code, message: playersError.message });
    return NextResponse.json({ error: "The Bowl Pool could not be loaded right now. Please try again." }, { status: 503 });
  }
  const playerNameById = new Map((players ?? []).map((row) => [row.id, row.first_name]));
  const [{ data: championships }, { data: currentChampionships }] = await Promise.all([
    supabaseAdmin.from("pool_championships").select("player_id, season_year").eq("pool", "bowl").order("season_year", { ascending: false }),
    supabaseAdmin.from("bowl_pool_championships").select("player_id").eq("season_id", context.season.id),
  ]);
  // The trophy sits on the latest season's champion (or co-champions); earlier titles stay in the hover text.
  const bowlTrophyHolderIds = reigningChampionIds((championships ?? []).map((championship) => ({ ...championship, pool: "bowl" })), "bowl");
  const trophiesByPlayerId = new Map<string, string[]>();
  const championshipCounts = new Map<number, number>();
  for (const championship of championships ?? []) championshipCounts.set(championship.season_year, (championshipCounts.get(championship.season_year) ?? 0) + 1);
  for (const championship of championships ?? []) {
    const titles = trophiesByPlayerId.get(championship.player_id) ?? [];
    titles.push(championshipTitle(championship.season_year, "Bowl Pool", (championshipCounts.get(championship.season_year) ?? 0) > 1));
    trophiesByPlayerId.set(championship.player_id, titles);
  }
  const titleGame = context.games.find((game) => game.id === context.season?.championship_game_id);
  const finalGame = context.games.find((game) => game.id === context.season?.championship_game_id && game.status === "final");
  const finalCombinedPoints = finalGame && Number.isInteger(finalGame.away_score) && Number.isInteger(finalGame.home_score) ? finalGame.away_score! + finalGame.home_score! : null;
  // A game can be listed before its teams are known, so a team id may be null.
  const teamFor = (teamId: string | null) => (teamId ? teamById.get(teamId) : undefined);
  const standings = activeBowlStandingsEntries(allEntries).map((entry) => ({
    playerId: entry.player_id,
    playerName: playerNameById.get(entry.player_id) ?? "Player",
    wins: (() => { const pickKeys = new Set(seasonPicks.filter((pick) => pick.entry_id === entry.id).map((pick) => `${pick.entry_id}:${pick.game_id}`)); return seasonPicks.filter((pick) => pick.entry_id === entry.id && pick.result === "win").length + seasonAutomaticResults.filter((result) => result.entry_id === entry.id && result.result === "win" && !pickKeys.has(`${result.entry_id}:${result.game_id}`)).length; })(),
    losses: (() => { const pickKeys = new Set(seasonPicks.filter((pick) => pick.entry_id === entry.id).map((pick) => `${pick.entry_id}:${pick.game_id}`)); return seasonPicks.filter((pick) => pick.entry_id === entry.id && pick.result === "loss").length + seasonAutomaticResults.filter((result) => result.entry_id === entry.id && result.result === "loss" && !pickKeys.has(`${result.entry_id}:${result.game_id}`)).length; })(),
    tiebreakerTotal: entry.championship_total_guess as number | null,
    trophies: trophiesByPlayerId.get(entry.player_id) ?? [],
    holdsTrophy: bowlTrophyHolderIds.has(entry.player_id),
  })).sort((a, b) => compareBowlPoolStandings(a, b, finalCombinedPoints))
    // Others' tiebreaker guesses stay hidden until the title game kicks off (ranked by them only once it is final, so nothing shows early).
    .map((row) => ({ ...row, tiebreakerTotal: shownTiebreaker(row.tiebreakerTotal, { own: row.playerId === player.id, titleKickoff: titleGame?.kickoff_at ?? null, now }) }));
  return NextResponse.json({
    season: { ...context.season, launchAt: bowlPoolLaunchAt(context.season.season_year) },
    isCommissioner: Boolean(player.is_commissioner),
    optedIn: ownEntry?.status === "active" || ownEntry?.status === "complete",
    // Seats can be claimed or given up until the first bowl kicks off.
    entryOpen: !context.games.some((game) => new Date(game.kickoff_at) <= now),
    entry: ownEntry ?? null,
    games: context.games.map((game) => ({ ...game, awayTeam: teamFor(game.away_team_id) ? { ...teamFor(game.away_team_id), full_name: teamFor(game.away_team_id)!.display_name } : null, homeTeam: teamFor(game.home_team_id) ? { ...teamFor(game.home_team_id), full_name: teamFor(game.home_team_id)!.display_name } : null, line: lineByGameId.get(game.id) ?? null })),
    ownPicks: ownPicks ?? [],
    ownPreviewSelections: livePreviewSelections(ownEntry?.preview_selections, context.games),
    publicPicks,
    automaticResults: seasonAutomaticResults.map((result) => ({ ...result, playerId: (allEntries ?? []).find((entry) => entry.id === result.entry_id)?.player_id ?? null })),
    privatePickMarkers,
    standings,
    championships: [
      ...(championships ?? []).map((championship) => ({ playerId: championship.player_id, seasonYear: championship.season_year, playerName: playerNameById.get(championship.player_id) ?? "Player" })),
      ...(currentChampionships ?? []).map((championship) => ({ playerId: championship.player_id, seasonYear: context.season!.season_year, playerName: playerNameById.get(championship.player_id) ?? "Player" })),
    ],
  });
}

export async function POST(request: NextRequest) {
  const access = await authenticateActivePlayer(request);
  if (!access.ok) return NextResponse.json({ error: playerAccessErrorMessage(access.code), code: access.code }, { status: access.status });
  const { player } = access;
  const closed = await refuseWhenSeasonClosed();
  if (closed) return closed;
  let input: unknown;
  try { input = await request.json(); } catch { return NextResponse.json({ error: "Your Bowl Pool submission was incomplete." }, { status: 400 }); }
  const parsed = parseBowlSubmission(input);
  if (!parsed.value) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const body = parsed.value;
  const context = await seasonAndGames();
  if (!context.season) return NextResponse.json({ error: "The Bowl Pool is not configured yet." }, { status: 503 });
  const now = new Date();
  if (now < new Date(bowlPoolLaunchAt(context.season.season_year))) return NextResponse.json({ error: "The Bowl Pool has not opened yet." }, { status: 409 });
  const firstKickoff = context.season.first_kickoff_at ? new Date(context.season.first_kickoff_at) : null;
  const { data: existing, error: existingError } = await retrySafeRead(() => supabaseAdmin.from("bowl_pool_entries").select("id, status, opted_in_at, championship_total_guess, preview_selections").eq("season_id", context.season.id).eq("player_id", player.id).maybeSingle());
  if (existingError) return NextResponse.json({ error: "Your Bowl Pool entry could not be loaded." }, { status: 500 });
  // Closed at the first kickoff for everyone, the Commissioner included (owner, 2026-12-16).
  const entryClosed = Boolean(firstKickoff && now >= firstKickoff);
  if (!body.optedIn) {
    if (entryClosed) return NextResponse.json({ error: "Bowl Pool opt-out closed at the first kickoff." }, { status: 409 });
    if (existing) {
      const { error } = await supabaseAdmin.from("bowl_pool_entries").update({ status: "withdrawn", opted_out_at: now.toISOString() }).eq("id", existing.id);
      if (error) return NextResponse.json({ error: "Your opt-out could not be saved." }, { status: 400 });
    }
    return NextResponse.json({ optedIn: false });
  }
  if (entryClosed && (!existing || existing.status !== "active")) return NextResponse.json({ error: "Bowl Pool entry closed at the first kickoff." }, { status: 409 });
  const unique = new Map<string, (typeof body.selections)[number]>();
  for (const selection of body.selections) unique.set(selection.gameId, selection);
  const gameById = new Map(context.games.map((game) => [game.id, game]));
  const keptPreview = new Set((Array.isArray(existing?.preview_selections) ? existing.preview_selections as Array<{ game_id?: string; side?: string }> : []).map((pick) => `${pick.game_id}:${pick.side}`));
  const previewSelections: Array<{ game_id: string; side: "favorite" | "underdog" }> = [];
  const databaseSelections: Array<{ game_id: string; team_id: string }> = [];
  for (const selection of unique.values()) {
    const game = gameById.get(selection.gameId);
    if (!game || new Date(game.kickoff_at) <= now) return NextResponse.json({ error: "One of those games is no longer open for selections." }, { status: 400 });
    // A postponed or cancelled game cannot be picked, but a pick sent for it (a page opened before the Commissioner recorded it) must not cost the player the rest of their Submit.
    if (game.status !== "scheduled") continue;
    if (selection.teamId && (selection.teamId === game.away_team_id || selection.teamId === game.home_team_id)) {
      databaseSelections.push({ game_id: selection.gameId, team_id: selection.teamId });
    } else if (!game.away_team_id && !game.home_team_id && selection.side && keptPreview.has(`${selection.gameId}:${selection.side}`)) {
      // A side picked on a game without its teams, made in the Commissioner's preview before 2026-12-16, is kept as it was when sent back
      // unchanged; no new one can be made.
      previewSelections.push({ game_id: selection.gameId, side: selection.side });
    } else {
      return NextResponse.json({ error: "A selection must be one of the teams in that game." }, { status: 400 });
    }
  }
  const { data: entryId, error: saveError } = await supabaseAdmin.rpc("save_bowl_pool_submission", {
    target_player_id: player.id,
    target_season_id: context.season.id,
    target_opted_in: true,
    target_selections: databaseSelections,
    // The database accepts NULL here (no guess yet); the generated type cannot express a nullable argument.
    target_tiebreaker: body.championshipTotalGuess as number,
    evaluated_at: now.toISOString(),
  });
  if (saveError || !entryId) return NextResponse.json({ error: saveError?.message ?? "Your Bowl Pool selections could not be saved." }, { status: 400 });
  const { error: previewError } = await supabaseAdmin.from("bowl_pool_entries").update({ preview_selections: previewSelections }).eq("id", entryId);
  if (previewError) return NextResponse.json({ error: "Your placeholder Bowl selections could not be saved." }, { status: 400 });
  return NextResponse.json({ optedIn: true, saved: databaseSelections.length + previewSelections.length });
}
