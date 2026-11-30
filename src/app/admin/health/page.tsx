"use client";

import dynamic from "next/dynamic";
import GradingDashboard from "@/components/grading-dashboard";
import HealthBoard from "@/components/commissioner/health-board";

const SentryVerification = dynamic(() => import("@/components/sentry-verification"));
const PlayerSignInHardening = dynamic(() => import("@/components/player-sign-in-hardening"));
const WeeklyNotePreview = dynamic(() => import("@/components/commissioner/weekly-note-preview"));

/** Health: one verdict (the watchdog and the automation together), what runs by itself, this week's warnings, the activity log, then the tools. */
export default function HealthPage() {
  return <HealthBoard log={<GradingDashboard view="log" />} tools={<><WeeklyNotePreview /><SentryVerification /><PlayerSignInHardening /></>} />;
}
