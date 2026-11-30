"use client";

import { useState } from "react";
import { Switch, Tool } from "@/components/commissioner/desk-kit";
import { fetchWithSession } from "@/lib/auth-session";

/** Health → Weekly note: the Tuesday note, sent to you now as a preview (Tuesday's still comes). */
export default function WeeklyNotePreview() {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  async function send() {
    setBusy(true); setNote("");
    try {
      const response = await fetchWithSession("/api/admin/weekly-note", { method: "POST" });
      const data = await response.json().catch(() => ({}));
      setNote(response.ok ? data.message : data.error ?? "The weekly note could not be sent.");
    } catch { setNote("The weekly note could not be sent."); }
    finally { setBusy(false); }
  }
  return <Tool action={<Switch busy={busy} onClick={() => void send()}>{busy ? "Sending…" : "Send me a preview"}</Switch>} info="Every Tuesday at 7:30 AM Eastern, in season and while the Bowl Pool runs, you get one note by email and phone: All good, or what needs a look. This sends this week's to you now; Tuesday's still comes." note={note || undefined} title="Weekly note" />;
}
