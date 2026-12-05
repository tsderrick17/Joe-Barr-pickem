"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { chatShownOn } from "@/lib/pool-chat-pages.js";

// The chat is the last thing a page loads (owner, 2026-12-05): its code is fetched only once the page itself has
// finished loading and the phone has a free moment, so the games, picks and standings never wait on it.
const PoolChatDock = dynamic(() => import("@/components/pool-chat-dock"), { ssr: false });

function afterPageSettles(run: () => void) {
  let idle: number | undefined;
  let timer: number | undefined;
  const schedule = () => {
    if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(run, { timeout: 2000 });
    else timer = window.setTimeout(run, 200);
  };
  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule, { once: true });
  return () => {
    window.removeEventListener("load", schedule);
    if (idle !== undefined) window.cancelIdleCallback(idle);
    if (timer !== undefined) window.clearTimeout(timer);
  };
}

export default function PoolChatLater() {
  const pathname = usePathname();
  const [ready, setReady] = useState(false);
  useEffect(() => (ready ? undefined : afterPageSettles(() => setReady(true))), [ready]);
  if (!ready || !chatShownOn(pathname)) return null;
  return <PoolChatDock />;
}
