import { supabaseAdmin } from "@/lib/supabase-admin";
import { sendPushToPlayers } from "@/lib/player-push";
import { noteOperationalWarning } from "@/lib/operational-warnings";

export type WatchdogSignal = { key: string; severity: "critical" | "warning"; title: string; detail: string };

/** A phone notification shows a few lines; the full wording is in the email and on the Commissioner Desk. */
const PHONE_BODY_LIMIT = 180;

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);
}

const REPEAT_NOTE = "A critical alert is sent again after 1 hour and after 3 hours while the problem stays open; a warning is sent once per incident.";

async function emailCommissioners(signal: WatchdogSignal, recipients: string[], reminder = false) {
  const key = process.env.BREVO_API_KEY;
  const sender = process.env.BREVO_SENDER_EMAIL;
  if (!key || !sender) throw new Error("Commissioner alert email is not configured.");
  if (!recipients.length) throw new Error("No commissioner notification email is configured.");
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({
      sender: { name: "Joe Barr Pick'em Watchdog", email: sender },
      to: recipients.map((email) => ({ email })),
      subject: `[Pick'em ${reminder ? "still needs you" : "action needed"}] ${signal.title}`,
      htmlContent: `<main style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:24px"><h1>${escapeHtml(signal.title)}</h1><p>${escapeHtml(signal.detail)}</p><p><a href="https://pickemjb.vercel.app/admin">Open Commissioner Desk</a></p><p style="color:#57534e;font-size:12px">${reminder ? "Still open. " : ""}${REPEAT_NOTE}</p></main>`,
      textContent: `${signal.title}\n\n${signal.detail}\n\nOpen Commissioner Desk: https://pickemjb.vercel.app/admin\n\n${reminder ? "Still open. " : ""}${REPEAT_NOTE}`,
      tags: ["pickem-watchdog", signal.key],
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Commissioner alert email was rejected (${response.status}).`);
  return recipients.length;
}

/** The same alert on the Commissioner's phone(s). A Commissioner who has not turned notifications on has no devices, which is not a failure. */
async function phoneCommissioners(signal: WatchdogSignal, playerIds: string[], reminder = false) {
  const detail = `${signal.title}. ${signal.detail}`;
  const result = await sendPushToPlayers(playerIds, {
    title: reminder ? "Pick'em still needs you" : "Pick'em action needed",
    body: detail.length > PHONE_BODY_LIMIT ? `${detail.slice(0, PHONE_BODY_LIMIT - 1)}…` : detail,
    url: "/admin",
    // A reminder gets its own tag: under the first alert's tag a phone would swap it in silently, with no sound.
    tag: reminder ? `watchdog-${signal.key}-again-${Date.now()}` : `watchdog-${signal.key}`,
  });
  if (result.devices > 0 && result.sent === 0) throw new Error("The Commissioner's phone alert could not be delivered to any device.");
  return result.sent;
}

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Tells the Commissioner about a new incident by email and on their phone, each on its own so either can fail alone. The alert counts as delivered when
 * either got through; the one that failed is raised as a warning (Commissioner → Recent warnings) so a lapsed Brevo key or a dead phone subscription is
 * noticed. Only when both fail does this throw, and the watchdog then retries the alert.
 */
export async function notifyCommissioners(signal: WatchdogSignal, { reminder = false }: { reminder?: boolean } = {}) {
  const { data: commissioners, error } = await supabaseAdmin.from("players").select("id, notification_email").eq("active", true).eq("is_commissioner", true);
  if (error) throw new Error("Commissioner alert recipients could not be loaded.");
  const emails = [...new Set((commissioners ?? []).map((player) => player.notification_email).filter(Boolean))] as string[];
  const playerIds = (commissioners ?? []).map((player) => player.id);

  const [email, phone] = await Promise.allSettled([emailCommissioners(signal, emails, reminder), phoneCommissioners(signal, playerIds, reminder)]);
  const emailSent = email.status === "fulfilled";
  const phoneSent = phone.status === "fulfilled" && phone.value > 0;
  if (email.status === "rejected") await noteOperationalWarning("watchdog", "A watchdog alert email could not be sent.", { signalKey: signal.key, reason: reasonOf(email.reason) });
  if (phone.status === "rejected") await noteOperationalWarning("watchdog", "A watchdog alert phone notification could not be sent.", { signalKey: signal.key, reason: reasonOf(phone.reason) });
  if (email.status === "rejected" && !phoneSent) throw email.reason instanceof Error ? email.reason : new Error(reasonOf(email.reason));
  return emailSent ? email.value : phone.status === "fulfilled" ? phone.value : 0;
}

/**
 * The Commissioner's Tuesday note (autopilot): the week's verdict and one line per part, by email, and the short version on their phone. Sent like
 * an alert (either way getting through counts as sent), but it is a report, not an alarm: "Pick'em weekly note" rather than "action needed".
 */
/** `kind` names the message (the weekly note by default, or the free-limit warning): its subject tag, footer and phone tag. */
const NOTE_KINDS = {
  weekly: { subject: "Pick'em weekly note", footer: "Sent every Tuesday morning in season. A real problem never waits for it: the watchdog tells you at once.", tag: "weekly-note", mailTag: "pickem-weekly-note" },
  limits: { subject: "Pick'em free limits", footer: "Sent once a month for an account past 80% of its free limit. Nothing paid is ever turned on.", tag: "free-limits", mailTag: "pickem-free-limits" },
  bowlCorrection: { subject: "Bowl Pool score correction", footer: "Sent when ESPN changes a bowl final the pool already graded. Nothing changes until you choose on the Bowl Pool page.", tag: "bowl-score-correction", mailTag: "pickem-bowl-score-correction" },
  correction: { subject: "Pick'em score correction", footer: "Sent when ESPN changes a final the pool already graded. Nothing changes until you choose on Game day.", tag: "score-correction", mailTag: "pickem-score-correction" },
  readiness: { subject: "Pick'em Week 1 readiness", footer: "Sent a week before Week 1's first line lock, and again the day before when something needed fixing. The checks only read; nothing is changed.", tag: "week-one-readiness", mailTag: "pickem-week-one-readiness" },
} as const;

/** Each note's footer line, for a note that lays out its own email (the weekly note). */
export const NOTE_FOOTERS = { weekly: NOTE_KINDS.weekly.footer } as const;

export async function noteCommissioners(note: { verdict: string; lines: string[]; pushBody: string; kind?: keyof typeof NOTE_KINDS; /** the email laid out by the note itself (the weekly note); otherwise the plain list */ html?: string }) {
  const kind = NOTE_KINDS[note.kind ?? "weekly"];
  const { data: commissioners, error } = await supabaseAdmin.from("players").select("id, notification_email").eq("active", true).eq("is_commissioner", true);
  if (error) throw new Error("Commissioner note recipients could not be loaded.");
  const emails = [...new Set((commissioners ?? []).map((player) => player.notification_email).filter(Boolean))] as string[];
  const playerIds = (commissioners ?? []).map((player) => player.id);

  const email = (async () => {
    const key = process.env.BREVO_API_KEY;
    const sender = process.env.BREVO_SENDER_EMAIL;
    if (!key || !sender) throw new Error("Commissioner note email is not configured.");
    if (!emails.length) throw new Error("No commissioner notification email is configured.");
    const items = note.lines.map((line) => `<li style="margin:4px 0">${escapeHtml(line)}</li>`).join("");
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        sender: { name: "Joe Barr Pick'em", email: sender },
        to: emails.map((address) => ({ email: address })),
        subject: `[${kind.subject}] ${note.verdict}`,
        htmlContent: note.html ?? `<main style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:24px"><h1 style="font-size:20px">${escapeHtml(note.verdict)}</h1><ul style="list-style:none;padding:0">${items}</ul><p><a href="https://pickemjb.vercel.app/admin">Open the Commissioner Desk</a></p><p style="color:#57534e;font-size:12px">${escapeHtml(kind.footer)}</p></main>`,
        textContent: `${note.verdict}\n\n${note.lines.join("\n")}\n\nCommissioner Desk: https://pickemjb.vercel.app/admin`,
        tags: [kind.mailTag],
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`The Commissioner note email was rejected (${response.status}).`);
    return emails.length;
  })();
  const phone = sendPushToPlayers(playerIds, {
    title: `Pick'em: ${note.verdict}`,
    body: note.pushBody.length > PHONE_BODY_LIMIT ? `${note.pushBody.slice(0, PHONE_BODY_LIMIT - 1)}…` : note.pushBody,
    url: "/admin",
    tag: kind.tag,
  });
  const [mail, push] = await Promise.allSettled([email, phone]);
  const phoneSent = push.status === "fulfilled" && push.value.sent > 0;
  if (mail.status === "rejected") await noteOperationalWarning("watchdog", "The Commissioner's weekly note email could not be sent.", { reason: reasonOf(mail.reason) });
  if (push.status === "rejected") await noteOperationalWarning("watchdog", "The Commissioner's weekly note phone notification could not be sent.", { reason: reasonOf(push.reason) });
  if (mail.status === "rejected" && !phoneSent) throw mail.reason instanceof Error ? mail.reason : new Error(reasonOf(mail.reason));
  return mail.status === "fulfilled" ? mail.value : push.status === "fulfilled" ? push.value.sent : 0;
}
