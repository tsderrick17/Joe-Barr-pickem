"use client";

import { useEffect, useState } from "react";
import { fetchWithSession } from "@/lib/auth-session";
import { Line, Plate, Switch } from "@/components/commissioner/desk-kit";

type Review = { id: string; matchup: string; week: string; title: string; change: string };

/**
 * NFL schedule changes on Game day (autopilot, owner 2026-12-03): what the schedule says changed about a game the importer may not change by
 * itself, and Keep as is. Shown only while one is waiting, so a quiet week keeps the page as it was. Nothing here moves a game.
 */
export default function ScheduleReviews() {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function load() {
    const response = await fetchWithSession("/api/admin/schedule-reviews");
    const data = await response.json().catch(() => ({})) as { reviews?: Review[]; error?: string };
    if (!response.ok) throw new Error(data.error ?? "Schedule changes could not be loaded.");
    setReviews(data.reviews ?? []);
  }

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try { await load(); }
      catch (reason) { if (active) setError(reason instanceof Error ? reason.message : "Schedule changes could not be loaded."); }
    }
    void loadInitial();
    return () => { active = false; };
  }, []);

  async function keep(item: Review) {
    if (!window.confirm(`Keep ${item.matchup} as saved? ${item.change} The schedule's version is set aside and will not ask again. Nothing about the game changes.`)) return;
    setBusy(item.id); setError(""); setMessage("");
    try {
      const response = await fetchWithSession("/api/admin/schedule-reviews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reviewId: item.id, action: "keep" }) });
      const data = await response.json().catch(() => ({})) as { message?: string; error?: string };
      if (!response.ok) throw new Error(data.error ?? "The schedule change could not be saved.");
      setMessage(data.message ?? "Saved.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The schedule change could not be saved.");
    } finally { setBusy(null); }
  }

  if (!reviews.length && !message && !error) return null;
  return <Plate info="The NFL schedule changed a game the pool never changes by itself. Keep as is leaves the game as saved. To make the change, use Fix a game below." label="Schedule changes" title="Schedule changes" tone={reviews.length ? "warn" : undefined}>
    {error ? <p className="cd-error" role="alert">{error}</p> : null}
    {message ? <p className="cd-note" role="status">{message}</p> : null}
    <ul className="cd-list">
      {reviews.map((item) => <Line
        key={item.id}
        right={<Switch busy={busy === item.id} disabled={busy !== null} onClick={() => void keep(item)}>Keep as is</Switch>}
        sub={`${item.week} · ${item.change}`}
        title={`${item.matchup}: ${item.title}`}
        tone="warn"
      />)}
    </ul>
  </Plate>;
}
