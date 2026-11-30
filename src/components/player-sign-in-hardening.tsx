"use client";

import { useState } from "react";
import { OpsButton, ToolRow } from "@/components/commissioner/ops-kit";
import { fetchWithSession, SessionUnavailableError } from "@/lib/auth-session";

export default function PlayerSignInHardening() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function hardenAccounts() {
    if (!window.confirm("Rotate every player account to protected sign-in credentials? Existing four-digit PINs will not change.")) return;
    setBusy(true);
    setMessage("");
    setError("");

    try {
      const response = await fetchWithSession("/api/admin/security/player-credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: "HARDEN PLAYER SIGN-INS" }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Player sign-ins could not be hardened.");
      setMessage(data.message);
    } catch (reason) {
      setError(
        reason instanceof SessionUnavailableError || reason instanceof Error
          ? reason.message
          : "Player sign-ins could not be hardened.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <ToolRow
      action={<OpsButton busy={busy} disabled={Boolean(message)} onClick={() => void hardenAccounts()}>{busy ? "Hardening sign-ins…" : message ? "Sign-ins hardened" : "Harden player sign-ins"}</OpsButton>}
      line="Replaces old, guessable account passwords with protected ones. Player PINs stay the same. Audited, and safe to run again."
      note={message || error ? <span className={error ? "dash-error" : undefined}>{error || message}</span> : undefined}
      title="Player sign-ins"
    />
  );
}
