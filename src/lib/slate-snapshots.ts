import { supabaseAdmin } from "@/lib/supabase-admin";
import { easternDateKey as easternDate } from "@/lib/eastern-time.js";
import { easternDayLabel, easternTime } from "@/lib/email-time-labels";

// What the Slate emails show, saved with the reminder the first time it is sent: a game day's lines, a fresh week's Slate and an early lock.
// (Moved out of weekly-recap.ts unchanged.)


export type GameDaySlateSnapshot = {
  kind: "game_day";
  day: string;
  generatedAt: string;
  games: Array<{ time: string; away: string; home: string; favorite: "away" | "home"; spread: number }>;
};

export type FreshSlateSnapshot = {
  kind: "fresh_slate";
  week: string;
  generatedAt: string;
  games: Array<{ day: string; time: string; away: string; home: string; favorite: "away" | "home" | null; spread: number | null }>;
};

export type EarlyLockSnapshot = {
  kind: "early_lock";
  day: string;
  generatedAt: string;
  games: GameDaySlateSnapshot["games"];
};
export async function ensureGameDaySlateSnapshot(reminderId: string, existing: unknown, { persist = true } = {}) {
  if (existing && typeof existing === "object" && "kind" in existing && existing.kind === "game_day") return existing as GameDaySlateSnapshot;
  const now = new Date();
  const day = easternDate(now);
  const [{ data: period, error: periodError }, { data: reminder, error: reminderError }] = await Promise.all([
    supabaseAdmin.from("scoring_periods").select("id").eq("status", "active").order("display_order").limit(1).maybeSingle(),
    supabaseAdmin.from("push_reminders").select("source_game_ids").eq("id", reminderId).maybeSingle(),
  ]);
  if (periodError || !period) throw new Error("An active week is not available for the gameday Slate.");
  if (reminderError) throw new Error("The gameday Slate source could not be loaded.");
  const { data: games, error: gamesError } = await supabaseAdmin.from("games").select("id, away_team_id, home_team_id, kickoff_at").eq("scoring_period_id", period.id).order("kickoff_at");
  if (gamesError) throw new Error("Today’s Slate could not be prepared.");
  const sourceIds = new Set(reminder?.source_game_ids ?? []);
  const dayGames = sourceIds.size
    ? (games ?? []).filter((game) => sourceIds.has(game.id))
    : (games ?? []).filter((game) => easternDate(new Date(game.kickoff_at)) === day);
  if (!dayGames.length) throw new Error("There are no games on today’s Slate.");
  const ids = [...new Set(dayGames.flatMap((game) => [game.away_team_id, game.home_team_id]))];
  const [{ data: teams, error: teamsError }, { data: lines, error: linesError }] = await Promise.all([
    supabaseAdmin.from("teams").select("id, full_name").in("id", ids),
    supabaseAdmin.from("game_lines").select("game_id, favorite_team_id, locked_spread").in("game_id", dayGames.map((game) => game.id)),
  ]);
  if (teamsError || linesError) throw new Error("Today’s official lines could not be prepared.");
  const names = new Map((teams ?? []).map((team) => [team.id, team.full_name]));
  const lineByGame = new Map((lines ?? []).map((line) => [line.game_id, line]));
  const snapshot: GameDaySlateSnapshot = { kind: "game_day", day: easternDayLabel(now), generatedAt: now.toISOString(), games: dayGames.map((game) => {
    const line = lineByGame.get(game.id);
    return { time: easternTime(game.kickoff_at), away: names.get(game.away_team_id) ?? "Away", home: names.get(game.home_team_id) ?? "Home", favorite: line?.favorite_team_id === game.home_team_id ? "home" : "away", spread: Number(line?.locked_spread ?? 0) };
  }) };
  if (!persist) return snapshot;
  const { error } = await supabaseAdmin.from("push_reminders").update({ recap_snapshot: snapshot, recap_snapshot_at: now.toISOString() }).eq("id", reminderId);
  if (error) throw new Error("The gameday Slate receipt could not be saved.");
  return snapshot;
}

export async function ensureFreshSlateSnapshot(reminderId: string, existing: unknown, { persist = true } = {}) {
  if (existing && typeof existing === "object" && "kind" in existing && existing.kind === "fresh_slate") return existing as FreshSlateSnapshot;
  const now = new Date();
  const { data: period, error: periodError } = await supabaseAdmin
    .from("scoring_periods")
    .select("id, display_name")
    .eq("status", "active")
    .order("display_order")
    .limit(1)
    .maybeSingle();
  if (periodError || !period) throw new Error("An active week is not available for the fresh Slate.");
  const { data: games, error: gamesError } = await supabaseAdmin
    .from("games")
    .select("id, away_team_id, home_team_id, kickoff_at")
    .eq("scoring_period_id", period.id)
    .not("status", "in", "(postponed,cancelled,no_contest)")
    .order("kickoff_at");
  if (gamesError || !(games ?? []).length) throw new Error("The fresh Slate could not be prepared.");
  const teamIds = [...new Set((games ?? []).flatMap((game) => [game.away_team_id, game.home_team_id]))];
  const [{ data: teams, error: teamsError }, { data: preliminaryLines, error: linesError }] = await Promise.all([
    supabaseAdmin.from("teams").select("id, full_name").in("id", teamIds),
    supabaseAdmin.from("spread_history").select("game_id, favorite_team_id, spread, captured_at").in("game_id", (games ?? []).map((game) => game.id)).order("captured_at", { ascending: false }),
  ]);
  if (teamsError || linesError) throw new Error("The fresh Slate details could not be prepared.");
  const names = new Map((teams ?? []).map((team) => [team.id, team.full_name]));
  const lineByGame = new Map<string, { favorite_team_id: string | null; spread: number | string }>();
  for (const line of preliminaryLines ?? []) {
    if (!lineByGame.has(line.game_id)) lineByGame.set(line.game_id, line);
  }
  const snapshot: FreshSlateSnapshot = {
    kind: "fresh_slate",
    week: period.display_name,
    generatedAt: now.toISOString(),
    games: (games ?? []).map((game) => {
      const line = lineByGame.get(game.id);
      return {
        day: easternDayLabel(new Date(game.kickoff_at)),
        time: easternTime(game.kickoff_at),
        away: names.get(game.away_team_id) ?? "Away",
        home: names.get(game.home_team_id) ?? "Home",
        favorite: !line?.favorite_team_id ? null : line.favorite_team_id === game.home_team_id ? "home" : "away",
        spread: line?.spread == null ? null : Number(line.spread),
      };
    }),
  };
  if (!persist) return snapshot;
  const { error } = await supabaseAdmin.from("push_reminders").update({ recap_snapshot: snapshot, recap_snapshot_at: now.toISOString() }).eq("id", reminderId);
  if (error) throw new Error("The fresh Slate receipt could not be saved.");
  return snapshot;
}

export async function ensureEarlyLockSnapshot(reminderId: string, existing: unknown, { persist = true } = {}) {
  if (existing && typeof existing === "object" && "kind" in existing && existing.kind === "early_lock") return existing as EarlyLockSnapshot;
  const now = new Date();
  const { data: period, error: periodError } = await supabaseAdmin.from("scoring_periods").select("id").eq("status", "active").order("display_order").limit(1).maybeSingle();
  if (periodError || !period) throw new Error("An active week is not available for the early-lock reminder.");
  const { data: reminder, error: reminderError } = await supabaseAdmin.from("push_reminders").select("source_game_ids").eq("id", reminderId).maybeSingle();
  if (reminderError) throw new Error("The international-game source could not be loaded.");
  let gameQuery = supabaseAdmin.from("games").select("id, away_team_id, home_team_id, kickoff_at").eq("scoring_period_id", period.id).eq("is_international", true).lte("line_lock_at", now.toISOString());
  if (reminder?.source_game_ids?.length) gameQuery = gameQuery.in("id", reminder.source_game_ids);
  const { data: game, error: gameError } = await gameQuery.order("line_lock_at", { ascending: false }).limit(1).maybeSingle();
  if (gameError || !game) throw new Error("A recently locked international game is not available.");
  const [{ data: teams, error: teamsError }, { data: line, error: lineError }] = await Promise.all([
    supabaseAdmin.from("teams").select("id, full_name").in("id", [game.away_team_id, game.home_team_id]),
    supabaseAdmin.from("game_lines").select("favorite_team_id, locked_spread").eq("game_id", game.id).maybeSingle(),
  ]);
  if (teamsError || lineError || !line) throw new Error("The international official line could not be prepared.");
  const names = new Map((teams ?? []).map((team) => [team.id, team.full_name]));
  const snapshot: EarlyLockSnapshot = { kind: "early_lock", day: easternDayLabel(new Date(game.kickoff_at)), generatedAt: now.toISOString(), games: [{ time: easternTime(game.kickoff_at), away: names.get(game.away_team_id) ?? "Away", home: names.get(game.home_team_id) ?? "Home", favorite: line.favorite_team_id === game.home_team_id ? "home" : "away", spread: Number(line.locked_spread) }] };
  if (!persist) return snapshot;
  const { error } = await supabaseAdmin.from("push_reminders").update({ recap_snapshot: snapshot, recap_snapshot_at: now.toISOString() }).eq("id", reminderId);
  if (error) throw new Error("The early-lock Slate receipt could not be saved.");
  return snapshot;
}
