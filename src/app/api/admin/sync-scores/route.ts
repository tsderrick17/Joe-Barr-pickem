import { NextRequest, NextResponse } from "next/server";
import { syncFinalScores } from "@/lib/sync-final-scores";
import { AutomationAlreadyRunningError, runWithAutomationLease } from "@/lib/automation-execution-lease";
import { commissionerAccess } from "@/lib/require-commissioner";
import { accessDenied } from "@/lib/access-response";
import { supabaseAdmin } from "@/lib/supabase-admin";

// Vercel's limit on Hobby with Fluid compute; the job's own deadline (automation-execution-lease.ts) is shorter, so it stops cleanly first.
export const maxDuration = 300;

export async function POST(request: NextRequest) {
  const commissionerResult = await commissionerAccess(request);
  if (!commissionerResult.ok) return accessDenied(commissionerResult);

  try {
    const result = await runWithAutomationLease("scores", () =>
      syncFinalScores({ bypassProviderCooldown: true }),
    );
    return NextResponse.json({
      message:
        result.weekRollover.action === "completed"
          ? "Weekly handoff completed."
          : result.weekRollover.action === "activated"
            ? `${result.weekRollover.currentWeek} is now active.`
            : result.providerChecked
              ? "Final score check completed."
              : "No games are ready for a final score check yet.",
      ...result,
    });
  } catch (error) {
    if (error instanceof AutomationAlreadyRunningError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "The final score check failed." },
      { status: 500 },
    );
  }
}

export async function GET(request: NextRequest) {
  const commissionerResult = await commissionerAccess(request);
  if (!commissionerResult.ok) return accessDenied(commissionerResult);

  const { data: latestRun, error } = await supabaseAdmin
    .from("sync_runs")
    .select("status, started_at, completed_at, details, error_message")
    .eq("job_type", "scores")
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: "The latest score check could not be loaded." }, { status: 500 });
  }

  return NextResponse.json({ latestRun });
}
