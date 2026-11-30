import { supabaseAdmin } from "@/lib/supabase-admin";
import { decideDisruption, findEspnGame, parseScoreboard, scoreboardRange } from "@/lib/nfl-espn-status.js";
import { getLineLock } from "@/lib/schedule-time.js";
import { noteOperationalWarning } from "@/lib/operational-warnings";
import { notifyCommissioners } from "@/lib/watchdog-notify";

/**
 * Autopilot 2 (owner, 2026-11-29): reads ESPN's NFL scoreboard for the games around now and, once ESPN has said the same thing twice, records a
 * postponement or cancellation, or puts a postponed game rescheduled inside its own week back on the schedule. The Commissioner is told at once,
 * with Undo (Game day). What ESPN said the first time is kept in the audit log ("provider_status_seen"), so the second look can confirm it.
 */
type Decision = { type: "seen"; status: string; kickoffAt: string } | { type: "record"; status: string } | { type: "reschedule" | "moved"; kickoffAt: string } | null;
const SCOREBOARD = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard";
const HOUR = 60 * 60 * 1000;

type GameRow = { id: string; status: string; kickoff_at: string; gameweek_key: string; away_team_id: string; home_team_id: string };

export async function checkNflDisruptions(now = new Date()) {
  // The games that can still be disrupted: kicked off in the last day and a half and not final, or kicking off within a week, or postponed.
  const { data: rows, error } = await supabaseAdmin.from("games")
    .select("id, status, kickoff_at, gameweek_key, away_team_id, home_team_id")
    .in("status", ["scheduled", "live", "postponed"])
    .gte("kickoff_at", new Date(now.getTime() - 36 * HOUR).toISOString())
    .lte("kickoff_at", new Date(now.getTime() + 7 * 24 * HOUR).toISOString());
  if (error) throw new Error("The games to check with ESPN could not be loaded.");
  const games = (rows ?? []) as GameRow[];
  if (!games.length) return { checked: 0, acted: [] as string[] };
  const { data: teams, error: teamsError } = await supabaseAdmin.from("teams").select("id, abbreviation");
  if (teamsError) throw new Error("The NFL teams could not be loaded.");
  const abbreviation = new Map((teams ?? []).map((team) => [team.id, team.abbreviation]));

  const response = await fetch(`${SCOREBOARD}?dates=${scoreboardRange(games.map((game) => game.kickoff_at))}&limit=100`, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`ESPN's NFL scoreboard answered ${response.status}.`);
  const events = parseScoreboard(await response.json());

  const { data: seenRows } = await supabaseAdmin.from("audit_logs").select("entity_id, details, created_at")
    .eq("action", "provider_status_seen").eq("entity_type", "game").in("entity_id", games.map((game) => game.id))
    .order("created_at", { ascending: false });
  const seenByGame = new Map<string, { status: string; kickoffAt: string; at: string }>();
  for (const row of seenRows ?? []) {
    if (!row.entity_id || seenByGame.has(row.entity_id)) continue;
    const details = row.details as { status?: string; kickoffAt?: string } | null;
    if (details?.status && details.kickoffAt) seenByGame.set(row.entity_id, { status: details.status, kickoffAt: details.kickoffAt, at: row.created_at });
  }

  const acted: string[] = [];
  for (const game of games) {
    const away = abbreviation.get(game.away_team_id), home = abbreviation.get(game.home_team_id);
    if (!away || !home) continue;
    const espn = findEspnGame(events, { away, home, kickoffAt: game.kickoff_at });
    const decision = decideDisruption({ game: { status: game.status, kickoffAt: game.kickoff_at, gameweekKey: game.gameweek_key }, espn, seen: seenByGame.get(game.id) ?? null, now }) as Decision;
    if (!decision) continue;
    const matchup = `${away} at ${home}`;
    try {
      if (decision.type === "seen") {
        await supabaseAdmin.from("audit_logs").insert({ actor_player_id: null, action: "provider_status_seen", entity_type: "game", entity_id: game.id, details: { status: decision.status, kickoffAt: decision.kickoffAt, provider: "espn" } });
      } else if (decision.type === "record") {
        const { error: recordError } = await supabaseAdmin.rpc("record_game_disruption", { target_game_id: game.id, disruption_status: decision.status, });
        if (recordError) throw new Error(recordError.message);
        acted.push(`${matchup} ${decision.status}`);
        await tell(decision.status === "postponed"
          ? { key: `autopilot-postponed-${game.id}`, title: `${matchup} is postponed`, detail: "ESPN lists it as postponed. Every pick on it is open again (players keep their pick unless they change it). If it is rescheduled this week it is played and graded as normal; if not, its picks are void when the week hands off. Undo it on Game day if ESPN got it wrong." }
          : { key: `autopilot-cancelled-${game.id}`, title: `${matchup} is cancelled`, detail: "ESPN lists it as cancelled. Its picks are void (not losses). Undo it on Game day if ESPN got it wrong." });
      } else if (decision.type === "reschedule") {
        const { error: rescheduleError } = await supabaseAdmin.rpc("reschedule_game_atomically", { target_game_id: game.id, revised_kickoff_at: decision.kickoffAt, revised_line_lock_at: lineLockFor(decision.kickoffAt) });
        if (rescheduleError) throw new Error(rescheduleError.message);
        acted.push(`${matchup} rescheduled`);
        await tell({ key: `autopilot-rescheduled-${game.id}`, title: `${matchup} is rescheduled`, detail: `ESPN has it at ${new Date(decision.kickoffAt).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} Eastern, in the same pool week. Its picks stand, it can be picked until the new kickoff, and its line locks afresh on the new game day.` });
      } else if (decision.type === "moved") {
        // Rescheduled into a later pool week: the game moves there (owner, 2026-11-29), its old week's picks void, pickable in the new week.
        const { data: moved, error: moveError } = await supabaseAdmin.rpc("move_postponed_game_to_week", { target_game_id: game.id, new_kickoff_at: decision.kickoffAt, new_line_lock_at: lineLockFor(decision.kickoffAt) });
        if (moveError) throw new Error(moveError.message);
        acted.push(`${matchup} moved`);
        const { data: week } = await supabaseAdmin.from("scoring_periods").select("display_name").eq("id", moved?.[0]?.to_period_id ?? "").maybeSingle();
        await tell({ key: `autopilot-moved-${game.id}`, title: `${matchup} moved to ${week?.display_name ?? "a later week"}`, detail: `ESPN has it at ${new Date(decision.kickoffAt).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} Eastern. The picks left on it in its old week are void (not losses), and it can be picked in ${week?.display_name ?? "its new week"} under the usual locks. Undo the move on Game day while nobody has picked it there yet.` });
      }
    } catch (reason) {
      await noteOperationalWarning("schedule_refresh", "ESPN's word on a postponed or cancelled game could not be applied.", { game: matchup, reason: reason instanceof Error ? reason.message : String(reason) });
    }
  }
  return { checked: games.length, acted };
}

/** The line-lock time for a new kickoff (8 AM Eastern that day, or the night before for a Sunday morning abroad), always before it. */
function lineLockFor(kickoffAt: string) {
  const lock = getLineLock(new Date(kickoffAt)).lineLockAt;
  return Date.parse(lock) < Date.parse(kickoffAt) ? lock : new Date(Date.parse(kickoffAt) - 60 * 1000).toISOString();
}

async function tell(signal: { key: string; title: string; detail: string }) {
  try { await notifyCommissioners({ ...signal, severity: "warning" }); }
  catch (reason) { await noteOperationalWarning("watchdog", "The Commissioner could not be told about a postponed or cancelled game.", { key: signal.key, reason: reason instanceof Error ? reason.message : String(reason) }); }
}
