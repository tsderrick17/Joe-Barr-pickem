// @ts-check

/**
 * When the app may send a player to the PIN screen, and when it must not (owner, 2026-12-15, after the Dec 12 loop between the loading football
 * and the PIN screen). Only a sign-in that was turned down sends anyone to the PIN screen: no saved sign-in, a renewal the sign-in service
 * refused, or a server that refuses even a freshly renewed token. A sign-in service that could not answer (the phone offline, the service down
 * or busy for a minute) is not a refusal: the page says it is having trouble and tries again, and the saved sign-in is kept.
 */

/** The sign-in service could not answer just now. The player is still signed in; the page tries again. */
export class SignInServiceUnreachableError extends Error {
  constructor(message = "The sign-in service could not be reached. Trying again shortly.") {
    super(message);
    this.name = "SignInServiceUnreachableError";
  }
}

/**
 * Whether a failed renewal only means the sign-in service could not answer (offline, down, busy, or another renewal won the race), as opposed
 * to turning the sign-in down.
 * @param {unknown} error
 */
export function renewalCouldNotAnswer(error) {
  if (!error || typeof error !== "object") return false;
  const { name, status } = /** @type {{ name?: unknown, status?: unknown }} */ (error);
  if (["AuthRetryableFetchError", "AuthRefreshDiscardedError", "TypeError", "AbortError", "TimeoutError"].includes(String(name))) return true;
  const code = Number(status);
  return code === 0 || code === 429 || code >= 500;
}

/** A short, fixed description of a refused renewal, for the record of why the PIN was asked for (never any part of a token). @param {unknown} error */
export function refusalCode(error) {
  if (!error || typeof error !== "object") return "unknown";
  const { code, name } = /** @type {{ code?: unknown, name?: unknown }} */ (error);
  const text = String(code ?? name ?? "unknown").toLowerCase().replace(/[^a-z0-9_]+/g, "_").slice(0, 40);
  return text || "unknown";
}

// Answers from the sign-in service that are about the token itself: expired, signed with the wrong key, malformed, or a session that no longer
// exists. Anything else (the service's key list could not be fetched, a gateway error, an unexpected status) says nothing about the token.
const TOKEN_REFUSALS = new Set(["bad_jwt", "session_not_found", "session_expired", "user_not_found", "no_authorization", "user_banned"]);

/**
 * On the server: whether checking a session token failed because of the token (401, sign in again) rather than because the check itself
 * could not be made (503, try again in a minute).
 * @param {unknown} error
 */
export function tokenWasRefused(error) {
  if (!error || typeof error !== "object") return false;
  const { name, code } = /** @type {{ name?: unknown, code?: unknown }} */ (error);
  // A session the service no longer has comes back as AuthSessionMissingError from its own check (tokens without a key id).
  return name === "AuthInvalidJwtError" || name === "AuthSessionMissingError" || TOKEN_REFUSALS.has(String(code));
}
