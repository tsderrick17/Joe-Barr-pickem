import { seasonYearAt } from "@/lib/season";
import type { Database } from "@/lib/database.types";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { getLineLock } from "@/lib/schedule-time.js";
import { favoriteFromEspn, lockStampFor, poolSpreadFromEspn } from "@/lib/bowl-line-policy";
import { chronologicalOrder, espnHeadline, espnTeamIsTbd, espnTimeIsConfirmed, headlineIsCfp, headlineRound, headlineIsChampionship, newBowlName, noonEastern, orderIsChronological, planBowlSchedule } from "@/lib/bowl-pool-espn-schedule.js";
import { easternDateKey } from "@/lib/eastern-time.js";
import { cancelQueuedBowlReminders } from "@/lib/bowl-reminders";
import { easternDateTimeToUtc } from "@/lib/schedule-time.js";
import { bowlPoolLaunchAt } from "@/lib/bowl-pool.js";
import type { EspnEvent } from "@/lib/bowl-pool-espn-schedule.js";
import { noteOperationalWarning } from "@/lib/operational-warnings";
import { teamIdFor, espnPostseasonEvents } from "./bowl-sync-sources";
import { backupSpreadFor, lineBackupDue } from "@/lib/bowl-line-backup.js";
import { backupPostseasonLines } from "@/lib/bowl-score-backup";

// The annual Bowl schedule import: ESPN's postseason list into the pool's games, teams and first lines.

type OwnGameRow = { id: string; provider_game_id: string | null; bowl_name: string; kickoff_at: string; order_index: number; time_confirmed: boolean | null; line_lock_at: string | null; is_cfp: boolean | null; away_team_id: string | null; home_team_id: string | null; venue_name: string | null; venue_city: string | null; venue_state: string | null };
const sameTime = (a: unknown, b: unknown) => typeof a === "string" && typeof b === "string" && Date.parse(a) === Date.parse(b);

/**
 * Pulls ESPN's postseason schedule into the pool's rows. A bowl is recognised by its name (sponsors change every year), never
 * by kickoff time alone; FCS and Celebration Bowl games stay out; a time ESPN has not confirmed neither replaces ours nor
 * is trusted for a new row (it waits on its day, "Time TBD", until ESPN gives one); a team ESPN has not set stays empty,
 * never a "TBD" team that a player could pick. A bowl's curated name and display order are never changed, a commissioner-recorded
 * cancellation or postponement is never undone, and a run that finds nothing new writes nothing.
 */
export async function syncAnnualSchedule(now: Date) {
  const year = seasonYearAt(now);
  const { data: season, error: seasonError } = await supabaseAdmin.from("bowl_pool_seasons").upsert({ season_year: year, player_visible_at: bowlPoolLaunchAt(year) }, { onConflict: "season_year" }).select("id").single();
  if (seasonError || !season) return 0;
  const events = (await espnPostseasonEvents(year, "postseason schedule")).filter((event) => event.season?.type === 3 && event.competitions?.[0]?.competitors?.length === 2);
  const { data: existing, error: existingGamesError } = await supabaseAdmin.from("bowl_pool_games").select("id, provider_game_id, bowl_name, kickoff_at, order_index, time_confirmed, line_lock_at, is_cfp, away_team_id, home_team_id, venue_name, venue_city, venue_state").eq("season_id", season.id).order("order_index");
  if (existingGamesError) throw new Error("Bowl Pool games could not be loaded.");
  const games = (existing ?? []) as OwnGameRow[];
  const plan = planBowlSchedule(events, games);
  if (plan.unmatched.length) await noteOperationalWarning("bowl_scores", "Bowl Pool games ESPN no longer lists.", { games: plan.unmatched.map((game) => game.bowl_name) });

  const teamCache = new Map<string, string | null>();
  // Both teams, or neither: a game with one side still "TBD" has no teams yet.
  async function teamsOf(event: EspnEvent) {
    const competitors = event.competitions?.[0]?.competitors ?? [];
    const awayTeam = (competitors.find((team) => team.homeAway === "away") ?? competitors[0])?.team;
    const homeTeam = (competitors.find((team) => team.homeAway === "home") ?? competitors[1])?.team;
    if (!awayTeam || !homeTeam || espnTeamIsTbd(awayTeam) || espnTeamIsTbd(homeTeam)) return null;
    const ids = await Promise.all([awayTeam, homeTeam].map(async (team) => {
      const name = team.displayName ?? "";
      if (!teamCache.has(name)) teamCache.set(name, await teamIdFor(name, `espn:${team.id ?? name}`, team.abbreviation, { color: team.color, alternateColor: team.alternateColor, shortName: team.shortDisplayName ?? team.location }));
      return teamCache.get(name) ?? null;
    }));
    return ids[0] && ids[1] ? { away: ids[0], home: ids[1] } : null;
  }

  let imported = 0; let championshipGameId: string | null = null; let inserted = 0; let kickoffMoved = false;
  // The early-line backup (owner, 2026-12-07): read a few times a day, and only used for a game ESPN has no line for.
  let backupLines: Awaited<ReturnType<typeof backupPostseasonLines>> | undefined;
  let backupRead = false; const noBackupLine: string[] = [];
  const backupSpread = async (event: EspnEvent) => {
    if (backupLines === undefined) { backupRead = lineBackupDue(now); backupLines = backupRead ? await backupPostseasonLines(year) : null; }
    const found = Array.isArray(backupLines) ? backupSpreadFor(event, backupLines) : null;
    if (backupRead && Array.isArray(backupLines) && !found) noBackupLine.push(espnHeadline(event));
    return found;
  };
  const lineFor = async (gameId: string, event: EspnEvent, teams: { away: string; home: string } | null, lineLockAt: string | null) => {
    if (!teams || !lineLockAt) return;
    const espnSpread = event.competitions?.[0]?.odds?.find((odds) => Number.isFinite(odds.spread))?.spread;
    const fromEspn = typeof espnSpread === "number" && Number.isFinite(espnSpread);
    const backup = fromEspn ? null : await backupSpread(event);
    const spread = fromEspn ? espnSpread : backup?.spread;
    if (typeof spread !== "number") return;
    const favoriteId = favoriteFromEspn(spread, teams.away, teams.home);
    const poolSpread = poolSpreadFromEspn(spread);
    // A locked line is official and is never replaced. A new game gets its
    // first line; a still-preliminary line may be refreshed (ESPN's always; the backup's only over its own, never over ESPN's).
    const providerName = event.competitions?.[0]?.odds?.[0]?.provider?.name;
    const source = fromEspn ? `ESPN${providerName ? ` (${providerName})` : ""}` : `CollegeFootballData (${backup!.provider})`;
    const provisionalLine = { game_id: gameId, favorite_team_id: favoriteId, source_spread: Math.round(Math.abs(spread) * 10) / 10, locked_spread: poolSpread, source, source_captured_at: now.toISOString(),
      // The line is preliminary (locked_at empty) until the game-day morning lock, then fixed, like an NFL spread.
      locked_at: lockStampFor(lineLockAt, now) as string };
    const { error: newLineError } = await supabaseAdmin.from("bowl_pool_game_lines").upsert(provisionalLine, { onConflict: "game_id", ignoreDuplicates: true });
    if (newLineError) throw new Error("A Bowl Pool line could not be saved.");
    const refresh = supabaseAdmin.from("bowl_pool_game_lines").update(provisionalLine).eq("game_id", gameId).is("locked_at", null);
    const { error: refreshLineError } = await (fromEspn ? refresh : refresh.like("source", "CollegeFootballData%"));
    if (refreshLineError) throw new Error("A preliminary Bowl Pool line could not be refreshed.");
  };

  for (const { game, event } of plan.updates) {
    const competition = event.competitions?.[0];
    const headline = espnHeadline(event);
    const teams = await teamsOf(event);
    // The venue, the CFP flag and the link to ESPN always follow ESPN; a kickoff only once ESPN has confirmed it.
    const wanted: Database["public"]["Tables"]["bowl_pool_games"]["Update"] = { provider_game_id: `espn:${event.id}`, is_cfp: Boolean(game.is_cfp) || headlineIsCfp(headline) };
    if (competition?.venue?.fullName) wanted.venue_name = competition.venue.fullName;
    if (competition?.venue?.address?.city) wanted.venue_city = competition.venue.address.city;
    if (competition?.venue?.address?.state) wanted.venue_state = competition.venue.address.state;
    const confirmed = espnTimeIsConfirmed(event);
    const kickoff = new Date(event.date).toISOString();
    if (confirmed) Object.assign(wanted, { kickoff_at: kickoff, line_lock_at: new Date(getLineLock(new Date(kickoff)).lineLockAt).toISOString(), time_confirmed: true });
    if (teams) Object.assign(wanted, { away_team_id: teams.away, home_team_id: teams.home });
    // From the 2027 season the quarterfinal and semifinal hosts rotate: ESPN's round rides on the name ("Fiesta (QF)"), so the Bowl Card and the
    // ticket say it without a fixed list of bowls. Earlier seasons keep the names they were played under.
    const round = headlineRound(headline);
    if (round && !/\((QF|SF)\)$/.test(game.bowl_name) && Date.parse(event.date) >= Date.parse("2027-07-01T00:00:00Z")) wanted.bowl_name = `${game.bowl_name}${round}`;
    const row = game as unknown as Record<string, unknown>;
    const patch = Object.fromEntries(Object.entries(wanted).filter(([column, value]) => column === "kickoff_at" || column === "line_lock_at" ? !sameTime(row[column], value) : row[column] !== value)) as typeof wanted;
    if (Object.keys(patch).length) {
      // The kickoff moved: reminders queued for the old time are cancelled and queue again for the new one.
      if (patch.kickoff_at) await cancelQueuedBowlReminders(game.id);
      const { error } = await supabaseAdmin.from("bowl_pool_games").update(patch).eq("id", game.id);
      if (error) { await noteOperationalWarning("bowl_scores", "A Bowl Pool game could not be updated.", { gameId: game.id, code: error.code }); continue; }
      if (patch.kickoff_at) kickoffMoved = true;
    }
    imported += 1;
    if (headlineIsChampionship(headline)) championshipGameId = game.id;
    await lineFor(game.id, event, teams, wanted.line_lock_at ?? game.line_lock_at);
  }

  // What the backup read found, said where the Commissioner looks (Automation, and Sentry): a read that failed, or bowls it has no line for yet.
  const reportBackupRead = async () => {
    if (!backupRead) return;
    if (backupLines === "unavailable") await noteOperationalWarning("bowl_scores", "The early-line backup could not be read.", {});
    else if (noBackupLine.length) await noteOperationalWarning("bowl_scores", "Neither ESPN nor the early-line backup has a line yet for some bowls.", { bowls: noBackupLine.slice(0, 12), count: noBackupLine.length });
  };

  let nextOrder = games.reduce((highest, game) => Math.max(highest, game.order_index), 0);
  for (const { event, headline } of plan.inserts) {
    const competition = event.competitions?.[0];
    const confirmed = espnTimeIsConfirmed(event);
    const kickoff = (confirmed ? new Date(event.date) : noonEastern(easternDateKey(new Date(event.date)), easternDateTimeToUtc)).toISOString();
    const teams = await teamsOf(event);
    const lineLockAt = new Date(getLineLock(new Date(kickoff)).lineLockAt).toISOString();
    const { data: saved, error } = await supabaseAdmin.from("bowl_pool_games").upsert({
      season_id: season.id, provider_game_id: `espn:${event.id}`, bowl_name: newBowlName(headline), kickoff_at: kickoff, line_lock_at: lineLockAt, order_index: ++nextOrder, status: "scheduled",
      time_confirmed: confirmed, is_cfp: headlineIsCfp(headline), venue_name: competition?.venue?.fullName ?? null, venue_city: competition?.venue?.address?.city ?? null, venue_state: competition?.venue?.address?.state ?? null,
      away_team_id: teams?.away ?? null, home_team_id: teams?.home ?? null,
    }, { onConflict: "provider_game_id" }).select("id").single();
    if (error || !saved) { await noteOperationalWarning("bowl_scores", "A new Bowl Pool game could not be saved.", { code: error?.code }); continue; }
    imported += 1; inserted += 1;
    if (headlineIsChampionship(headline)) championshipGameId = saved.id;
    await lineFor(saved.id, event, teams, lineLockAt);
  }

  // New games, and games whose kickoff ESPN just confirmed or moved, take their place by kickoff, unless the Commissioner has curated an order of their own
  // (`games` is the list as it stood before this run, so it says whether the order was the kickoff order to begin with).
  if ((inserted || kickoffMoved) && orderIsChronological(games)) {
    const { data: all, error: allError } = await supabaseAdmin.from("bowl_pool_games").select("id, kickoff_at, order_index").eq("season_id", season.id);
    if (allError) throw new Error("Bowl Pool games could not be loaded.");
    for (const change of chronologicalOrder(all ?? [])) {
      const { error } = await supabaseAdmin.from("bowl_pool_games").update({ order_index: change.order_index }).eq("id", change.id);
      if (error) throw new Error("The Bowl Pool order could not be saved.");
    }
  }
  await reportBackupRead();
  await repairPreliminaryLines(games.map((game) => game.id));
  if (championshipGameId) {
    const { error: championshipSaveError } = await supabaseAdmin.from("bowl_pool_seasons").update({ championship_game_id: championshipGameId }).eq("id", season.id);
    if (championshipSaveError) throw new Error("The Bowl Pool championship game could not be saved.");
  }
  return imported;
}

/** A line saved before the half-point rule reached it (or by a source the sync skips between reads) is made right here: every preliminary line is the pool's number for its own provider number. */
async function repairPreliminaryLines(gameIds: string[]) {
  if (!gameIds.length) return;
  const { data, error } = await supabaseAdmin.from("bowl_pool_game_lines").select("game_id, source_spread, locked_spread").in("game_id", gameIds).is("locked_at", null);
  if (error) throw new Error("The preliminary Bowl Pool lines could not be loaded.");
  for (const line of data ?? []) {
    const wanted = poolSpreadFromEspn(Number(line.source_spread));
    if (Number(line.locked_spread) === wanted) continue;
    const { error: repairError } = await supabaseAdmin.from("bowl_pool_game_lines").update({ locked_spread: wanted }).eq("game_id", line.game_id).is("locked_at", null);
    if (repairError) throw new Error("A preliminary Bowl Pool line could not be corrected.");
  }
}
