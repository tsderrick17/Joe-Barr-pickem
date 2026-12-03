import { NextRequest, NextResponse } from "next/server";
import { commissionerAccess } from "@/lib/require-commissioner";
import { accessDenied } from "@/lib/access-response";
import { readJsonObject } from "@/lib/request-validation";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { describeScheduleReview } from "@/lib/schedule-reviews.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Snapshot = Record<string, string | null>;

/** The NFL schedule changes waiting on the Commissioner (the importer never makes these by itself), each in words. */
export async function GET(request: NextRequest) {
  const access = await commissionerAccess(request);
  if (!access.ok) return accessDenied(access);
  const { data: reviews, error } = await supabaseAdmin.from("schedule_change_reviews")
    .select("id, review_type, detected_at, saved_snapshot, provider_snapshot").is("resolved_at", null).order("detected_at");
  if (error) return NextResponse.json({ error: "Schedule changes could not be loaded." }, { status: 500 });
  if (!reviews?.length) return NextResponse.json({ reviews: [] });
  const snaps = reviews.flatMap((review) => [review.saved_snapshot as Snapshot, review.provider_snapshot as Snapshot]);
  const teamIds = [...new Set(snaps.flatMap((snap) => [snap?.away_team_id, snap?.home_team_id]).filter(Boolean))] as string[];
  const periodIds = [...new Set(snaps.map((snap) => snap?.scoring_period_id).filter(Boolean))] as string[];
  const [teams, periods] = await Promise.all([
    supabaseAdmin.from("teams").select("id, abbreviation").in("id", teamIds),
    supabaseAdmin.from("scoring_periods").select("id, display_name").in("id", periodIds),
  ]);
  if (teams.error || periods.error) return NextResponse.json({ error: "Schedule changes could not be loaded." }, { status: 500 });
  const teamNames = new Map((teams.data ?? []).map((row) => [row.id, row.abbreviation]));
  const weekNames = new Map((periods.data ?? []).map((row) => [row.id, row.display_name]));
  return NextResponse.json({
    reviews: reviews.map((review) => ({ id: review.id, ...describeScheduleReview(review as never, teamNames, weekNames) })),
  });
}

/** Keep as is: the saved game stands, recorded, and the same provider schedule never asks again. */
export async function POST(request: NextRequest) {
  const access = await commissionerAccess(request);
  if (!access.ok) return accessDenied(access);
  const input = await readJsonObject(request);
  const reviewId = typeof input?.reviewId === "string" && UUID.test(input.reviewId) ? input.reviewId : null;
  if (!reviewId || input?.action !== "keep") return NextResponse.json({ error: "Choose a schedule change to keep as is." }, { status: 400 });
  const { error } = await supabaseAdmin.rpc("keep_schedule_as_is", { target_review_id: reviewId, reviewer_id: access.player.id });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ message: "The game stays as saved. This schedule change will not ask again." });
}
