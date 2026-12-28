import { coverMargin, kickoffLabel, lineFor } from "./game-lines.js";

/**
 * Your ticket at the foot of the clubhouse, worked out from the same two reads the room makes (the Standings' /api/home and the
 * Slate's /api/board). It is the one place the ticket's states are decided, so every state reads the same way everywhere:
 *
 *  Places: a regular week has one place a pick (Pick 1, Pick 2) then Survivor's while the player is still in it; a playoff round has
 *  one place a game, in kickoff order (BUF @ KC until it is picked), and no Survivor. Each place is one of:
 *    - open      not picked, and a game it could go on has not kicked off       note: Open
 *    - missed    not picked, and nothing left to pick it on (or out of the race) note: No pick
 *    - in        picked, its game not decided                                    note: Sun 1:00 / Live / Postponed
 *    - won/lost  picked and graded (Pick'em against the spread, a push a loss;   note: Won 27–20 / Lost 20–27 / Push · loss
 *                Survivor straight up, a tie a loss)                                    (Survivor: Won 27–20 / Lost / Tie · loss)
 *
 *  The ticket says one thing in its corner (a small word over a short value) and one on its stub, from the first of these that holds:
 *    forfeited          FORFEITED / Score stands                 stub VIEW
 *    out of the race    RACE OVER / Score stands                 stub VIEW
 *    week final         FINAL / 1–1                                   stub FINAL / VIEW
 *    a pick owed        (nothing: the stub says it)                  stub N LEFT / PICK
 *    all in, changeable CHANGE / until kickoff (as the Big Board's bar)  stub ALL IN / VIEW
 *    all in, locked     Locked                                        stub ALL IN / VIEW
 *  (All in: the stub already says ALL IN, so the corner does not repeat it; owner, 2026-12-06, the two together ran off the ticket.)
 *  (Saved, with the time, takes the corner for a while after a save; the page adds it.)
 *
 * Where a player stands is never on the ticket: that is the Big Board's to say.
 *
 * @typedef {import("./api-contracts").SlateGame} SlateGame
 * @typedef {{ gameId: string, teamId: string }} MyPick
 * @typedef {{ team?: string, line?: string, label: string, note: string, state: "off" | "missed" | "in" | "won" | "lost", survivor?: boolean }} TicketPlace
 * @param {{ home: import("./api-contracts").StandingsResponse, board: import("./api-contracts").SlateResponse }} reads
 */
export function roomTicket({ home, board }) {
  const games = [...(board.games ?? [])].sort((a, b) => Date.parse(a.kickoffAt ?? "") - Date.parse(b.kickoffAt ?? ""));
  if (!games.length) return null;
  const byId = new Map(games.map((game) => [game.id, game]));
  /** A game known to be in the week (every id looked up here came from it). */
  const gameOf = (/** @type {string} */ id) => /** @type {SlateGame} */ (byId.get(id));
  const now = Date.parse(board.serverTime ?? home.serverTime ?? new Date().toISOString());
  const upcoming = (/** @type {SlateGame | undefined} */ game) => Boolean(game) && game !== undefined && game.status === "scheduled" && Date.parse(game.kickoffAt) > now;
  const playoff = Boolean(home.isPlayoff);
  const picks = (board.myPicks ?? []).filter((pick) => byId.has(pick.gameId));
  const pickIn = (/** @type {SlateGame} */ game) => picks.find((pick) => pick.gameId === game.id);
  const survivor = board.survivor;
  const inSurvivor = !playoff && Boolean(survivor?.available && survivor.status === "active");
  const forfeited = Boolean(board.pickem?.forfeit?.forfeited);
  // Out before the playoffs, the ticket stays for Survivor.
  const out = Boolean(board.pickem?.playoffEliminated);
  const raceOver = forfeited || (out && !inSurvivor);
  const weekFinal = home.weekStatus === "complete" || games.every((game) => game.status === "final");
  const anyUpcoming = games.some(upcoming);
  const canPick = !raceOver && !weekFinal && anyUpcoming;

  /** @type {(game: SlateGame, teamId: string) => "away" | "home"} */
  const side = (game, teamId) => (teamId === game.awayTeamId ? "away" : "home");
  /** @type {(game: SlateGame, teamId: string) => string} */
  const abbreviation = (game, teamId) => (side(game, teamId) === "away" ? game.awayTeamAbbreviation : game.homeTeamAbbreviation);
  /** @type {(game: SlateGame, teamId: string) => { own: number, other: number } | null} */
  const scores = (game, teamId) => {
    const own = side(game, teamId) === "away" ? game.awayScore : game.homeScore;
    const other = side(game, teamId) === "away" ? game.homeScore : game.awayScore;
    return own === null || own === undefined || other === null || other === undefined ? null : { own, other };
  };
  const shortKickoff = (/** @type {SlateGame} */ game) => kickoffLabel(game.kickoffAt).replace(/ (AM|PM)$/, "");
  const before = (/** @type {SlateGame} */ game) => (game.status === "live" ? "Live" : game.status === "scheduled" ? shortKickoff(game) : game.status === "final" ? "Final" : capitalized(game.status));

  // A Pick'em pick: graded against the spread (a push is a loss, and says so).
  /** @type {(pick: MyPick) => TicketPlace} */
  const pickemPlace = (pick) => {
    const game = gameOf(pick.gameId);
    const result = side(game, pick.teamId) === "away" ? game.awayResult : game.homeResult;
    const score = scores(game, pick.teamId);
    const line = lineFor(game, pick.teamId);
    const push = result === "loss" && score && coverMargin(score.own, score.other, line) === 0;
    const state = result === "win" ? "won" : result === "loss" ? "lost" : "in";
    const said = score ? ` ${score.own}–${score.other}` : "";
    const note = push ? "Push · loss" : result === "win" ? `Won${said}` : result === "loss" ? `Lost${said}` : before(game);
    return { team: abbreviation(game, pick.teamId), line: line === "—" ? "" : line, label: "", note, state };
  };
  // Survivor's pick: straight up, a tie a loss.
  /** @type {() => TicketPlace} */
  const survivorPlace = () => {
    const pick = survivor.pick;
    const game = pick ? byId.get(pick.game_id) : null;
    if (!game || !pick) return { label: "Survivor", note: canPick ? "Open" : "No pick", state: canPick ? "off" : "missed", survivor: true };
    const score = game.status === "final" ? scores(game, pick.selected_team_id) : null;
    const state = !score ? "in" : score.own > score.other ? "won" : "lost";
    const note = !score ? before(game) : score.own === score.other ? "Tie · loss" : `${state === "won" ? "Won" : "Lost"} ${score.own}–${score.other}`;
    return { team: abbreviation(game, pick.selected_team_id), label: "Survivor", note, state, survivor: true };
  };
  /** @type {(label: string, open: boolean) => TicketPlace} */
  const empty = (label, open) => ({ label, note: open ? "Open" : "No pick", state: open ? "off" : "missed" });

  /** @type {TicketPlace[]} */
  let places;
  if (playoff) {
    // A place a game: picked, or open until its own game kicks off.
    places = games.map((game) => { const pick = pickIn(game); return pick ? pickemPlace(pick) : empty(`${game.awayTeamAbbreviation} @ ${game.homeTeamAbbreviation}`, canPick && upcoming(game)); });
  } else {
    const wanted = out ? picks.length : Math.max(home.maxPicks ?? 0, picks.length);
    const picked = [...picks].sort((a, b) => Date.parse(gameOf(a.gameId).kickoffAt) - Date.parse(gameOf(b.gameId).kickoffAt));
    // A regular week's picks can go on any game still to kick off, so a place stays open while any game does.
    places = [
      ...picked.map(pickemPlace),
      ...Array.from({ length: wanted - picked.length }, (_, index) => empty(`Pick ${picked.length + index + 1}`, canPick)),
      ...(inSurvivor ? [survivorPlace()] : []),
    ];
  }
  if (!places.length) return null;

  const owed = places.filter((place) => place.state === "off").length;
  const changeable = picks.some((pick) => upcoming(byId.get(pick.gameId))) || Boolean(inSurvivor && survivor.pick && upcoming(byId.get(survivor.pick.game_id)));
  const won = places.filter((place) => !place.survivor && place.state === "won").length;
  const lost = places.filter((place) => !place.survivor && place.state === "lost").length;

  // The corner: a small word over a short value, the same shape in every state.
  const status = forfeited ? { label: "Forfeited", text: "Score stands" }
    : raceOver ? { label: "Race over", text: "Score stands" }
    : weekFinal ? { label: "Final", text: `${won}–${lost}` }
    : owed ? null
    : changeable ? { label: "Change", text: "until kickoff" }
    : { label: "", text: "Locked" };
  return {
    places,
    // The lamps, one a place, for the Lab's pinned ticket and anything that only wants the lights.
    lamps: places.map((place) => (place.state === "missed" ? "off" : place.state)),
    survivor: inSurvivor,
    owed,
    status,
    action: owed ? "PICK" : "VIEW",
    stub: owed ? `${owed} LEFT` : raceOver ? "" : weekFinal ? "FINAL" : "ALL IN",
  };
}

const capitalized = (/** @type {string} */ text) => (text ? text[0].toUpperCase() + text.slice(1) : "");
