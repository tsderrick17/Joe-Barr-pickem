/**
 * Fixed sample data for the Standings screenshot baseline: the signed-in
 * player's ticket, the Pick'em Pad, the Survivor Table, and the Bowl Card.
 * The real home page renders in a browser with these responses; no database.
 */

const NAMES = ["Gary", "Connor", "Tyler", "Rick", "Zac", "Ron", "Al", "Dana"];
const TEAMS = [
  ["Los Angeles Rams", "LAR"], ["Green Bay Packers", "GB"], ["Buffalo Bills", "BUF"], ["Kansas City Chiefs", "KC"],
  ["Tennessee Titans", "TEN"], ["Baltimore Ravens", "BAL"], ["San Francisco 49ers", "SF"], ["Philadelphia Eagles", "PHI"],
  ["Detroit Lions", "DET"], ["Dallas Cowboys", "DAL"], ["Houston Texans", "HOU"], ["Seattle Seahawks", "SEA"],
];
const SPREADS = ["-3", "+4.5", "-6", "-7.5", "+11.5", "-9.5", "-2.5", "+3", "-1.5", "+6", "-4", "+2.5"];
const KICKOFFS = [
  "2026-10-04T17:00:00Z", "2026-10-04T17:00:00Z", "2026-10-04T20:25:00Z", "2026-10-05T00:20:00Z",
  "2026-10-04T17:00:00Z", "2026-10-04T17:00:00Z", "2026-10-04T20:25:00Z", "2026-10-06T00:15:00Z",
  "2026-10-04T17:00:00Z", "2026-10-04T20:05:00Z", "2026-10-05T00:20:00Z", "2026-10-04T20:25:00Z",
];

function pick(index, { reveal, result }) {
  const [label, abbreviation] = TEAMS[index % TEAMS.length];
  if (!reveal) return { label: null, isHidden: true, resultMark: "" };
  return {
    label, abbreviation, isHidden: false, resultMark: result, spread: SPREADS[index % SPREADS.length],
    isLineLocked: true, kickoffAt: KICKOFFS[index % KICKOFFS.length],
  };
}

function results(seed, count) {
  // Deterministic mix of wins, losses, and not-yet-graded picks.
  return Array.from({ length: count }, (_, index) => ["W", "L", "", "W", "L", "W"][(seed + index * 2) % 6]);
}

function rows({ maxPicks, playoff }) {
  return NAMES.map((firstName, playerIndex) => {
    const marks = results(playerIndex, maxPicks);
    return {
      id: `p${playerIndex}`,
      firstName,
      wins: 9 - playerIndex + (playoff ? 0 : 3),
      playoffEliminated: playoff && playerIndex >= 6,
      forfeited: playoff && playerIndex === 4,
      trophies: playerIndex === 0 ? ["Pick'em Champion 2025"] : [],
      holdsPickemTrophy: playerIndex === 0,
      picks: Array.from({ length: maxPicks }, (_, slot) => pick(playerIndex * 2 + slot, { reveal: playerIndex !== 5, result: marks[slot] })),
    };
  });
}

// In the order /api/home sends them: still in first, by name; then those out, the most recently eliminated first (ties by name).
function survivorRows({ viewerOutWeek }) {
  const outWeek = (playerIndex) => (playerIndex === 2 ? viewerOutWeek : playerIndex >= 5 ? 3 : null);
  const order = NAMES.map((firstName, playerIndex) => ({ firstName, playerIndex, out: outWeek(playerIndex) }))
    .sort((a, b) => (a.out === null) !== (b.out === null) ? (a.out === null ? -1 : 1) : a.out === null ? a.firstName.localeCompare(b.firstName) : b.out - a.out || a.firstName.localeCompare(b.firstName));
  return order.map(({ firstName, playerIndex }) => {
    const out = outWeek(playerIndex); // index 2 is the viewer
    const played = out ?? 5;
    const picks = Array.from({ length: 18 }, (_, week) => {
      if (week >= played) return null;
      const lost = out !== null && week === out - 1;
      return { ...pick(playerIndex + week * 3, { reveal: true, result: lost ? "L" : "W" }), abbreviation: TEAMS[(playerIndex + week * 3) % TEAMS.length][1] };
    });
    return {
      id: `s${playerIndex}`, playerId: `p${playerIndex}`, firstName, trophies: [],
      status: out === null ? "active" : "eliminated",
      requiredThisPeriod: out === null || out === 5,
      // The current week's pick: an eliminated player has none this week.
      pick: out === null ? picks[4] : null,
      picks,
    };
  });
}

const base = {
  serverTime: "2026-10-04T18:30:00Z",
  viewerPlayerId: "p2",
  isCommissioner: false,
  seasonSnapshotReleased: false,
  showSurvivorStandings: true,
  showBowlCard: false,
  showPoolChat: false,
  hidePickemEliminatedRows: false,
  hideSurvivorEliminatedRows: false,
  isPlayoff: false,
  week: "Week 5",
  weekStatus: "active",
  maxPicks: 2,
  nextRevealAt: null,
  survivorAvailable: true,
  survivorNotice: null,
  survivorChampionPlayerId: null,
  survivorComplete: false,
  survivorChampionName: null,
};

export const SCENARIOS = {
  // The viewer is still in Survivor: the ticket has its Survivor section.
  "regular-in": { ...base, rows: rows({ maxPicks: 2 }), survivorRows: survivorRows({ viewerOutWeek: null }) },
  // The Commissioner gave you (Tyler) and Gary an extra pick this week: you have made yours, Gary has not. The Pad grows a third column.
  "regular-extra-pick": { ...base, extraPicks: { p2: 1, p0: 1 }, rows: rows({ maxPicks: 2 }).map((row) => (row.id === "p2" ? { ...row, picks: [...row.picks, pick(9, { reveal: true, result: "" })] } : row)), survivorRows: survivorRows({ viewerOutWeek: null }) },
  // The viewer was eliminated in week 2: the ticket is one column.
  "regular-out": { ...base, rows: rows({ maxPicks: 2 }), survivorRows: survivorRows({ viewerOutWeek: 2 }) },
  // Both tables hide their eliminated rows and the Bowl Card is open.
  "regular-hidden-rows": { ...base, hidePickemEliminatedRows: true, hideSurvivorEliminatedRows: true, showBowlCard: true, rows: rows({ maxPicks: 2 }), survivorRows: survivorRows({ viewerOutWeek: 2 }) },
  // Survivor has a champion: the section is gone for everyone.
  "regular-complete": { ...base, survivorComplete: true, survivorChampionPlayerId: "p0", survivorChampionName: "Gary", rows: rows({ maxPicks: 2 }), survivorRows: survivorRows({ viewerOutWeek: 2 }).map((row) => ({ ...row, status: "complete" })) },
  // Survivor has a champion and the viewer is that champion: their entry is still "active" in the database, but the competition is over, so the
  // ticket is Pick'em only and owes two selections, not three.
  "regular-complete-champion": { ...base, survivorComplete: true, survivorChampionPlayerId: "p2", survivorChampionName: "Tyler", rows: rows({ maxPicks: 2 }), survivorRows: survivorRows({ viewerOutWeek: null }).map((row) => (row.playerId === "p2" ? row : { ...row, status: "eliminated", requiredThisPeriod: false })) },
  // Wild Card weekend: six picks each, Survivor is over.
  "playoff-wildcard": { ...base, isPlayoff: true, week: "Wild Card", maxPicks: 6, serverTime: "2027-01-10T19:00:00Z", showSurvivorStandings: false, survivorAvailable: false, rows: rows({ maxPicks: 6, playoff: true }), survivorRows: [] },
  // Divisional round: four picks each.
  "playoff-divisional": { ...base, isPlayoff: true, week: "Divisional Round", maxPicks: 4, serverTime: "2027-01-17T19:00:00Z", showSurvivorStandings: false, survivorAvailable: false, rows: rows({ maxPicks: 4, playoff: true }), survivorRows: [] },
  // Conference Championships (two picks each) and the Super Bowl (one): the dress rehearsal's last two rounds.
  "playoff-conference": { ...base, isPlayoff: true, week: "Conference Championships", maxPicks: 2, serverTime: "2027-01-24T21:00:00Z", showSurvivorStandings: false, survivorAvailable: false, rows: rows({ maxPicks: 2, playoff: true }), survivorRows: [] },
  "playoff-superbowl": { ...base, isPlayoff: true, week: "Super Bowl", maxPicks: 1, serverTime: "2027-02-15T00:30:00Z", showSurvivorStandings: false, survivorAvailable: false, rows: rows({ maxPicks: 1, playoff: true }), survivorRows: [] },
  // The off-season after the graded Super Bowl: every table is shown whole whatever the player had hidden, the
  // hide and "− OUT" buttons are gone, and a closed banner leads the page.
  "off-season": { ...base, seasonPhase: "off_season", isPlayoff: true, week: "Super Bowl", weekStatus: "complete", maxPicks: 1, serverTime: "2027-02-20T18:00:00Z", showSurvivorStandings: false, showBowlCard: false, hidePickemEliminatedRows: true, hideSurvivorEliminatedRows: true, survivorAvailable: false, rows: rows({ maxPicks: 1, playoff: true }), survivorRows: [] },
  // A player out of the playoff race mid-playoffs gets the same quiet page: banner, no ticket.
  // The viewer forfeited the playoffs: the same quiet page, and their own row wears the FORFEITED stamp.
  "playoff-viewer-forfeited": { ...base, viewerPlayerId: "p4", isPlayoff: true, week: "Divisional Round", maxPicks: 4, serverTime: "2027-01-17T19:00:00Z", showSurvivorStandings: false, survivorAvailable: false, rows: rows({ maxPicks: 4, playoff: true }), survivorRows: [] },
  "playoff-viewer-out": { ...base, viewerPlayerId: "p7", isPlayoff: true, week: "Divisional Round", maxPicks: 4, serverTime: "2027-01-17T19:00:00Z", showSurvivorStandings: false, survivorAvailable: false, rows: rows({ maxPicks: 4, playoff: true }), survivorRows: [] },
  // The Bowl Card in its other states (the Bowl data for each is BOWL_BY_SCENARIO).
  "bowl-results": { ...base, showBowlCard: true, serverTime: "2026-12-21T15:00:00Z", rows: rows({ maxPicks: 2 }), survivorRows: survivorRows({ viewerOutWeek: 2 }) },
  "bowl-champion": { ...base, showBowlCard: true, serverTime: "2027-01-12T15:00:00Z", rows: rows({ maxPicks: 2 }), survivorRows: survivorRows({ viewerOutWeek: 2 }) },
  "bowl-claim-open": { ...base, showBowlCard: true, rows: rows({ maxPicks: 2 }), survivorRows: survivorRows({ viewerOutWeek: 2 }) },
  "bowl-closed-not-joined": { ...base, showBowlCard: true, rows: rows({ maxPicks: 2 }), survivorRows: survivorRows({ viewerOutWeek: 2 }) },
  // The Bowl Card the morning the pool opens: the viewer has just claimed a seat and is the only one in it, with nothing graded.
  "bowl-just-joined": { ...base, showBowlCard: true, rows: rows({ maxPicks: 2 }), survivorRows: survivorRows({ viewerOutWeek: 2 }) },
  // The Bowl Card with a game postponed and another cancelled: the word stands where the line would be, and neither has a result.
  "bowl-disrupted": { ...base, showBowlCard: true, serverTime: "2026-12-21T15:00:00Z", rows: rows({ maxPicks: 2 }), survivorRows: survivorRows({ viewerOutWeek: 2 }) },
  // The Bowl Card that evening, seven hours after the Cure Bowl kicked off with no final yet: "Final score pending" stands where its line would be (the card opens on that day).
  "bowl-final-pending": { ...base, showBowlCard: true, serverTime: "2026-12-21T01:00:00Z", rows: rows({ maxPicks: 2 }), survivorRows: survivorRows({ viewerOutWeek: 2 }) },
  "bowl-minimized": { ...base, showBowlCard: false, rows: rows({ maxPicks: 2 }), survivorRows: survivorRows({ viewerOutWeek: 2 }) },
  // In the playoffs the Season Snapshot gets a Regular | Playoffs switch (it opens on the playoffs).
  "commissioner-playoff": { ...base, isCommissioner: true, seasonSnapshotReleased: true, isPlayoff: true, week: "Wild Card", maxPicks: 6, serverTime: "2027-01-10T19:00:00Z", showSurvivorStandings: false, survivorAvailable: false, rows: rows({ maxPicks: 6, playoff: true }), survivorRows: [] },
  // The holiday weeks: the Pick'em Pad wears that holiday's skin (src/lib/pad-skin.js), with one player's picks still hidden.
  "skin-halloween": { ...base, week: "Week 8", padSkin: "halloween", serverTime: "2027-10-31T18:30:00Z", rows: rows({ maxPicks: 2 }), survivorRows: survivorRows({ viewerOutWeek: null }) },
  "skin-thanksgiving": { ...base, week: "Week 12", padSkin: "thanksgiving", serverTime: "2026-11-26T18:30:00Z", rows: rows({ maxPicks: 2 }), survivorRows: survivorRows({ viewerOutWeek: null }) },
  "skin-christmas": { ...base, week: "Week 16", padSkin: "christmas", serverTime: "2026-12-25T18:30:00Z", rows: rows({ maxPicks: 2 }), survivorRows: survivorRows({ viewerOutWeek: null }) },
  // A commissioner can turn the pad over to the Season Snapshot.
  "commissioner": { ...base, isCommissioner: true, seasonSnapshotReleased: true, rows: rows({ maxPicks: 2 }), survivorRows: survivorRows({ viewerOutWeek: 2 }) },
};

/** Bowl Pool data per Standings scenario; scenarios not listed use the default Bowl Card. */
export const BOWL_BY_SCENARIO = {
  "bowl-results": { graded: 3, viewerPicks: { "bowl-0": "h0", "bowl-1": "a1", "bowl-2": "h2" } },
  "bowl-champion": { graded: 6, champion: true, viewerPicks: { "bowl-0": "h0", "bowl-1": "a1", "bowl-2": "h2", "bowl-3": "a3", "bowl-4": "h4", "bowl-5": "a5" } },
  "bowl-claim-open": { optedIn: false, entryOpen: true },
  "bowl-closed-not-joined": { optedIn: false, entryOpen: false },
  "bowl-just-joined": { optedIn: true, entryOpen: true, only: [2], fresh: true },
  "bowl-final-pending": { graded: 1, revealed: 2, viewerPicks: { "bowl-0": "h0", "bowl-1": "a1", "bowl-2": "h2" }, gameOverrides: { 1: { status: "live" } } },
  "bowl-disrupted": { graded: 1, viewerPicks: { "bowl-0": "h0", "bowl-1": "a1", "bowl-2": "h2" }, gameOverrides: { 1: { status: "postponed" }, 2: { status: "cancelled" } } },
};

export function homeResponse(name) {
  const scenario = SCENARIOS[name];
  if (!scenario) throw new Error(`Unknown Standings scenario: ${name}`);
  return scenario;
}

/**
 * The pool at its full size, eleven players, for the states that depend on how many names there are (the Season Snapshot's key):
 * the home answer and the snapshot, each with three more players than the usual eight.
 */
export function withElevenPlayers(home, snapshot) {
  const added = ["Steve", "John", "Shane"].map((firstName, index) => ({
    ...home.rows[home.rows.length - 1], id: `p${NAMES.length + index}`, firstName, wins: 2 + index,
    playoffEliminated: false, forfeited: false, trophies: [], holdsPickemTrophy: false,
  }));
  const withScores = (weeks) => weeks.map((week, weekIndex) => ({
    ...week, scores: [...week.scores, ...added.map((player, index) => ({ playerId: player.id, wins: Math.max(0, Math.round((weekIndex + 1) * (0.9 - index * 0.2))) }))],
  }));
  return {
    home: { ...home, rows: [...home.rows, ...added] },
    snapshot: { ...snapshot, regular: withScores(snapshot.regular), playoffs: withScores(snapshot.playoffs), colorOrder: [...snapshot.colorOrder, ...added.map((player) => player.id)] },
  };
}

// The seven Eastern game days of a usual postseason: the round each belongs to and the day it is played.
const PLAYOFF_DAYS = [
  ["Wild Card", "SAT"], ["Wild Card", "SUN"], ["Wild Card", "MON"],
  ["Divisional Round", "SAT"], ["Divisional Round", "SUN"],
  ["Conference Championships", "SUN"], ["Super Bowl", "SUN"],
];
// What each later game day adds for the player at the top of the order; those further down the order add less.
const DAY_GAINS = [0, 2, 1, 2, 1, 1, 1];

/**
 * Cumulative wins by week for the Season Snapshot, in a fixed order. In the playoff scenario `days` is how many playoff game days
 * are final and charted (0 is Wild Card weekend before Saturday's games end; 7 is the whole postseason).
 */
export function seasonSnapshotResponse(scenario = "", weekCount = 5, days = 1) {
  const scores = NAMES.map((_, playerIndex) => Array.from({ length: weekCount }, (_, week) => Math.max(0, Math.round((week + 1) * (1.8 - playerIndex * 0.12)))));
  return {
    regular: Array.from({ length: weekCount }, (_, week) => ({
      id: `week-${week + 1}`, label: `Week ${week + 1}`, complete: week < weekCount - 1,
      scores: NAMES.map((_, playerIndex) => ({ playerId: `p${playerIndex}`, wins: scores[playerIndex][week] })),
    })),
    playoffs: scenario !== "commissioner-playoff" ? []
      // Before the first game day is final the first day waits on the axis with nothing to plot.
      : days === 0 ? [{ id: "playoff-1", label: "Wild Card", day: "SAT", roundDays: 3, complete: false, scores: [] }]
        : PLAYOFF_DAYS.slice(0, days).map(([label, day], index) => ({
          id: `playoff-${index + 1}`, label, day, roundDays: PLAYOFF_DAYS.filter(([round]) => round === label).length, complete: true,
          // The first game day lifts everyone from their regular-season total; each later day adds fewer wins to those further down the order.
          scores: NAMES.map((_, playerIndex) => ({
            playerId: `p${playerIndex}`,
            wins: Math.max(0, Math.round(4 * (1.8 - playerIndex * 0.12))) + Math.max(0, 6 - playerIndex)
              + DAY_GAINS.slice(0, index + 1).reduce((sum, gain) => sum + Math.max(0, gain - Math.floor(playerIndex / 2)), 0),
          })),
        })),
    colorOrder: NAMES.map((_, playerIndex) => `p${playerIndex}`),
  };
}

// Sample school colors (primary, alternate) as the schedule import saves them.
const BOWL_GAMES = [
  ["Frisco Bowl", ["Memphis", "MEM", "#003087", "#898d8d"], ["Toledo", "TOL", "#15397f", "#ffd200"], "-3.5"],
  ["Cure Bowl", ["Troy", "TROY", "#8a2432", "#b1b3b3"], ["Buffalo", "BUFF", "#005bbb", "#ffffff"], "-1"],
  ["Gasparilla Bowl", ["Georgia Southern", "GSU", "#011e41", "#87714d"], ["Marshall", "MRSH", "#00b140", "#ffffff"], "-6.5"],
  ["Rose Bowl (QF)", ["Ohio State", "OSU", "#bb0000", "#666666"], ["Oregon", "ORE", "#154733", "#fee123"], "-3"],
  ["Salute to Veterans", ["Troy", "TROY", "#8a2432", "#b1b3b3"], ["Buffalo", "BUFF", "#005bbb", "#ffffff"], "-2"],
  ["Frisco Football Classic", ["Memphis", "MEM", "#003087", "#898d8d"], ["Toledo", "TOL", "#15397f", "#ffd200"], "-4"],
].map(([bowl_name, away, home, spread], index) => ({
  id: `bowl-${index}`, bowl_name, status: index === 0 ? "final" : "scheduled", kickoff_at: `2026-12-${19 + index}T18:00:00Z`,
  venue_city: ["Frisco", "Orlando", "Tampa", "Pasadena", "Montgomery", "Frisco"][index], venue_state: ["TX", "FL", "FL", "CA", "AL", "TX"][index], time_confirmed: true,
  away_team_id: `a${index}`, home_team_id: `h${index}`,
  awayTeam: { id: `a${index}`, full_name: away[0], short_name: away[0], abbreviation: away[1], primary_color: away[2], secondary_color: away[3] },
  homeTeam: { id: `h${index}`, full_name: home[0], short_name: home[0], abbreviation: home[1], primary_color: home[2], secondary_color: home[3] },
  line: { favorite_team_id: `h${index}`, locked_spread: spread, locked_at: "2026-12-01T00:00:00Z" },
}));

/** A small Bowl Card for the scenarios that open it. */
export function bowlResponse({ optedIn = true, entryOpen = false, picks = {}, graded = 0, champion = false, viewerPicks = {}, guess = /** @type {number | null} */ (null), only = /** @type {number[] | null} */ (null), fresh = false, revealed = /** @type {number | null} */ (null), gameOverrides = /** @type {Record<number, object>} */ ({}) } = {}) {
  // `graded` games are final: every player has a deterministic win or loss on each. `only` keeps just those players (by position in NAMES);
  // `revealed` (at least `graded`) games have kicked off: the server sends every pick from kickoff, still pending until the game is graded.
  // `fresh` starts everyone at 0 and 0 (the pool's first morning); `gameOverrides` changes single games (by position), to show a game with no announced time, a preliminary line, or one called off.
  const games = BOWL_GAMES.map((game, index) => ({ ...game, status: index < graded ? "final" : game.status, ...gameOverrides[index] }));
  const own = /** @type {Record<string, string>} */ ({ ...picks, ...viewerPicks });
  // The viewer (Tyler, p2) is in it too, as the server sends every entry's picks from kickoff: with the team they picked, where they picked one.
  const publicPicks = NAMES.flatMap((_, playerIndex) => games.slice(0, Math.max(graded, revealed ?? 0)).map((game, gameIndex) => ({
    playerId: `p${playerIndex}`, game_id: game.id,
    selected_team_id: playerIndex === 2 ? own[game.id] : gameIndex < graded || playerIndex % 2 === 0 ? game.line.favorite_team_id : game.away_team_id,
    result: gameIndex >= graded ? "pending" : (playerIndex + gameIndex * 2) % 3 === 0 ? "loss" : "win",
  }))).filter((pick) => pick.selected_team_id);
  return {
    season: { season_year: 2026, championship_game_id: "bowl-3" }, optedIn, entryOpen, entry: optedIn ? { championship_total_guess: guess ?? (graded ? 51 : null) } : null, games,
    standings: NAMES.map((playerName, index) => ({ playerId: `p${index}`, playerName, wins: fresh ? 0 : 4 - (index % 4), losses: fresh ? 0 : index % 3, tiebreakerTotal: graded ? 40 + index : null, trophies: champion && index === 0 ? ["Bowl Pool Champion 2026"] : [], holdsTrophy: champion && index === 0 })).filter((_, index) => !only || only.includes(index)),
    championships: champion ? [{ playerId: "p0", seasonYear: 2026, playerName: NAMES[0] }] : [],
    publicPicks, ownPicks: Object.entries(own).map(([game_id, selected_team_id]) => ({ game_id, selected_team_id })), ownPreviewSelections: [], automaticResults: [], privatePickMarkers: [],
  };
}
