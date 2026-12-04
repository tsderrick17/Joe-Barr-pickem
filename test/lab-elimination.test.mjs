import assert from "node:assert/strict";
import test from "node:test";
import { LAB_ELIMINATION_MOMENTS, LAB_ELIMINATION_SCALE } from "../src/lib/lab-elimination.js";

test("the elimination view steps through the start of each playoff game day, then the pool decided", () => {
  assert.deepEqual(LAB_ELIMINATION_MOMENTS.map((moment) => moment.label), ["Wild Card Sat", "Wild Card Sun", "Wild Card Mon", "Divisional Sat", "Divisional Sun", "Conference Sun", "Decided"]);
  assert.equal(LAB_ELIMINATION_MOMENTS[0].left, 13);
  for (const moment of LAB_ELIMINATION_MOMENTS) assert.equal(moment.leader, Math.max(...moment.players.map((player) => player.wins)));
});

test("out means the playoffs' rule: even winning every pick left falls short of the leader; a tie keeps a player alive", () => {
  for (const moment of LAB_ELIMINATION_MOMENTS) {
    for (const player of moment.players) assert.equal(player.out, player.wins + moment.left < moment.leader, `${player.name} at ${moment.label}`);
  }
  // Wild Card Sunday: Gus (12 + 11 picks) exactly reaches Earl's 23, so is still alive.
  const sunday = LAB_ELIMINATION_MOMENTS[1];
  assert.equal(sunday.players.find((player) => player.name === "Gus").out, false);
});

test("nobody comes back once out; the first game day has everyone alive and the end only the winner", () => {
  const out = new Set();
  for (const moment of LAB_ELIMINATION_MOMENTS) {
    for (const name of out) assert.equal(moment.players.find((player) => player.name === name).out, true, `${name} at ${moment.label}`);
    for (const player of moment.players) if (player.out) out.add(player.name);
  }
  assert.ok(LAB_ELIMINATION_MOMENTS[0].players.every((player) => !player.out));
  const last = LAB_ELIMINATION_MOMENTS[LAB_ELIMINATION_MOMENTS.length - 1];
  assert.deepEqual(last.players.filter((player) => !player.out).map((player) => player.name), ["Earl"]);
  assert.equal(last.winner, "Earl");
  assert.ok(LAB_ELIMINATION_MOMENTS.slice(0, -1).every((moment) => moment.winner === null));
});

test("one scale holds every bar and reach at every moment, and players read most wins first", () => {
  for (const moment of LAB_ELIMINATION_MOMENTS) {
    for (const player of moment.players) assert.ok(player.wins + moment.left <= LAB_ELIMINATION_SCALE);
    assert.deepEqual(moment.players.map((player) => player.wins), [...moment.players.map((player) => player.wins)].sort((a, b) => b - a));
  }
});
