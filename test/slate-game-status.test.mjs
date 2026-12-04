import "./helpers/typescript-renderer.mjs";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";

// The Slate row's status, read from the real component rendered on the server: a game called off (postponed, cancelled,
// no contest) says so and is never shown as LIVE, even after its kickoff time.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/image") return nextResolve("next/image.js", context);
    return nextResolve(specifier, context);
  },
});
const React = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { default: SlateGameRow } = await import("../src/components/slate-game-row.tsx");

const GAME = { id: "g", kickoffAt: "2026-11-08T18:00:00Z", lineLockAt: "2026-11-08T17:00:00Z", isInternational: false, awayTeam: "Buffalo Bills", homeTeam: "Cincinnati Bengals", awayTeamAbbreviation: "BUF", homeTeamAbbreviation: "CIN", awayTeamId: "a", homeTeamId: "h", favoriteTeamId: "a", officialSpread: 2.5, preliminarySpread: null, awayScore: null, homeScore: null, awayResult: null, homeResult: null, awayPickers: [], homePickers: [] };
// The row's status is announced to screen readers as "<STATUS> game"; that label is what a player is told.
// What is shown is the row's visible words.
const render = (status, hasStarted) => renderToStaticMarkup(React.createElement(SlateGameRow, { game: { ...GAME, status }, alternate: false, hasStarted }));
const statusOf = (status, hasStarted) => [...render(status, hasStarted).matchAll(/aria-label="([^"]*) game"/g)].map((match) => match[1]);
const shownWords = (status, hasStarted) => render(status, hasStarted).replace(/<[^>]*>/g, " ").split(/\s+/).filter(Boolean);

test("a game called off says so, and is never LIVE after its kickoff time", () => {
  assert.deepEqual(statusOf("no_contest", true), ["NO CONTEST"]);
  assert.deepEqual(statusOf("postponed", true), ["POSTPONED"]);
  assert.deepEqual(statusOf("cancelled", true), ["CANCELLED"]);
  for (const status of ["no_contest", "postponed", "cancelled"]) assert.ok(!shownWords(status, true).includes("LIVE"), `${status}: no LIVE badge`);
});

test("a game under way is LIVE, a finished one FINAL, and one still to come has no status", () => {
  assert.deepEqual(statusOf("in_progress", true), ["LIVE"]);
  assert.ok(shownWords("in_progress", true).includes("LIVE"), "the LIVE badge shows");
  assert.deepEqual(statusOf("scheduled", true), ["LIVE"], "kickoff time, not a late provider status, makes it live");
  assert.deepEqual(statusOf("final", true), ["FINAL"]);
  assert.deepEqual(statusOf("scheduled", false), []);
});
