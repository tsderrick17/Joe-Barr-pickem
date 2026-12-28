/**
 * The Treasurer try-out's sample book (owner, 2026-12-05: Steve keeps the pool's money; for each player a paid box for Pick'em, Survivor and
 * the Bowl Pool, the Bowl box only for players in it; for each pool a paid-out box; checkmarks only, the app never moves money).
 * @typedef {"pickem" | "survivor" | "bowl"} TreasurerPool
 * @typedef {{ id?: string, name: string, paid: Record<TreasurerPool, boolean | null> }} TreasurerPlayer   null: not in that pool
 */
import { LAB_PLAYERS } from "./lab-samples.js";

/** @type {Array<{ id: TreasurerPool, name: string, short: string }>} */
export const TREASURER_POOLS = [
  { id: "pickem", name: "Pick’em", short: "Pick’em" },
  { id: "survivor", name: "Survivor", short: "Survivor" },
  { id: "bowl", name: "Bowl Pool", short: "Bowl" },
];

// Who has paid what, as of an early-December week: most are square, a few owe, two sat out the Bowl Pool.
/** @type {Record<string, TreasurerPool[]>} */
const UNPAID = { Hank: ["survivor"], Dottie: ["pickem", "survivor"], Marge: ["bowl"], June: ["bowl"] };
const NOT_IN_BOWL = ["Gus", "Lou"];

/** @type {TreasurerPlayer[]} */
export const LAB_TREASURER_BOOK = LAB_PLAYERS.map((name) => ({
  name,
  paid: /** @type {Record<TreasurerPool, boolean | null>} */ (Object.fromEntries(TREASURER_POOLS.map(({ id }) => [id, id === "bowl" && NOT_IN_BOWL.includes(name) ? null : !(UNPAID[name] ?? []).includes(id)]))),
}));

/**
 * The page's figures: per pool, how many of the players in it have paid; and who still owes, with what, in book order.
 * @param {TreasurerPlayer[]} book
 */
export function treasurerTally(book) {
  const pools = TREASURER_POOLS.map(({ id }) => {
    const entries = book.filter((player) => player.paid[id] !== null);
    return { id, paid: entries.filter((player) => player.paid[id]).length, of: entries.length };
  });
  const owing = book
    .map((player) => ({ name: player.name, pools: TREASURER_POOLS.filter(({ id }) => player.paid[id] === false).map(({ id }) => id) }))
    .filter((player) => player.pools.length);
  return { pools, owing };
}
