"use client";

import { useEffect, useState } from "react";
import { fetchWithSession, SessionUnavailableError } from "@/lib/auth-session";

type CommissionerAccess = "checking" | "allowed" | "denied";
/** The clubhouse's answer can also be that the account could not be read at all, after a few tries (never taken as a no). */
type ClubhouseAccess = CommissionerAccess | "unreachable";
/** How long the clubhouse waits before asking again when the account could not be read (a stalled or failed request). */
const ACCESS_RETRY_MS = [1_000, 3_000, 6_000];

/**
 * Whether the signed-in account is the Commissioner, for pages that are the Commissioner's tools (the rehearsal, the Workshop's Lab):
 * "allowed" only once the account has answered as the Commissioner. A signed-out visitor is sent to sign in by the header.
 */
export function useCommissionerAccess(): CommissionerAccess {
  const [access, setAccess] = useState<CommissionerAccess>("checking");
  useEffect(() => {
    let active = true;
    fetchWithSession("/api/profile")
      .then((response) => response.ok ? response.json() as Promise<{ isCommissioner?: boolean }> : Promise.reject(new Error("The account could not be read.")))
      .then((player) => { if (active) setAccess(player.isCommissioner ? "allowed" : "denied"); })
      .catch(() => { if (active) setAccess("denied"); });
    return () => { active = false; };
  }, []);
  return access;
}

/**
 * Whether the signed-in account may use the clubhouse: the Commissioner, and the players the Commissioner has let into the clubhouse
 * beta. "allowed" only once the account has answered so.
 */
export function useClubhouseAccess(): { access: ClubhouseAccess; retry: () => void } {
  const [access, setAccess] = useState<ClubhouseAccess>("checking");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    const ask = (tries: number) => {
      fetchWithSession("/api/profile")
        .then((response) => {
          // An answer from the server is an answer: a player it does not let in is not let in.
          if (response.status === 401 || response.status === 403) return null;
          return response.ok ? response.json() as Promise<{ clubhouseAccess?: boolean; isCommissioner?: boolean }> : Promise.reject(new Error("The account could not be read."));
        })
        .then((player) => { if (active) setAccess(player && (player.clubhouseAccess ?? player.isCommissioner) ? "allowed" : "denied"); })
        .catch((reason) => {
          if (!active) return;
          if (reason instanceof SessionUnavailableError) { window.location.replace("/login"); return; }
          // Not reached (a stalled request, no signal): ask again a few times, then say so; never send them away for it.
          if (tries < ACCESS_RETRY_MS.length) timer = window.setTimeout(() => ask(tries + 1), ACCESS_RETRY_MS[tries]);
          else setAccess("unreachable");
        });
    };
    ask(0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [attempt]);
  return { access, retry: () => { setAccess("checking"); setAttempt((at) => at + 1); } };
}
