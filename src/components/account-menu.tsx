"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { bounceOn, setBounce, showBounce } from "@/lib/springs";

/**
 * The signed-in player's menu: tap your name for Notifications (and the Commissioner desk on a phone) and Sign out.
 * Sign out asks once before it happens, so a stray tap never logs anyone out. In the clubhouse Notifications is the cloud in the room,
 * so the menu leaves it out there. Also in the clubhouse, a device without the app gets "Get the app" (with a gold dot before the name).
 */
export default function AccountMenu({ playerName, isCommissioner, showCommissionerLink, showTrophyRoom = false, showNotifications = true, getTheApp = false, showTreasurer = false, isSigningOut, onSignOut, compact = false }: {
  playerName: string;
  isCommissioner: boolean;
  showCommissionerLink: boolean;
  showTrophyRoom?: boolean;
  showNotifications?: boolean;
  /** The clubhouse on a device without the app: a gold dot before the name, and "Get the app" first in the menu (opens its pop-up). */
  getTheApp?: boolean;
  /** The Treasurer's page, in the clubhouse (it drops down from the top there). */
  showTreasurer?: boolean;
  isSigningOut: boolean;
  onSignOut: () => void;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // The Commissioner's "Pop-up bounce" switch (src/lib/springs.ts): the page follows it from the start, the menu reads it on opening.
  const [bounce, setBounceShown] = useState(true);
  useEffect(() => { if (isCommissioner) showBounce(); }, [isCommissioner]);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | TouchEvent) => { if (box.current && !box.current.contains(event.target as Node)) { setOpen(false); setConfirming(false); } };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); setConfirming(false); } };
    document.addEventListener("mousedown", close);
    document.addEventListener("touchstart", close);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("touchstart", close); document.removeEventListener("keydown", escape); };
  }, [open]);

  const item = "account-menu-item";
  return (
    <div className={`account-menu ${compact ? "is-compact" : ""}`} ref={box}>
      <button aria-expanded={open} aria-haspopup="menu" className="account-menu-button" onClick={() => { setOpen((current) => !current); setConfirming(false); setBounceShown(bounceOn()); }} type="button">
        {compact ? null : <span className="account-menu-signed">Signed in as</span>}
        {getTheApp ? <span aria-hidden="true" className="club-app-dot" /> : null}
        <strong>{playerName}</strong>
        <span aria-hidden="true" className="account-menu-caret">▾</span>
      </button>
      {open ? (
        <div className="account-menu-panel" role="menu">
          {confirming ? (
            <div className="account-menu-confirm">
              <p>Sign out?</p>
              <button className={`${item} is-danger`} disabled={isSigningOut} onClick={onSignOut} role="menuitem" type="button">{isSigningOut ? "Signing out..." : "Yes, sign out"}</button>
              <button className={item} onClick={() => setConfirming(false)} role="menuitem" type="button">Cancel</button>
            </div>
          ) : (
            <>
              {getTheApp ? <a className={`${item} club-app-item`} href="/clubhouse#app" onClick={() => setOpen(false)} role="menuitem"><span aria-hidden="true" className="club-app-dot" />Get the app</a> : null}
              {showTrophyRoom ? <Link className={item} href="/trophy-room" onClick={() => setOpen(false)} role="menuitem">Trophy Room</Link> : null}
              {showNotifications ? <Link className={item} href="/profile" onClick={() => setOpen(false)} role="menuitem">Notifications</Link> : null}
              {isCommissioner ? <button aria-checked={bounce} className={item} onClick={() => { setBounce(!bounce); setBounceShown(!bounce); }} role="menuitemcheckbox" type="button">Pop-up bounce: {bounce ? "On" : "Off"}</button> : null}
              {isCommissioner && showCommissionerLink ? <Link className={item} href="/admin" onClick={() => setOpen(false)} role="menuitem">Commissioner</Link> : null}
              {isCommissioner && showTreasurer ? <a className={item} href="/clubhouse#treasurer" onClick={() => setOpen(false)} role="menuitem">Treasurer</a> : null}
              <button className={item} onClick={() => setConfirming(true)} role="menuitem" type="button">Sign out</button>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
