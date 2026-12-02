"use client";

import { useEffect, useState } from "react";
import { fetchWithSession } from "@/lib/auth-session";
import { dateFormat } from "@/lib/date-format.js";
import { ChoiceChips } from "@/components/commissioner/choice-chips";
import { Line, Plate, State, Switch } from "@/components/commissioner/desk-kit";

type LineGame = { id: string; bowlName: string; kickoffAt: string; lineLockAt: string; status: string; away: { id: string; name: string }; home: { id: string; name: string } };
type Entry = { favorite: string; spread: string };

const PICKEM = "pickem";
const when = (iso: string) => dateFormat("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York", timeZoneName: "short" }).format(new Date(iso));

/** For a game the provider feeds gave no line: pick the favorite, type the spread, and it is the official line. */
export default function BowlPoolLines() {
  const [games, setGames] = useState<LineGame[]>([]);
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function load() {
    const response = await fetchWithSession("/api/admin/bowl-pool/lines");
    const data = await response.json() as { games?: LineGame[]; error?: string };
    if (!response.ok) throw new Error(data.error ?? "Bowl Pool lines could not be loaded.");
    setGames(data.games ?? []); setLoaded(true);
  }

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try { await load(); }
      catch (reason) { if (active) setError(reason instanceof Error ? reason.message : "Bowl Pool lines could not be loaded."); }
    }
    void loadInitial();
    return () => { active = false; };
  }, []);

  const entryFor = (game: LineGame): Entry => entries[game.id] ?? { favorite: "", spread: "" };
  const change = (game: LineGame, next: Partial<Entry>) => setEntries((current) => ({ ...current, [game.id]: { ...entryFor(game), ...next } }));

  async function save(game: LineGame) {
    const entry = entryFor(game);
    const pickem = entry.favorite === PICKEM;
    const spread = pickem ? 0 : Number(entry.spread);
    if (!entry.favorite || (!pickem && (entry.spread.trim() === "" || !Number.isFinite(spread)))) { setError("Choose the favorite and type the spread, like 3.5."); setMessage(""); return; }
    const favoriteName = pickem ? null : entry.favorite === game.away.id ? game.away.name : game.home.name;
    const summary = favoriteName ? `${favoriteName} favored by ${spread}` : "a pick'em";
    if (!window.confirm(`Set ${game.bowlName} (${game.away.name} at ${game.home.name}) to ${summary}? It becomes the official line.`)) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetchWithSession("/api/admin/bowl-pool/lines", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: game.id, favoriteTeamId: pickem ? null : entry.favorite, spread }) });
      const data = await response.json() as { message?: string; error?: string };
      if (!response.ok) throw new Error(data.error ?? "The line could not be saved.");
      setMessage(data.message ?? "Line saved."); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "The line could not be saved."); }
    finally { setBusy(false); }
  }

  // On the control desk (owner, 2026-12-02): a game with no line yet, due within a day or already over, is one line with its lock time; under
  // it the favorite as chips, the spread in a desk field and the switch. The confirmation keeps its full words.
  return <Plate info="ESPN sets every line. A game shows here only if its line locks within a day, or it is over, and it still has none. Without a line a pick cannot be graded." label="Bowl Pool lines" title="Lines to set">
    <div id="bowl-pool-lines">
      {error ? <p className="cd-error" role="alert">{error}</p> : null}
      {message ? <p className="cd-note" role="status">{message}</p> : null}
      {loaded && !games.length && !error ? <ul className="cd-list"><Line right={<State tone="ok">Clear</State>} title="Every game that is due has its line" /></ul> : null}
      {games.map((game) => <div className="cd-block" key={game.id}>
        <ul className="cd-list"><Line sub={`${game.away.name} at ${game.home.name}`} right={game.status === "final" ? <State tone="bad">Final, no line</State> : <State tone="warn">{`Locks ${when(game.lineLockAt)}`}</State>} title={game.bowlName} tone={game.status === "final" ? "bad" : "warn"} /></ul>
        <ChoiceChips label={`Favorite in ${game.bowlName}`} onChange={(favorite) => change(game, { favorite, ...(favorite === PICKEM ? { spread: "" } : {}) })} options={[{ value: game.away.id, label: game.away.name }, { value: game.home.id, label: game.home.name }, { value: PICKEM, label: "No favorite (pick’em)" }]} value={entryFor(game).favorite} />
        <div className="cd-form">
          <label><span>Spread</span><input aria-label={`Spread in ${game.bowlName}`} className="cd-input is-score" disabled={entryFor(game).favorite === PICKEM} inputMode="decimal" onChange={(event) => change(game, { spread: event.target.value })} placeholder="3.5" value={entryFor(game).spread} /></label>
          <Switch busy={busy} lit onClick={() => void save(game)}>Set line</Switch>
        </div>
      </div>)}
    </div>
  </Plate>;
}
