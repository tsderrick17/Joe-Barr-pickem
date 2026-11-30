"use client";

import { useCallback, useSyncExternalStore } from "react";
import { haptic } from "@/lib/haptics-client";

/** Your ticket at the foot of the room, tucked away to half its height or whole: remembered on this device. */
const TUCK_KEY = "pickem-ticket-tucked";
const TUCK_EVENT = "pickem-ticket-tuck";
const readTicketTuck = () => { try { return window.localStorage.getItem(TUCK_KEY) === "1"; } catch { return false; } };
const writeTicketTuck = (tucked: boolean) => { try { window.localStorage.setItem(TUCK_KEY, tucked ? "1" : "0"); } catch { /* kept for this visit only */ } window.dispatchEvent(new Event(TUCK_EVENT)); };
const subscribeTicketTuck = (notify: () => void) => { window.addEventListener(TUCK_EVENT, notify); return () => window.removeEventListener(TUCK_EVENT, notify); };

export function useTicketTuck(): [boolean, (tucked: boolean) => void] {
  const tucked = useSyncExternalStore(subscribeTicketTuck, readTicketTuck, () => false);
  const tuck = useCallback((next: boolean) => { haptic("tick"); writeTicketTuck(next); }, []);
  return [tucked, tuck];
}
