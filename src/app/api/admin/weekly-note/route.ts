import { NextRequest, NextResponse } from "next/server";
import { checkAutomationHealth } from "@/lib/automation-health";
import { commissionerAccess } from "@/lib/require-commissioner";
import { accessDenied } from "@/lib/access-response";
import { sendWeeklyCommissionerNote } from "@/lib/weekly-commissioner-note-send";

/**
 * Sends the Commissioner this week's Tuesday note now, as a preview (Health → Weekly note). It reads the same week and says the same things, but it
 * is not recorded as the week's note, so Tuesday's still comes.
 */
export async function POST(request: NextRequest) {
  const access = await commissionerAccess(request);
  if (!access.ok) return accessDenied(access);
  try {
    const health = await checkAutomationHealth(new Date()).catch(() => null);
    const sent = await sendWeeklyCommissionerNote(new Date(), health?.providerAllowance ?? null);
    return NextResponse.json({ message: `Sent: “${sent.verdict}”. Check your email and phone.` });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "The weekly note could not be sent." }, { status: 500 });
  }
}
