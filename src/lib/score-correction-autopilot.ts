import { supabaseAdmin } from "@/lib/supabase-admin";
import { scoreboardRange } from "@/lib/nfl-espn-status.js";
import { composeCorrectionAlert, correctionChanges, CORRECTION_WINDOW_DAYS, findEspnFinal, parseEspnFinals } from "@/lib/score-corrections.js";
import { noteCommissioners } from "@/lib/watchdog-notify";
import { noteOperationalWarning } from "@/lib/operational-warnings";

/**
 * Autopilot 5, score corrections (owner, 2026-12-02): on the watchdog's 30-minute ESPN look, the finals of the last few days are compared with
 * ESPN's. A different final is a review (score_correction_reviews); once ESPN has said the same new score on two looks 10+ minutes apart the
 * Commissioner is told, with old vs new and whose picks it changes. Nothing is corrected until the Commissioner taps Apply on Game day.
 */
const SCOREBOARD = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard";
const DAY = 24 * 60 * 60 * 1000;

type Review = { id: string; game_id: string; saved_away_score: number; saved_home_score: number; provider_away_score: number; provider_home_score: number; first_seen_at: string; last_seen_at: string; notified_at: string | null };

export type CorrectionDetail = {
  id: string; gameId: string; matchup: string; week: string; kickoffAt: string;
  saved: string; espn: string; confirmed: boolean;
  changes: Array<{ player: string; pool: string; from: string; to: string }>;
};

/** Each open review with its game, its week and every pick it would change: what the alert and the Game day card show. */
export async function describeOpenCorrections(reviews?: Review[]): Promise<CorrectionDetail[]> {
  let rows = reviews;
  if (!rows) {
    const { data, error } = await supabaseAdmin.from("score_correction_reviews")
      .select("id, game_id, saved_away_score, saved_home_score, provider_away_score, provider_home_score, first_seen_at, last_seen_at, notified_at")
      .is("resolved_at", null).order("first_seen_at");
    if (error) throw new Error("Score corrections could not be loaded.");
    rows = data ?? [];
  }
  if (!rows.length) return [];
  const gameIds = rows.map((row) => row.game_id);
  const [games, lines, picks, survivorPicks] = await Promise.all([
    supabaseAdmin.from("games").select("id, kickoff_at, away_team_id, home_team_id, scoring_period_id").in("id", gameIds),
    supabaseAdmin.from("game_lines").select("game_id, favorite_team_id, locked_spread").in("game_id", gameIds),
    supabaseAdmin.from("picks").select("game_id, player_id, selected_team_id, result").in("game_id", gameIds),
    supabaseAdmin.from("survivor_picks").select("game_id, survivor_entry_id, selected_team_id, result").in("game_id", gameIds),
  ]);
  if (games.error || lines.error || picks.error || survivorPicks.error) throw new Error("The games behind the score corrections could not be loaded.");
  const entryIds = [...new Set((survivorPicks.data ?? []).map((pick) => pick.survivor_entry_id))];
  const teamIds = [...new Set((games.data ?? []).flatMap((game) => [game.away_team_id, game.home_team_id]))];
  const periodIds = [...new Set((games.data ?? []).map((game) => game.scoring_period_id))];
  const [entries, teams, periods] = await Promise.all([
    entryIds.length ? supabaseAdmin.from("survivor_entries").select("id, player_id").in("id", entryIds) : Promise.resolve({ data: [], error: null }),
    supabaseAdmin.from("teams").select("id, abbreviation").in("id", teamIds),
    supabaseAdmin.from("scoring_periods").select("id, display_name").in("id", periodIds),
  ]);
  if (entries.error || teams.error || periods.error) throw new Error("The games behind the score corrections could not be loaded.");
  const entryPlayer = new Map((entries.data ?? []).map((entry) => [entry.id, entry.player_id]));
  const playerIds = [...new Set([...(picks.data ?? []).map((pick) => pick.player_id), ...entryPlayer.values()])];
  const { data: players, error: playersError } = playerIds.length ? await supabaseAdmin.from("players").select("id, first_name").in("id", playerIds) : { data: [], error: null };
  if (playersError) throw new Error("The players behind the score corrections could not be loaded.");
  const name = new Map((players ?? []).map((player) => [player.id, player.first_name]));
  const team = new Map((teams.data ?? []).map((row) => [row.id, row.abbreviation]));
  const period = new Map((periods.data ?? []).map((row) => [row.id, row.display_name]));
  const gameById = new Map((games.data ?? []).map((game) => [game.id, game]));
  const lineByGame = new Map((lines.data ?? []).map((line) => [line.game_id, line]));

  return rows.flatMap((review) => {
    const game = gameById.get(review.game_id);
    if (!game) return [];
    const line = lineByGame.get(game.id);
    const away = team.get(game.away_team_id) ?? "Away", home = team.get(game.home_team_id) ?? "Home";
    return [{
      id: review.id, gameId: game.id, matchup: `${away} at ${home}`, week: period.get(game.scoring_period_id) ?? "", kickoffAt: game.kickoff_at,
      saved: `${review.saved_away_score}–${review.saved_home_score}`, espn: `${review.provider_away_score}–${review.provider_home_score}`,
      confirmed: Date.parse(review.last_seen_at) - Date.parse(review.first_seen_at) >= 10 * 60 * 1000,
      changes: correctionChanges({
        awayTeamId: game.away_team_id, homeTeamId: game.home_team_id, favoriteTeamId: line?.favorite_team_id ?? null, lockedSpread: line ? Number(line.locked_spread) : null,
        awayScore: review.provider_away_score, homeScore: review.provider_home_score,
        picks: (picks.data ?? []).filter((pick) => pick.game_id === game.id).map((pick) => ({ player: name.get(pick.player_id) ?? "A player", selectedTeamId: pick.selected_team_id, result: pick.result })),
        survivorPicks: (survivorPicks.data ?? []).filter((pick) => pick.game_id === game.id).map((pick) => ({ player: name.get(entryPlayer.get(pick.survivor_entry_id) ?? "") ?? "A player", selectedTeamId: pick.selected_team_id, result: pick.result })),
      }),
    }];
  });
}

/** The 30-minute look: ESPN's finals against the saved ones, reviews kept up to date, and the Commissioner told once a new score is confirmed. */
export async function checkScoreCorrections(now = new Date()) {
  const since = new Date(now.getTime() - CORRECTION_WINDOW_DAYS * DAY).toISOString();
  const [finalsResult, openResult] = await Promise.all([
    supabaseAdmin.from("games").select("id, kickoff_at, away_team_id, home_team_id, away_score, home_score").eq("status", "final").gte("kickoff_at", since),
    supabaseAdmin.from("score_correction_reviews").select("game_id").is("resolved_at", null),
  ]);
  if (finalsResult.error || openResult.error) throw new Error("The finals to compare with ESPN could not be loaded.");
  const finals = finalsResult.data ?? [];
  if (!finals.length) return { compared: 0, open: 0, notified: 0 };
  const openGames = new Set((openResult.data ?? []).map((row) => row.game_id));
  const { data: teams, error: teamsError } = await supabaseAdmin.from("teams").select("id, abbreviation");
  if (teamsError) throw new Error("The NFL teams could not be loaded.");
  const abbreviation = new Map((teams ?? []).map((row) => [row.id, row.abbreviation]));

  const response = await fetch(`${SCOREBOARD}?dates=${scoreboardRange(finals.map((game) => game.kickoff_at))}&limit=100`, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`ESPN's NFL scoreboard answered ${response.status}.`);
  const espnFinals = parseEspnFinals(await response.json());

  const toNotify: string[] = [];
  for (const game of finals) {
    const espn = findEspnFinal(espnFinals, { away: abbreviation.get(game.away_team_id), home: abbreviation.get(game.home_team_id), kickoffAt: game.kickoff_at });
    if (!espn) continue;
    const differs = espn.awayScore !== game.away_score || espn.homeScore !== game.home_score;
    if (!differs && !openGames.has(game.id)) continue;   // the usual case: ESPN agrees and nothing is waiting, so nothing is written
    const { data, error } = await supabaseAdmin.rpc("note_score_correction_seen", { target_game_id: game.id, provider_away: espn.awayScore, provider_home: espn.homeScore, seen_at: now.toISOString() });
    if (error) { await noteOperationalWarning("watchdog", "A score correction could not be recorded.", { gameId: game.id, reason: error.message }); continue; }
    const row = data?.[0];
    if (row?.needs_notice) toNotify.push(row.review_id);
  }
  if (!toNotify.length) return { compared: finals.length, open: openGames.size, notified: 0 };

  // Marked before it is sent, so a run that stops halfway never sends it twice.
  const { error: markError } = await supabaseAdmin.from("score_correction_reviews").update({ notified_at: now.toISOString() }).in("id", toNotify).is("notified_at", null);
  if (markError) return { compared: finals.length, open: openGames.size, notified: 0 };
  try {
    const details = (await describeOpenCorrections()).filter((item) => toNotify.includes(item.id));
    if (details.length) await noteCommissioners({ ...composeCorrectionAlert(details), kind: "correction" });
  } catch (error) {
    await noteOperationalWarning("watchdog", "The score correction alert could not be sent.", { reason: error instanceof Error ? error.message : String(error) });
  }
  return { compared: finals.length, open: openGames.size, notified: toNotify.length };
}
