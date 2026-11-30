import type { ReactNode } from "react";

/**
 * The working pages' pieces (Health, Game day, Messages, Season, Bowl Pool), in the same cream cards, gold-edged tiles and pill buttons as the
 * numbers pages (owner, 2026-11-29: "bring them in line with the aesthetic and elevated feel of the rest"). Each piece says one thing plainly;
 * a state is a coloured dot and a word, never colour alone.
 */
export type Tone = "ok" | "warn" | "bad" | "quiet";

/** A state in a word: a dot and a label in a soft pill. */
export function StatePill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`ops-pill is-${tone}`}><i aria-hidden="true" />{children}</span>;
}

/** A pill button, the numbers pages' Refresh. `strong` is the one main action on a card. */
export function OpsButton({ children, onClick, busy = false, disabled = false, strong = false, label }: { children: ReactNode; onClick: () => void; busy?: boolean; disabled?: boolean; strong?: boolean; label?: string }) {
  return <button aria-busy={busy || undefined} aria-label={label} className={`dash-refresh ops-button${strong ? " is-strong" : ""}`} disabled={disabled || busy} onClick={onClick} type="button">{children}</button>;
}

/** The page's verdict in one card: a big dot, a headline, one line, the card's actions on the right, and anything open listed under it. */
export function Verdict({ tone, title, line, actions, children }: { tone: Tone; title: string; line?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return <section aria-label={title} className={`dash-card ops-verdict is-${tone}`} role="status">
    <div className="ops-verdict-head">
      <span aria-hidden="true" className="ops-verdict-dot" />
      <div className="ops-verdict-words"><h2>{title}</h2>{line ? <p>{line}</p> : null}</div>
      {actions ? <div className="ops-actions">{actions}</div> : null}
    </div>
    {children}
  </section>;
}

/** A card with a heading, an optional line under it and actions at its right, the numbers pages' card. */
export function OpsCard({ title, line, actions, children, label }: { title: string; line?: ReactNode; actions?: ReactNode; children?: ReactNode; label?: string }) {
  return <section aria-label={label ?? title} className="dash-card ops-card">
    <div className="dash-head"><h3>{title}</h3>{actions ? <div className="ops-actions">{actions}</div> : <span />}{line ? <p>{line}</p> : null}</div>
    {children}
  </section>;
}

/** One line of a list: what it is, a small line under it, and a state or a time on the right. */
export function OpsRow({ title, sub, right, tone }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; tone?: Tone }) {
  return <li className={`ops-row${tone ? ` is-${tone}` : ""}`}>
    <div><b>{title}</b>{sub ? <small>{sub}</small> : null}</div>
    {right ? <div className="ops-row-right">{right}</div> : null}
  </li>;
}

/** A tool: its name and what it does on the left, its button on the right, and what it said once run under both. */
export function ToolRow({ title, line, action, note }: { title: string; line: ReactNode; action: ReactNode; note?: ReactNode }) {
  return <li className="ops-tool">
    <div><b>{title}</b><small>{line}</small></div>
    <div className="ops-tool-action">{action}</div>
    {note ? <p className="ops-tool-note" role="status">{note}</p> : null}
  </li>;
}
