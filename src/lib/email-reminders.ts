import { sendPushToPlayers } from "@/lib/player-push";
import { picksStillToMakeFor } from "@/lib/picks-to-make";
import { reminderPushMessage } from "@/lib/reminder-push.js";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { ensurePlayoffDayRecapSnapshot, ensureWeeklyRecapSnapshot } from "@/lib/weekly-recap";
import { ensureEarlyLockSnapshot, ensureFreshSlateSnapshot, ensureGameDaySlateSnapshot } from "@/lib/slate-snapshots";
import { ensureFeaturedWindowRevealSnapshot, ensurePlayoffPublicRevealSnapshot, ensureSundayRevealSnapshot } from "@/lib/reveal-snapshots";
import { ensureBowlDailyRecapSnapshot, ensureBowlLineLockSnapshot } from "@/lib/bowl-pool-recap";
import { emailArtworkOptions, emailArtworkKinds, emailArtworkTemplateId } from "@/lib/email-artwork-options";
import { noteOperationalWarning } from "@/lib/operational-warnings";
import { type Reminder, siteUrl, playoffEliminationCopy, playoffChampionCopy, bowlRecapCopy, bowlRemainingLine, bowlInvitationSubject, isBowlInvitation, bowlOpeningText, messageHtml } from "./email-reminder-message";
import { prepareEmailArtworkUrls } from "./email-artwork-urls";
import { type EmailRecipient, recipientsForReminder } from "./email-reminder-recipients";
export { messageHtml } from "./email-reminder-message";
export { bowlLastCallRecipients } from "./email-reminder-recipients";

type ExistingDelivery = {
  id: string;
  status: "sending" | "sent" | "failed" | "suppressed";
  provider_status: number | null;
  attempt_count: number;
};

class EmailProviderError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly providerStatus: number,
  ) {
    super(message);
  }
}

export class ReminderPreparationError extends Error {}

class ReminderDeliveryUncertainError extends Error {}

const MAX_EMAIL_ATTEMPTS = 3;
const EMAIL_TIMEOUT_MS = 15_000;

async function recordAndSend(reminder: Reminder, recipient: EmailRecipient) {
  const { data: createdDelivery, error: createError } = await supabaseAdmin
    .from("email_reminder_deliveries")
    .insert({ reminder_id: reminder.id, player_id: recipient.playerId, email_address: recipient.email })
    .select("id, status, provider_status, attempt_count")
    .maybeSingle();

  let delivery = createdDelivery as ExistingDelivery | null;

  if (createError?.code === "23505") {
    const { data: existing, error: existingError } = await supabaseAdmin
      .from("email_reminder_deliveries")
      .select("id, status, provider_status, attempt_count")
      .eq("reminder_id", reminder.id)
      .eq("player_id", recipient.playerId)
      .maybeSingle();

    if (existingError || !existing) {
      throw new ReminderPreparationError(
        "An existing email delivery receipt could not be loaded.",
      );
    }

    delivery = existing as ExistingDelivery;

    if (delivery.status === "sent" || delivery.status === "suppressed") {
      return { skipped: true, sent: false, failed: false, retryable: false, errorMessage: null };
    }
    if (delivery.status === "sending") {
      return {
        skipped: false,
        sent: false,
        failed: true,
        retryable: false,
        errorMessage: "A previous email attempt has an uncertain delivery state.",
      };
    }

    const previousFailureWasRetryable =
      delivery.provider_status === 425 ||
      delivery.provider_status === 429;

    if (!previousFailureWasRetryable || delivery.attempt_count >= MAX_EMAIL_ATTEMPTS) {
      return {
        skipped: false,
        sent: false,
        failed: true,
        retryable: false,
        errorMessage: "Email delivery could not be completed after safe retries.",
      };
    }

    const { data: retriedDelivery, error: retryError } = await supabaseAdmin
      .from("email_reminder_deliveries")
      .update({
        status: "sending",
        provider_status: null,
        error_message: null,
        attempted_at: new Date().toISOString(),
        attempt_count: delivery.attempt_count + 1,
      })
      .eq("id", delivery.id)
      .eq("status", "failed")
      .select("id, status, provider_status, attempt_count")
      .maybeSingle();

    if (retryError || !retriedDelivery) {
      throw new ReminderPreparationError(
        "A failed email delivery could not be prepared for retry.",
      );
    }

    delivery = retriedDelivery as ExistingDelivery;
  } else if (createError || !delivery) {
    throw new ReminderPreparationError(
      "An email delivery receipt could not be created.",
    );
  }

  const key = process.env.BREVO_API_KEY;
  const sender = process.env.BREVO_SENDER_EMAIL;
  if (!key || !sender) {
    const { error: setupReceiptError } = await supabaseAdmin
      .from("email_reminder_deliveries")
      .update({
        status: "failed",
        error_message: "Email sender setup is incomplete.",
      })
      .eq("id", delivery.id);
    if (setupReceiptError) {
      throw new ReminderPreparationError(
        "Email sender setup and its delivery receipt could not be verified.",
      );
    }
    return { skipped: false, sent: false, failed: true, retryable: false, errorMessage: "Email sender setup is incomplete." };
  }

  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        sender: { name: "PickemJB", email: sender },
        to: [{ email: recipient.email }],
        subject: isBowlInvitation(reminder) ? bowlInvitationSubject(reminder) : reminder.title,
        htmlContent: messageHtml(reminder),
        textContent: isBowlInvitation(reminder) ? bowlOpeningText(reminder) : `${reminder.title}\n\n${reminder.body}${playoffChampionCopy(reminder.recap_snapshot) ? `\n\n${playoffChampionCopy(reminder.recap_snapshot)}` : ""}${playoffEliminationCopy(reminder.recap_snapshot) ? `\n\n${playoffEliminationCopy(reminder.recap_snapshot)}` : ""}\n\nOpen Pick'em: ${reminder.category === "weekly_recap" || reminder.category === "playoff_day_recap" || reminder.category === "playoff_public_reveal" || reminder.category === "sunday_early_reveal" || reminder.category === "sunday_late_reveal" ? siteUrl : `${siteUrl}/board`}\n\nOnly winners count; pushes and ties are losers.\n\nChange your choices in Notifications: ${siteUrl}/profile`,
        tags: ["pickem-reminder", reminder.category],
      }),
      signal: AbortSignal.timeout(EMAIL_TIMEOUT_MS),
    });
    const payload = await response.json().catch(() => ({})) as { messageId?: string; code?: string; message?: string };
    if (!response.ok) {
      throw new EmailProviderError(
        payload.message ?? `Brevo rejected this email (${response.status}).`,
        response.status === 425 || response.status === 429,
        response.status,
      );
    }
    const { error: sentReceiptError } = await supabaseAdmin
      .from("email_reminder_deliveries")
      .update({
        status: "sent",
        provider_status: response.status,
        provider_message_id: payload.messageId ?? null,
        delivered_at: new Date().toISOString(),
      })
      .eq("id", delivery.id);
    if (sentReceiptError) {
      throw new ReminderDeliveryUncertainError(
        "Brevo accepted an email, but its delivery receipt could not be recorded.",
      );
    }
    return { skipped: false, sent: true, failed: false, retryable: false, errorMessage: null };
  } catch (reason) {
    if (reason instanceof ReminderDeliveryUncertainError) throw reason;
    const errorMessage = reason instanceof Error ? reason.message.slice(0, 500) : "Brevo rejected the delivery.";
    const retryable =
      reason instanceof EmailProviderError ? reason.retryable : false;
    const { error: failedReceiptError } = await supabaseAdmin
      .from("email_reminder_deliveries")
      .update({
        status: "failed",
        provider_status:
          reason instanceof EmailProviderError
            ? reason.providerStatus
            : null,
        error_message: errorMessage,
      })
      .eq("id", delivery.id);
    if (failedReceiptError) {
      throw new ReminderDeliveryUncertainError(
        "An email attempt finished, but its failure receipt could not be recorded.",
      );
    }
    return {
      skipped: false,
      sent: false,
      failed: true,
      retryable: retryable && delivery.attempt_count < MAX_EMAIL_ATTEMPTS,
      errorMessage,
    };
  }
}

/**
 * The phone notification that mirrors an email: the same subject and message, to the phones of exactly the players whose email just went out,
 * at that moment. A repeat run never sends it twice (it follows only emails sent now), and a problem here never touches the email.
 */
async function sendPhoneNotifications(reminder: Reminder, playerIds: string[]) {
  if (!playerIds.length) return;
  try {
    const extraLines = [playoffChampionCopy(reminder.recap_snapshot), playoffEliminationCopy(reminder.recap_snapshot), bowlRecapCopy(reminder.recap_snapshot), bowlRemainingLine(reminder.recap_snapshot)].filter(Boolean);
    const message = reminderPushMessage({ id: reminder.id, category: reminder.category, title: reminder.title, body: reminder.body, extraLines });
    // The number on the icon rides along (picks still to make, per player). If it cannot be worked out, the notification still goes without it.
    const badges = await picksStillToMakeFor(playerIds).catch(() => new Map<string, number>());
    await sendPushToPlayers(playerIds, (playerId) => (badges.has(playerId) ? { ...message, badge: badges.get(playerId) } : message));
  } catch (reason) {
    await noteOperationalWarning("reminders", "Phone notifications for a reminder could not be sent.", { reminderId: reminder.id, message: reason instanceof Error ? reason.message : "unknown" });
  }
}

export async function deliverEmailReminder(reminder: Reminder, limitedRecipients?: EmailRecipient[]) {
  let recipients: EmailRecipient[];
  try {
    if (reminder.category === "weekly_recap") reminder.recap_snapshot = await ensureWeeklyRecapSnapshot(reminder.id, reminder.recap_snapshot);
    if (reminder.category === "playoff_day_recap") reminder.recap_snapshot = await ensurePlayoffDayRecapSnapshot(reminder.id, reminder.recap_snapshot);
    if (reminder.category === "playoff_public_reveal") reminder.recap_snapshot = await ensurePlayoffPublicRevealSnapshot(reminder.id, reminder.recap_snapshot);
    if (reminder.category === "weekly") reminder.recap_snapshot = await ensureFreshSlateSnapshot(reminder.id, reminder.recap_snapshot);
    if (reminder.category === "final_lines" || reminder.category === "sunday_final_lines") reminder.recap_snapshot = await ensureGameDaySlateSnapshot(reminder.id, reminder.recap_snapshot);
    if (reminder.category === "early_lock") reminder.recap_snapshot = await ensureEarlyLockSnapshot(reminder.id, reminder.recap_snapshot);
    if (reminder.category === "sunday_early_reveal") reminder.recap_snapshot = await ensureSundayRevealSnapshot(reminder.id, reminder.recap_snapshot, "early");
    if (reminder.category === "sunday_late_reveal") reminder.recap_snapshot = await ensureSundayRevealSnapshot(reminder.id, reminder.recap_snapshot, "late");
    if (reminder.category === "featured_window_reveal") reminder.recap_snapshot = await ensureFeaturedWindowRevealSnapshot(reminder.id, reminder.recap_snapshot);
    if (reminder.category === "bowl_daily_recap") reminder.recap_snapshot = await ensureBowlDailyRecapSnapshot(reminder.id, reminder.recap_snapshot);
    if (reminder.category === "bowl_line_lock") reminder.recap_snapshot = await ensureBowlLineLockSnapshot(reminder.id, reminder.recap_snapshot);
    if (emailArtworkKinds(reminder.category, reminder.recap_snapshot).length) {
      const { data, error } = await supabaseAdmin.from("reminder_templates").select("image_options").eq("template_id", emailArtworkTemplateId(reminder.category, reminder.recap_snapshot)).maybeSingle();
      // The additive preference column may briefly lag an application deployment.
      if (error && error.code !== "42703" && error.code !== "PGRST204") throw new Error("Email image preferences could not be loaded.");
      reminder.imageOptions = emailArtworkOptions(data?.image_options);
    }
    recipients = limitedRecipients ?? await recipientsForReminder(reminder);
  } catch (reason) {
    throw new ReminderPreparationError(
      reason instanceof Error
        ? reason.message
        : "The email reminder could not be prepared.",
    );
  }
  // A Pick Due audience is calculated from the players who still have an open
  // selection to make. Sending a zero-recipient reminder is not a delivery;
  // it is the same successful no-op as an empty public-pick reveal.
  if (reminder.category === "pick_due" && recipients.length === 0) {
    return {
      recipients: 0,
      sent: 0,
      failed: 0,
      skipped: 0,
      retryableFailed: 0,
      errors: [],
      suppressed: true,
      suppressionReason: "No player has an outstanding Pick'em selection.",
    };
  }
  if (recipients.length && emailArtworkKinds(reminder.category, reminder.recap_snapshot).length) {
    reminder.artworkUrls = await prepareEmailArtworkUrls(reminder);
  }
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  let retryableFailed = 0;
  const errors: string[] = [];
  const emailedNow: string[] = [];
  for (const recipient of recipients) {
    const result = await recordAndSend(reminder, recipient);
    if (result.sent) emailedNow.push(recipient.playerId);
    sent += Number(result.sent);
    failed += Number(result.failed);
    skipped += Number(result.skipped);
    retryableFailed += Number(result.failed && result.retryable);
    if (result.errorMessage) errors.push(result.errorMessage);
  }
  await sendPhoneNotifications(reminder, emailedNow);
  return { recipients: recipients.length, sent, failed, skipped, retryableFailed, errors, suppressed: false, suppressionReason: null };
}

export async function deliverEmailTest(reminder: Reminder, playerId: string, email: string) {
  return deliverEmailReminder(reminder, [{ playerId, email }]);
}
