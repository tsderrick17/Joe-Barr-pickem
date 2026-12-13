import assert from "node:assert/strict";
import test from "node:test";

test("players level on wins: whoever still has a pick open sits higher, and they still share the place", async () => {
  const { compareStandings } = await import("../src/lib/standings-order.js");
  const { placedStandings } = await import("../src/lib/clubhouse-feed.js");
  const rows = [
    { id: "a", firstName: "Al", wins: 18, openPicks: 0 },
    { id: "t", firstName: "Tyler", wins: 18, openPicks: 1 },
    { id: "r", firstName: "Rick", wins: 17, openPicks: 2 },
    { id: "z", firstName: "Zac", wins: 18, openPicks: 2 },
  ];
  assert.deepEqual([...rows].sort(compareStandings).map((row) => row.id), ["z", "t", "a", "r"]);
  const placed = placedStandings(rows);
  assert.deepEqual(placed.map((row) => [row.id, row.place, row.tied]), [["z", 1, true], ["t", 1, true], ["a", 1, true], ["r", 4, false]]);
  // Nothing open (or not known): by name, as before.
  assert.deepEqual(placedStandings(rows.map((row) => ({ ...row, openPicks: undefined }))).map((row) => row.id), ["a", "t", "z", "r"]);
});
