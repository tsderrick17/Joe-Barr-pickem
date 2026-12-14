"use client";

import CommissionerWheel from "@/components/commissioner/commissioner-wheel";
import { CommissionerStatusProvider } from "@/components/commissioner/commissioner-status";
import { LabTreasurer } from "@/components/lab/lab-treasurer";

/**
 * The Commissioner's wheel, dropped down from the top of the clubhouse (owner, 2026-12-13: the Commissioner and Treasurer "should just appear
 * in the clubhouse by coming down from the top ... not on a separate tab"). Only the wheel: a spoke still opens its page on its own.
 */
export function ClubCommissioner() {
  return <CommissionerStatusProvider>
    <div className="cw-shell cw-desk club-drop">
      <header className="club-drop-head"><small>Commissioner</small><b>Operations</b></header>
      <CommissionerWheel />
    </div>
  </CommissionerStatusProvider>;
}

/** The Treasurer's page, dropped down the same way: the try-out with sample players for now (nothing is saved), for the Commissioner only. */
export function ClubTreasurer() {
  return <div className="cw-shell cw-desk club-drop">
    <header className="club-drop-head"><small>Treasurer</small><b>Who has paid</b></header>
    <LabTreasurer />
  </div>;
}
