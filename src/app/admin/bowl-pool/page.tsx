"use client";

import dynamic from "next/dynamic";

const BowlPoolReadiness = dynamic(() => import("@/components/bowl-pool-readiness"));
const BowlPoolLines = dynamic(() => import("@/components/bowl-pool-lines"));
const BowlPoolExceptions = dynamic(() => import("@/components/bowl-pool-exceptions"));

/** The Bowl Pool on the control desk (owner, 2026-12-02): readiness, the lines to set and fixing a bowl. */
export default function BowlPoolAdminPage() {
  return <div className="cd-page">
    <BowlPoolReadiness />
    <BowlPoolLines />
    <BowlPoolExceptions />
  </div>;
}
