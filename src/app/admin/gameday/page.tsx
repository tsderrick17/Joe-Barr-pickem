"use client";

import dynamic from "next/dynamic";
import { useCommissionerGo } from "@/components/commissioner/commissioner-nav";
import CommissionerOperationsMap from "@/components/commissioner-operations-map";
import GradingDashboard from "@/components/grading-dashboard";
import { Plate } from "@/components/commissioner/desk-kit";

const FinalScoreReconciliation = dynamic(() => import("@/components/final-score-reconciliation"));
const GameExceptions = dynamic(() => import("@/components/game-exceptions"));
const ScoreCorrections = dynamic(() => import("@/components/score-corrections"));
const ScheduleReviews = dynamic(() => import("@/components/schedule-reviews"));
const AutomationPreflight = dynamic(() => import("@/components/automation-preflight"));
const LineLockChecker = dynamic(() => import("@/components/line-lock-checker"));
const ScoreSyncChecker = dynamic(() => import("@/components/score-sync-checker"));

/**
 * Game day on the control desk (owner, 2026-11-30): where the pool stands, this week's gauges, the games, what comes next, then fixing a game and
 * the checks and manual runs. Every read and every switch is the one the page had before.
 */
export default function GameDayPage() {
  const go = useCommissionerGo();
  return <div className="cd-page">
    <CommissionerOperationsMap onOpenWorkspace={() => go("/admin/season")} />
    <GradingDashboard view="today" />
    <ScoreCorrections />
    <ScheduleReviews />
    <GameExceptions />
    <Plate info="For when a scheduled lock or score check needs checking. Each uses the same rules and safeguards as the automation." label="Checks and manual runs" title="Checks and manual runs">
      <ul className="cd-list">
        <AutomationPreflight />
        <LineLockChecker />
        <ScoreSyncChecker />
        <FinalScoreReconciliation />
      </ul>
    </Plate>
  </div>;
}
