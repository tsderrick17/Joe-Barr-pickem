"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchWithSession } from "@/lib/auth-session";
import { changesLine } from "@/lib/score-corrections.js";
import { Line, Plate, Switch } from "@/components/commissioner/desk-kit";

type Correction = {
  id: string; matchup: string; week: string; saved: string; espn: string; confirmed: boolean;
  changes: Array<{ player: string; pool: string; from: string; to: string }>;
};

/**
 * Score corrections on Game day (autopilot 5, owner 2026-12-02): a final ESPN changed after the pool graded it, with old vs new and whose picks
 * it changes, and one tap each way. Shown only while one is waiting, so a quiet week keeps the page as it was. The Bowl Pool page shows the
 * bowls' own (competition parity audit, 2026-12-17) through the same card.
 */
export default function ScoreCorrections({ endpoint = "/api/admin/score-corrections", pools = "Pick'em and Survivor" }: { endpoint?: string; pools?: string }) {
  const [corrections, setCorrections] = useState<Correction[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const response = await fetchWithSession(endpoint);
    const data = await response.json().catch(() => ({})) as { corrections?: Correction[]; error?: string };
    if (!response.ok) throw new Error(data.error ?? "Score corrections could not be loaded.");
    setCorrections(data.corrections ?? []);
  }, [endpoint]);

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try { await load(); }
      catch (reason) { if (active) setError(reason instanceof Error ? reason.message : "Score corrections could not be loaded."); }
    }
    void loadInitial();
    return () => { active = false; };
  }, [load]);

  async function decide(item: Correction, action: "apply" | "keep") {
    const words = action === "apply"
      ? `Change the final of ${item.matchup} from ${item.saved} to ${item.espn}? ${changesLine(item.changes)} Every ${pools} pick on the game is regraded and the standings update right away. Players see a scoring-correction note in the chat.`
      : `Keep ${item.matchup} at ${item.saved}? ESPN's ${item.espn} is set aside and will not ask again.`;
    if (!window.confirm(words)) return;
    setBusy(item.id); setError(""); setMessage("");
    try {
      const response = await fetchWithSession(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reviewId: item.id, action }) });
      const data = await response.json().catch(() => ({})) as { message?: string; error?: string };
      if (!response.ok) throw new Error(data.error ?? "The score correction could not be saved.");
      setMessage(data.message ?? "Saved.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The score correction could not be saved.");
    } finally { setBusy(null); }
  }

  if (!corrections.length && !message && !error) return null;
  return <Plate info="ESPN changed a final after the pool graded it. Apply regrades every pick on the game through the audited correction; Keep as is leaves the saved score." label="Score corrections" title="Score corrections" tone={corrections.length ? "warn" : undefined}>
    {error ? <p className="cd-error" role="alert">{error}</p> : null}
    {message ? <p className="cd-note" role="status">{message}</p> : null}
    <ul className="cd-list">
      {corrections.map((item) => <Line
        key={item.id}
        right={<><Switch busy={busy === item.id} disabled={busy !== null || !item.confirmed} lit onClick={() => void decide(item, "apply")}>Apply</Switch><Switch disabled={busy !== null} onClick={() => void decide(item, "keep")}>Keep as is</Switch></>}
        sub={`${item.week ? `${item.week} · ` : ""}${item.confirmed ? changesLine(item.changes) : "Waiting for ESPN to say it twice."}`}
        title={`${item.matchup}: ${item.saved} → ${item.espn}`}
        tone="warn"
      />)}
    </ul>
  </Plate>;
}
