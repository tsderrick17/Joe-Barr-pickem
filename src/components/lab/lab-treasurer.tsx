"use client";

import { useState } from "react";
import { Readout } from "@/components/commissioner/desk-kit";
import { LAB_TREASURER_BOOK, TREASURER_POOLS, treasurerTally, type TreasurerPlayer, type TreasurerPool } from "@/lib/lab-treasurer.js";

const POOL_NAME = Object.fromEntries(TREASURER_POOLS.map((pool) => [pool.id, pool.name])) as Record<TreasurerPool, string>;

export type PaidOut = Record<TreasurerPool, boolean>;

/**
 * The Treasurer's page (owner, 2026-12-05; live 2026-12-28): on the Commissioner's desk, the answer first (who still owes), a gauge for each
 * pool with its paid-out switch, then the book, one row a player with a box to tick for each pool they are in. Checkmarks only: the app never
 * moves money.
 */
export function TreasurerDesk({ book, paidOut, onTick, onPaidOut, label = "Treasurer" }: { book: TreasurerPlayer[]; paidOut: PaidOut; onTick: (player: TreasurerPlayer, pool: TreasurerPool) => void; onPaidOut: (pool: TreasurerPool) => void; label?: string }) {
  const { pools, owing } = treasurerTally(book);

  return (
    <section aria-label={label} className="cd-page lab-treasurer">
      <div className="cd-plate cd-verdict">
        <div className="cd-verdict-head">
          <span aria-hidden="true" className={`cd-lamp is-lg ${owing.length ? "is-warn" : "is-ok"}`} />
          <div>
            <h2>{owing.length ? `${owing.length} ${owing.length === 1 ? "player owes" : "players owe"}` : "Everyone has paid"}</h2>
            <p>{owing.length ? owing.map((player) => `${player.name}: ${player.pools.map((pool) => POOL_NAME[pool]).join(", ")}`).join(" · ") : "Every box is ticked."}</p>
          </div>
        </div>
      </div>

      <div className="cd-gauges">
        {pools.map((pool) => {
          const out = paidOut[pool.id];
          return (
            <div className="cd-gauge lab-treasurer-gauge" key={pool.id}>
              <span className="cd-gauge-name"><span aria-hidden="true" className={`cd-lamp is-sm ${pool.paid === pool.of ? "is-ok" : "is-warn"}`} />{POOL_NAME[pool.id]}</span>
              <Readout label={`${pool.paid} of ${pool.of} paid`} value={`${pool.paid}/${pool.of}`} />
              <small>paid in</small>
              <button aria-pressed={out} className={`cd-switch ${out ? "is-lit" : ""}`} onClick={() => onPaidOut(pool.id)} type="button">{out ? "✓ Paid out" : "Paid out"}</button>
            </div>
          );
        })}
      </div>

      <div className="cd-plate">
        <div aria-hidden="true" className="lab-treasurer-row is-head">
          <span />
          <h2>Players</h2>
          {TREASURER_POOLS.map((pool) => <b key={pool.id}>{pool.short}</b>)}
        </div>
        <ul aria-label="Who has paid" className="cd-list">
          {book.map((player) => {
            const owes = TREASURER_POOLS.some(({ id }) => player.paid[id] === false);
            return (
              <li className="lab-treasurer-row" key={player.id ?? player.name}>
                <span aria-hidden="true" className={`cd-lamp is-sm ${owes ? "is-warn" : "is-ok"}`} />
                <b>{player.name}</b>
                {TREASURER_POOLS.map(({ id }) => player.paid[id] === null
                  ? <span aria-label={`${player.name} is not in the ${POOL_NAME[id]}`} className="lab-treasurer-none" key={id} role="img">—</span>
                  : <button aria-label={`${player.name}, ${POOL_NAME[id]} paid`} aria-pressed={player.paid[id] === true} className="lab-treasurer-box" key={id} onClick={() => onTick(player, id)} type="button">{player.paid[id] ? "✓" : ""}</button>)}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/** The Lab's copy: sample players; a tick here lasts until the page is left and is never saved. */
export function LabTreasurer() {
  const [book, setBook] = useState<TreasurerPlayer[]>(LAB_TREASURER_BOOK);
  const [paidOut, setPaidOut] = useState<PaidOut>({ pickem: false, survivor: false, bowl: false });
  return <TreasurerDesk
    book={book}
    label="Treasurer try-out"
    onPaidOut={(pool) => setPaidOut({ ...paidOut, [pool]: !paidOut[pool] })}
    onTick={(who, pool) => setBook(book.map((player) => player.name === who.name ? { ...player, paid: { ...player.paid, [pool]: !player.paid[pool] } } : player))}
    paidOut={paidOut}
  />;
}
