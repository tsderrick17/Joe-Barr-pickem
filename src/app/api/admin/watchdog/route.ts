import { NextRequest, NextResponse } from "next/server";
import { AutomationAlreadyRunningError, runWithAutomationLease } from "@/lib/automation-execution-lease";
import { getWatchdogStatus, runAutomationWatchdog } from "@/lib/automation-watchdog";
import { getRecentOperationalWarnings } from "@/lib/watchdog-status";
import { commissionerAccess } from "@/lib/require-commissioner";
import { accessDenied } from "@/lib/access-response";

// Vercel's limit on Hobby with Fluid compute; the job's own deadline (automation-execution-lease.ts) is shorter, so it stops cleanly first.
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  const commissionerResult = await commissionerAccess(request);
  if (!commissionerResult.ok) return accessDenied(commissionerResult);
  try {
    const [status, warnings] = await Promise.all([getWatchdogStatus(), getRecentOperationalWarnings()]);
    return NextResponse.json({ ...status, warnings });
  }
  catch { return NextResponse.json({ error: "Watchdog status could not be loaded." }, { status: 500 }); }
}
export async function POST(request: NextRequest) {
  const commissionerResult = await commissionerAccess(request);
  if (!commissionerResult.ok) return accessDenied(commissionerResult);
  try { return NextResponse.json({ success: true, ...(await runWithAutomationLease("watchdog", runAutomationWatchdog)) }); }
  catch (error) {
    if (error instanceof AutomationAlreadyRunningError) return NextResponse.json({ success: true, skipped: true, message: error.message });
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Watchdog check failed." }, { status: 500 });
  }
}
