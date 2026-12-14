"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { SPOKES, spokeIndexForPath } from "@/lib/commissioner-wheel.js";
import { CommissionerStatusProvider, useCommissionerStatus } from "@/components/commissioner/commissioner-status";
import { Medallion, type SpokeState } from "@/components/commissioner/wheel-parts";
import CommissionerDial from "@/components/commissioner/commissioner-dial";
import { useCommissionerInPlace } from "@/components/commissioner/commissioner-nav";


/** The page's title: its medallion, its name with the felt underline, and one line on what it holds. Focus lands here on arrival. */
export function PageHead({ index }: { index: number }) {
  const spoke = SPOKES[index];
  const { spokes } = useCommissionerStatus();
  const status = spokes[spoke.key] as { state: SpokeState; count: number; line?: string };
  const heading = useRef<HTMLHeadingElement | null>(null);
  const inPlace = useCommissionerInPlace();   // in the clubhouse's drop-down the tab keeps the clubhouse's title
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    if (!inPlace) document.title = `${spoke.name} · Commissioner`;
  }, [spoke.name, inPlace]);
  return <div className="cw-page-head">
    <span className="cw-badge"><Medallion icon={spoke.icon} state={status.state} /></span>
    <div>
      <h1 ref={heading} tabIndex={-1}>{spoke.name}</h1>
      <p>{status.line ?? spoke.line}</p>
    </div>
  </div>;
}

/** The pages already on the control desk (owner, 2026-11-29); the rest follow one by one, until every Commissioner page is. */
const DESK_PAGES = new Set(["health", "gameday", "messages", "players", "bowl", "season", "limits", "odds", "stats", "workshop"]);

function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const index = spokeIndexForPath(pathname);
  const { map, failed } = useCommissionerStatus();

  useEffect(() => { if (index < 0) document.title = "Commissioner"; }, [index]);

  const desk = index >= 0 && DESK_PAGES.has(SPOKES[index].key);
  return <div className={`cw-shell ${index >= 0 ? "has-dial" : ""}${desk ? " cw-desk" : ""}`} data-status={map || failed ? "ready" : "loading"}>
    <header className="cw-top">
      <div className="cw-top-in">
        <div><small>Commissioner</small><b>Operations</b></div>
      </div>
    </header>
    <main className="cw-main">
      {index >= 0 ? <PageHead index={index} key={index} /> : null}
      {children}
    </main>
    {index >= 0 ? <CommissionerDial current={index} /> : null}
  </div>;
}

/**
 * Every Commissioner page sits inside this: the bar, the page's title, and the dial along the bottom. (The Handbook is retired: the pool's
 * constitution is the clubhouse's rule book now, owner 2026-11-29.)
 */
export default function CommissionerShell({ children }: { children: ReactNode }) {
  return <CommissionerStatusProvider><Shell>{children}</Shell></CommissionerStatusProvider>;
}
