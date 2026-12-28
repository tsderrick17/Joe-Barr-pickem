"use client";

import dynamic from "next/dynamic";
import { useCallback, useState, type ComponentType, type MouseEvent, useEffect } from "react";
import CommissionerWheel from "@/components/commissioner/commissioner-wheel";
import { CommissionerInPlace } from "@/components/commissioner/commissioner-nav";
import { PageHead } from "@/components/commissioner/commissioner-shell";
import { CommissionerStatusProvider } from "@/components/commissioner/commissioner-status";
import { TreasurerDesk, type PaidOut } from "@/components/lab/lab-treasurer";
import { fetchWithSession } from "@/lib/auth-session";
import type { TreasurerPlayer, TreasurerPool } from "@/lib/lab-treasurer.js";
import { SPOKES } from "@/lib/commissioner-wheel.js";

// Each spoke's page, loaded only when it is opened.
const PAGES: Record<string, ComponentType> = {
  gameday: dynamic(() => import("@/app/admin/gameday/page")),
  health: dynamic(() => import("@/app/admin/health/page")),
  messages: dynamic(() => import("@/app/admin/reminders/page")),
  players: dynamic(() => import("@/app/admin/players/page")),
  bowl: dynamic(() => import("@/app/admin/bowl-pool/page")),
  season: dynamic(() => import("@/app/admin/season/page")),
  stats: dynamic(() => import("@/app/admin/stats/page")),
  odds: dynamic(() => import("@/app/admin/odds/page")),
  limits: dynamic(() => import("@/app/admin/limits/page")),
  workshop: dynamic(() => import("@/app/admin/workshop/page")),
};

/**
 * The Commissioner's wheel, dropped down from the top of the clubhouse (owner, 2026-12-13: the Commissioner and Treasurer "should just appear
 * in the clubhouse by coming down from the top ... not on a separate page"). A spoke opens its page in the same drop-down, and "Wheel" goes
 * back; any other Commissioner address (the Workshop's Lab) still opens on its own.
 */
export function ClubCommissioner() {
  const [open, setOpen] = useState<number>(-1);
  const go = useCallback((href: string) => {
    const path = href.split(/[?#]/)[0];
    const index = SPOKES.findIndex((spoke) => spoke.href === path);
    if (index >= 0) setOpen(index);
    else window.location.assign(href);
  }, []);
  // A link inside to a spoke's page opens it here rather than leaving the clubhouse.
  const onClickCapture = (event: MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
    const path = link?.getAttribute("href")?.split(/[?#]/)[0];
    const index = SPOKES.findIndex((spoke) => spoke.href === path);
    if (index < 0) return;
    event.preventDefault();
    setOpen(index);
  };
  const spoke = open >= 0 ? SPOKES[open] : null;
  const Page = spoke ? PAGES[spoke.key] : null;
  return <CommissionerInPlace.Provider value={go}>
    <CommissionerStatusProvider>
      <div className="cw-shell cw-desk club-drop" onClickCapture={onClickCapture}>
        <header className="club-drop-head">
          <div><small>Commissioner</small><b>Operations</b></div>
          {spoke ? <button className="club-drop-back" onClick={() => setOpen(-1)} type="button"><span aria-hidden="true">‹</span> Wheel</button> : null}
        </header>
        {spoke && Page ? <div className="cw-main club-drop-page" key={spoke.key}><PageHead index={open} /><Page /></div> : <CommissionerWheel />}
      </div>
    </CommissionerStatusProvider>
  </CommissionerInPlace.Provider>;
}

/** The Treasurer's page, dropped down the same way, for the treasurer and the Commissioner. Each tick is saved as it is made. */
export function ClubTreasurer() {
  const [page, setPage] = useState<{ book: TreasurerPlayer[]; paidOut: PaidOut } | null>(null);
  const [problem, setProblem] = useState("");
  const load = useCallback(async () => {
    try {
      const response = await fetchWithSession("/api/treasurer");
      const body = await response.json() as { book: TreasurerPlayer[]; paidOut: PaidOut; error?: string };
      if (!response.ok) throw new Error(body.error);
      setPage(body);
    } catch {
      setProblem("The Treasurer's book could not be read. Close this and try again.");
    }
  }, []);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);
  // The box ticks at once; if the save fails, the book is read again so it shows what is really kept.
  const save = async (tick: { playerId?: string; pool: TreasurerPool; ticked: boolean }) => {
    setProblem("");
    try {
      const response = await fetchWithSession("/api/treasurer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(tick) });
      if (!response.ok) throw new Error();
    } catch {
      setProblem("That tick was not saved. Please try again.");
      void load();
    }
  };
  return <div className="cw-shell cw-desk club-drop">
    <header className="club-drop-head"><div><small>Treasurer</small><b>Who has paid</b></div></header>
    {problem ? <p className="cd-page" role="alert">{problem}</p> : null}
    {page ? <TreasurerDesk
      book={page.book}
      onPaidOut={(pool) => {
        const ticked = !page.paidOut[pool];
        setPage({ ...page, paidOut: { ...page.paidOut, [pool]: ticked } });
        void save({ pool, ticked });
      }}
      onTick={(who, pool) => {
        const ticked = !who.paid[pool];
        setPage({ ...page, book: page.book.map((player) => player.id === who.id ? { ...player, paid: { ...player.paid, [pool]: ticked } } : player) });
        void save({ playerId: who.id, pool, ticked });
      }}
      paidOut={page.paidOut}
    /> : problem ? null : <p className="cd-page" role="status">Opening the book…</p>}
  </div>;
}
