import { createHash } from "node:crypto";
import {
  eligiblePlayerIds,
  type ReminderAudience,
  type ReminderCategory,
} from "@/lib/reminder-audience";
import { emailPreferenceColumn } from "@/lib/email-plan-preferences.js";
import { BOWL_LAST_CALL_EMAIL_SUBJECT, BOWL_OPENING_EMAIL_SUBJECT } from "@/lib/bowl-opening-announcement.js";
import { sendPushToPlayers } from "@/lib/player-push";
import { picksStillToMakeFor } from "@/lib/picks-to-make";
import { reminderDestinationPath, reminderPushMessage } from "@/lib/reminder-push.js";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { renderEmailArtwork, type EmailArtworkSnapshot } from "@/lib/email-artwork";
import { ensurePlayoffDayRecapSnapshot, ensureWeeklyRecapSnapshot } from "@/lib/weekly-recap";
import { ensureEarlyLockSnapshot, ensureFreshSlateSnapshot, ensureGameDaySlateSnapshot } from "@/lib/slate-snapshots";
import { ensureFeaturedWindowRevealSnapshot, ensurePlayoffPublicRevealSnapshot, ensureSundayRevealSnapshot } from "@/lib/reveal-snapshots";
import { entriesStillToPick } from "@/lib/bowl-email-schedule.js";
import { ensureBowlDailyRecapSnapshot, ensureBowlLineLockSnapshot } from "@/lib/bowl-pool-recap";
import { emailArtworkOptions, emailArtworkKinds, emailArtworkTemplateId, type EmailArtworkOptions } from "@/lib/email-artwork-options";
import { noteOperationalWarning } from "@/lib/operational-warnings";

type Reminder = {
  id: string;
  category: ReminderCategory;
  audience: ReminderAudience;
  title: string;
  body: string;
  automation_key?: string | null;
  recap_snapshot?: unknown;
  source_game_ids?: string[];
  imageOptions?: EmailArtworkOptions;
  artworkUrls?: Record<string, string>;
};

type EmailRecipient = {
  playerId: string;
  email: string;
};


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

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);
}

const siteUrl = "https://pickemjb.vercel.app";

function survivorIsStillRunning(snapshot: unknown) {
  if (!snapshot || typeof snapshot !== "object" || !("kind" in snapshot) || snapshot.kind !== "weekly_recap" || !("survivor" in snapshot)) return false;
  const survivor = snapshot.survivor;
  return Boolean(survivor && typeof survivor === "object" && (("in" in survivor && typeof survivor.in === "number" && survivor.in > 1) || ("championCrownedInRecapWeek" in survivor && survivor.championCrownedInRecapWeek === true)));
}

function playoffEliminationCopy(snapshot: unknown) {
  if (!snapshot || typeof snapshot !== "object" || !("kind" in snapshot) || snapshot.kind !== "playoff_day_recap" || !("eliminatedToday" in snapshot) || !Array.isArray(snapshot.eliminatedToday) || snapshot.eliminatedToday.length === 0) return "";
  const names = snapshot.eliminatedToday.filter((name): name is string => typeof name === "string");
  if (!names.length) return "";
  return `Eliminated from Pick'em today: ${names.join(", ")}.`;
}

function playoffChampionCopy(snapshot: unknown) {
  if (!snapshot || typeof snapshot !== "object" || !("kind" in snapshot) || snapshot.kind !== "playoff_day_recap" || !("championsCrowned" in snapshot) || !Array.isArray(snapshot.championsCrowned)) return "";
  const names = snapshot.championsCrowned.filter((name): name is string => typeof name === "string");
  if (!names.length) return "";
  return names.length === 1
    ? `Congratulations, ${names[0]} — Pick'em Champion!`
    : `Congratulations to our Pick'em co-champions: ${names.join(", ")}!`;
}

function bowlRecapCopy(snapshot: unknown) {
  if (!snapshot || typeof snapshot !== "object" || !("kind" in snapshot) || snapshot.kind !== "bowl_daily_recap" || !("copy" in snapshot) || typeof snapshot.copy !== "string") return "";
  return snapshot.copy;
}

const recapImageFrameStyle = "box-sizing:border-box;margin:16px auto 0;max-width:560px;width:100%";
const publicReceiptImageFrameStyle = "box-sizing:border-box;margin:16px auto 0;max-width:560px;width:100%";
const recapImageStyle = "display:block;height:auto;margin:0 0 18px;max-width:100%;width:100%";
const recapImageStyleNoMargin = "display:block;height:auto;max-width:100%;width:100%";

function recapImage({ alt, href, kind, reminderId, style, width = 560, density = "compact", artworkUrls }: { density?: string; alt: string; href: string; kind: string; reminderId: string; style: string; width?: number; artworkUrls?: Record<string, string> }) {
  // Version the artwork URL so a transient 404/timeout cached by an email
  // provider cannot poison every later open of the same message.
  const source = artworkUrls?.[kind] ?? `${siteUrl}/api/recap-image?reminder=${encodeURIComponent(reminderId)}&kind=${kind}&v=5&density=${density}`;
  return `<a href="${href}" style="display:block;color:#007e72;text-decoration:none"><img alt="${escapeHtml(alt)}" src="${source}" width="${width}" style="${style}"></a>`;
}

/** The invitation messages' saved words (the opening announcement and the last call): the introduction and the steps under "How it works". Anything else is not one. */
function bowlOpeningWords(snapshot: unknown): { intro: string; steps: string[] } | null {
  if (!snapshot || typeof snapshot !== "object" || !("kind" in snapshot) || (snapshot.kind !== "bowl_pool_open" && snapshot.kind !== "bowl_pool_last_call")) return null;
  const { intro, steps } = snapshot as { intro?: unknown; steps?: unknown };
  return typeof intro === "string" && Array.isArray(steps) && steps.every((step) => typeof step === "string") ? { intro, steps: steps as string[] } : null;
}

/** The email subject of an invitation message: the opening announcement's, or the last call's. */
const bowlInvitationSubject = (reminder: Reminder) => reminder.category === "bowl_pool_last_call" ? BOWL_LAST_CALL_EMAIL_SUBJECT : BOWL_OPENING_EMAIL_SUBJECT;
const isBowlInvitation = (reminder: Reminder) => reminder.category === "bowl_pool_open" || reminder.category === "bowl_pool_last_call";

function bowlOpeningText(reminder: Reminder) {
  const words = bowlOpeningWords(reminder.recap_snapshot);
  const steps = words ? `How it works:\n${words.steps.map((step, index) => `${index + 1}. ${step}`).join("\n")}` : "";
  return [bowlInvitationSubject(reminder), words?.intro ?? reminder.body, steps, `Claim your seat: ${siteUrl}/bowl-pool`, `Change your choices in Notifications: ${siteUrl}/profile`].filter(Boolean).join("\n\n");
}

export function messageHtml(reminder: Reminder) {
  const opening = bowlOpeningWords(reminder.recap_snapshot);
  const openingBlock = opening ? `<h2 style="font:700 16px Arial,sans-serif;margin:24px 0 8px">How it works</h2><ol style="font:15px/1.5 Arial,sans-serif;margin:0;padding-left:22px">${opening.steps.map((step) => `<li style="margin:0 0 8px">${escapeHtml(step)}</li>`).join("")}</ol>` : "";
  const recapImages = reminder.category === "bowl_line_lock"
    ? `<div style="${recapImageFrameStyle}">${recapImage({ alt: "Bowl Pool official lines", href: `${siteUrl}/bowl-pool`, kind: "bowl-lines", reminderId: reminder.id, density: reminder.imageOptions?.density, artworkUrls: reminder.artworkUrls, style: recapImageStyleNoMargin })}</div>`
    : reminder.category === "bowl_daily_recap"
    ? `<div style="${recapImageFrameStyle}">${recapImage({ alt: "Bowl Pool results and standings", href: `${siteUrl}/bowl-pool`, kind: "bowl", reminderId: reminder.id, density: reminder.imageOptions?.density, artworkUrls: reminder.artworkUrls, style: recapImageStyle })}</div>`
    : reminder.category === "weekly_recap" || reminder.category === "playoff_day_recap"
    ? `<div style="${recapImageFrameStyle}">${recapImage({ alt: "Pick'em standings and this week's picks", href: siteUrl, kind: "summary", reminderId: reminder.id, density: reminder.imageOptions?.density, artworkUrls: reminder.artworkUrls, style: recapImageStyle })}${reminder.category === "weekly_recap" && survivorIsStillRunning(reminder.recap_snapshot) ? recapImage({ alt: "Active Survivor board", href: `${siteUrl}/board#slate-matchups`, kind: "survivor", reminderId: reminder.id, density: reminder.imageOptions?.density, artworkUrls: reminder.artworkUrls, style: recapImageStyleNoMargin }) : ""}</div>`
    : reminder.category === "weekly"
      ? `<div style="${recapImageFrameStyle}">${recapImage({ alt: "This week's preliminary Slate", href: `${siteUrl}/board`, kind: "fresh", reminderId: reminder.id, density: reminder.imageOptions?.density, artworkUrls: reminder.artworkUrls, style: recapImageStyleNoMargin })}</div>`
      : reminder.category === "final_lines" || reminder.category === "sunday_final_lines"
      ? `<div style="${recapImageFrameStyle}">${recapImage({ alt: "Today's official Slate", href: `${siteUrl}/board`, kind: "gameday", reminderId: reminder.id, density: reminder.imageOptions?.density, artworkUrls: reminder.artworkUrls, style: recapImageStyleNoMargin })}</div>`
      : reminder.category === "early_lock"
        ? `<div style="${recapImageFrameStyle}">${recapImage({ alt: "International game official line", href: `${siteUrl}/board`, kind: "earlylock", reminderId: reminder.id, density: reminder.imageOptions?.density, artworkUrls: reminder.artworkUrls, style: recapImageStyleNoMargin })}</div>`
        : reminder.category === "sunday_early_reveal" || reminder.category === "sunday_late_reveal" || reminder.category === "featured_window_reveal" || reminder.category === "playoff_public_reveal"
          ? `<div style="${publicReceiptImageFrameStyle}">${recapImage({ alt: "Public Pick'em standings and revealed selections", href: siteUrl, kind: "reveal", reminderId: reminder.id, density: reminder.imageOptions?.density, artworkUrls: reminder.artworkUrls, style: recapImageStyleNoMargin, width: 560 })}</div>`
        : "";
  const isRecap = reminder.category === "weekly_recap" || reminder.category === "playoff_day_recap" || reminder.category === "bowl_daily_recap";
  const isPublicReceipt = reminder.category === "playoff_public_reveal" || reminder.category === "sunday_early_reveal" || reminder.category === "sunday_late_reveal" || reminder.category === "featured_window_reveal";
  const path = reminderDestinationPath(reminder.category);
  const destination = path === "/" ? siteUrl : `${siteUrl}${path}`;
  const callToAction = isBowlInvitation(reminder) ? "Claim your seat" : reminder.category === "bowl_line_lock" ? "Open Bowl Pool" : reminder.category === "bowl_daily_recap" ? "Open Bowl standings" : reminder.category === "bowl_pick_due" ? "Make Bowl pick" : isRecap ? "Open Pick'em Pad" : isPublicReceipt ? "View public receipts" : "Open The Slate";
  const eliminationCopy = playoffEliminationCopy(reminder.recap_snapshot);
  const eliminationBlock = eliminationCopy ? `<p style="background:#fef2f2;border-left:4px solid #b91c1c;color:#7f1d1d;font:700 14px/1.5 Arial,sans-serif;margin:20px 0 0;padding:12px 14px">${escapeHtml(eliminationCopy)}</p>` : "";
  const championCopy = playoffChampionCopy(reminder.recap_snapshot);
  const championBlock = championCopy ? `<p style="background:#ecfdf5;border-left:4px solid #007e72;color:#064e3b;font:700 16px/1.5 Arial,sans-serif;margin:20px 0 0;padding:12px 14px">${escapeHtml(championCopy)}</p>` : "";
  const bowlCopy = bowlRecapCopy(reminder.recap_snapshot);
  const bowlBlock = bowlCopy ? `<p style="background:#f8fafc;border-left:4px solid #475569;color:#1e293b;font:700 14px/1.5 Arial,sans-serif;margin:20px 0 0;padding:12px 14px">${escapeHtml(bowlCopy)}</p>` : "";
  return `<main style="box-sizing:border-box;width:100%;background:#fffdf8;color:#171719;font-family:Georgia,serif;max-width:600px;margin:0 auto;padding:24px"><p style="font:700 12px Arial,sans-serif;letter-spacing:.16em;color:#475569;margin:0 0 8px">JOE BARR MEMORIAL ${reminder.category.startsWith("bowl_") ? "BOWL POOL" : "PICK'EM"}</p><h1 style="font-size:24px;line-height:1.15;margin:0 0 14px">${escapeHtml(reminder.title)}</h1><p style="font:16px/1.45 Arial,sans-serif;margin:0">${escapeHtml(opening?.intro ?? reminder.body)}</p>${openingBlock}${championBlock}${eliminationBlock}${bowlBlock}${recapImages}<p style="margin:20px 0 0"><a href="${destination}" style="display:inline-block;background:#007e72;border-radius:6px;color:#fff;padding:12px 18px;text-decoration:none;font:700 15px Arial,sans-serif">${callToAction}</a></p><hr style="border:0;border-top:1px solid #d6d3d1;margin:24px 0 14px"><p style="font:12px/1.5 Arial,sans-serif;color:#57534e;margin:0">Only winners count; pushes and ties are losers.</p><p style="font:12px/1.5 Arial,sans-serif;color:#57534e;margin:8px 0 0"><a href="${siteUrl}/profile" style="color:#57534e">Change your choices in Notifications.</a></p></main>`;
}

const EMAIL_ARTWORK_BUCKET = "email-artwork";
const EMAIL_ARTWORK_RENDER_VERSION = 1;

/** Render each reminder image before delivery and point emails at immutable
 * public Storage objects. Keep dynamic URLs as a safe fallback while the
 * bucket or additive manifest column is being deployed. */
async function prepareEmailArtworkUrls(reminder: Reminder): Promise<Record<string, string> | undefined> {
  const snapshot = reminder.recap_snapshot as EmailArtworkSnapshot | null | undefined;
  const kinds = emailArtworkKinds(reminder.category, snapshot);
  if (!snapshot || !kinds.length) return undefined;

  const density = reminder.imageOptions?.density ?? "compact";
  const fingerprint = createHash("sha256")
    .update(JSON.stringify({ version: EMAIL_ARTWORK_RENDER_VERSION, snapshot, kinds, density }))
    .digest("hex");
  const manifestResult = await supabaseAdmin.from("push_reminders").select("artwork_assets").eq("id", reminder.id).maybeSingle();
  if (manifestResult.error || !manifestResult.data) {
    console.warn("Static email artwork manifest is unavailable; using the image route.", { code: manifestResult.error?.code ?? "missing-reminder" });
    return undefined;
  }

  const savedManifest = manifestResult.data.artwork_assets;
  const manifest = savedManifest && typeof savedManifest === "object" && !Array.isArray(savedManifest)
    ? savedManifest as Record<string, Record<string, string>>
    : {};
  const savedPaths = manifest[fingerprint] && typeof manifest[fingerprint] === "object" ? manifest[fingerprint] : {};
  const paths: Record<string, string> = { ...savedPaths };
  const imageUrls: Record<string, string> = {};
  let uploadedAny = false;

  for (const kind of kinds) {
    if (typeof paths[kind] === "string") {
      imageUrls[kind] = supabaseAdmin.storage.from(EMAIL_ARTWORK_BUCKET).getPublicUrl(paths[kind]).data.publicUrl;
      continue;
    }

    try {
      const rendered = await renderEmailArtwork(snapshot, kind, { density });
      const image = Buffer.from(await rendered.arrayBuffer());
      const objectPath = `v${EMAIL_ARTWORK_RENDER_VERSION}/${fingerprint}/${kind}.png`;
      const { error } = await supabaseAdmin.storage.from(EMAIL_ARTWORK_BUCKET).upload(objectPath, image, {
        cacheControl: "31536000",
        contentType: "image/png",
        upsert: true,
      });
      if (error) {
        console.warn("Static email artwork upload failed; using the image route for this image.", { kind, code: error.statusCode ?? "storage-error" });
        continue;
      }
      paths[kind] = objectPath;
      uploadedAny = true;
      imageUrls[kind] = supabaseAdmin.storage.from(EMAIL_ARTWORK_BUCKET).getPublicUrl(objectPath).data.publicUrl;
    } catch (error) {
      console.warn("Static email artwork rendering failed; using the image route for this image.", { kind, message: error instanceof Error ? error.message : "render-error" });
    }
  }

  if (uploadedAny) {
    const { error } = await supabaseAdmin.from("push_reminders").update({ artwork_assets: { [fingerprint]: paths } }).eq("id", reminder.id);
    if (error) console.warn("Static email artwork was uploaded but its retry manifest could not be saved.", { code: error.code ?? "database-error" });
  }

  return Object.keys(imageUrls).length ? imageUrls : undefined;
}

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

async function recipientsForReminder(reminder: Reminder) {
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
    const extraLines = [playoffChampionCopy(reminder.recap_snapshot), playoffEliminationCopy(reminder.recap_snapshot), bowlRecapCopy(reminder.recap_snapshot)].filter(Boolean);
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
