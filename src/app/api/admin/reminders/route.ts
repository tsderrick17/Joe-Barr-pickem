import { NextRequest, NextResponse } from "next/server";
import { commissionerAccess } from "@/lib/require-commissioner";
import { accessDenied } from "@/lib/access-response";
import { supabaseAdmin } from "@/lib/supabase-admin";

const REMINDER_COLUMNS = "id, category, audience, title, body, scheduled_for, status, suppression_reason, sent_at, cancelled_at, created_at, email_reminder_deliveries(status)";
const UPCOMING_LIMIT = 200;
const HANDLED_LIMIT = 60;

export async function GET(request: NextRequest) {
  const commissionerResult = await commissionerAccess(request);
  if (!commissionerResult.ok) return accessDenied(commissionerResult);
  // Two lists, not one: a Bowl Pool season schedules 50+ messages weeks ahead, and one "newest 50" list filled up with them, so the
  // Commissioner saw "Sent · 0" and no delivery problems while messages were going out (2026-12-16). Every message still to go out,
  // soonest first, and the most recent ones already handled.
  const [upcoming, handled] = await Promise.all([
    supabaseAdmin.from("push_reminders").select(REMINDER_COLUMNS).in("status", ["scheduled", "sending"])
      .order("scheduled_for", { ascending: true }).limit(UPCOMING_LIMIT),
    supabaseAdmin.from("push_reminders").select(REMINDER_COLUMNS).not("status", "in", "(scheduled,sending)")
      .order("scheduled_for", { ascending: false }).limit(HANDLED_LIMIT),
  ]);
  if (upcoming.error || handled.error) return NextResponse.json({ error: "Reminder history could not be loaded." }, { status: 500 });
  const reminders = [...(upcoming.data ?? []), ...(handled.data ?? [])];

  return NextResponse.json({
    reminders: reminders.map((reminder) => {
      const emailDeliveries = (reminder.email_reminder_deliveries ?? []) as Array<{ status: string }>;
      return {
        id: reminder.id,
        category: reminder.category,
        audience: reminder.audience,
        title: reminder.title,
        body: reminder.body,
        scheduledFor: reminder.scheduled_for,
        status: reminder.status,
        suppressionReason: reminder.suppression_reason,
        sentAt: reminder.sent_at,
        cancelledAt: reminder.cancelled_at,
        createdAt: reminder.created_at,
        emailDelivered: emailDeliveries.filter((delivery) => delivery.status === "sent").length,
        emailFailed: emailDeliveries.filter((delivery) => delivery.status === "failed").length,
        emailSuppressed: emailDeliveries.filter((delivery) => delivery.status === "suppressed").length,
      };
    }),
  });
}
