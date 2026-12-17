import { supabaseAdmin } from "@/lib/supabase-admin";
import { seasonYearAt } from "@/lib/season";
import { changesLine } from "@/lib/score-corrections.js";
import { BOWL_CORRECTION_WINDOW_DAYS, bowlCorrectionChanges, composeBowlCorrectionAlert } from "@/lib/bowl-score-correction-rules.js";
import { espnGameIsFinal } from "@/lib/bowl-pool-espn-schedule.js";
import { espnPostseasonEvents } from "@/lib/bowl-sync-sources";
import { backupPostseasonGames } from "@/lib/bowl-score-backup";
import { backupVerdict } from "@/lib/bowl-score-backup-match.js";
import { noteCommissioners } from "@/lib/watchdog-notify";
import { noteOperationalWarning } from "@/lib/operational-warnings";

/**
 * Bowl score corrections (competition parity audit, 2026-12-17), the NFL's autopilot 5 for the Bowl Pool: on every Bowl worker run the finals of
 * the last three days are compared with ESPN's. A different final is a review (bowl_score_correction_reviews); once ESPN has said the same new
 * score on two looks 10+ minutes apart, and CollegeFootballData (when set up) does not disagree, the Commissioner is told with old vs new and
 * whose picks it changes. Nothing is corrected until the Commissioner taps Apply on the Bowl Pool page.
 */
const DAY = 24 * 60 * 60 * 1000;

type Review = { id: string; game_id: string; saved_away_score: number; saved_home_score: number; provider_away_score: number; provider_home_score: number; first_seen_at: string; last_seen_at: string };
export type BowlCorrection = {
  id: string; gameId: string; matchup: string; week: string; kickoffAt: string; saved: string; espn: string; confirmed: boolean;
  changes: Array<{ player: string; pool: string; from: string; to: string }>;
};

function parseScore(value: unknown) {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string" && /^\d+$/.test(value)) return Number(value);
  return null;
}

/** Each open Bowl review with its bowl and every graded pick it would change: what the alert and the Bowl Pool card show. */
export async function describeOpenBowlCorrections(reviews?: Review[]): Promise<BowlCorrection[]> {
  let rows = reviews;
  if (!rows) {
    const { data, error } = await supabaseAdmin.from("bowl_score_correction_reviews")
      .select("id, game_id, saved_away_score, saved_home_score, provider_away_score, provider_home_score, first_seen_at, last_seen_at")
      .is("resolved_at", null).order("first_seen_at");
    if (error) throw new Error("Bowl score corrections could not be loaded.");
    rows = data ?? [];
  }
  if (!rows.length) return [];
  const gameIds = rows.map((row) => row.game_id);
  const [games, lines, picks] = await Promise.all([
    supabaseAdmin.from("bowl_pool_games").select("id, bowl_name, kickoff_at, away_team_id, home_team_id").in("id", gameIds),
    supabaseAdmin.from("bowl_pool_game_lines").select("game_id, favorite_team_id, locked_spread").in("game_id", gameIds),
    supabaseAdmin.from("bowl_pool_picks").select("game_id, entry_id, selected_team_id, result").in("game_id", gameIds),
  ]);
  if (games.error || lines.error || picks.error) throw new Error("The bowls behind the score corrections could not be loaded.");
  const entryIds = [...new Set((picks.data ?? []).map((pick) => pick.entry_id))];
  const teamIds = [...new Set((games.data ?? []).flatMap((game) => [game.away_team_id, game.home_team_id]).filter(Boolean))] as string[];
  const [entries, teams] = await Promise.all([
    entryIds.length ? supabaseAdmin.from("bowl_pool_entries").select("id, player_id").in("id", entryIds) : Promise.resolve({ data: [], error: null }),
    teamIds.length ? supabaseAdmin.from("bowl_pool_teams").select("id, display_name").in("id", teamIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (entries.error || teams.error) throw new Error("The bowls behind the score corrections could not be loaded.");
  const entryPlayer = new Map((entries.data ?? []).map((entry) => [entry.id, entry.player_id]));
  const playerIds = [...new Set(entryPlayer.values())];
  const { data: players, error: playersError } = playerIds.length ? await supabaseAdmin.from("players").select("id, first_name").in("id", playerIds) : { data: [], error: null };
  if (playersError) throw new Error("The players behind the score corrections could not be loaded.");
  const name = new Map((players ?? []).map((player) => [player.id, player.first_name]));
  const team = new Map((teams.data ?? []).map((row) => [row.id, row.display_name]));
  const gameById = new Map((games.data ?? []).map((game) => [game.id, game]));
  const lineByGame = new Map((lines.data ?? []).map((line) => [line.game_id, line]));

  return rows.flatMap((review) => {
    const game = gameById.get(review.game_id);
    if (!game || !game.away_team_id || !game.home_team_id) return [];
    const line = lineByGame.get(game.id);
    return [{
      id: review.id, gameId: game.id, matchup: `${team.get(game.away_team_id) ?? "Away"} at ${team.get(game.home_team_id) ?? "Home"}`,
      week: /bowl|cfp|championship|classic/i.test(game.bowl_name) ? game.bowl_name : `${game.bowl_name} Bowl`, kickoffAt: game.kickoff_at,
      saved: `${review.saved_away_score}–${review.saved_home_score}`, espn: `${review.provider_away_score}–${review.provider_home_score}`,
      confirmed: Date.parse(review.last_seen_at) - Date.parse(review.first_seen_at) >= 10 * 60 * 1000,
      changes: bowlCorrectionChanges({
        awayTeamId: game.away_team_id, homeTeamId: game.home_team_id, favoriteTeamId: line?.favorite_team_id ?? null, lockedSpread: line ? Number(line.locked_spread) : null,
        awayScore: review.provider_away_score, homeScore: review.provider_home_score,
        picks: (picks.data ?? []).filter((pick) => pick.game_id === game.id).map((pick) => ({ player: name.get(entryPlayer.get(pick.entry_id) ?? "") ?? "A player", selectedTeamId: pick.selected_team_id, result: pick.result })),
      }),
    }];
  });
}

/** One Bowl worker run's look: ESPN's finals against the saved ones, reviews kept up to date, and the Commissioner told once a new score is confirmed. */
export async function checkBowlScoreCorrections(now = new Date()) {
  const since = new Date(now.getTime() - BOWL_CORRECTION_WINDOW_DAYS * DAY).toISOString();
  const [finalsResult, openResult] = await Promise.all([
    supabaseAdmin.from("bowl_pool_games").select("id, bowl_name, provider_game_id, away_score, home_score").eq("status", "final").gte("kickoff_at", since),
    supabaseAdmin.from("bowl_score_correction_reviews").select("game_id").is("resolved_at", null),
  ]);
  if (finalsResult.error || openResult.error) throw new Error("The bowl finals to compare with ESPN could not be loaded.");
  const finals = finalsResult.data ?? [];
  if (!finals.length) return { compared: 0, open: 0, notified: 0 };
  const openGames = new Set((openResult.data ?? []).map((row) => row.game_id));
  const espnEvents = await espnPostseasonEvents(seasonYearAt(now), "finals");
  let backup: Awaited<ReturnType<typeof backupPostseasonGames>> | undefined;
  const backupGames = async () => (backup === undefined ? (backup = await backupPostseasonGames(seasonYearAt(now))) : backup);

  const toNotify: string[] = [];
  for (const game of finals) {
    const event = espnEvents.find((candidate) => `espn:${candidate.id}` === game.provider_game_id);
    if (!event || !espnGameIsFinal(event)) continue;
    const competitors = event.competitions?.[0]?.competitors ?? [];
    const away = parseScore((competitors.find((row) => row.homeAway === "away") ?? competitors[0])?.score);
    const home = parseScore((competitors.find((row) => row.homeAway === "home") ?? competitors[1])?.score);
    if (away === null || home === null) continue;
    const differs = away !== game.away_score || home !== game.home_score;
    if (!differs && !openGames.has(game.id)) continue;   // the usual case: ESPN agrees and nothing is waiting, so nothing is written
    const { data, error } = await supabaseAdmin.rpc("note_bowl_score_correction_seen", { target_game_id: game.id, provider_away: away, provider_home: home, seen_at: now.toISOString() });
    if (error) { await noteOperationalWarning("bowl_scores", "A bowl score correction could not be recorded.", { gameId: game.id, reason: error.message }); continue; }
    const row = data?.[0];
    if (!row?.needs_notice) continue;
    // ESPN alone changed it: the second source must not say otherwise before the Commissioner is asked (it is asked again on the next run).
    if (backupVerdict(event, await backupGames()).state === "disagree") {
      await noteOperationalWarning("bowl_scores", "ESPN changed a bowl's final, but CollegeFootballData does not agree yet.", { bowl: game.bowl_name, gameId: game.id, espn: `${away}-${home}` });
      continue;
    }
    toNotify.push(row.review_id);
  }
  if (!toNotify.length) return { compared: finals.length, open: openGames.size, notified: 0 };

  // Marked before it is sent, so a run that stops halfway never sends it twice.
  const { error: markError } = await supabaseAdmin.from("bowl_score_correction_reviews").update({ notified_at: now.toISOString() }).in("id", toNotify).is("notified_at", null);
  if (markError) return { compared: finals.length, open: openGames.size, notified: 0 };
  try {
    const details = (await describeOpenBowlCorrections()).filter((item) => toNotify.includes(item.id));
    if (details.length) await noteCommissioners({ ...composeBowlCorrectionAlert(details, changesLine), kind: "bowlCorrection" });
  } catch (error) {
    await noteOperationalWarning("bowl_scores", "The bowl score correction alert could not be sent.", { reason: error instanceof Error ? error.message : String(error) });
  }
  return { compared: finals.length, open: openGames.size, notified: toNotify.length };
}
