import { artworkShownHeight } from "./email-artwork-size.js";
import type { ReminderAudience, ReminderCategory } from "@/lib/reminder-audience";
import { BOWL_LAST_CALL_EMAIL_SUBJECT, BOWL_OPENING_EMAIL_SUBJECT } from "@/lib/bowl-opening-announcement.js";
import { reminderDestinationPath } from "@/lib/reminder-push.js";
import type { EmailArtworkOptions } from "@/lib/email-artwork-options";

// What a reminder email says: its HTML, the recap pictures in it, and the Bowl Pool invitations' words. Sending is src/lib/email-reminders.ts.

export type Reminder = {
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

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);
}

export const siteUrl = "https://pickemjb.vercel.app";

function survivorIsStillRunning(snapshot: unknown) {
  if (!snapshot || typeof snapshot !== "object" || !("kind" in snapshot) || snapshot.kind !== "weekly_recap" || !("survivor" in snapshot)) return false;
  const survivor = snapshot.survivor;
  return Boolean(survivor && typeof survivor === "object" && (("in" in survivor && typeof survivor.in === "number" && survivor.in > 1) || ("championCrownedInRecapWeek" in survivor && survivor.championCrownedInRecapWeek === true)));
}

export function playoffEliminationCopy(snapshot: unknown) {
  if (!snapshot || typeof snapshot !== "object" || !("kind" in snapshot) || snapshot.kind !== "playoff_day_recap" || !("eliminatedToday" in snapshot) || !Array.isArray(snapshot.eliminatedToday) || snapshot.eliminatedToday.length === 0) return "";
  const names = snapshot.eliminatedToday.filter((name): name is string => typeof name === "string");
  if (!names.length) return "";
  return `Eliminated from Pick'em today: ${names.join(", ")}.`;
}

export function playoffChampionCopy(snapshot: unknown) {
  if (!snapshot || typeof snapshot !== "object" || !("kind" in snapshot) || snapshot.kind !== "playoff_day_recap" || !("championsCrowned" in snapshot) || !Array.isArray(snapshot.championsCrowned)) return "";
  const names = snapshot.championsCrowned.filter((name): name is string => typeof name === "string");
  if (!names.length) return "";
  return names.length === 1
    ? `Congratulations, ${names[0]} — Pick'em Champion!`
    : `Congratulations to our Pick'em co-champions: ${names.join(", ")}!`;
}

/** The Bowl recap's "N entries remain." line, once two thirds of the bowls are done; empty before then and on older recaps. */
export function bowlRemainingLine(snapshot: unknown) {
  if (!snapshot || typeof snapshot !== "object" || !("kind" in snapshot) || snapshot.kind !== "bowl_daily_recap" || !("remainingNote" in snapshot) || typeof snapshot.remainingNote !== "string") return "";
  return snapshot.remainingNote;
}

export function bowlRecapCopy(snapshot: unknown) {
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
  // Its height too when known, so the mail app holds the space while it loads (owner, 2026-12-15).
  const height = artworkShownHeight(source, width);
  return `<a href="${href}" style="display:block;color:#007e72;text-decoration:none"><img alt="${escapeHtml(alt)}" src="${source}" width="${width}"${height ? ` height="${height}"` : ""} style="${style}"></a>`;
}

/** The invitation messages' saved words (the opening announcement and the last call): the introduction and the steps under "How it works". Anything else is not one. */
function bowlOpeningWords(snapshot: unknown): { intro: string; steps: string[] } | null {
  if (!snapshot || typeof snapshot !== "object" || !("kind" in snapshot) || (snapshot.kind !== "bowl_pool_open" && snapshot.kind !== "bowl_pool_last_call")) return null;
  const { intro, steps } = snapshot as { intro?: unknown; steps?: unknown };
  return typeof intro === "string" && Array.isArray(steps) && steps.every((step) => typeof step === "string") ? { intro, steps: steps as string[] } : null;
}

/** The email subject of an invitation message: the opening announcement's, or the last call's. */
export const bowlInvitationSubject = (reminder: Reminder) => reminder.category === "bowl_pool_last_call" ? BOWL_LAST_CALL_EMAIL_SUBJECT : BOWL_OPENING_EMAIL_SUBJECT;
export const isBowlInvitation = (reminder: Reminder) => reminder.category === "bowl_pool_open" || reminder.category === "bowl_pool_last_call";

export function bowlOpeningText(reminder: Reminder) {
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
  const remainingLine = bowlRemainingLine(reminder.recap_snapshot);
  const remainingBlock = remainingLine ? `<p style="color:#78716c;font:13px/1.4 Arial,sans-serif;margin:8px 0 0">${escapeHtml(remainingLine)}</p>` : "";
  const bowlBlock = bowlCopy ? `<p style="background:#f8fafc;border-left:4px solid #475569;color:#1e293b;font:700 14px/1.5 Arial,sans-serif;margin:20px 0 0;padding:12px 14px">${escapeHtml(bowlCopy)}</p>` : "";
  return `<main style="box-sizing:border-box;width:100%;background:#fffdf8;color:#171719;font-family:Georgia,serif;max-width:600px;margin:0 auto;padding:24px"><p style="font:700 12px Arial,sans-serif;letter-spacing:.16em;color:#475569;margin:0 0 8px">JOE BARR MEMORIAL ${reminder.category.startsWith("bowl_") ? "BOWL POOL" : "PICK'EM"}</p><h1 style="font-size:24px;line-height:1.15;margin:0 0 14px">${escapeHtml(reminder.title)}</h1><p style="font:16px/1.45 Arial,sans-serif;margin:0">${escapeHtml(opening?.intro ?? reminder.body)}</p>${openingBlock}${championBlock}${eliminationBlock}${bowlBlock}${recapImages}${remainingBlock}<p style="margin:20px 0 0"><a href="${destination}" style="display:inline-block;background:#007e72;border-radius:6px;color:#fff;padding:12px 18px;text-decoration:none;font:700 15px Arial,sans-serif">${callToAction}</a></p><hr style="border:0;border-top:1px solid #d6d3d1;margin:24px 0 14px"><p style="font:12px/1.5 Arial,sans-serif;color:#57534e;margin:0">Only winners count; pushes and ties are losers.</p><p style="font:12px/1.5 Arial,sans-serif;color:#57534e;margin:8px 0 0"><a href="${siteUrl}/profile" style="color:#57534e">Change your choices in Notifications.</a></p></main>`;
}
