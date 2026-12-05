import { eligiblePlayerIds } from "@/lib/reminder-audience";
import { emailPreferenceColumn } from "@/lib/email-plan-preferences.js";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { entriesStillToPick } from "@/lib/bowl-email-schedule.js";
import type { Reminder } from "./email-reminder-message";

// Who a reminder email goes to: the reminder's audience, with pool emails on and an address. Sending is src/lib/email-reminders.ts.

export type EmailRecipient = {
  playerId: string;
  email: string;
};

/**
 * The last call goes to the players who have not joined the Bowl Pool: active, with pool emails on and an address, and no Bowl entry of any kind
 * this season. A player who joined and then opted out chose to leave, so they are not asked again. The check is made when the email is sent, so
 * someone who joins after the call is queued is left out.
 */
export async function bowlLastCallRecipients(reminder: Reminder) {
  const sourceGameId = reminder.source_game_ids?.[0];
  if (!sourceGameId) return [] as EmailRecipient[];
  const { data: sourceGame, error: gameError } = await supabaseAdmin.from("bowl_pool_games").select("season_id").eq("id", sourceGameId).maybeSingle();
  if (gameError) throw new Error("The Bowl Pool last call's season could not be read.");
  if (!sourceGame) return [] as EmailRecipient[];
  const [{ data: players, error: playersError }, { data: entries, error: entriesError }] = await Promise.all([
    supabaseAdmin.from("players").select("id, notification_email").eq("active", true).eq("email_notifications_enabled", true).not("notification_email", "is", null),
    supabaseAdmin.from("bowl_pool_entries").select("player_id").eq("season_id", sourceGame.season_id),
  ]);
  if (playersError || entriesError) throw new Error("Bowl Pool last call recipients could not be read.");
  const joined = new Set((entries ?? []).map((entry) => entry.player_id));
  return (players ?? []).flatMap((player) => !joined.has(player.id) && player.notification_email ? [{ playerId: player.id, email: player.notification_email }] : []);
}

export async function recipientsForReminder(reminder: Reminder) {
  if (reminder.category === "bowl_line_lock" || reminder.category === "bowl_daily_recap" || reminder.category === "bowl_pick_due") {
    let seasonId: string | null = null;
    if (reminder.source_game_ids?.[0]) {
      const { data: sourceGame } = await supabaseAdmin.from("bowl_pool_games").select("season_id").eq("id", reminder.source_game_ids[0]).maybeSingle();
      seasonId = sourceGame?.season_id ?? null;
    }
    let entriesQuery = supabaseAdmin.from("bowl_pool_entries")
      .select("id, player_id, players!inner(id, notification_email, email_notifications_enabled)").eq("status", "active");
    if (seasonId) entriesQuery = entriesQuery.eq("season_id", seasonId);
    const { data: entries, error: entriesError } = await entriesQuery;
    if (entriesError) throw new Error("Bowl Pool email recipients could not be read.");
    let selected = entries ?? [];
    if (reminder.category === "bowl_pick_due" && reminder.source_game_ids?.length) {
      // Only the games still open count: a player is reminded when one of them has no pick from them.
      const [{ data: games, error: gamesError }, { data: picks, error: picksError }] = await Promise.all([
        supabaseAdmin.from("bowl_pool_games").select("id, kickoff_at, status").in("id", reminder.source_game_ids),
        supabaseAdmin.from("bowl_pool_picks").select("entry_id, game_id").in("game_id", reminder.source_game_ids),
      ]);
      if (gamesError || picksError) throw new Error("Bowl pick status could not be read.");
      selected = entriesStillToPick(selected, games ?? [], picks ?? [], new Date());
    }
    return selected.flatMap((entry) => entry.players?.email_notifications_enabled && entry.players.notification_email
      ? [{ playerId: entry.player_id, email: entry.players.notification_email as string }] : []);
  }
  if (reminder.category === "bowl_pool_last_call") return bowlLastCallRecipients(reminder);
  const playerIds = await eligiblePlayerIds(reminder.audience);
  if (playerIds.length === 0) return [] as EmailRecipient[];
  if (reminder.category === "playoff_day_recap") {
    const { data, error } = await supabaseAdmin
      .from("players")
      .select("id, notification_email, email_notifications_enabled, email_weekly_recap_enabled, email_playoff_day_recap_enabled")
      .in("id", playerIds)
      .eq("email_notifications_enabled", true)
      .not("notification_email", "is", null);
    if (error) throw new Error("Playoff recap email choices could not be read.");
    return ((data ?? []) as unknown as Array<{
      id: string;
      notification_email: string | null;
      email_weekly_recap_enabled: boolean | null;
      email_playoff_day_recap_enabled: boolean | null;
    }>).filter((player) =>
      (player.email_weekly_recap_enabled === true || player.email_playoff_day_recap_enabled === true) &&
      Boolean(player.notification_email),
    ).map((player) => ({ playerId: player.id, email: player.notification_email! }));
  }
  const preference = emailPreferenceColumn(reminder.category, reminder.automation_key);
  const { data, error } = await supabaseAdmin
    .from("players")
    .select(`id, notification_email, email_notifications_enabled, ${preference}`)
    .in("id", playerIds)
    .eq("email_notifications_enabled", true)
    .not("notification_email", "is", null);
  if (error) throw new Error("Email reminder choices could not be read.");
  return ((data ?? []) as unknown as Array<{ id: string; notification_email: string | null } & Record<string, boolean | null>>)
    .filter((player) => player[preference] === true && Boolean(player.notification_email))
    .map((player) => ({ playerId: player.id, email: player.notification_email! }));
}
