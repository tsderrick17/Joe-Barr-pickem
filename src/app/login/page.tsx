"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { clearSignInRefusal, fetchWithSession, getFreshSession, SessionUnavailableError, signInRefusal, signInRefusalReport } from "@/lib/auth-session";
import { supabaseAuth } from "@/lib/supabase-auth";
import { haptic } from "@/lib/haptics-client";

export default function LoginPage() {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  // Set when the app just refused this phone's sign-in: the page then says so and waits for the PIN.
  const [refusal, setRefusal] = useState("");
  // A wrong PIN (or any answer that is not a sign-in) is felt as well as read.
  useEffect(() => { if (errorMessage) haptic("warning"); }, [errorMessage]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let active = true;

    async function redirectSignedInPlayer() {
      // Sent here because the app just refused the saved sign-in: forget it on this phone and ask for the PIN, never send the player
      // straight back (the page would refuse it again, and the two would bounce forever).
      const refused = signInRefusal();
      if (refused !== null) {
        await supabaseAuth.signOut({ scope: "local" }).catch(() => undefined);
        if (active) setRefusal(refused.includes("PIN") ? refused : "Your sign-in needs your PIN again.");
        return;
      }

      // Nothing saved on this phone (or it cannot be read in time): the PIN pad stays up.
      const session = await getFreshSession().catch(() => null);
      if (!active || !session) return;

      // A saved sign-in goes straight in only when it passes the very check every page makes (the same request, renewed the same way when
      // the server turns the token down), so this page and the pages can never disagree and pass the player back and forth (owner, 2026-12-15).
      try {
        const response = await fetchWithSession("/api/profile", { cache: "no-store" });
        if (response.ok && active) router.replace("/");
      } catch (reason) {
        // Turned down: forget it on this phone and ask for the PIN. Could not check (offline, an outage): keep it, the PIN pad is up.
        if (!(reason instanceof SessionUnavailableError)) return;
        await supabaseAuth.signOut({ scope: "local" }).catch(() => undefined);
        if (active) setRefusal(reason.message.includes("PIN") ? reason.message : "Your sign-in needs your PIN again.");
      }
    }

    void redirectSignedInPlayer();
    return () => {
      active = false;
    };
  }, [router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (pin.length !== 4) {
      return;
    }

    setErrorMessage("");
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // The last time the app asked this phone for the PIN again, and why: reported to the Commissioner's Health page with the sign-in.
        body: JSON.stringify({ pin, refusal: signInRefusalReport() }),
      });
      const result = await response.json() as { error?: string; session?: { access_token: string; refresh_token: string } };
      if (!response.ok || !result.session) {
        setErrorMessage(result.error ?? "Sign-in is temporarily unavailable. Check your connection and try again.");
        return;
      }

      // The server verifies the PIN without persisting a browser session.
      // Save the returned session before navigating so slow browsers cannot
      // bounce a newly signed-in player back to this screen.
      const { error: sessionError } = await supabaseAuth.setSession({
        access_token: result.session.access_token,
        refresh_token: result.session.refresh_token,
      });

      if (sessionError) {
        setErrorMessage(
          "Your PIN was accepted, but the session did not finish. Please try once more.",
        );
        return;
      }

      // Confirm the browser can read its saved session before leaving this
      // screen. This prevents a just-signed-in player from bouncing straight
      // back to the PIN page on a slow browser or phone.
      const verifiedSession = await getFreshSession();
      if (!verifiedSession) {
        setErrorMessage(
          "Your PIN was accepted, but the session did not finish. Please try once more.",
        );
        return;
      }

      clearSignInRefusal();
      router.replace("/");
    } catch {
      setErrorMessage(
        "Sign-in could not reach the server. Check your connection and try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    // On a device whose clubhouse switch is up the same page is the clubhouse's front door (owner, 2026-12-05, option A): a card of the ticket's
    // paper over the room, blurred, with the PIN in four big boxes. The look comes from 81o-clubhouse-door.css under <html data-clubhouse-mode>,
    // set before the first paint, so there is one form either way (the PIN is still one field, for the phone's number pad and password managers).
    <main className="club-door min-h-screen bg-(color:--page-cream) px-4 py-8 text-(color:--themed-text-31) sm:px-6 sm:py-12">
      <div aria-hidden="true" className="club-door-room" />
      <div className="club-door-card mx-auto max-w-sm">
        <p className="club-door-kicker text-sm font-semibold tracking-[0.2em] text-(color:--themed-text-28)">
          JOE BARR MEMORIAL
        </p>

        <h1 className="club-door-title mt-2 font-serif text-4xl font-bold leading-tight">
          Lead Pipe Locks
        </h1>

        <p className="club-door-intro mt-3 text-(color:--themed-text-29)">
          {refusal || "Enter your private PIN to log in and make selections."}
        </p>

        <form
          className="club-door-form mt-10 border-y-2 border-zinc-900 py-8"
          onSubmit={handleSubmit}
        >
          <label
            className="club-door-label block text-sm font-bold tracking-wide"
            htmlFor="pin"
          >
            <span className="club-door-classic">FOUR-DIGIT PIN</span>
            <span className="club-door-only">Your four-digit PIN</span>
          </label>

          {/* Players sign in with a PIN alone, but Apple Passwords and other password managers insist on a username to save one.
              This unseen field gives them the same one for everybody, so nothing is asked and the PIN is offered at the next sign-in. */}
          <input aria-hidden="true" autoComplete="username" className="absolute h-px w-px overflow-hidden opacity-0" name="username" readOnly tabIndex={-1} type="text" value="Lead Pipe Locks" />

          <div className="club-door-pin">
          <input
            id="pin"
            name="password"
            type="password"
            inputMode="numeric"
            maxLength={4}
            minLength={4}
            pattern="[0-9]*"
            // This is a PIN for the player, but it is the site's reusable sign-in
            // secret. `one-time-code` explicitly prevents Chrome from offering
            // to save it; `current-password` preserves the same privacy intent
            // while allowing the browser's password manager to help players.
            autoComplete="current-password"
            placeholder="••••"
            value={pin}
            onChange={(event) =>
              setPin(event.target.value.replace(/\D/g, "").slice(0, 4))
            }
            className="mt-3 min-h-14 w-full border border-zinc-500 bg-(color:--themed-bg-26) px-4 py-3 text-center text-3xl tracking-[0.5em] outline-none focus:border-zinc-900"
          />
          {/* The front door's four boxes: a picture of the one field above, which sits over them unseen and takes every tap. */}
          <div aria-hidden="true" className="club-door-cells">
            {[0, 1, 2, 3].map((place) => <span className={place === pin.length ? "is-next" : undefined} key={place}>{place < pin.length ? "•" : ""}</span>)}
          </div>
          </div>

          {errorMessage && (
            <p className="club-door-error mt-3 text-sm font-semibold text-red-700">
              {errorMessage}
            </p>
          )}

          <button
            type="submit"
            disabled={pin.length !== 4 || isSubmitting}
            className="club-door-button mt-6 min-h-12 w-full bg-(color:--themed-bg-27) px-4 py-3 font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isSubmitting ? "Signing in..." : <><span className="club-door-classic">Enter Lead Pipe Locks</span><span className="club-door-only">Come in</span></>}
          </button>
          <p className="club-door-hint">Forgot it? Ask Tyler.</p>
        </form>

      </div>
    </main>
  );
}
