"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext } from "react";

/**
 * Where a Commissioner page goes when it opens another: the address, normally; inside the clubhouse's drop-down (owner, 2026-12-13: the
 * Commissioner's pages come down from the top of the clubhouse, never a page of their own) the drop-down opens it in place instead.
 */
export const CommissionerInPlace = createContext<((href: string) => void) | null>(null);

export function useCommissionerGo(): (href: string) => void {
  const router = useRouter();
  return useContext(CommissionerInPlace) ?? ((href: string) => router.push(href));
}

/** Whether these pages are inside the clubhouse's drop-down (no address of their own to prefetch, no tab title to set). */
export function useCommissionerInPlace(): boolean {
  return useContext(CommissionerInPlace) !== null;
}
