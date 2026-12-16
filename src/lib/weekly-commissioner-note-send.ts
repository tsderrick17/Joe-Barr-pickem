import { supabaseAdmin } from "@/lib/supabase-admin";
import { layoutWeeklyNote, noteSlot, weekAhead, weeklyNoteHtml, type WeekFacts } from "@/lib/weekly-commissioner-note.js";
import { currentSeasonYear } from "@/lib/season";
import { noteCommissioners, NOTE_FOOTERS } from "@/lib/watchdog-notify";
import { bowlWindowIsOpen, currentSeasonPhase } from "@/lib/season-phase";
import { loadAccountCapacity } from "@/lib/account-capacity";
import { overLimit } from "@/lib/free-limit-warnings.js";
import { dateFormat } from "./date-format.js";

/**
 * Gathers the week that ended at this Tuesday's slot and sends the Commissioner's note. Every read is on its own: one that fails is said in the
 * note as "could not be checked", never quietly counted as fine.
 */
const DISRUPTED = ["postponed", "cancelled", "no_contest"];
const DAY = 24 * 60 * 60 * 1000;

/** The week's first kickoff, short ("Thu 8:15 PM"): it is never more than a week away. */
const kickoffWords = (value: string) => dateFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(value)).replace(",", "");
/** A bowl's day, short: "Sat Dec 13" (the note is read on a phone). */
const dayWords = (value: string) => dateFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" }).format(new Date(value)).replace(",", "");

async function gatherWeekFacts(now: Date, creditsLeft: number | null): Promise<WeekFacts> {
  const slot = noteSlot(now);
  const from = new Date(slot.getTime() - 7 * DAY).toISOString();
  const until = slot.toISOString();

  const [locks, games, recap, alerts, open, warnings, periods] = await Promise.all([
    supabaseAdmin.from("games").select("id, status, game_lines(locked_spread)").gte("line_lock_at", from).lt("line_lock_at", until),
    supabaseAdmin.from("games").select("id, status").gte("kickoff_at", from).lt("kickoff_at", until),
    supabaseAdmin.from("push_reminders").select("status, sent_at").eq("category", "weekly_recap").gte("scheduled_for", from).order("scheduled_for", { ascending: false }).limit(5),
    supabaseAdmin.from("automation_alerts").select("id, resolved_at").gte("detected_at", from),
    supabaseAdmin.from("automation_alerts").select("id", { count: "exact", head: true }).is("resolved_at", null),
    supabaseAdmin.from("operational_warnings").select("message, occurrences").gte("last_seen_at", from).order("occurrences", { ascending: false }),
    supabaseAdmin.from("scoring_periods").select("id, display_name, display_order, status").in("status", ["active", "upcoming"]).order("display_order").limit(2),
  ]);

  const lockRows = locks.error ? null : (locks.data ?? []).filter((game) => !DISRUPTED.includes(game.status));
  const lines = lockRows ? {
    due: lockRows.length,
    locked: lockRows.filter((game) => { const line = game.game_lines as unknown; return Array.isArray(line) ? line.length > 0 : Boolean(line); }).length,
  } : null;

  const playedRows = games.error ? null : (games.data ?? []).filter((game) => !DISRUPTED.includes(game.status));
  const gameFacts = playedRows ? { kickedOff: playedRows.length, final: playedRows.filter((game) => game.status === "final").length } : null;

  let picks: WeekFacts["picks"] = null;
  if (playedRows) {
    if (!playedRows.length) picks = { graded: 0, pending: 0 };
    else {
      const read = await supabaseAdmin.from("picks").select("result").in("game_id", playedRows.map((game) => game.id));
      if (!read.error) picks = { graded: (read.data ?? []).filter((pick) => pick.result !== "pending").length, pending: (read.data ?? []).filter((pick) => pick.result === "pending").length };
    }
  }

  const recapFacts = recap.error ? null : { sent: (recap.data ?? []).some((row) => Boolean(row.sent_at)), scheduled: (recap.data ?? []).some((row) => !row.sent_at && row.status === "scheduled") };
  const incidents = alerts.error || open.error ? null : {
    open: open.count ?? 0,
    openedThisWeek: (alerts.data ?? []).length,
    resolvedThisWeek: (alerts.data ?? []).filter((alert) => alert.resolved_at).length,
  };

  // The week ahead: the active week and the next one to open, each with its games still to kick off (weekAhead picks which to name).
  let next: WeekFacts["next"] = null;
  if (!periods.error) {
    const rows = [...(periods.data ?? [])].sort((left, right) => Number(right.status === "active") - Number(left.status === "active") || left.display_order - right.display_order);
    const reads = await Promise.all(rows.map((row) => supabaseAdmin.from("games").select("kickoff_at").eq("scoring_period_id", row.id).gte("kickoff_at", now.toISOString()).order("kickoff_at")));
    if (reads.every((read) => !read.error)) next = weekAhead(rows.map((row, index) => ({ name: row.display_name, status: row.status, games: (reads[index].data ?? []).length, firstKickoff: reads[index].data?.[0]?.kickoff_at ? kickoffWords(reads[index].data![0].kickoff_at) : null })));
  }

  const limits = await loadAccountCapacity(now).then((accounts) => overLimit(accounts).map(({ service, metric, percent }) => ({ service, metric, percent }))).catch(() => null);

  const [corrections, bowlChanges, scheduleReviews] = await Promise.all([
    supabaseAdmin.from("score_correction_reviews").select("id", { count: "exact", head: true }).is("resolved_at", null),
    supabaseAdmin.from("bowl_pool_schedule_changes").select("id", { count: "exact", head: true }).is("reviewed_at", null),
    supabaseAdmin.from("schedule_change_reviews").select("id", { count: "exact", head: true }).is("resolved_at", null),
  ]);
  const decisions = corrections.error || bowlChanges.error || scheduleReviews.error
    ? null
    : { corrections: corrections.count ?? 0, bowlChanges: bowlChanges.count ?? 0, scheduleReviews: scheduleReviews.count ?? 0 };

  // Each warning by name (the five seen most), so the note says what was worked around, not just how many (owner, 2026-12-09).
  const warningRows = warnings.error ? null : warnings.data ?? [];
  const warningList = warningRows ? warningRows.slice(0, 5).map((row) => ({ message: row.message, occurrences: row.occurrences ?? 1 })) : null;

  // The Bowl Pool, while its window is open: how many are in, and when the first bowl kicks off if it is still ahead.
  let bowl: WeekFacts["bowl"];
  if (await bowlWindowIsOpen(now).catch(() => false)) {
    bowl = null;
    const season = await supabaseAdmin.from("bowl_pool_seasons").select("id").eq("season_year", currentSeasonYear()).maybeSingle();
    if (!season.error && season.data) {
      const [entries, first] = await Promise.all([
        supabaseAdmin.from("bowl_pool_entries").select("id", { count: "exact", head: true }).eq("season_id", season.data.id).in("status", ["active", "complete"]),
        supabaseAdmin.from("bowl_pool_games").select("kickoff_at").eq("season_id", season.data.id).gte("kickoff_at", now.toISOString()).order("kickoff_at").limit(1),
      ]);
      if (!entries.error && !first.error) bowl = { players: entries.count ?? 0, firstBowl: first.data?.[0]?.kickoff_at ? dayWords(first.data[0].kickoff_at) : null };
    }
  }

  return { lines, games: gameFacts, picks, recap: recapFacts, incidents, warnings: warningRows ? warningRows.length : null, warningList, bowl, credits: creditsLeft, next, limits, decisions };
}

/** Whether the note has anything to report: the season is on, or the Bowl Pool is running. Off-season Tuesdays stay quiet. */
export async function weeklyNoteActive(now: Date) {
  const phase = await currentSeasonPhase(now).catch(() => null);
  if (phase && phase !== "off_season") return true;
  return bowlWindowIsOpen(now).catch(() => false);
}

/** Builds and sends this week's note; returns what was said, for the watchdog's run record. */
export async function sendWeeklyCommissionerNote(now: Date, creditsLeft: number | null) {
  const facts = await gatherWeekFacts(now, creditsLeft);
  const note = layoutWeeklyNote(facts);
  const html = weeklyNoteHtml(note, { footer: NOTE_FOOTERS.weekly, link: "https://pickemjb.vercel.app/admin" });
  const recipients = await noteCommissioners({ verdict: note.verdict, lines: note.text, pushBody: note.pushBody, html });
  return { verdict: note.verdict, looks: note.looks, unknowns: note.unknowns, recipients };
}
