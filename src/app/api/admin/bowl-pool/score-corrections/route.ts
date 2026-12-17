import { NextRequest, NextResponse } from "next/server";
import { commissionerAccess } from "@/lib/require-commissioner";
import { accessDenied } from "@/lib/access-response";
import { readJsonObject } from "@/lib/request-validation";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { describeOpenBowlCorrections } from "@/lib/bowl-score-correction-autopilot";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Bowl finals ESPN changed after the pool graded them (competition parity audit, 2026-12-17): each with old vs new and whose picks it changes. */
export async function GET(request: NextRequest) {
  const access = await commissionerAccess(request);
  if (!access.ok) return accessDenied(access);
  try {
    return NextResponse.json({ corrections: await describeOpenBowlCorrections() });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Bowl score corrections could not be loaded." }, { status: 500 });
  }
}

/** The Commissioner's choice: apply ESPN's final (every graded pick on the bowl regraded, in one database call) or keep the saved score. */
export async function POST(request: NextRequest) {
  const access = await commissionerAccess(request);
  if (!access.ok) return accessDenied(access);
  const input = await readJsonObject(request);
  const reviewId = typeof input?.reviewId === "string" && UUID.test(input.reviewId) ? input.reviewId : null;
  const action = input?.action === "apply" || input?.action === "keep" ? input.action : null;
  if (!reviewId || !action) return NextResponse.json({ error: "Choose a score correction and Apply or Keep as is." }, { status: 400 });
  if (action === "keep") {
    const { error } = await supabaseAdmin.rpc("keep_bowl_score_as_is", { target_review_id: reviewId, reviewer_id: access.player.id });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ message: "The saved score stands. This ESPN score will not ask again." });
  }
  const { data, error } = await supabaseAdmin.rpc("apply_bowl_score_correction_review", { target_review_id: reviewId, reviewer_id: access.player.id });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  const changed = data?.[0]?.results_changed ?? 0;
  return NextResponse.json({ message: `Final corrected. ${changed} Bowl Pool pick${changed === 1 ? "" : "s"} changed result; the standings are up to date.` });
}
