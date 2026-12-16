import { bowlRecapCopy, bowlRemainingNote, bowlRemainingShown } from "@/lib/bowl-recap-copy.js";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { dateFormat } from "./date-format.js";
import { easternTime } from "@/lib/email-time-labels";

export type BowlDailyRecapSnapshot = {
  kind: "bowl_daily_recap";
  day: string;
  games: Array<{ name: string; time?: string; favorite: string; underdog: string; line: string; favoriteScore: number | null; underdogScore: number | null; status: string }>;
  rows: Array<{ name: string; wins: number; results: string[] }>;
  eliminatedToday: string[];
  remaining: number;
  championsCrowned: string[];
  copy: string;
  /** "11 entries remain.", set only once two thirds of the bowls are done; the email shows it small, under the results picture. */
  remainingNote?: string;
};

export type BowlLineLockSnapshot = {
  kind: "bowl_line_lock";
  day: string;
  /** Kickoff time (Eastern) of each game, in kickoff order; older saved snapshots have no time. */
  games: Array<{ name: string; time?: string; favorite: string; underdog: string; line: string }>;
};

type BowlGame = { id: string; season_id: string; bowl_name: string; kickoff_at: string; status: string; away_score: number | null; home_score: number | null; away_team_id: string | null; home_team_id: string | null; away: { short_name: string | null; abbreviation?: string | null } | null; home: { short_name: string | null; abbreviation?: string | null } | null; bowl_pool_game_lines: { favorite_team_id: string | null; locked_spread: number | null }[] | null };

function lineText(value: number | null) { return value === null ? "—" : value === 0 ? "PK" : `-${value}`; }

export async function ensureBowlLineLockSnapshot(reminderId: string, current: unknown, { persist = true } = {}): Promise<BowlLineLockSnapshot> {
  if (current && typeof current === "object" && "kind" in current && current.kind === "bowl_line_lock") return current as BowlLineLockSnapshot;
  const { data: reminder, error: reminderError } = await supabaseAdmin.from("push_reminders").select("source_game_ids").eq("id", reminderId).maybeSingle();
  if (reminderError || !reminder?.source_game_ids?.length) throw new Error("Bowl line-update games could not be identified.");
  const { data: games, error: gameError } = await supabaseAdmin.from("bowl_pool_games")
    .select("id, bowl_name, kickoff_at, status, away_team_id, home_team_id, away:bowl_pool_teams!bowl_pool_games_away_team_id_fkey(short_name), home:bowl_pool_teams!bowl_pool_games_home_team_id_fkey(short_name), bowl_pool_game_lines(favorite_team_id, locked_spread, locked_at)")
    .in("id", reminder.source_game_ids);
  if (gameError || !(games ?? []).length) throw new Error("Bowl official lines could not be prepared.");
  // In kickoff order with each game's time, like the NFL Slate email (owner, 2026-12-15).
  const playable = games.filter((game) => !["postponed", "cancelled", "no_contest"].includes(game.status)).sort((a, b) => Date.parse(a.kickoff_at) - Date.parse(b.kickoff_at));
  const snapshot: BowlLineLockSnapshot = {
    kind: "bowl_line_lock",
    day: dateFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "America/New_York" }).format(new Date(games[0].kickoff_at)),
    games: playable.map((game) => {
      // Only a locked line is official; a preliminary one is not shown in the official-lines email.
      const line = [game.bowl_pool_game_lines].flat().find((candidate) => candidate?.locked_at);
      const away = Array.isArray(game.away) ? game.away[0] : game.away;
      const home = Array.isArray(game.home) ? game.home[0] : game.home;
      const favoriteAway = line?.favorite_team_id === game.away_team_id;
      return { name: game.bowl_name, time: easternTime(game.kickoff_at), favorite: favoriteAway ? away?.short_name ?? "Away" : home?.short_name ?? "Home", underdog: favoriteAway ? home?.short_name ?? "Home" : away?.short_name ?? "Away", line: lineText(line?.locked_spread ?? null) };
    }),
  };
  if (!persist) return snapshot;
  const { error } = await supabaseAdmin.from("push_reminders").update({ recap_snapshot: snapshot, recap_snapshot_at: new Date().toISOString() }).eq("id", reminderId);
  if (error) throw new Error("The Bowl official-lines receipt could not be saved.");
  return snapshot;
}

export async function ensureBowlDailyRecapSnapshot(reminderId: string, current: unknown, { persist = true } = {}): Promise<BowlDailyRecapSnapshot> {
  if (current && typeof current === "object" && "kind" in current && current.kind === "bowl_daily_recap") return current as BowlDailyRecapSnapshot;
  const { data: reminder, error: reminderError } = await supabaseAdmin.from("push_reminders")
    .select("source_game_ids").eq("id", reminderId).maybeSingle();
  if (reminderError || !reminder?.source_game_ids?.length) throw new Error("Bowl recap games could not be identified.");
  const gameIds = reminder.source_game_ids as string[];
  const { data: games, error: gameError } = await supabaseAdmin.from("bowl_pool_games")
    .select("id, season_id, bowl_name, kickoff_at, status, away_score, home_score, away_team_id, home_team_id, away:bowl_pool_teams!bowl_pool_games_away_team_id_fkey(short_name, abbreviation), home:bowl_pool_teams!bowl_pool_games_home_team_id_fkey(short_name, abbreviation), bowl_pool_game_lines(favorite_team_id, locked_spread)")
    .in("id", gameIds);
  if (gameError || !(games ?? []).length) throw new Error("Bowl recap results could not be read.");
  const seasonId = games![0].season_id as string;
  const [{ data: entries, error: entryError }, { data: results, error: resultError }, { data: champions, error: championError }, { data: seasonGames, error: seasonGamesError }, { data: priorRecaps, error: priorRecapError }, { data: picks, error: pickError }] = await Promise.all([
    supabaseAdmin.from("bowl_pool_entries").select("id, player_id, players(first_name)").eq("season_id", seasonId).in("status", ["active", "complete"]),
    supabaseAdmin.from("bowl_pool_game_results").select("entry_id, game_id, result"),
    supabaseAdmin.from("bowl_pool_championships").select("player_id, players(first_name)").eq("season_id", seasonId),
    supabaseAdmin.from("bowl_pool_games").select("id,status").eq("season_id", seasonId),
    supabaseAdmin.from("push_reminders").select("id, source_game_ids, recap_snapshot").eq("category", "bowl_daily_recap").neq("id", reminderId).not("recap_snapshot", "is", null),
    supabaseAdmin.from("bowl_pool_picks").select("entry_id, game_id, selected_team_id").in("game_id", gameIds),
  ]);
  if (entryError || resultError || championError || seasonGamesError || priorRecapError || pickError) throw new Error("Bowl recap standings could not be read.");
  // Each pick as the team picked, in the result's colour, like the NFL recap (owner, 2026-12-16): "TLSA W", "KENN L"; a game with no pick
  // that counted as a loss is "— L".
  const teamLabel = new Map<string, string>();
  for (const game of games ?? []) {
    for (const [id, team] of [[game.away_team_id, Array.isArray(game.away) ? game.away[0] : game.away], [game.home_team_id, Array.isArray(game.home) ? game.home[0] : game.home]] as const) {
      if (id) teamLabel.set(id as string, (team?.abbreviation || team?.short_name || "—").toUpperCase());
    }
  }
  const picked = new Map((picks ?? []).map((pick) => [`${pick.entry_id}:${pick.game_id}`, pick.selected_team_id as string | null]));
  // The picks in the same order as the games above them (kickoff order).
  const gameOrder = [...games!].sort((a, b) => Date.parse(a.kickoff_at) - Date.parse(b.kickoff_at)).map((game) => game.id as string);
  const resultsByEntry = new Map<string, Map<string, string>>();
  for (const result of results ?? []) {
    const entryResults = resultsByEntry.get(result.entry_id) ?? new Map<string, string>();
    entryResults.set(result.game_id, result.result); resultsByEntry.set(result.entry_id, entryResults);
  }
  const rows = (entries ?? []).map((entry) => {
    const entryResults = resultsByEntry.get(entry.id) ?? new Map<string, string>();
    const all = [...entryResults.values()];
    return { name: (entry.players?.first_name ?? "") || "Player", wins: all.filter((result) => result === "win").length, results: gameOrder.map((id) => {
      const team = picked.get(`${entry.id}:${id}`);
      const mark = entryResults.get(id) === "win" ? "W" : entryResults.get(id) === "loss" ? "L" : "";
      return [team ? teamLabel.get(team) ?? "—" : "—", mark].filter(Boolean).join(" ");
    }) };
  }).sort((a, b) => b.wins - a.wins || a.name.localeCompare(b.name));
  const gamesView = [...games!].sort((a, b) => Date.parse(a.kickoff_at) - Date.parse(b.kickoff_at)).map((game) => {
    const line = Array.isArray(game.bowl_pool_game_lines) ? game.bowl_pool_game_lines[0] : game.bowl_pool_game_lines;
    const favoriteAway = line?.favorite_team_id && line.favorite_team_id === game.away_team_id;
    const favorite = favoriteAway ? game.away?.short_name : game.home?.short_name;
    const underdog = favoriteAway ? game.home?.short_name : game.away?.short_name;
    return { name: game.bowl_name, time: easternTime(game.kickoff_at), favorite: favorite ?? "TBD", underdog: underdog ?? "TBD", line: lineText(line?.locked_spread ?? null), favoriteScore: favoriteAway ? game.away_score : game.home_score, underdogScore: favoriteAway ? game.home_score : game.away_score, status: game.status };
  });
  const championsCrowned = (champions ?? []).map((champion) => (champion.players?.first_name ?? "")).filter(Boolean);
  const leaderWins = rows[0]?.wins ?? 0;
  const remainingGames = (seasonGames ?? []).filter((game) => !["final", "cancelled", "no_contest"].includes(game.status)).length;
  const seasonTotal = (seasonGames ?? []).length;
  const seasonGameIds = new Set((seasonGames ?? []).map((game) => game.id));
  const previouslyEliminated = new Set<string>((priorRecaps ?? []).filter((recap) => (recap.source_game_ids ?? []).some((id: string) => seasonGameIds.has(id))).flatMap((recap) => {
    const snapshot = recap.recap_snapshot as { eliminatedToday?: unknown } | null;
    return Array.isArray(snapshot?.eliminatedToday) ? snapshot.eliminatedToday.filter((name): name is string => typeof name === "string") : [];
  }));
  const eliminatedToday = rows.filter((row) => row.wins + remainingGames < leaderWins && !previouslyEliminated.has(row.name)).map((row) => row.name);
  const recapText = bowlRecapCopy({ eliminated: eliminatedToday, champions: championsCrowned });
  const remainingNote = bowlRemainingShown(seasonTotal - remainingGames, seasonTotal) ? bowlRemainingNote(rows.length - eliminatedToday.length) : undefined;
  const snapshot: BowlDailyRecapSnapshot = { kind: "bowl_daily_recap", day: dateFormat("en-US", { month: "long", day: "numeric", timeZone: "America/New_York" }).format(new Date((games![0] as unknown as BowlGame).kickoff_at)), games: gamesView, rows, eliminatedToday, remaining: rows.length - eliminatedToday.length, championsCrowned, copy: recapText, ...(remainingNote ? { remainingNote } : {}) };
  if (!persist) return snapshot;
  const { error: updateError } = await supabaseAdmin.from("push_reminders").update({ recap_snapshot: snapshot, recap_snapshot_at: new Date().toISOString() }).eq("id", reminderId);
  if (updateError) throw new Error("The Bowl recap snapshot could not be preserved.");
  return snapshot;
}
