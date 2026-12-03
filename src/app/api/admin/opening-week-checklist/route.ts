import { NextRequest, NextResponse } from "next/server";
import { loadOpeningWeekChecklist, OpeningWeekReadError } from "@/lib/opening-week-load";
import { commissionerAccess } from "@/lib/require-commissioner";
import { accessDenied } from "@/lib/access-response";

export async function GET(request: NextRequest) {
  const commissionerResult = await commissionerAccess(request);
  if (!commissionerResult.ok) return accessDenied(commissionerResult);

  try {
    const { automationAvailable, status, checks } = await loadOpeningWeekChecklist();
    return NextResponse.json({ checkedAt: new Date().toISOString(), automationAvailable, status, checks });
  } catch (error) {
    const message = error instanceof OpeningWeekReadError ? error.message : "The opening-week checklist could not read the current records.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
