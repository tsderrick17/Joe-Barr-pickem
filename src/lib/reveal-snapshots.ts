import { padRankLabels } from "@/lib/pad-rank";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { calculatePlayoffEligibility } from "@/lib/playoff-math.js";
import { shouldShowPoolActionMatchup } from "@/lib/pool-action-visibility";
import { easternHour, easternWeekday } from "@/lib/eastern-time.js";
import { readAllPages } from "@/lib/read-all-pages";
import { onlyRowsWithPublicPicks, publicPickLabel, revealPickLabels, type LockedGameLine } from "@/lib/reveal-rows";
import { isFeaturedKickoff as isFeaturedGame } from "@/lib/email-plan-schedule.js";
import { easternDayLabel } from "@/lib/email-time-labels";

// The reveal emails' receipts, saved with the reminder the first time it is sent: the Sunday windows, a featured kickoff and a playoff
// kickoff, each showing the picks that went public at that kickoff. (Moved out of weekly-recap.ts unchanged.)

/** A Survivor pick whose game has kicked off: the player's name and the team, with W or L once graded. */
type RevealSurvivorPick = { name: string; pick: string };

export type SundayRevealSnapshot = {
  kind: "sunday_reveal";
  window: "early" | "late";
  week: string;
  generatedAt: string;
  /** rank: the player's place in the whole pool by wins ("T3" when tied), so a receipt that shows only some players still shows true ranks. */
  rows: Array<{ name: string; wins: number; picks: string[]; rank?: string }>;
  /** Survivor picks on the window's started games. Absent on receipts saved before Survivor was added. */
  survivor?: RevealSurvivorPick[];
};

export type PlayoffPublicRevealSnapshot = {
  kind: "playoff_public_reveal";
  round: string;
  window: string;
  matchup?: string;
  generatedAt: string;
  /** rank: the player's place in the whole pool by wins ("T3" when tied), so a receipt that shows only some players still shows true ranks. */
  rows: Array<{ name: string; wins: number; picks: string[]; rank?: string }>;
};

export type FeaturedWindowRevealSnapshot = {
  kind: "featured_window_reveal";
  week: string;
  window: string;
  generatedAt: string;
  /** rank: the player's place in the whole pool by wins ("T3" when tied), so a receipt that shows only some players still shows true ranks. */
  rows: Array<{ name: string; wins: number; picks: string[]; rank?: string }>;
  survivor?: RevealSurvivorPick[];
};
export async function ensureSundayRevealSnapshot(reminderId: string, existing: unknown, window: "early" | "late", { persist = true } = {}) {
  if (existing && typeof existing === "object" && "kind" in existing && existing.kind === "sunday_reveal") return existing as SundayRevealSnapshot;
  const now = new Date();
  const { data: period, error: periodError } = await supabaseAdmin
    .from("scoring_periods")
    .select("id, season_id, display_name, display_order, max_picks")
    .eq("status", "active")
    .order("display_order")
    .limit(1)
    .maybeSingle();
  if (periodError || !period) throw new Error("An active week is not available for the Sunday reveal.");

  const [{ data: games, error: gamesError }, { data: seasonPeriods, error: periodsError }, { data: players, error: playersError }] = await Promise.all([
    supabaseAdmin.from("games").select("id, away_team_id, home_team_id, kickoff_at, status").eq("scoring_period_id", period.id),
    supabaseAdmin.from("scoring_periods").select("id, display_order, max_picks, status").eq("season_id", period.season_id),
    supabaseAdmin.from("players").select("id, first_name").eq("active", true),
  ]);
  if (gamesError || periodsError || playersError) throw new Error("The Sunday reveal could not be prepared.");

  const range = window === "early" ? [12, 16] : [16, 20];
  const revealGames = (games ?? []).filter((game) => {
    const kickoff = new Date(game.kickoff_at);
    const hour = easternHour(game.kickoff_at);
    return easternWeekday(game.kickoff_at) === "Sunday" && hour >= range[0] && hour < range[1] && kickoff <= now && !["postponed", "cancelled", "no_contest"].includes(game.status);
  });
  if (!revealGames.length) throw new Error("The selected Sunday kickoff window is not public yet.");

  const seasonPeriodIds = (seasonPeriods ?? []).map((item) => item.id);
  const [picksResult, teamsResult, linesResult] = await Promise.all([
    seasonPeriodIds.length ? readAllPages((from, to) => supabaseAdmin.from("picks").select("player_id, game_id, selected_team_id, result, scoring_period_id").in("scoring_period_id", seasonPeriodIds).neq("result", "void").order("id").range(from, to)) : Promise.resolve({ data: [], error: null }),
    supabaseAdmin.from("teams").select("id, abbreviation").in("id", [...new Set(revealGames.flatMap((game) => [game.away_team_id, game.home_team_id]))]),
    supabaseAdmin.from("game_lines").select("game_id, favorite_team_id, locked_spread").in("game_id", revealGames.map((game) => game.id)),
  ]);
  const { data: picks, error: picksError } = picksResult;
  const { data: teams, error: teamsError } = teamsResult;
  const { data: lines, error: linesError } = linesResult;
  if (picksError || teamsError || linesError) throw new Error("Public Sunday selections could not be prepared.");

  const playerWins = new Map<string, number>();
  for (const pick of picks ?? []) if (pick.result === "win") playerWins.set(pick.player_id, (playerWins.get(pick.player_id) ?? 0) + 1);
  const leaderWins = Math.max(0, ...(players ?? []).map((player) => playerWins.get(player.id) ?? 0));
  // This intentionally overestimates each player's remaining opportunity. A
  // player is omitted only when they cannot even tie the leader, never sooner.
  const remainingSlots = (seasonPeriods ?? []).filter((item) => item.status !== "complete").reduce((total, item) => total + item.max_picks, 0);
  const contenderIds = new Set((players ?? []).filter((player) => (playerWins.get(player.id) ?? 0) + remainingSlots >= leaderWins).map((player) => player.id));
  const rankByPlayer = padRankLabels((players ?? []).map((player) => ({ id: player.id, wins: playerWins.get(player.id) ?? 0 })));
  const pickedRevealGameIds = new Set((picks ?? []).filter((pick) => pick.scoring_period_id === period.id).map((pick) => pick.game_id));
  const revealGameIds = new Set(revealGames.filter((game) => shouldShowPoolActionMatchup({ kickoffAt: game.kickoff_at, now, hasSelections: pickedRevealGameIds.has(game.id) })).map((game) => game.id));
  if (!revealGameIds.size) throw new Error("No selected Sunday matchup is ready for a public receipt.");
  const abbreviationById = new Map((teams ?? []).map((team) => [team.id, team.abbreviation]));
  const lineByGame = new Map((lines ?? []).map((line) => [line.game_id, line as LockedGameLine]));
  const picksByPlayer = revealPickLabels({ picks: picks ?? [], periodId: period.id, revealedGameIds: revealGameIds, allowedPlayerIds: contenderIds, abbreviationById, lineByGame });
  const survivor = await revealSurvivorPicks(period.id, revealGames.map((game) => game.id), players ?? []);
  const snapshot: SundayRevealSnapshot = {
    kind: "sunday_reveal",
    window,
    week: period.display_name,
    generatedAt: now.toISOString(),
    rows: onlyRowsWithPublicPicks((players ?? []).filter((player) => contenderIds.has(player.id)).map((player) => ({ playerId: player.id, name: player.first_name, wins: playerWins.get(player.id) ?? 0, rank: rankByPlayer.get(player.id), picks: picksByPlayer.get(player.id) ?? [] }))).sort((first, second) => second.wins - first.wins || first.name.localeCompare(second.name)),
    ...(survivor.length ? { survivor } : {}),
  };
  if (!persist) return snapshot;
  const { error } = await supabaseAdmin.from("push_reminders").update({ recap_snapshot: snapshot, recap_snapshot_at: now.toISOString() }).eq("id", reminderId);
  if (error) throw new Error("The Sunday reveal receipt could not be saved.");
  return snapshot;
}

/**
 * Survivor picks on games that have already kicked off in this reveal window.
 * Only the games passed in are read, so a pick on a later game stays private.
 * One small read for the week's picks on those games, then names and teams.
 */
async function revealSurvivorPicks(periodId: string, startedGameIds: string[], players: Array<{ id: string; first_name: string }>): Promise<RevealSurvivorPick[]> {
  if (!startedGameIds.length) return [];
  const { data: survivorPicks, error } = await supabaseAdmin.from("survivor_picks").select("survivor_entry_id, selected_team_id, result").eq("scoring_period_id", periodId).in("game_id", startedGameIds).neq("result", "void");
  if (error) throw new Error("Public Survivor selections could not be prepared.");
  if (!survivorPicks?.length) return [];
  const [{ data: entries, error: entriesError }, { data: teams, error: teamsError }] = await Promise.all([
    supabaseAdmin.from("survivor_entries").select("id, player_id").in("id", [...new Set(survivorPicks.map((pick) => pick.survivor_entry_id))]),
    supabaseAdmin.from("teams").select("id, abbreviation").in("id", [...new Set(survivorPicks.map((pick) => pick.selected_team_id))]),
  ]);
  if (entriesError || teamsError) throw new Error("Public Survivor selections could not be prepared.");
  const playerByEntry = new Map((entries ?? []).map((entry) => [entry.id, entry.player_id]));
  const nameByPlayer = new Map(players.map((player) => [player.id, player.first_name]));
  const abbreviationById = new Map((teams ?? []).map((team) => [team.id, team.abbreviation]));
  return survivorPicks.flatMap((pick) => {
    const name = nameByPlayer.get(playerByEntry.get(pick.survivor_entry_id) ?? "");
    const team = abbreviationById.get(pick.selected_team_id);
    if (!name || !team) return [];
    return [{ name, pick: `${team}${pick.result === "win" ? " W" : pick.result === "loss" ? " L" : ""}` }];
  }).sort((first, second) => first.name.localeCompare(second.name));
}

export async function ensureFeaturedWindowRevealSnapshot(reminderId: string, existing: unknown, { persist = true } = {}) {
  if (existing && typeof existing === "object" && "kind" in existing && existing.kind === "featured_window_reveal") return existing as FeaturedWindowRevealSnapshot;

  const now = new Date();
  const { data: period, error: periodError } = await supabaseAdmin
    .from("scoring_periods")
    .select("id, season_id, display_name")
    .eq("status", "active")
    .order("display_order")
    .limit(1)
    .maybeSingle();
  if (periodError || !period) throw new Error("An active week is not available for the featured-game reveal.");

  const [{ data: games, error: gamesError }, { data: periods, error: periodsError }, { data: players, error: playersError }, { data: reminder, error: reminderError }] = await Promise.all([
    supabaseAdmin.from("games").select("id, away_team_id, home_team_id, kickoff_at, is_international, status").eq("scoring_period_id", period.id).order("kickoff_at"),
    supabaseAdmin.from("scoring_periods").select("id").eq("season_id", period.season_id),
    supabaseAdmin.from("players").select("id, first_name").eq("active", true),
    supabaseAdmin.from("push_reminders").select("source_game_ids").eq("id", reminderId).maybeSingle(),
  ]);
  if (gamesError || periodsError || playersError || reminderError) throw new Error("The featured-game reveal could not be prepared.");

  const sourceIds = new Set(reminder?.source_game_ids ?? []);
  const featuredGames = (games ?? []).filter((game) => isFeaturedGame(game) && new Date(game.kickoff_at) <= now && !["postponed", "cancelled", "no_contest"].includes(game.status) && (!sourceIds.size || sourceIds.has(game.id)));
  if (!featuredGames.length) throw new Error("No featured game has reached kickoff yet.");
  const publicGameIds = new Set(featuredGames.map((game) => game.id));
  const periodIds = (periods ?? []).map((item) => item.id);
  const { data: picks, error: picksError } = periodIds.length
    ? await readAllPages((from, to) => supabaseAdmin.from("picks").select("player_id, game_id, selected_team_id, result, scoring_period_id").in("scoring_period_id", periodIds).neq("result", "void").order("id").range(from, to))
    : { data: [], error: null };
  if (picksError) throw new Error("Public featured-game selections could not be prepared.");

  const pickedPublicGameIds = new Set((picks ?? []).filter((pick) => pick.scoring_period_id === period.id).map((pick) => pick.game_id));
  const selectedPublicGameIds = new Set((games ?? []).filter((game) => publicGameIds.has(game.id) && shouldShowPoolActionMatchup({ kickoffAt: game.kickoff_at, now, hasSelections: pickedPublicGameIds.has(game.id) })).map((game) => game.id));
  const selectedFeaturedGames = featuredGames.filter((game) => selectedPublicGameIds.has(game.id));
  if (!selectedFeaturedGames.length) throw new Error("No selected featured matchup is ready for a public receipt.");
  const selectedFeaturedGameIds = new Set(selectedFeaturedGames.map((game) => game.id));
  const selectedTeamIds = [...new Set((picks ?? []).filter((pick) => pick.scoring_period_id === period.id && selectedFeaturedGameIds.has(pick.game_id)).map((pick) => pick.selected_team_id))];
  const [{ data: teams, error: teamsError }, { data: lines, error: linesError }] = await Promise.all([
    selectedTeamIds.length
      ? supabaseAdmin.from("teams").select("id, abbreviation").in("id", selectedTeamIds)
      : Promise.resolve({ data: [], error: null }),
    selectedFeaturedGameIds.size
      ? supabaseAdmin.from("game_lines").select("game_id, favorite_team_id, locked_spread").in("game_id", [...selectedFeaturedGameIds])
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (teamsError || linesError) throw new Error("Featured-game team labels could not be prepared.");

  const abbreviationById = new Map((teams ?? []).map((team) => [team.id, team.abbreviation]));
  const lineByGame = new Map((lines ?? []).map((line) => [line.game_id, line as LockedGameLine]));
  const wins = new Map<string, number>();
  for (const pick of picks ?? []) if (pick.result === "win") wins.set(pick.player_id, (wins.get(pick.player_id) ?? 0) + 1);
  const picksByPlayer = revealPickLabels({ picks: picks ?? [], periodId: period.id, revealedGameIds: selectedFeaturedGameIds, abbreviationById, lineByGame });
  const rankByPlayer = padRankLabels((players ?? []).map((player) => ({ id: player.id, wins: wins.get(player.id) ?? 0 })));

  const latestFeatured = selectedFeaturedGames[selectedFeaturedGames.length - 1];
  const survivor = await revealSurvivorPicks(period.id, featuredGames.map((game) => game.id), players ?? []);
  const snapshot: FeaturedWindowRevealSnapshot = {
    kind: "featured_window_reveal",
    week: period.display_name,
    window: `${easternDayLabel(new Date(latestFeatured.kickoff_at))} featured window`,
    generatedAt: now.toISOString(),
    rows: onlyRowsWithPublicPicks((players ?? []).map((player) => ({ playerId: player.id, name: player.first_name, wins: wins.get(player.id) ?? 0, rank: rankByPlayer.get(player.id), picks: picksByPlayer.get(player.id) ?? [] }))).sort((first, second) => second.wins - first.wins || first.name.localeCompare(second.name)),
    ...(survivor.length ? { survivor } : {}),
  };
  if (!persist) return snapshot;
  const { error } = await supabaseAdmin.from("push_reminders").update({ recap_snapshot: snapshot, recap_snapshot_at: now.toISOString() }).eq("id", reminderId);
  if (error) throw new Error("The featured-game public receipt could not be saved.");
  return snapshot;
}

export async function ensurePlayoffPublicRevealSnapshot(reminderId: string, existing: unknown, { persist = true } = {}) {
  if (existing && typeof existing === "object" && "kind" in existing && existing.kind === "playoff_public_reveal") return existing as PlayoffPublicRevealSnapshot;

  const now = new Date();
  const { data: period, error: periodError } = await supabaseAdmin
    .from("scoring_periods")
    .select("id, season_id, display_name, display_order, period_type, status, max_picks")
    .eq("period_type", "playoff")
    .eq("status", "active")
    .order("display_order")
    .limit(1)
    .maybeSingle();
  if (periodError || !period) throw new Error("An active playoff round is not available for this public-pick update.");

  const [{ data: seasonPeriods, error: periodsError }, { data: players, error: playersError }, { data: reminder, error: reminderError }] = await Promise.all([
    supabaseAdmin.from("scoring_periods").select("id, display_order, period_type, status, max_picks").eq("season_id", period.season_id).order("display_order"),
    supabaseAdmin.from("players").select("id, first_name").eq("active", true),
    supabaseAdmin.from("push_reminders").select("source_game_ids").eq("id", reminderId).maybeSingle(),
  ]);
  if (periodsError || playersError || reminderError || !seasonPeriods) throw new Error("The playoff public-pick update could not be prepared.");

  const periodIds = seasonPeriods.map((item) => item.id);
  const [gamesResult, picksResult] = await Promise.all([
    supabaseAdmin.from("games").select("id, scoring_period_id, away_team_id, home_team_id, kickoff_at, status").in("scoring_period_id", periodIds).order("kickoff_at"),
    readAllPages((from, to) => supabaseAdmin.from("picks").select("player_id, game_id, selected_team_id, result, scoring_period_id").in("scoring_period_id", periodIds).neq("result", "void").order("id").range(from, to)),
  ]);
  const { data: games, error: gamesError } = gamesResult;
  const { data: picks, error: picksError } = picksResult;
  if (gamesError || picksError) throw new Error("Public playoff selections could not be prepared.");

  const roundGames = (games ?? []).filter((game) => game.scoring_period_id === period.id && new Date(game.kickoff_at) <= now && !["postponed", "cancelled", "no_contest"].includes(game.status));
  if (!roundGames.length) throw new Error("No playoff games have reached kickoff yet.");
  const sourceIds = new Set(reminder?.source_game_ids ?? []);
  const latestKickoff = roundGames.map((game) => game.kickoff_at).sort().at(-1);
  const selectedPublicGames = sourceIds.size
    ? roundGames.filter((game) => sourceIds.has(game.id))
    : roundGames.filter((game) => game.kickoff_at === latestKickoff);
  if (!selectedPublicGames.length) throw new Error("This playoff kickoff does not have a public matchup ready.");

  const selectedPublicGameIds = new Set(selectedPublicGames.map((game) => game.id));
  const selectedPicks = (picks ?? []).filter((pick) => pick.scoring_period_id === period.id && selectedPublicGameIds.has(pick.game_id));
  if (!selectedPicks.length) throw new Error("No selected playoff matchup is ready for a public receipt.");
  const selectedTeamIds = [...new Set([
    ...selectedPicks.map((pick) => pick.selected_team_id),
    ...selectedPublicGames.flatMap((game) => [game.away_team_id, game.home_team_id]),
  ])];
  const [{ data: teams, error: teamsError }, { data: lines, error: linesError }] = await Promise.all([
    selectedTeamIds.length
      ? supabaseAdmin.from("teams").select("id, abbreviation, mascot").in("id", selectedTeamIds)
      : Promise.resolve({ data: [], error: null }),
    selectedPublicGameIds.size
      ? supabaseAdmin.from("game_lines").select("game_id, favorite_team_id, locked_spread").in("game_id", [...selectedPublicGameIds])
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (teamsError || linesError) throw new Error("Public playoff team labels could not be prepared.");

  const abbreviationById = new Map((teams ?? []).map((team) => [team.id, team.abbreviation]));
  const mascotById = new Map((teams ?? []).map((team) => [team.id, team.mascot]));
  const lineByGame = new Map((lines ?? []).map((line) => [line.game_id, line as LockedGameLine]));
  const eligibility = calculatePlayoffEligibility({
    players: players ?? [],
    periods: seasonPeriods,
    games: games ?? [],
    picks: picks ?? [],
    targetPeriodId: period.id,
    now: new Date(selectedPublicGames[0].kickoff_at),
  });
  const eligiblePlayers = (players ?? []).filter((player) => !eligibility.eliminatedPlayerIds.has(player.id));
  const wins = new Map<string, number>();
  const pickByPlayerAndGame = new Map<string, string>();
  for (const pick of picks ?? []) {
    if (pick.result === "win") wins.set(pick.player_id, (wins.get(pick.player_id) ?? 0) + 1);
    if (pick.scoring_period_id === period.id && selectedPublicGameIds.has(pick.game_id)) {
      pickByPlayerAndGame.set(`${pick.player_id}:${pick.game_id}`, publicPickLabel({ gameId: pick.game_id, selectedTeamId: pick.selected_team_id, abbreviationById, lineByGame }));
    }
  }

  const rankByPlayer = padRankLabels(eligiblePlayers.map((player) => ({ id: player.id, wins: wins.get(player.id) ?? 0 })));
  const snapshot: PlayoffPublicRevealSnapshot = {
    kind: "playoff_public_reveal",
    round: period.display_name,
    window: easternDayLabel(new Date(selectedPublicGames[selectedPublicGames.length - 1].kickoff_at)),
    matchup: selectedPublicGames.map((game) => `${mascotById.get(game.away_team_id) ?? "Away"} vs. ${mascotById.get(game.home_team_id) ?? "Home"}`).join(" + "),
    generatedAt: now.toISOString(),
    rows: eligiblePlayers.map((player) => ({
      name: player.first_name,
      wins: wins.get(player.id) ?? 0,
      rank: rankByPlayer.get(player.id),
      picks: selectedPublicGames.map((game) => pickByPlayerAndGame.get(`${player.id}:${game.id}`) ?? "NO PICK — LOSS"),
    })).sort((first, second) => second.wins - first.wins || first.name.localeCompare(second.name)),
  };
  if (!persist) return snapshot;
  const { error } = await supabaseAdmin.from("push_reminders").update({ recap_snapshot: snapshot, recap_snapshot_at: now.toISOString() }).eq("id", reminderId);
  if (error) throw new Error("The playoff public-pick receipt could not be saved.");
  return snapshot;
}
