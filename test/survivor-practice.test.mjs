import assert from "node:assert/strict";
import test from "node:test";
import { practiceBoard, practiceResult, practiceView } from "../src/lib/survivor-practice.js";

const game = (id, away, home, kickedOff = false, extra = {}) => ({ id, away, home, kickedOff, ...extra });
const view = {
  weekId: "w5", canPick: false, champion: "Gary",
  games: [game("g1", "PIT", "CLE"), game("g2", "KC", "BUF", true), game("g3", "DET", "GB", false, { postponed: true })],
  ids: { PIT: { gameId: "g1", teamId: "pit" }, CLE: { gameId: "g1", teamId: "cle" }, KC: { gameId: "g2", teamId: "kc" }, BUF: { gameId: "g2", teamId: "buf" }, DET: { gameId: "g3", teamId: "det" }, GB: { gameId: "g3", teamId: "gb" } },
  mine: { picks: ["PIT"], survivor: null },
  survivor: { playing: false, out: true, outWeek: 3, left: 0, teams: {} },
};

test("the practice ticket plays Survivor as though the Commissioner were alive: used teams marked by week, kicked-off and postponed games locked", () => {
  const practice = practiceView(view, [
    { weekId: "w2", week: "Week 2", teamId: "cle", team: "CLE", result: "W" },
    { weekId: "w5", week: "Week 5", teamId: "pit", team: "PIT", result: null },
  ]);
  assert.deepEqual(practice.survivor, {
    playing: true, out: false, outWeek: null, left: 31,
    teams: {
      PIT: { free: true, usedWeek: null, used: false, locked: false },
      CLE: { free: false, usedWeek: 2, used: true, locked: false },
      KC: { free: false, usedWeek: null, used: false, locked: true },
      BUF: { free: false, usedWeek: null, used: false, locked: true },
      DET: { free: false, usedWeek: null, used: false, locked: true },
      GB: { free: false, usedWeek: null, used: false, locked: true },
    },
  });
  // This week's practice team is the sent pick; the real Pick'em picks are left off; the ticket can be filled while a game is still to play.
  assert.deepEqual(practice.mine, { picks: [], survivor: "PIT" });
  assert.equal(practice.canPick, true);
  assert.equal(practice.champion, null);
});

test("a practice team on a postponed game stays open to keep or swap off, as in Survivor", () => {
  const practice = practiceView(view, [{ weekId: "w5", week: "Week 5", teamId: "det", team: "DET", result: null }]);
  assert.equal(practice.survivor.teams.DET.locked, false);
  assert.equal(practice.survivor.teams.GB.locked, true);
});

test("practice picks are graded by Survivor's own rule once final: straight up, a tie is a loss", () => {
  const final = (away, home) => ({ status: "final", away_team_id: "pit", home_team_id: "cle", away_score: away, home_score: home });
  assert.equal(practiceResult(final(24, 17), "pit"), "W");
  assert.equal(practiceResult(final(24, 17), "cle"), "L");
  assert.equal(practiceResult(final(20, 20), "pit"), "L");
  assert.equal(practiceResult({ ...final(24, 17), status: "live" }, "pit"), null);
});

test("the practice Big Board puts the practice team in your own Survivor cell: PICK while one is owed, the logo, then lit won or lost", () => {
  const results = (su) => ({ PIT: { su }, CLE: { su: su === "W" ? "L" : su === "L" ? "W" : null } });
  const real = {
    ...view, showSurvivor: false,
    games: [{ ...view.games[0], results: results(null) }, ...view.games.slice(1)],
    rows: [{ id: "me", you: true, survivor: { kind: "out" } }, { id: "gary", you: false, survivor: { kind: "hidden" } }],
  };
  const cellOf = (board) => board.rows.find((row) => row.you).survivor;
  // No practice team yet, and a game still to play: owed. The column shows even though the pool has you out.
  const none = practiceBoard(real, practiceView(real, []));
  assert.deepEqual(cellOf(none), { kind: "owed" });
  assert.equal(none.showSurvivor, true);
  assert.deepEqual(none.rows[1].survivor, { kind: "hidden" }, "everyone else's cell is the pool's own");
  // A team chosen: its logo, unlit until its game is final, then won or lost straight up.
  const picked = [{ weekId: "w5", week: "Week 5", teamId: "pit", team: "PIT", result: null }];
  assert.deepEqual(cellOf(practiceBoard(real, practiceView(real, picked))), { kind: "pick", team: "PIT", result: null });
  for (const su of ["W", "L"]) {
    const graded = { ...real, games: [{ ...real.games[0], results: results(su) }, ...real.games.slice(1)] };
    assert.deepEqual(cellOf(practiceBoard(graded, practiceView(graded, picked))), { kind: "pick", team: "PIT", result: su });
  }
  // Every game under way and no team chosen: nothing left to pick, so no PICK.
  const started = { ...real, games: real.games.map((game) => ({ ...game, kickedOff: true, postponed: false })) };
  assert.deepEqual(cellOf(practiceBoard(started, practiceView(started, []))), { kind: "none" });
});

