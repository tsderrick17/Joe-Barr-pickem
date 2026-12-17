"use client";

import dynamic from "next/dynamic";

const BowlPoolReadiness = dynamic(() => import("@/components/bowl-pool-readiness"));
const BowlPoolLines = dynamic(() => import("@/components/bowl-pool-lines"));
const BowlPoolExceptions = dynamic(() => import("@/components/bowl-pool-exceptions"));
const ScoreCorrections = dynamic(() => import("@/components/score-corrections"));

/** The Bowl Pool on the control desk (owner, 2026-12-02): readiness, a bowl final ESPN changed (only while one waits), the lines to set and fixing a bowl. */
export default function BowlPoolAdminPage() {
  return <div className="cd-page">
    <BowlPoolReadiness />
    <ScoreCorrections endpoint="/api/admin/bowl-pool/score-corrections" pools="Bowl Pool" />
    <BowlPoolLines />
    <BowlPoolExceptions />
  </div>;
}
