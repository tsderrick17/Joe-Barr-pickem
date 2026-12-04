import { supabaseAdmin } from "@/lib/supabase-admin";
import { calculatePlayoffEligibility } from "@/lib/playoff-math.js";
import { findLatestSettledWeeklyRecapPeriod } from "@/lib/weekly-recap-period";
import { championNames } from "@/lib/champion-names.js";
import { crownedInRecapWeek, recapSurvivorStatus } from "@/lib/survivor-recap-status.js";
import { easternDateKey as easternDate } from "@/lib/eastern-time.js";
import { readAllPages } from "@/lib/read-all-pages";
import { easternDayLabel } from "@/lib/email-time-labels";

// The weekly and playoff-day recaps. The Slate emails' snapshots are in slate-snapshots.ts and the reveals' in reveal-snapshots.ts.
export type WeeklyRecapSnapshot = {
  kind: "weekly_recap";
  week: string;
  weekNumber: number;
  generatedAt: string;
  games: Array<{ away: string; home: string; awayScore: number; homeScore: number; favorite: "away" | "home"; spread: number }>;
  standings: Array<{ playerId?: string; name: string; wins: number }>;
  weeklySummary: Array<{ playerId?: string; name: string; wins: number; picks: string[] }>;
  survivor: { in: number; out: number; latest: string | null; championName: string | null; championCrownedInRecapWeek: boolean; visibleWeeks: number; rows: Array<{ name: string; status: "IN" | "OUT"; eliminatedAt: string | null; eliminatedInRecapWeek: boolean; picks: Array<string | null> }> };
};

export type PlayoffDayRecapSnapshot = {
  kind: "playoff_day_recap";
  week: string;
  day: string;
  generatedAt: string;
  standings: Array<{ playerId?: string; name: string; wins: number }>;
  weeklySummary: Array<{ playerId?: string; name: string; wins: number; picks: string[] }>;
  eliminatedToday: string[];
  championsCrowned: string[];
  // Kept empty: it makes recap-image's shared summary shape safe while
  // playoff-day recaps intentionally contain Pick'em only.
  survivor: WeeklyRecapSnapshot["survivor"];
};


export async function buildPlayoffDayRecapSnapshot({ sourcePeriodId = null, sourceGameIds = [] }: { sourcePeriodId?: string | null; sourceGameIds?: string[] } = {}): Promise<PlayoffDayRecapSnapshot> {
  let periodQuery = supabaseAdmin
    .from("scoring_periods")
    .select("id, season_id, display_name, display_order, period_type, status, max_picks")
    .eq("period_type", "playoff")
    .in("status", ["active", "complete"]);
  if (sourcePeriodId) periodQuery = periodQuery.eq("id", sourcePeriodId);
  else periodQuery = periodQuery.order("display_order", { ascending: false }).limit(1);
  const { data: period, error: periodError } = await periodQuery.maybeSingle();
  if (periodError || !period) throw new Error("A playoff round is not available for this recap.");

  const { data: periods, error: periodsError } = await supabaseAdmin
    .from("scoring_periods")
    .select("id, display_order, period_type, status, max_picks")
    .eq("season_id", period.season_id)
    .order("display_order");
  if (periodsError || !periods) throw new Error("Playoff records could not be prepared for this recap.");
  const periodIds = periods.map((item) => item.id);
  const [gamesResult, picksResult, playersResult, championshipsResult] = await Promise.all([
    supabaseAdmin.from("games").select("id, scoring_period_id, kickoff_at, status").in("scoring_period_id", periodIds).order("kickoff_at"),
    readAllPages((from, to) => supabaseAdmin.from("picks").select("player_id, game_id, selected_team_id, result").in("scoring_period_id", periodIds).neq("result", "void").order("id").range(from, to)),
    supabaseAdmin.from("players").select("id, first_name").eq("active", true),
    supabaseAdmin.from("pool_championships").select("player_id").eq("season_id", period.season_id).eq("pool", "pickem"),
  ]);
  const { data: games, error: gamesError } = gamesResult;
  const { data: picks, error: picksError } = picksResult;
  const { data: players, error: playersError } = playersResult;
  const { data: championships, error: championshipsError } = championshipsResult;
  if (gamesError || picksError || playersError || championshipsError) throw new Error("The playoff recap could not be prepared.");

  const now = new Date();
  const sourceIds = new Set(sourceGameIds);
  const playedGames = (games ?? []).filter((game) => game.scoring_period_id === period.id && new Date(game.kickoff_at) <= now);
  if (!playedGames.length) throw new Error("A completed playoff day is not available for this recap.");
  const latestDay = playedGames.reduce((latest, game) => easternDate(new Date(game.kickoff_at)) > latest ? easternDate(new Date(game.kickoff_at)) : latest, easternDate(new Date(playedGames[0].kickoff_at)));
  const dayGames = sourceIds.size
    ? (games ?? []).filter((game) => sourceIds.has(game.id) && game.scoring_period_id === period.id)
    : playedGames.filter((game) => easternDate(new Date(game.kickoff_at)) === latestDay);
  if (!dayGames.length) throw new Error("This playoff recap does not have a scheduled game day.");
  if (dayGames.some((game) => game.status !== "final")) throw new Error("This playoff day is still being finalized.");

  // A day may be fully graded just before the round status flips to complete.
  // Evaluate it as the day began, while its remaining games were still live.
  const dayStartPeriods = periods.map((item) => item.id === period.id ? { ...item, status: "active" } : item);
  const eligibilityAtDayStart = calculatePlayoffEligibility({
    players: players ?? [],
    periods: dayStartPeriods,
    games: games ?? [],
    picks: picks ?? [],
    targetPeriodId: period.id,
    now: new Date(dayGames[0].kickoff_at),
  });
  // Check the next Eastern day after every result from this scheduled card is
  // final. That turns the day-end email into a durable record of who was
  // newly eliminated by those results, while the pre-day snapshot remains the
  // rule that governed which players could make selections that day.
  const latestKickoff = Math.max(...dayGames.map((game) => new Date(game.kickoff_at).getTime()));
  const eligibilityAfterDay = calculatePlayoffEligibility({
    players: players ?? [],
    periods: dayStartPeriods,
    games: games ?? [],
    picks: picks ?? [],
    targetPeriodId: period.id,
    now: new Date(latestKickoff + 18 * 60 * 60_000),
  });
  const eliminatedToday = (players ?? [])
    .filter((player) => eligibilityAfterDay.eliminatedPlayerIds.has(player.id) && !eligibilityAtDayStart.eliminatedPlayerIds.has(player.id))
    .map((player) => player.first_name)
    .sort((left, right) => left.localeCompare(right));
  const includedPlayers = (players ?? []).filter((player) => !eligibilityAfterDay.eliminatedPlayerIds.has(player.id));
  const includedIds = new Set(includedPlayers.map((player) => player.id));
  const dayGameIds = new Set(dayGames.map((game) => game.id));
  const playoffGames = (games ?? []).filter((game) => periods.find((item) => item.id === game.scoring_period_id)?.period_type === "playoff");
  const finalPlayoffKickoff = playoffGames.map((game) => new Date(game.kickoff_at).getTime()).sort((left, right) => right - left)[0] ?? 0;
  const finalDay = dayGames.some((game) => new Date(game.kickoff_at).getTime() === finalPlayoffKickoff);
  const nameByPlayerId = new Map((players ?? []).map((player) => [player.id, player.first_name]));
  const championsCrowned = finalDay
    ? (championships ?? []).map((item) => nameByPlayerId.get(item.player_id)).filter((name): name is string => Boolean(name)).sort((left, right) => left.localeCompare(right))
    : [];
  const teamIds = [...new Set((picks ?? []).filter((pick) => dayGameIds.has(pick.game_id)).map((pick) => pick.selected_team_id))];
  const { data: teams, error: teamsError } = teamIds.length
    ? await supabaseAdmin.from("teams").select("id, abbreviation").in("id", teamIds)
    : { data: [], error: null };
  if (teamsError) throw new Error("Playoff pick labels could not be prepared.");
  const abbreviations = new Map((teams ?? []).map((team) => [team.id, team.abbreviation]));
  const seasonWins = new Map<string, number>();
  for (const pick of picks ?? []) if (pick.result === "win") seasonWins.set(pick.player_id, (seasonWins.get(pick.player_id) ?? 0) + 1);
  const dayPicks = new Map<string, Array<{ selected_team_id: string; result: string }>>();
  for (const pick of picks ?? []) {
    if (dayGameIds.has(pick.game_id) && includedIds.has(pick.player_id)) dayPicks.set(pick.player_id, [...(dayPicks.get(pick.player_id) ?? []), pick]);
  }

  return {
    kind: "playoff_day_recap",
    week: period.display_name,
    day: easternDayLabel(new Date(dayGames[0].kickoff_at)),
    generatedAt: now.toISOString(),
    standings: includedPlayers.map((player) => ({ playerId: player.id, name: player.first_name, wins: seasonWins.get(player.id) ?? 0 })).sort((a, b) => b.wins - a.wins || a.name.localeCompare(b.name)),
    weeklySummary: includedPlayers.map((player) => ({ playerId: player.id, name: player.first_name, wins: (dayPicks.get(player.id) ?? []).filter((pick) => pick.result === "win").length, picks: (dayPicks.get(player.id) ?? []).map((pick) => `${abbreviations.get(pick.selected_team_id) ?? "NFL"} ${pick.result === "win" ? "W" : "L"}`) })),
    eliminatedToday,
    championsCrowned,
    survivor: { in: 0, out: 0, latest: null, championName: null, championCrownedInRecapWeek: false, visibleWeeks: 10, rows: [] },
  };
}

export async function buildWeeklyRecapSnapshot(targetPeriodId?: string | null): Promise<WeeklyRecapSnapshot> {
  let period;
  if (targetPeriodId) {
    const { data, error } = await supabaseAdmin
      .from("scoring_periods")
      .select("id, season_id, display_name, display_order")
      .eq("id", targetPeriodId)
      .maybeSingle();
    if (error) throw new Error("The weekly recap source week could not be loaded.");
    period = data;
  } else {
    period = await findLatestSettledWeeklyRecapPeriod();
  }
  if (!period) throw new Error("A settled week is not available for the recap.");

  const { data: seasonPeriods, error: seasonPeriodsError } = await supabaseAdmin.from("scoring_periods").select("id, display_order").eq("season_id", period.season_id);
  if (seasonPeriodsError) throw new Error("Season records could not be prepared for the recap.");
  const seasonPeriodIds = (seasonPeriods ?? []).map((item) => item.id);
  const [gamesResult, linesResult, playersResult, picksResult, entriesResult, survivorPicksResult, seasonResult] = await Promise.all([
    supabaseAdmin.from("games").select("id, away_team_id, home_team_id, away_score, home_score, kickoff_at").eq("scoring_period_id", period.id).eq("status", "final").order("kickoff_at"),
    supabaseAdmin.from("game_lines").select("game_id, favorite_team_id, locked_spread"),
    supabaseAdmin.from("players").select("id, first_name").eq("active", true),
    seasonPeriodIds.length ? readAllPages((from, to) => supabaseAdmin.from("picks").select("player_id, selected_team_id, result, scoring_period_id, submitted_at").in("scoring_period_id", seasonPeriodIds).neq("result", "void").order("submitted_at").order("id").range(from, to)) : Promise.resolve({ data: [], error: null }),
    supabaseAdmin.from("survivor_entries").select("id, player_id, status, eliminated_at, eliminated_scoring_period_id").eq("season_id", period.season_id),
    seasonPeriodIds.length ? readAllPages((from, to) => supabaseAdmin.from("survivor_picks").select("survivor_entry_id, scoring_period_id, selected_team_id, result").in("scoring_period_id", seasonPeriodIds).neq("result", "void").order("id").range(from, to)) : Promise.resolve({ data: [], error: null }),
    supabaseAdmin.from("seasons").select("survivor_champion_player_id, survivor_champion_crowned_at").eq("id", period.season_id).maybeSingle(),
  ]);
  const { data: games, error: gamesError } = gamesResult;
  const { data: lines, error: linesError } = linesResult;
  const { data: players, error: playersError } = playersResult;
  const { data: picks, error: picksError } = picksResult;
  const { data: entries, error: entriesError } = entriesResult;
  const { data: survivorPicks, error: survivorPicksError } = survivorPicksResult;
  const { data: season, error: seasonError } = seasonResult;
  if (gamesError || linesError || playersError || picksError || entriesError || survivorPicksError || seasonError) throw new Error("The completed-week recap could not be prepared.");
  // Co-champions (a same-week finish or several survivors) are all named.
  const { data: survivorChampions } = season?.survivor_champion_player_id
    ? await supabaseAdmin.from("pool_championships").select("player_id").eq("season_id", period.season_id).eq("pool", "survivor")
    : { data: [] as Array<{ player_id: string }> };

  const teamIds = [...new Set([...(games ?? []).flatMap((game) => [game.away_team_id, game.home_team_id]), ...(picks ?? []).map((pick) => pick.selected_team_id), ...(survivorPicks ?? []).map((pick) => pick.selected_team_id)])];
  const { data: teams, error: teamsError } = teamIds.length ? await supabaseAdmin.from("teams").select("id, full_name, abbreviation").in("id", teamIds) : { data: [], error: null };
  if (teamsError) throw new Error("The recap team names could not be prepared.");
  const names = new Map((teams ?? []).map((team) => [team.id, team.full_name]));
  const abbreviations = new Map((teams ?? []).map((team) => [team.id, team.abbreviation]));
  const lineByGame = new Map((lines ?? []).map((line) => [line.game_id, line]));

  const wins = new Map<string, number>();
  for (const pick of picks ?? []) if (pick.result === "win") wins.set(pick.player_id, (wins.get(pick.player_id) ?? 0) + 1);
  const latest = (survivorPicks ?? []).filter(
    (pick) => pick.scoring_period_id === period.id && pick.result === "win",
  ).length;
  const weeklyPicksByPlayer = new Map<string, Array<{ selected_team_id: string; result: string }>>();
  for (const pick of picks ?? []) if (pick.scoring_period_id === period.id) weeklyPicksByPlayer.set(pick.player_id, [...(weeklyPicksByPlayer.get(pick.player_id) ?? []), pick]);
  const orderByPeriod = new Map((seasonPeriods ?? []).map((item) => [item.id, item.display_order]));
  const visibleWeeks = Math.max(10, period.display_order);
  const entryById = new Map((entries ?? []).map((entry) => [entry.id, entry]));
  const championIds = (survivorChampions ?? []).map((row) => row.player_id);
  const championName = season?.survivor_champion_player_id
    ? championNames((championIds.length ? championIds : [season.survivor_champion_player_id]).map((id) => (players ?? []).find((player) => player.id === id)?.first_name)) ?? "Survivor champion"
    : null;
  const championIdSet = new Set(season?.survivor_champion_player_id ? (championIds.length ? championIds : [season.survivor_champion_player_id]) : []);
  const weekKickoffs = (games ?? []).map((game) => game.kickoff_at).filter((value): value is string => Boolean(value)).sort();
  const championCrownedInRecapWeek = Boolean(championName) && crownedInRecapWeek({ crownedAt: season?.survivor_champion_crowned_at, firstKickoffAt: weekKickoffs[0], lastKickoffAt: weekKickoffs.at(-1) });
  const survivorPicksByEntry = new Map<string, Array<{ scoring_period_id: string; selected_team_id: string; result: string }>>();
  for (const pick of survivorPicks ?? []) survivorPicksByEntry.set(pick.survivor_entry_id, [...(survivorPicksByEntry.get(pick.survivor_entry_id) ?? []), pick]);

  return {
    kind: "weekly_recap",
    week: period.display_name,
    weekNumber: period.display_order,
    generatedAt: new Date().toISOString(),
    games: (games ?? []).filter((game) => Number.isInteger(game.away_score) && Number.isInteger(game.home_score)).map((game) => {
      const line = lineByGame.get(game.id);
      return { away: names.get(game.away_team_id) ?? "Away", home: names.get(game.home_team_id) ?? "Home", awayScore: game.away_score!, homeScore: game.home_score!, favorite: line?.favorite_team_id === game.home_team_id ? "home" : "away", spread: Number(line?.locked_spread ?? 0) };
    }),
    standings: (players ?? []).map((player) => ({ playerId: player.id, name: player.first_name, wins: wins.get(player.id) ?? 0 })).sort((a, b) => b.wins - a.wins || a.name.localeCompare(b.name)),
    weeklySummary: (players ?? []).map((player) => ({ playerId: player.id, name: player.first_name, wins: (weeklyPicksByPlayer.get(player.id) ?? []).filter((pick) => pick.result === "win").length, picks: (weeklyPicksByPlayer.get(player.id) ?? []).map((pick) => `${abbreviations.get(pick.selected_team_id) ?? "NFL"} ${pick.result === "win" ? "W" : "L"}`) })).filter((row) => row.picks.length > 0),
    survivor: { in: championIdSet.size ? championIdSet.size : (entries ?? []).filter((entry) => entry.status === "active").length, out: (entries ?? []).filter((entry) => entry.status === "eliminated" && !championIdSet.has(entry.player_id)).length, latest: latest ? `${latest} Survivor pick${latest === 1 ? "" : "s"} advanced` : null, championName, championCrownedInRecapWeek, visibleWeeks, rows: (players ?? []).map((player) => {
      const entry = [...entryById.values()].find((item) => item.player_id === player.id);
      const entryPicks = entry ? survivorPicksByEntry.get(entry.id) ?? [] : [];
      const byWeek = new Map(entryPicks.map((pick) => [orderByPeriod.get(pick.scoring_period_id), `${abbreviations.get(pick.selected_team_id) ?? "NFL"} ${pick.result === "win" ? "W" : "L"}`]));
      const status = recapSurvivorStatus({ entryStatus: entry?.status, isChampion: championIdSet.has(player.id) });
      return { name: player.first_name, status, eliminatedAt: entry?.eliminated_at ?? null, eliminatedInRecapWeek: entry?.eliminated_scoring_period_id === period.id, picks: Array.from({ length: visibleWeeks }, (_, index) => byWeek.get(index + 1) ?? null) };
    }).filter((row) => row.status === "IN" || row.eliminatedInRecapWeek).sort((first, second) => {
      if (first.status !== second.status) return first.status === "IN" ? -1 : 1;
      if (first.status === "IN") return first.name.localeCompare(second.name);
      return new Date(second.eliminatedAt ?? 0).getTime() - new Date(first.eliminatedAt ?? 0).getTime() || first.name.localeCompare(second.name);
    }) },
  };
}

export async function ensureWeeklyRecapSnapshot(reminderId: string, existing: unknown, { persist = true } = {}) {
  if (existing && typeof existing === "object") return existing as WeeklyRecapSnapshot;
  const { data: reminder, error: reminderError } = await supabaseAdmin
    .from("push_reminders")
    .select("source_scoring_period_id")
    .eq("id", reminderId)
    .maybeSingle();
  if (reminderError) throw new Error("The weekly recap source week could not be loaded.");
  const snapshot = await buildWeeklyRecapSnapshot(reminder?.source_scoring_period_id);
  if (!persist) return snapshot;
  const { error } = await supabaseAdmin.from("push_reminders").update({ recap_snapshot: snapshot, recap_snapshot_at: new Date().toISOString() }).eq("id", reminderId);
  if (error) throw new Error("The weekly recap receipt could not be saved.");
  return snapshot;
}

export async function ensurePlayoffDayRecapSnapshot(reminderId: string, existing: unknown, { persist = true } = {}) {
  if (existing && typeof existing === "object" && "kind" in existing && existing.kind === "playoff_day_recap") return existing as PlayoffDayRecapSnapshot;
  const { data: reminder, error: reminderError } = await supabaseAdmin
    .from("push_reminders")
    .select("source_scoring_period_id, source_game_ids")
    .eq("id", reminderId)
    .maybeSingle();
  if (reminderError) throw new Error("The playoff recap source games could not be loaded.");
  const snapshot = await buildPlayoffDayRecapSnapshot({
    sourcePeriodId: reminder?.source_scoring_period_id,
    sourceGameIds: reminder?.source_game_ids ?? [],
  });
  if (!persist) return snapshot;
  const { error } = await supabaseAdmin.from("push_reminders").update({ recap_snapshot: snapshot, recap_snapshot_at: new Date().toISOString() }).eq("id", reminderId);
  if (error) throw new Error("The playoff day recap receipt could not be saved.");
  return snapshot;
}
