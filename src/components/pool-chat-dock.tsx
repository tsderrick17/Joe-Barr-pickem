"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import PoolChat from "@/components/pool-chat";
import { fetchWithSession } from "@/lib/auth-session";
import { chatShownOn } from "@/lib/pool-chat-pages.js";

// The chat is shared across player-facing pool pages (which ones: pool-chat-pages.js). It loads last, through
// pool-chat-later.tsx, and asks for the player's chat setting only on a page that shows it.
export default function PoolChatDock() {
  const pathname = usePathname();
  const onChatPage = chatShownOn(pathname);
  const [showChat, setShowChat] = useState<boolean | null>(null);

  useEffect(() => {
    if (!onChatPage || showChat !== null) return;
    let current = true;
    void (async () => {
      try {
        const response = await fetchWithSession("/api/profile");
        const data = await response.json() as { showPoolChat?: boolean };
        if (current && response.ok) setShowChat(data.showPoolChat !== false);
      } catch {
        if (current) setShowChat(true);
      }
    })();
    return () => { current = false; };
  }, [onChatPage, showChat]);

  useEffect(() => {
    const syncVisibility = (event: Event) => {
      const detail = (event as CustomEvent<boolean>).detail;
      if (typeof detail === "boolean") setShowChat(detail);
    };
    window.addEventListener("pool-chat-visibility", syncVisibility);
    return () => window.removeEventListener("pool-chat-visibility", syncVisibility);
  }, []);

  async function restoreChat() {
    const response = await fetchWithSession("/api/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ showPoolChat: true }),
    });
    if (response.ok) setShowChat(true);
  }

  async function hideChat() {
    const response = await fetchWithSession("/api/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ showPoolChat: false }),
    });
    if (response.ok) setShowChat(false);
  }

  if (!onChatPage) return null;
  if (showChat === null) return null;
  if (!showChat) return <div className="pool-chat-dock pool-chat-dock--collapsed"><div className="mx-auto flex max-w-5xl justify-end"><button className="pool-display-toggle" onClick={() => void restoreChat()} type="button">Show Chat</button></div></div>;
  return <div className="pool-chat-dock"><PoolChat onHide={() => void hideChat()} /></div>;
}
