"use client";

import type { Session } from "@supabase/auth-js";
import { supabaseAuth } from "@/lib/supabase-auth";
import { executeAuthenticatedRequest } from "@/lib/authenticated-request";
import { createSharedReadCache, isReadRequest } from "@/lib/shared-read-cache";
import { takeEarlyRead, untilAborted } from "@/lib/early-read.js";
import { refusalCode, renewalCouldNotAnswer, SignInServiceUnreachableError } from "@/lib/sign-in-verdict.js";

export { SignInServiceUnreachableError };

const SESSION_REFRESH_WINDOW_MS = 60_000;
// A token whose renewal did not go through is still used while it has this much life left: the server has the last word on it.
const STILL_USABLE_MS = 5_000;
const TRANSIENT_READ_RETRY_DELAY_MS = 650;
let inFlightSessionRead: Promise<Session | null> | null = null;
// Nothing a page waits on may hang forever (owner, 2026-12-12: stuck on the loading football after signing in on an iPhone). A read that
// has not answered in READ_DEADLINE_MS is given up as a failure the page retries; so is reading the saved sign-in (Supabase's lock can
// stall on a resumed phone). Neither ever counts as signed out.
const READ_DEADLINE_MS = 15_000;
const SESSION_DEADLINE_MS = 10_000;

/** The promise, or a failure once ms have passed without an answer. */
function withDeadline<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms); });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

// A sign-in the app refuses must never bounce between a page and the PIN page forever (owner, 2026-12-12: the installed app flipped
// between the loading football and the PIN page on its own). Every refusal is noted here, with when; the PIN page that follows within
// REFUSAL_FRESH_MS asks for the PIN instead of sending the player straight back on the saved sign-in.
// Each note also says why (`why`, a short fixed code) and on which page, so the next PIN sign-in can report it to the Commissioner's Health page.
const REFUSAL_KEY = "pickem-sign-in-refused";
const REFUSAL_FRESH_MS = 2 * 60_000;
const REFUSAL_REPORT_MS = 24 * 60 * 60_000;

// Why the last read of the saved sign-in came back empty, and whether this page ever had one: a phone that never signed in is not refused.
let lastEmptyReason: string | null = null;
let hadSession = false;

export class SessionUnavailableError extends Error {
  constructor(message = "Your sign-in session is unavailable.", why = lastEmptyReason ?? (hadSession ? "lost" : "none")) {
    super(message);
    this.name = "SessionUnavailableError";
    if (why === "none") return;   // nothing saved on this phone, ever: the PIN page simply asks for the PIN
    try {
      const page = typeof window.location?.pathname === "string" ? window.location.pathname : null;
      window.localStorage.setItem(REFUSAL_KEY, JSON.stringify({ at: Date.now(), message, why, page }));
    } catch { /* not in a browser, or storage is off */ }
  }
}

/** The PIN page's question: did the app just refuse this phone's sign-in? Its words if so, else null. The note stays until a PIN signs in. */
export function signInRefusal(): string | null {
  try {
    const note = JSON.parse(window.localStorage.getItem(REFUSAL_KEY) ?? "null") as { at?: number; message?: string } | null;
    return note && typeof note.at === "number" && Date.now() - note.at < REFUSAL_FRESH_MS ? note.message ?? "" : null;
  } catch {
    return null;
  }
}

/** What the next PIN sign-in reports about the last refusal on this phone (within a day): why, where and when. Never any part of a token. */
export function signInRefusalReport(): { why: string; page: string | null; at: string } | null {
  try {
    const note = JSON.parse(window.localStorage.getItem(REFUSAL_KEY) ?? "null") as { at?: number; why?: string; page?: string | null } | null;
    if (!note || typeof note.at !== "number" || Date.now() - note.at > REFUSAL_REPORT_MS) return null;
    return { why: typeof note.why === "string" ? note.why : "unknown", page: typeof note.page === "string" ? note.page : null, at: new Date(note.at).toISOString() };
  } catch {
    return null;
  }
}

/** A PIN signed in: the last refusal is behind us. */
export function clearSignInRefusal() {
  try { window.localStorage.removeItem(REFUSAL_KEY); } catch { /* storage is off */ }
}

async function waitForTransientReadRetry(signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException("Request was cancelled.", "AbortError");
  }

  await new Promise<void>((resolve, reject) => {
    const cancel = () => {
      window.clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      reject(signal?.reason ?? new DOMException("Request was cancelled.", "AbortError"));
    };

    const timer = window.setTimeout(() => {
      signal?.removeEventListener("abort", cancel);
      resolve();
    }, TRANSIENT_READ_RETRY_DELAY_MS);

    signal?.addEventListener("abort", cancel, { once: true });
  });
}

/**
 * The saved sign-in, renewed when it is about to run out. Null only when the player is signed out: nothing is saved, or the sign-in service
 * turned the renewal down and the token has run out. When the service could not answer (offline, down for a minute), it throws
 * SignInServiceUnreachableError instead: the page tries again, and nobody is sent to the PIN screen over an outage (owner, 2026-12-15).
 */
async function loadFreshSession(): Promise<Session | null> {
  // A browser navigation immediately after PIN sign-in can race Supabase's
  // local-session hydration. Read a few times before treating the player as
  // signed out; this prevents a valid, newly-created session from bouncing
  // between the Slate and the PIN page on a slow phone or connection.
  let session: Session | null = null;
  let refused: unknown = null;

  // Supabase restores a persisted browser session asynchronously. Give that
  // handoff a short, bounded window so a newly signed-in player is never
  // redirected just because the next route rendered a fraction too quickly.
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const result = await supabaseAuth.getSession();
    session = result.data.session;
    if (session) break;
    // An expired token whose renewal could not reach the sign-in service: still signed in, only not readable right now.
    if (renewalCouldNotAnswer(result.error)) throw new SignInServiceUnreachableError();
    refused ??= result.error;
    if (attempt === 7) break;
    await new Promise((resolve) => window.setTimeout(resolve, 250));
  }

  if (!session) {
    lastEmptyReason = refused ? `renewal-refused:${refusalCode(refused)}` : hadSession ? "lost" : "none";
    return null;
  }
  hadSession = true;
  lastEmptyReason = null;

  const left = (session.expires_at ?? 0) * 1000 - Date.now();
  if (left > SESSION_REFRESH_WINDOW_MS) return session;

  const {
    data: { session: refreshedSession },
    error: refreshError,
  } = await supabaseAuth.refreshSession();

  if (!refreshError && refreshedSession) return refreshedSession;
  // The renewal did not go through, but the token in hand still has some life: use it (Supabase keeps it for the same reason).
  if (left > STILL_USABLE_MS) return session;
  if (renewalCouldNotAnswer(refreshError)) throw new SignInServiceUnreachableError();
  lastEmptyReason = `renewal-refused:${refusalCode(refreshError)}`;
  return null;
}

export async function getFreshSession(): Promise<Session | null> {
  // The navigation and the page commonly mount together. Share that one
  // local/session refresh instead of making both wait on duplicate auth work.
  // This is deliberately in-flight-only: sign-out and expiry are never cached.
  if (inFlightSessionRead) return inFlightSessionRead;
  const read = withDeadline(loadFreshSession(), SESSION_DEADLINE_MS, "The saved sign-in could not be read in time.");
  inFlightSessionRead = read;
  try {
    return await read;
  } finally {
    if (inFlightSessionRead === read) inFlightSessionRead = null;
  }
}

// Identical plain reads share one request while it is in flight, so two parts
// of a page asking for the same data at once cost the server one request. The
// player's profile, which the page chrome (navigation, chat dock) and the page
// each ask for, is also kept for a few seconds; a successful save to the same
// path clears it at once.
const sharedReads = createSharedReadCache({ origin: () => typeof window === "undefined" ? null : window.location.origin });

/** Whether this page is the installed app (never a reason for a request to fail). */
function runsAsApp() {
  try {
    return typeof window !== "undefined" && ((navigator as { standalone?: boolean }).standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true);
  } catch {
    return false;
  }
}

export async function fetchWithSession(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  // The page's first read may already be on its way, started in <head> before this code arrived (see early-read.js).
  const early = takeEarlyRead(input, init);
  // A read the page set no limit on gets one (READ_DEADLINE_MS); a page that passes its own signal keeps it.
  const bounded = (): RequestInit => (!init.signal && isReadRequest(init) ? { ...init, signal: AbortSignal.timeout(READ_DEADLINE_MS) } : init);
  if (early) {
    // Still start the sign-in client now, as the page's own request would have: the page's next request (the Bowl
    // Card's, the navigation's) then finds the session ready instead of waiting for it to start.
    void getFreshSession().catch(() => undefined);
    try {
      const response = await untilAborted(early, bounded().signal);
      if (response.ok) return response;
    } catch (error) {
      // The page gave up waiting (a hung request on a backgrounded phone): it retries by itself, as with its own request.
      if (init.signal?.aborted) throw error;
      /* otherwise fall back to the page's own request */
    }
  }
  // Shared by its own (unlimited) request shape, so two parts of the page asking at once still share one read.
  return sharedReads.run(input, init, () => fetchWithSessionOnce(input, bounded()));
}

async function fetchWithSessionOnce(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  return executeAuthenticatedRequest({
    init,
    getSession: getFreshSession,
    refreshSession: async () => {
      const { data: { session }, error } = await supabaseAuth.refreshSession();
      return { session, error };
    },
    send: (accessToken) => {
      const headers = new Headers(init.headers);
      headers.set("Authorization", `Bearer ${accessToken}`);
      // The installed app says so, so the Commissioner's Players page can tell who has it.
      if (runsAsApp()) headers.set("X-Pickem-App", "1");
      return fetch(input, { ...init, headers });
    },
    wait: () => waitForTransientReadRetry(init.signal ?? undefined),
    unavailable: (message, why) => new SessionUnavailableError(message, why),
  });
}

// Signing in or out must never leave one player's shared reads for the next.
if (typeof window !== "undefined") supabaseAuth.onAuthStateChange(() => sharedReads.clear());
