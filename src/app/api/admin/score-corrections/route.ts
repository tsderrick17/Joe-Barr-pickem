import { NextRequest, NextResponse } from "next/server";
import { commissionerAccess } from "@/lib/require-commissioner";
import { accessDenied } from "@/lib/access-response";
import { readJsonObject } from "@/lib/request-validation";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { describeOpenCorrections } from "@/lib/score-correction-autopilot";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Finals ESPN changed after the pool graded them (autopilot 5): each with old vs new and whose picks it changes. */
export async function GET(request: NextRequest) {
  const access = await commissionerAccess(request);
  if (!access.ok) return accessDenied(access);
  try {
    return NextResponse.json({ corrections: await describeOpenCorrections() });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Score corrections could not be loaded." }, { status: 500 });
  }
}

/** The Commissioner's choice: apply ESPN's final (regrades through the audited correction) or keep the saved score. */
export async function POST(request: NextRequest) {
  const access = await commissionerAccess(request);
  if (!access.ok) return accessDenied(access);
  const input = await readJsonObject(request);
  const reviewId = typeof input?.reviewId === "string" && UUID.test(input.reviewId) ? input.reviewId : null;
  const action = input?.action === "apply" || input?.action === "keep" ? input.action : null;
  if (!reviewId || !action) return NextResponse.json({ error: "Choose a score correction and Apply or Keep as is." }, { status: 400 });
  if (action === "keep") {
    const { error } = await supabaseAdmin.rpc("keep_score_as_is", { target_review_id: reviewId, reviewer_id: access.player.id });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ message: "The saved score stands. This ESPN score will not ask again." });
  }
  const { data, error } = await supabaseAdmin.rpc("apply_score_correction_review", { target_review_id: reviewId, reviewer_id: access.player.id });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  const row = data?.[0];
  return NextResponse.json({ message: `Final corrected. ${row?.ats_results_changed ?? 0} Pick'em and ${row?.survivor_results_changed ?? 0} Survivor picks were regraded; standings are up to date.` });
}
