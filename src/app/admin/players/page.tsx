"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { fetchWithSession, SessionUnavailableError } from "@/lib/auth-session";
import { lastSeenLabel, playerTotals, visitsLabel } from "@/lib/player-presence.js";
import ExtraPicks from "@/components/commissioner/extra-picks";
import { ChoiceChips } from "@/components/commissioner/choice-chips";
import { Gauge, Gauges, Lamp, Plate, Readout, State, Switch, Tape, Titled } from "@/components/commissioner/desk-kit";

function reportNetworkError(error: Error, endpoint: string, method: "GET" | "POST" | "PATCH") {
  void import("@sentry/nextjs").then((Sentry) => {
    Sentry.withScope((scope) => {
      scope.setTag("app.route", "/admin/players");
      scope.setTag("error.kind", "network");
      const request = endpoint === "/api/admin/players"
        ? { endpoint: "/api/admin/players", method }
        : { endpoint, method };
      scope.setContext("request", request);
      Sentry.captureException(error);
    });
  });
}

type Player = {
  id: string;
  firstName: string;
  loginPin: string | null;
  active: boolean;
  isCommissioner: boolean;
  clubhouseAccess?: boolean;
  forfeited?: boolean;
  emailNotificationsEnabled: boolean;
  createdAt?: string;
  lastActiveAt?: string | null;
  hasApp: boolean;
  /** `null` when the notification records could not be read. */
  notificationsOn: boolean | null;
  /** Days with a visit in the last seven; `null` when the visit records could not be read. */
  visitDays: number | null;
  lastSeenOn: string | null;
};

type Sort = "name" | "seen";

export default function PlayerManagementPage() {
  const [players, setPlayers] = useState<Player[]>([]);
  const [firstName, setFirstName] = useState("");
  const [pin, setPin] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [reinstating, setReinstating] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>("name");
  // One player at a time for the per-player tools (owner, 2026-12-06): pick a name at the top, then the clubhouse beta and extra picks.
  const [chosenId, setChosenId] = useState("");
  /** When the list was loaded: "2h ago" is counted from here. */
  const [loadedAt, setLoadedAt] = useState(0);
  const totals = useMemo(() => playerTotals(players), [players]);
  const quiet = useMemo(() => players.filter((player) => player.active && player.visitDays === 0), [players]);
  const shown = useMemo(() => sort === "name" ? players : [...players].sort((a, b) => (b.lastActiveAt ? Date.parse(b.lastActiveAt) : -1) - (a.lastActiveAt ? Date.parse(a.lastActiveAt) : -1)), [players, sort]);

  const [clubhouseOpen, setClubhouseOpen] = useState(false);
  // Whether the date decides (the clubhouse opens itself at clubhouseOpensAt) or the Commissioner has set it.
  const [clubhouseAuto, setClubhouseAuto] = useState(true);
  const [launchArmed, setLaunchArmed] = useState(false);

  const loadPlayers = useCallback(async () => {
    setErrorMessage("");
    setIsLoading(true);

    try {
      const response = await fetchWithSession("/api/admin/players");
      const data = await response.json();

      if (!response.ok) {
        setErrorMessage(data.error ?? "The player list could not be loaded.");
        return;
      }

      setPlayers(data.players ?? []);
      setClubhouseOpen(data.clubhouseOpen === true);
      setClubhouseAuto(data.clubhouseAuto !== false);
      setLoadedAt(Date.now());
    } catch (reason) {
      if (reason instanceof SessionUnavailableError) {
        setErrorMessage("Please sign in before managing players.");
        return;
      }

      const error = reason instanceof Error ? reason : new Error("Player list request failed.");
      reportNetworkError(error, "/api/admin/players", "GET");
      setErrorMessage("The player list could not be loaded. Check your connection and try again.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    window.queueMicrotask(() => void loadPlayers());
  }, [loadPlayers]);

  /** The launch switch: open the clubhouse to every player, or close it back to the Commissioner and the beta players. Two taps. */
  async function setClubhouseForAll(open: boolean | null) {
    setErrorMessage("");
    setSuccessMessage("");
    setLaunchArmed(false);
    try {
      const response = await fetchWithSession("/api/admin/players", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clubhouseOpen: open }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setErrorMessage(data.error ?? "The clubhouse setting could not be saved."); return; }
      setClubhouseOpen(data.clubhouseOpen === true);
      setClubhouseAuto(data.clubhouseAuto !== false);
      setSuccessMessage(open === null ? "The clubhouse follows its date again: it opens itself to every player on Aug 1, 2027 at 3 AM ET." : open ? "The clubhouse is open to every player. Each player finds the light switch in the header." : "The clubhouse is closed again: only you and the players you let in have it.");
    } catch (reason) {
      if (reason instanceof SessionUnavailableError) { setErrorMessage("Please sign in before changing the clubhouse setting."); return; }
      reportNetworkError(reason instanceof Error ? reason : new Error("Clubhouse launch request failed."), "/api/admin/players", "PATCH");
      setErrorMessage("The clubhouse setting could not be saved. Check your connection and try again.");
    }
  }

  /** The clubhouse beta: let a player into the clubhouse (the light switch and /clubhouse) or take them out. */
  async function setClubhouse(player: Player, on: boolean) {
    setErrorMessage("");
    setSuccessMessage("");
    try {
      const response = await fetchWithSession("/api/admin/players", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId: player.id, clubhouseAccess: on }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setErrorMessage(data.error ?? "The clubhouse setting could not be saved."); return; }
      setSuccessMessage(on ? `${player.firstName} can open the clubhouse now.` : `${player.firstName} is back to the classic pages only.`);
      await loadPlayers();
    } catch (reason) {
      if (reason instanceof SessionUnavailableError) { setErrorMessage("Please sign in before changing the clubhouse setting."); return; }
      reportNetworkError(reason instanceof Error ? reason : new Error("Clubhouse setting request failed."), "/api/admin/players", "PATCH");
      setErrorMessage("The clubhouse setting could not be saved. Check your connection and try again.");
    }
  }

  /** Reverse a player's Pick'em forfeit. The button asks twice, because the player cannot un-reverse it. */
  async function reinstate(player: Player) {
    setErrorMessage("");
    setSuccessMessage("");
    try {
      const response = await fetchWithSession("/api/admin/pickem-forfeits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId: player.id }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setErrorMessage(data.error ?? "The forfeit could not be reversed."); return; }
      setReinstating(null);
      setSuccessMessage(`${player.firstName} is back in the Pick’em.`);
      await loadPlayers();
    } catch (reason) {
      if (reason instanceof SessionUnavailableError) { setErrorMessage("Please sign in before reinstating a player."); return; }
      reportNetworkError(reason instanceof Error ? reason : new Error("Reinstate request failed."), "/api/admin/pickem-forfeits", "POST");
      setErrorMessage("The forfeit could not be reversed. Check your connection and try again.");
    }
  }

  async function addPlayer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setErrorMessage("");
    setSuccessMessage("");

    const cleanedName = firstName.trim();

    if (!cleanedName) {
      setErrorMessage("Enter the player's first name.");
      return;
    }

    if (pin.length !== 4) {
      setErrorMessage("Enter a four-digit PIN.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetchWithSession("/api/admin/players", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ firstName: cleanedName, pin }),
      });
      const data = await response.json();

      if (!response.ok) {
        setErrorMessage(data.error ?? "The player could not be added.");
        return;
      }

      setFirstName("");
      setPin("");
      setSuccessMessage(data.message ?? "Player added successfully.");
      await loadPlayers();
    } catch (reason) {
      if (reason instanceof SessionUnavailableError) {
        setErrorMessage("Please sign in before adding a player.");
      } else {
        const error = reason instanceof Error ? reason : new Error("Player creation request failed.");
        reportNetworkError(error, "/api/admin/players", "POST");
        setErrorMessage("The player could not be added. Check your connection and try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  // Players on the control desk (owner, 2026-11-30): the pool's gauges and who has been away, the clubhouse launch switch, every player as a
  // compact card (PIN on flip cards, lamps for emails, app and notifications, one line of when they were last here, then their switches),
  // and adding a player at the foot. The same reads and switches as before.
  const chooseable = players.filter((player) => player.active);
  const chosen = chooseable.find((player) => player.id === chosenId);
  const flag = (on: boolean | null, word: string) => <li className="cd-flag"><Lamp size="sm" tone={on ? "ok" : "off"} />{word}<span className="sr-only"> {on ? "on" : "off"}</span></li>;
  return <div className="cd-page">
    <Plate info="Active players, and how many have the app, phone notifications and emails turned on." label="The pool" title={`The pool · ${players.length} total`}>
      {isLoading ? <p className="cd-line-right">Loading players…</p> : players.length === 0 ? <p className="cd-line-right">No players have been added.</p> : <>
        <Gauges label="The pool">
          <Gauge label="Active" tone="ok" value={String(totals.players)} />
          <Gauge label="Have the app" tone={totals.withApp === totals.players ? "ok" : "warn"} value={`${totals.withApp}/${totals.players}`} />
          <Gauge label="Notifications" tone={totals.withNotifications === totals.players ? "ok" : "warn"} value={`${totals.withNotifications}/${totals.players}`} />
          <Gauge label="Emails" tone={totals.withEmails === totals.players ? "ok" : "warn"} value={`${totals.withEmails}/${totals.players}`} />
        </Gauges>
        {quiet.length > 0 ? <ul className="cd-list cd-tapes"><Tape>{`Not here in the last 7 days: ${quiet.map((player) => player.firstName).join(", ")}`}</Tape></ul> : null}
      </>}
    </Plate>
    {errorMessage && !isLoading ? <p className="cd-error" role="alert">{errorMessage}{players.length === 0 ? <> <button className="cd-more" onClick={() => void loadPlayers()} type="button">Retry</button></> : null}</p> : null}
    {successMessage ? <p className="cd-note" role="status">{successMessage}</p> : null}

    <div aria-label="Clubhouse for everyone" className="cd-plate" role="group">
      <div className="cd-plate-head"><div className="cd-plate-title"><Titled as="h2" info={`${clubhouseOpen ? "Every player has the light switch in the header and can use the clubhouse." : "Only you and the players you let in (Clubhouse On on their card) have it."} ${clubhouseAuto ? (clubhouseOpen ? "It opened itself on Aug 1, 2027." : "It opens itself to every player on Aug 1, 2027 at 3 AM ET.") : "You set this by hand, so Aug 1, 2027 no longer changes it; Follow Aug 1 hands it back to the date."}`} title={`Clubhouse for everyone · ${clubhouseOpen ? "On" : "Off"}${clubhouseAuto ? (clubhouseOpen ? " · since Aug 1" : " · opens Aug 1") : ""}`} /></div>
        <div className="cd-actions">
          {launchArmed ? <Switch onClick={() => setLaunchArmed(false)}>Cancel</Switch> : null}
          {!launchArmed && !clubhouseAuto ? <Switch onClick={() => void setClubhouseForAll(null)}>Follow Aug 1</Switch> : null}
          <Switch lit={launchArmed} onClick={() => { if (launchArmed) void setClubhouseForAll(!clubhouseOpen); else setLaunchArmed(true); }}>{launchArmed ? (clubhouseOpen ? "Tap again to close it to everyone" : "Tap again to open it to everyone") : clubhouseOpen ? "Close to everyone" : "Open to everyone"}</Switch>
        </div>
      </div>
    </div>

    {chooseable.length ? <Plate info="Pick a player to let them into the clubhouse beta or give them extra picks." label="One player" title="One player">
      <ChoiceChips even label="Choose a player" onChange={setChosenId} options={chooseable.map((player) => ({ value: player.id, label: player.firstName }))} value={chosen?.id ?? ""} />
      {chosen ? <div className="cd-one-player">
        {!chosen.isCommissioner ? <div className="cd-player-row">
          <span>Clubhouse <small>beta</small></span>
          <Switch label={`Clubhouse for ${chosen.firstName}`} lit={Boolean(chosen.clubhouseAccess)} pressed={Boolean(chosen.clubhouseAccess)} onClick={() => void setClubhouse(chosen, !chosen.clubhouseAccess)}><span aria-hidden="true">{chosen.clubhouseAccess ? "On" : "Off"}</span></Switch>
        </div> : null}
        <ExtraPicks firstName={chosen.firstName} key={chosen.id} onDone={(message) => { setErrorMessage(message.ok ? "" : message.text); setSuccessMessage(message.ok ? message.text : ""); }} playerId={chosen.id} />
      </div> : null}
    </Plate> : null}

    {players.length ? <Plate actions={<div aria-label="Order the players" className="cd-actions" role="group">
      <Switch lit={sort === "name"} onClick={() => setSort("name")} pressed={sort === "name"}>Name</Switch>
      <Switch lit={sort === "seen"} onClick={() => setSort("seen")} pressed={sort === "seen"}>Last seen</Switch>
    </div>} label="Players" title="Players">
      <ul className="players-list cd-players">
        {shown.map((player) => <li className="player-card cd-player" key={player.id}>
          <div className="cd-player-head">
            <h3>{player.firstName}{player.isCommissioner || !player.active ? <small>{player.isCommissioner ? "Commissioner" : "Inactive"}</small> : null}</h3>
            <Readout label={`PIN ${player.loginPin ?? "not set"}`} value={player.loginPin ?? "----"} />
          </div>
          <ul aria-label={`What ${player.firstName} has turned on`} className="cd-flags">
            {flag(player.emailNotificationsEnabled, "Emails")}
            {flag(player.hasApp, "App")}
            {player.notificationsOn === null ? null : flag(player.notificationsOn, "Notifications")}
            {player.active && !player.isCommissioner && !clubhouseOpen ? flag(Boolean(player.clubhouseAccess), "Clubhouse") : null}
          </ul>
          <p className="cd-player-seen">{lastSeenLabel(player.lastActiveAt, loadedAt)} · {visitsLabel(player.visitDays) ?? "Unknown"} this week{player.lastSeenOn ? <> · {player.lastSeenOn}</> : null}</p>
          {player.forfeited ? <div className="cd-player-row">
            <State tone="bad">Forfeited the Pick’em playoffs</State>
            <div className="cd-actions">{reinstating === player.id ? <>
              <Switch onClick={() => setReinstating(null)}>Cancel</Switch>
              <Switch lit onClick={() => void reinstate(player)}>Yes, reinstate {player.firstName}</Switch>
            </> : <Switch onClick={() => setReinstating(player.id)}>Reinstate</Switch>}</div>
          </div> : null}
        </li>)}
      </ul>
    </Plate> : null}

    <Plate info="Give each player their own four-digit PIN; it is how they sign in, and it can be seen here at any time. Add a last initial only when two players share a first name." title="Add a player">
      <form className="cd-form" onSubmit={addPlayer}>
        <label className="is-wide"><span>Name shown in standings</span><input autoComplete="off" className="cd-input" id="firstName" maxLength={40} onChange={(event) => setFirstName(event.target.value)} placeholder="Mike" type="text" value={firstName} /></label>
        <label><span>Four-digit PIN</span><input autoComplete="new-password" className="cd-input is-pin" id="pin" inputMode="numeric" maxLength={4} minLength={4} onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 4))} pattern="[0-9]*" placeholder="0000" type="text" value={pin} /></label>
        <button className="cd-switch is-lit" disabled={!firstName.trim() || pin.length !== 4 || isSubmitting} type="submit">{isSubmitting ? "Adding player…" : "Add Player"}</button>
      </form>
    </Plate>
  </div>;
}
