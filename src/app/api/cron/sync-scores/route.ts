import { NextRequest, NextResponse } from "next/server";
import { syncFinalScores } from "@/lib/sync-final-scores";
import { skipOutsideSeason } from "@/lib/off-season-gate";
import { AutomationAlreadyRunningError, runWithAutomationLease } from "@/lib/automation-execution-lease";
import { recordNextScoreWork } from "@/lib/score-worker-schedule";

// Vercel's limit on Hobby with Fluid compute; the job's own deadline (automation-execution-lease.ts) is shorter, so it stops cleanly first.
export const maxDuration = 300;

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret) {
    return NextResponse.json(
      { error: "The automation secret is not configured." },
      { status: 500 },
    );
  }

  if (request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json(
      { error: "Unauthorized automation request." },
      { status: 401 },
    );
  }

  const idle = await skipOutsideSeason("season");
  if (idle) return idle;

  try {
    const nfl = await runWithAutomationLease("scores", syncFinalScores);
    // The database gate wakes the worker again at its next time-based duty (week handoff, Survivor deadline, playoff day).
    const nextDueAt = await recordNextScoreWork(nfl.weekRollover);
    return NextResponse.json({ success: true, nfl, nextDueAt });
  } catch (error) {
    if (error instanceof AutomationAlreadyRunningError) {
      return NextResponse.json({ success: true, skipped: true, message: error.message });
    }
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "The score sync failed." },
      { status: 500 },
    );
  }
}
